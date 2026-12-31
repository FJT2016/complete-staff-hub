import asyncio
import csv
import hmac
import io
import logging
import os
import re
import secrets
import time
import uuid
from collections import defaultdict, deque
from contextlib import suppress
from datetime import datetime, timedelta, timezone
from html import escape
from pathlib import Path
from typing import List, Literal, Optional

import jwt
import qrcode
from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, Header, HTTPException, Query, Request
from fastapi.responses import Response, StreamingResponse
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator
from pymongo import ASCENDING, DESCENDING, IndexModel, ReturnDocument
from pymongo.errors import DuplicateKeyError
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

from emailer import EMAIL_FROM_NAME, send_email  # noqa: E402
from sms import SmsError, provider_status, send_msg91, send_twilio  # noqa: E402
from ticket_pdf import ticket_pdf  # noqa: E402

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')
logging.getLogger("httpx").setLevel(logging.WARNING)

EVENT_ID = "new-years-water-show"
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

INDEXES: dict[str, list[IndexModel]] = {
    "bookings": [
        IndexModel([("id", ASCENDING)], name="id", unique=True),
        IndexModel([("token", ASCENDING)], name="token", unique=True),
        IndexModel([("code", ASCENDING)], name="code", unique=True),
        IndexModel([("created_at", DESCENDING)], name="created_desc"),
    ],
    "seats": [IndexModel([("seat_id", ASCENDING)], name="seat_id", unique=True),
              IndexModel([("booking_id", ASCENDING)], name="booking_id")],
    "messages": [IndexModel([("created_at", DESCENDING)], name="created_desc"),
                 IndexModel([("booking_id", ASCENDING)], name="booking_id")],
    "events": [IndexModel([("id", ASCENDING)], name="id", unique=True)],
}

DEFAULT_EVENT = {
    "id": EVENT_ID,
    "title": "NEW YEARS WATER SHOW",
    "description": "See in the new year with a live water show in Mysore. Choose how close to the water you want to sit.",
    "date_label": "31 December 2026 – 1 January 2027",
    "time_label": "21:00 – 24:30 IST",
    "venue": "No. 114, B.M. Hospital Park, opposite Jayalakshmipuram 8th Main, Mysore 570012",
    "payment_note": "No online payment. You pay at the venue after the show.",
    "sms_provider": "twilio",
    "max_seats_per_booking": 6,
    "tiers": [
        {"key": "vip", "prefix": "V", "name": "VIP", "row": "Front row",
         "description": "A chance to get on the show and do some tricks", "price": 2500, "capacity": 3},
        {"key": "premium", "prefix": "P", "name": "Premium", "row": "Middle row",
         "description": "", "price": 1500, "capacity": 3},
        {"key": "classic", "prefix": "C", "name": "Classic", "row": "Back row",
         "description": "", "price": 500, "capacity": 4},
    ],
}


async def ensure_indexes() -> None:
    for collection, models in INDEXES.items():
        for model in models:
            try:
                await db[collection].create_indexes([model])
            except Exception as exc:
                logger.error("ensure_indexes(%s.%s): %s", collection, model.document["name"], exc)


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def public_url() -> str:
    return os.environ["PUBLIC_APP_URL"].rstrip("/")


def client_ip(request: Request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    return fwd.split(",")[0].strip() if fwd else (request.client.host if request.client else "unknown")


_hits: dict[str, deque] = defaultdict(deque)


def rate_limit(key: str, limit: int, window: int) -> None:
    q, t = _hits[key], time.time()
    while q and q[0] < t - window:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(429, "Too many attempts, please try again in a few minutes")
    q.append(t)


async def get_event() -> dict:
    ev = await db.events.find_one({"id": EVENT_ID}, {"_id": 0})
    if not ev:
        with suppress(DuplicateKeyError):
            await db.events.insert_one(dict(DEFAULT_EVENT))
        ev = await db.events.find_one({"id": EVENT_ID}, {"_id": 0})
    return ev


def seat_tier(event: dict, seat_id: str) -> Optional[dict]:
    m = re.fullmatch(r"([A-Z])(\d{1,3})", seat_id)
    if not m:
        return None
    for t in event["tiers"]:
        if t["prefix"] == m.group(1) and 1 <= int(m.group(2)) <= t["capacity"]:
            return t
    return None


def maps_url(venue: str) -> str:
    from urllib.parse import quote
    return f"https://www.google.com/maps/search/?api=1&query={quote(venue)}"


# ---------- Auth ----------

def require_staff(authorization: str = Header(default="")) -> dict:
    token = authorization.removeprefix("Bearer ").strip()
    if not token:
        raise HTTPException(401, "Staff login required")
    try:
        return jwt.decode(token, os.environ["JWT_SECRET"], algorithms=["HS256"])
    except jwt.PyJWTError:
        raise HTTPException(401, "Session expired, please log in again")


# ---------- Models ----------

class BookingIn(BaseModel):
    name: str = Field(min_length=2, max_length=80)
    email: str = Field(max_length=120)
    phone: str = Field(max_length=20)
    seats: List[str] = Field(min_length=1, max_length=20)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = " ".join(v.split())
        if len(v) < 2:
            raise ValueError("Please enter your name")
        return v

    @field_validator("email")
    @classmethod
    def valid_email(cls, v: str) -> str:
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", v):
            raise ValueError("Please enter a valid email address")
        return v

    @field_validator("phone")
    @classmethod
    def valid_phone(cls, v: str) -> str:
        digits = re.sub(r"\D", "", v)
        if len(digits) == 12 and digits.startswith("91"):
            digits = digits[2:]
        elif len(digits) == 11 and digits.startswith("0"):
            digits = digits[1:]
        if not re.fullmatch(r"[6-9]\d{9}", digits):
            raise ValueError("Please enter a valid 10-digit Indian mobile number")
        return "+91" + digits


class LoginIn(BaseModel):
    password: str = Field(max_length=200)


class CheckinIn(BaseModel):
    code: str = Field(min_length=1, max_length=200)


class ResendIn(BaseModel):
    channel: Literal["email", "sms", "both"] = "both"


class PaymentIn(BaseModel):
    paid: bool
    method: Optional[Literal["cash", "upi", "card"]] = None


class TierIn(BaseModel):
    key: str
    name: str = Field(min_length=1, max_length=40)
    row: str = Field(max_length=40)
    description: str = Field(default="", max_length=160)
    price: int = Field(ge=0, le=1_000_000)
    capacity: int = Field(ge=0, le=200)


class EventIn(BaseModel):
    title: str = Field(min_length=1, max_length=80)
    description: str = Field(max_length=600)
    date_label: str = Field(max_length=80)
    time_label: str = Field(max_length=80)
    venue: str = Field(min_length=1, max_length=200)
    payment_note: str = Field(max_length=200)
    sms_provider: Literal["none", "twilio", "msg91"]
    max_seats_per_booking: int = Field(ge=1, le=20)
    tiers: List[TierIn]


# ---------- Serializers ----------

def booking_public(b: dict) -> dict:
    keys = ("code", "token", "name", "seats", "tiers", "total", "status", "payment_status",
            "checked_in_at", "created_at")
    return {k: b.get(k) for k in keys}


def booking_staff(b: dict) -> dict:
    return {k: v for k, v in b.items() if k != "_id"}


async def event_with_seats() -> dict:
    ev = await get_event()
    taken = {s["seat_id"] async for s in db.seats.find({}, {"_id": 0, "seat_id": 1})}
    for t in ev["tiers"]:
        t["seats"] = [{"id": f'{t["prefix"]}{i}', "taken": f'{t["prefix"]}{i}' in taken}
                      for i in range(1, t["capacity"] + 1)]
        t["available"] = sum(1 for s in t["seats"] if not s["taken"])
    ev["maps_url"] = maps_url(ev["venue"])
    return ev


# ---------- Messaging ----------

def ticket_email_html(b: dict, ev: dict) -> str:
    url = f"{public_url()}/ticket/{b['token']}"
    qr = f"{public_url()}/api/tickets/{b['token']}/qr.png"
    rows = "".join(
        f'<tr><td style="padding:6px 0;color:#475569">{escape(t["name"])} × {t["count"]}</td>'
        f'<td style="padding:6px 0;text-align:right;color:#0f172a">INR {t["count"] * t["price"]:,}</td></tr>'
        for t in b["tiers"])
    return (
        '<table role="presentation" width="100%" style="background:#f8fafc;padding:24px 0"><tr><td align="center">'
        '<table role="presentation" width="560" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;'
        'font-family:Arial,sans-serif;color:#0f172a">'
        f'<tr><td style="background:#0c1a2b;color:#ffffff;padding:24px;border-radius:12px 12px 0 0">'
        f'<div style="font-size:12px;letter-spacing:2px;color:#7dd3fc">YOUR TICKET</div>'
        f'<div style="font-size:24px;font-weight:bold;margin-top:6px">{escape(ev["title"])}</div>'
        f'<div style="font-size:14px;margin-top:8px;color:#cbd5e1">{escape(ev["date_label"])} · {escape(ev["time_label"])}</div>'
        f'</td></tr>'
        f'<tr><td style="padding:24px">'
        f'<p style="margin:0 0 12px">Hi {escape(b["name"])}, your seats are booked.</p>'
        f'<p style="margin:0 0 4px;font-size:12px;color:#475569">Ticket code</p>'
        f'<p style="margin:0 0 12px;font-size:22px;font-weight:bold;letter-spacing:2px;color:#0369a1">{escape(b["code"])}</p>'
        f'<p style="margin:0 0 4px;font-size:12px;color:#475569">Seats</p>'
        f'<p style="margin:0 0 16px;font-weight:bold">{escape(", ".join(b["seats"]))}</p>'
        f'<div style="text-align:center;margin:16px 0"><img src="{qr}" width="200" height="200" alt="Ticket QR code"></div>'
        f'<table role="presentation" width="100%" style="border-top:1px solid #e2e8f0;margin-top:8px">{rows}'
        f'<tr><td style="padding:8px 0;font-weight:bold">Total, pay after the show</td>'
        f'<td style="padding:8px 0;text-align:right;font-weight:bold">INR {b["total"]:,}</td></tr></table>'
        f'<p style="margin:16px 0 0;font-size:14px;color:#475569">{escape(ev["payment_note"])}</p>'
        f'<p style="margin:8px 0 0;font-size:14px;color:#475569">Venue: {escape(ev["venue"])}</p>'
        f'<p style="margin:20px 0 0"><a href="{url}" style="background:#0369a1;color:#ffffff;padding:12px 20px;'
        f'border-radius:8px;text-decoration:none;display:inline-block">Open your ticket</a></p>'
        f'<p style="margin:12px 0 0"><a href="{public_url()}/api/tickets/{b["token"]}/pdf" style="color:#0369a1">Download PDF ticket</a></p>'
        f'<p style="margin:16px 0 0;font-size:13px;color:#475569">Show the QR code at the gate.</p>'
        f'</td></tr>'
        f'<tr><td style="padding:16px 24px;font-size:12px;color:#64748b;border-top:1px solid #e2e8f0">'
        f'Sent by {escape(EMAIL_FROM_NAME)}. We never ask for your password or card details by email.</td></tr>'
        '</table></td></tr></table>')


def admin_email_html(b: dict, ev: dict) -> str:
    return (
        '<table role="presentation" width="100%"><tr><td style="padding:24px;font-family:Arial,sans-serif;color:#0f172a">'
        f'<p style="font-size:18px;font-weight:bold;margin:0 0 12px">New booking {escape(b["code"])}</p>'
        f'<p style="margin:0 0 6px">Guest: {escape(b["name"])}</p>'
        f'<p style="margin:0 0 6px">Email: {escape(b["email"])}</p>'
        f'<p style="margin:0 0 6px">Phone: {escape(b["phone"])}</p>'
        f'<p style="margin:0 0 6px">Seats: {escape(", ".join(b["seats"]))}</p>'
        f'<p style="margin:0 0 16px">To collect after show: INR {b["total"]:,}</p>'
        f'<p style="margin:0"><a href="{public_url()}/staff/bookings" style="color:#0369a1">Open staff portal</a></p>'
        f'<p style="font-size:12px;color:#64748b;margin-top:20px">Sent by {escape(EMAIL_FROM_NAME)} for {escape(ev["title"])}.</p>'
        '</td></tr></table>')


def sms_text(b: dict, ev: dict) -> str:
    return (f"{ev['title'].title()}: Hi {b['name'].split()[0]}, seats {', '.join(b['seats'])} booked. "
            f"Ticket {b['code']}. {ev['date_label']}, {ev['time_label']}. Pay INR {b['total']} after the show. "
            f"Ticket: {public_url()}/ticket/{b['token']}")


async def log_message(b: dict, channel: str, provider: str, to: str, status: str, detail: str = "", kind: str = "ticket"):
    await db.messages.insert_one({
        "id": str(uuid.uuid4()), "booking_id": b["id"], "booking_code": b["code"], "guest_name": b["name"],
        "channel": channel, "provider": provider, "kind": kind, "to": to, "status": status,
        "detail": detail[:300], "created_at": now_iso()})
    if kind == "ticket":
        await db.bookings.update_one({"id": b["id"]}, {"$set": {f"{channel}_status": status}})


async def deliver_email(b: dict, ev: dict) -> dict:
    try:
        mid = await send_email(to=[b["email"]], subject=f"Your ticket {b['code']} · {ev['title'].title()}",
                               html=ticket_email_html(b, ev))
        await log_message(b, "email", "emergent", b["email"], "sent", mid)
        return {"channel": "email", "status": "sent"}
    except HTTPException as exc:
        await log_message(b, "email", "emergent", b["email"], "failed", str(exc.detail))
        return {"channel": "email", "status": "failed", "detail": exc.detail}
    except Exception as exc:
        logger.exception("Email failed")
        await log_message(b, "email", "emergent", b["email"], "failed", str(exc))
        return {"channel": "email", "status": "failed", "detail": "Email could not be sent"}


async def deliver_sms(b: dict, ev: dict) -> dict:
    provider = ev.get("sms_provider", "none")
    if provider == "none":
        await log_message(b, "sms", "none", b["phone"], "skipped", "SMS is turned off in Event settings")
        return {"channel": "sms", "status": "skipped", "detail": "SMS is turned off in Event settings"}
    try:
        if provider == "twilio":
            mid = await send_twilio(b["phone"], sms_text(b, ev))
        else:
            seat_type = ", ".join(f'{t["name"]} x{t["count"]}' for t in b["tiers"])
            mid = await send_msg91(b["phone"], {"name": b["name"].split()[0][:30], "seat_type": seat_type[:30],
                                                "ticket_code": b["code"]})
        await log_message(b, "sms", provider, b["phone"], "sent", mid)
        return {"channel": "sms", "status": "sent"}
    except SmsError as exc:
        await log_message(b, "sms", provider, b["phone"], "failed", str(exc))
        return {"channel": "sms", "status": "failed", "detail": str(exc)}


async def deliver_admin_alert(b: dict, ev: dict) -> None:
    admin = os.environ.get("ADMIN_EMAIL")
    if not admin:
        return
    try:
        mid = await send_email(to=[admin], subject=f"New booking {b['code']} · {', '.join(b['seats'])}",
                               html=admin_email_html(b, ev), idempotency_key=f"admin-alert-{b['id']}")
        await log_message(b, "email", "emergent", admin, "sent", mid, kind="admin_alert")
    except Exception as exc:
        detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
        await log_message(b, "email", "emergent", admin, "failed", str(detail), kind="admin_alert")


async def send_new_booking_messages(b: dict, ev: dict) -> None:
    await deliver_email(b, ev)
    await deliver_sms(b, ev)
    await deliver_admin_alert(b, ev)


# ---------- App ----------

app = FastAPI()
api = APIRouter(prefix="/api")
_bg_tasks: set = set()


@api.get("/")
async def root():
    return {"message": "ok"}


@api.get("/event")
async def public_event():
    return await event_with_seats()


@api.post("/bookings")
async def create_booking(data: BookingIn, request: Request):
    rate_limit(f"book:{client_ip(request)}", 5, 600)
    ev = await get_event()
    seats = sorted(set(s.strip().upper() for s in data.seats))
    if len(seats) > ev["max_seats_per_booking"]:
        raise HTTPException(400, f"You can book up to {ev['max_seats_per_booking']} seats at a time")
    tiers: dict[str, dict] = {}
    for s in seats:
        t = seat_tier(ev, s)
        if not t:
            raise HTTPException(400, f"Seat {s} does not exist")
        tiers.setdefault(t["key"], {"key": t["key"], "name": t["name"], "price": t["price"], "count": 0})["count"] += 1
    booking_id = str(uuid.uuid4())
    try:
        await db.seats.insert_many([{"seat_id": s, "booking_id": booking_id, "created_at": now_iso()} for s in seats],
                                   ordered=True)
    except Exception:
        await db.seats.delete_many({"booking_id": booking_id})
        raise HTTPException(409, "Sorry, one of those seats was just taken. Please pick again.")
    tier_list = [tiers[t["key"]] for t in ev["tiers"] if t["key"] in tiers]
    doc = {
        "id": booking_id, "token": secrets.token_urlsafe(18),
        "code": "NWS-" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(6)),
        "name": data.name, "email": data.email, "phone": data.phone, "seats": seats, "tiers": tier_list,
        "total": sum(t["count"] * t["price"] for t in tier_list), "status": "confirmed",
        "payment_status": "pending", "payment_method": None, "paid_at": None, "checked_in_at": None,
        "email_status": "queued", "sms_status": "queued", "created_at": now_iso(),
    }
    await db.bookings.insert_one(dict(doc))
    task = asyncio.create_task(send_new_booking_messages(doc, ev))
    _bg_tasks.add(task)
    task.add_done_callback(_bg_tasks.discard)
    return booking_public(doc)


@api.get("/tickets/{token}")
async def get_ticket(token: str):
    b = await db.bookings.find_one({"token": token}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Ticket not found")
    ev = await get_event()
    return {"booking": booking_public(b), "event": {**{k: ev[k] for k in (
        "title", "date_label", "time_label", "venue", "payment_note")}, "maps_url": maps_url(ev["venue"])}}


@api.get("/tickets/{token}/qr.png")
async def ticket_qr(token: str):
    if not await db.bookings.find_one({"token": token}, {"_id": 1}):
        raise HTTPException(404, "Ticket not found")
    img = qrcode.make(f"NWS:{token}", box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return Response(buf.getvalue(), media_type="image/png", headers={"Cache-Control": "public, max-age=86400"})


@api.get("/tickets/{token}/pdf")
async def ticket_pdf_download(token: str):
    b = await db.bookings.find_one({"token": token}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Ticket not found")
    ev = await get_event()
    pdf = await asyncio.to_thread(ticket_pdf, b, ev, f"{public_url()}/ticket/{token}")
    return Response(pdf, media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="water-show-ticket-{b["code"]}.pdf"'})


# ---------- Staff ----------

@api.post("/staff/login")
async def staff_login(data: LoginIn, request: Request):
    rate_limit(f"login:{client_ip(request)}", 10, 900)
    if not hmac.compare_digest(data.password.encode(), os.environ["STAFF_PASSWORD"].encode()):
        raise HTTPException(401, "Wrong password")
    exp = datetime.now(timezone.utc) + timedelta(hours=16)
    token = jwt.encode({"role": "staff", "exp": exp}, os.environ["JWT_SECRET"], algorithm="HS256")
    return {"token": token, "expires_at": exp.isoformat()}


@api.get("/staff/me")
async def staff_me(_: dict = Depends(require_staff)):
    return {"role": "staff"}


@api.get("/staff/stats")
async def staff_stats(_: dict = Depends(require_staff)):
    ev = await get_event()
    rows = {t["key"]: {"key": t["key"], "name": t["name"], "row": t["row"], "price": t["price"],
                       "capacity": t["capacity"], "booked": 0, "checked_in": 0, "expected": 0, "collected": 0}
            for t in ev["tiers"]}
    bookings_count = checked_bookings = 0
    async for b in db.bookings.find({"status": "confirmed"}, {"_id": 0}):
        bookings_count += 1
        checked_bookings += 1 if b.get("checked_in_at") else 0
        for t in b["tiers"]:
            r = rows.get(t["key"])
            if not r:
                continue
            amount = t["count"] * t["price"]
            r["booked"] += t["count"]
            r["expected"] += amount
            if b.get("checked_in_at"):
                r["checked_in"] += t["count"]
            if b.get("payment_status") == "paid":
                r["collected"] += amount
    tiers = list(rows.values())
    totals = {k: sum(r[k] for r in tiers) for k in ("capacity", "booked", "checked_in", "expected", "collected")}
    return {"tiers": tiers, "totals": {**totals, "bookings": bookings_count, "checked_in_bookings": checked_bookings},
            "sms_provider": ev.get("sms_provider", "none"), "sms_configured": provider_status()}


@api.get("/staff/bookings")
async def staff_bookings(q: str = Query("", max_length=80), status: str = Query("all"),
                         _: dict = Depends(require_staff)):
    query: dict = {}
    if q.strip():
        rx = {"$regex": re.escape(q.strip()), "$options": "i"}
        query["$or"] = [{"name": rx}, {"email": rx}, {"phone": rx}, {"code": rx}, {"seats": rx}]
    if status == "checked_in":
        query["checked_in_at"] = {"$ne": None}
        query["status"] = "confirmed"
    elif status == "not_checked_in":
        query["checked_in_at"] = None
        query["status"] = "confirmed"
    elif status in ("confirmed", "cancelled"):
        query["status"] = status
    elif status == "unpaid":
        query["payment_status"] = "pending"
        query["status"] = "confirmed"
    docs = await db.bookings.find(query, {"_id": 0}).sort("created_at", -1).to_list(2000)
    return docs


@api.get("/staff/bookings/export")
async def export_bookings(_: dict = Depends(require_staff)):
    docs = await db.bookings.find({}, {"_id": 0}).sort("created_at", 1).to_list(5000)
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Code", "Name", "Email", "Phone", "Seats", "Tiers", "Total INR", "Status", "Payment",
                "Payment method", "Checked in at", "Email", "SMS", "Booked at"])
    for b in docs:
        w.writerow([b["code"], b["name"], b["email"], b["phone"], " ".join(b["seats"]),
                    "; ".join(f'{t["name"]} x{t["count"]}' for t in b["tiers"]), b["total"], b["status"],
                    b.get("payment_status"), b.get("payment_method") or "", b.get("checked_in_at") or "",
                    b.get("email_status"), b.get("sms_status"), b["created_at"]])
    return StreamingResponse(iter([buf.getvalue()]), media_type="text/csv",
                             headers={"Content-Disposition": 'attachment; filename="water-show-bookings.csv"'})


async def _booking_or_404(booking_id: str, active: bool = False) -> dict:
    b = await db.bookings.find_one({"id": booking_id}, {"_id": 0})
    if not b:
        raise HTTPException(404, "Booking not found")
    if active and b["status"] != "confirmed":
        raise HTTPException(400, "This booking is cancelled")
    return b


@api.post("/staff/bookings/{booking_id}/resend")
async def resend(booking_id: str, data: ResendIn, _: dict = Depends(require_staff)):
    b = await _booking_or_404(booking_id)
    if b["status"] != "confirmed":
        raise HTTPException(400, "This booking is cancelled")
    rate_limit(f"resend:{booking_id}", 4, 600)
    ev = await get_event()
    results = []
    if data.channel in ("email", "both"):
        results.append(await deliver_email(b, ev))
    if data.channel in ("sms", "both"):
        results.append(await deliver_sms(b, ev))
    return {"results": results}


@api.post("/staff/bookings/{booking_id}/payment")
async def set_payment(booking_id: str, data: PaymentIn, _: dict = Depends(require_staff)):
    await _booking_or_404(booking_id, active=True)
    upd = ({"payment_status": "paid", "payment_method": data.method or "cash", "paid_at": now_iso()} if data.paid
           else {"payment_status": "pending", "payment_method": None, "paid_at": None})
    return await db.bookings.find_one_and_update({"id": booking_id}, {"$set": upd}, projection={"_id": 0},
                                                 return_document=ReturnDocument.AFTER)


@api.post("/staff/bookings/{booking_id}/cancel")
async def cancel_booking(booking_id: str, _: dict = Depends(require_staff)):
    await _booking_or_404(booking_id)
    await db.seats.delete_many({"booking_id": booking_id})
    return await db.bookings.find_one_and_update({"id": booking_id},
                                                 {"$set": {"status": "cancelled", "cancelled_at": now_iso()}},
                                                 projection={"_id": 0}, return_document=ReturnDocument.AFTER)


@api.post("/staff/bookings/{booking_id}/undo-checkin")
async def undo_checkin(booking_id: str, _: dict = Depends(require_staff)):
    await _booking_or_404(booking_id, active=True)
    return await db.bookings.find_one_and_update({"id": booking_id}, {"$set": {"checked_in_at": None}},
                                                 projection={"_id": 0}, return_document=ReturnDocument.AFTER)


@api.post("/staff/checkin")
async def checkin(data: CheckinIn, _: dict = Depends(require_staff)):
    raw = data.code.strip()
    m = re.search(r"/ticket/([A-Za-z0-9_\-]+)", raw)
    if raw.startswith("NWS:"):
        query = {"token": raw[4:]}
    elif m:
        query = {"token": m.group(1)}
    else:
        code = re.sub(r"[^A-Z0-9]", "", raw.upper())
        code = code[3:] if code.startswith("NWS") else code
        query = {"code": f"NWS-{code}"}
    b = await db.bookings.find_one(query, {"_id": 0})
    if not b:
        return {"result": "invalid", "message": "No ticket matches this code"}
    if b["status"] == "cancelled":
        return {"result": "cancelled", "message": "This booking was cancelled", "booking": booking_staff(b)}
    updated = await db.bookings.find_one_and_update({"id": b["id"], "checked_in_at": None},
                                                    {"$set": {"checked_in_at": now_iso()}}, projection={"_id": 0},
                                                    return_document=ReturnDocument.AFTER)
    if not updated:
        return {"result": "already", "message": "Already checked in", "booking": booking_staff(b)}
    return {"result": "admitted", "message": "Admitted", "booking": booking_staff(updated)}


@api.get("/staff/event")
async def staff_event(_: dict = Depends(require_staff)):
    return {**(await event_with_seats()), "sms_configured": provider_status()}


@api.put("/staff/event")
async def update_event(data: EventIn, _: dict = Depends(require_staff)):
    ev = await get_event()
    incoming = {t.key: t for t in data.tiers}
    if set(incoming) != {t["key"] for t in ev["tiers"]}:
        raise HTTPException(400, "Seat types cannot be added or removed")
    taken = [s["seat_id"] async for s in db.seats.find({}, {"_id": 0, "seat_id": 1})]
    tiers = []
    for t in ev["tiers"]:
        new = incoming[t["key"]]
        highest = max([int(s[1:]) for s in taken if s.startswith(t["prefix"])] or [0])
        if new.capacity < highest:
            raise HTTPException(400, f"{new.name}: seat {t['prefix']}{highest} is booked, so seats can't go below {highest}")
        tiers.append({**t, "name": new.name, "row": new.row, "description": new.description,
                      "price": new.price, "capacity": new.capacity})
    upd = data.model_dump(exclude={"tiers"})
    upd["tiers"] = tiers
    await db.events.update_one({"id": EVENT_ID}, {"$set": upd})
    return {**(await event_with_seats()), "sms_configured": provider_status()}


@api.get("/staff/messages")
async def staff_messages(_: dict = Depends(require_staff)):
    return await db.messages.find({}, {"_id": 0}).sort("created_at", -1).to_list(300)


app.include_router(api)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    app.state.index_task = asyncio.create_task(ensure_indexes())
    await get_event()


@app.on_event("shutdown")
async def shutdown_db_client():
    app.state.index_task.cancel()
    with suppress(asyncio.CancelledError):
        await app.state.index_task
    client.close()
