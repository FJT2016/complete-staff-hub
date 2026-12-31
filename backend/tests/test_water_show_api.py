# Regression tests: New Years Water Show booking + staff portal APIs
import os
import time

import pytest
import requests

BASE_URL = os.environ.get("REACT_APP_BACKEND_URL").rstrip("/")
STAFF_PASSWORD = "WaterShow-xpEPUETnpvwC"  # from /app/memory/test_credentials.md
TEST_SEAT = "C4"


@pytest.fixture(scope="module")
def s():
    return requests.Session()


@pytest.fixture(scope="module")
def staff(s):
    r = s.post(f"{BASE_URL}/api/staff/login", json={"password": STAFF_PASSWORD})
    if r.status_code != 200:
        pytest.skip(f"staff login failed {r.status_code}")
    return {"Authorization": f"Bearer {r.json()['token']}"}


@pytest.fixture(scope="module")
def created():
    return {}


@pytest.fixture(scope="module", autouse=True)
def cleanup(created, s):
    yield
    r = s.post(f"{BASE_URL}/api/staff/login", json={"password": STAFF_PASSWORD})
    h = {"Authorization": f"Bearer {r.json()['token']}"}
    if created.get("id"):
        bid = created["id"]
        s.post(f"{BASE_URL}/api/staff/bookings/{bid}/cancel", headers=h)


class TestWaterShow:
    # Public event
    def test_event(self, s):
        d = s.get(f"{BASE_URL}/api/event").json()
        assert d["title"] == "NEW YEARS WATER SHOW"
        tiers = {t["key"]: t for t in d["tiers"]}
        assert tiers["vip"]["price"] == 2500 and tiers["vip"]["capacity"] == 3
        assert tiers["premium"]["price"] == 1500 and tiers["premium"]["capacity"] == 3
        assert tiers["classic"]["price"] == 500 and tiers["classic"]["capacity"] == 4
        assert "_id" not in d

    # Staff auth
    def test_auth(self, s):
        assert s.post(f"{BASE_URL}/api/staff/login", json={"password": "wrong"}).status_code == 401
        for p in ["/api/staff/me", "/api/staff/stats", "/api/staff/bookings", "/api/staff/messages",
                  "/api/staff/event", "/api/staff/bookings/export"]:
            assert s.get(f"{BASE_URL}{p}").status_code == 401, p
            assert s.get(f"{BASE_URL}{p}", headers={"Authorization": "Bearer junk"}).status_code == 401, p
        assert s.post(f"{BASE_URL}/api/staff/checkin", json={"code": "NWS-AAAAAA"}).status_code == 401
        assert s.post(f"{BASE_URL}/api/staff/bookings/x/resend", json={"channel": "email"}).status_code == 401

    # Validation (doesn't consume rate-limit: pydantic rejects before handler)
    def test_validation(self, s):
        base = {"name": "TEST_Val", "email": "test@example.com", "phone": "9000000001", "seats": [TEST_SEAT]}
        assert s.post(f"{BASE_URL}/api/bookings", json={**base, "phone": "12345"}).status_code == 422
        assert s.post(f"{BASE_URL}/api/bookings", json={**base, "email": "bad"}).status_code == 422
        assert s.post(f"{BASE_URL}/api/bookings", json={**base, "seats": []}).status_code == 422

    # Booking create + ticket + qr
    def test_create_booking(self, s, created):
        r = s.post(f"{BASE_URL}/api/bookings", json={
            "name": "TEST_Api Guest", "email": "delivered@resend.dev", "phone": "9000000001",
            "seats": [TEST_SEAT], "to": "x@evil.com", "html": "<b>x</b>", "subject": "hack"})
        assert r.status_code == 200, r.text
        b = r.json()
        assert b["code"].startswith("NWS-") and len(b["code"]) == 10
        assert b["seats"] == [TEST_SEAT] and b["total"] == 500
        assert "email" not in b and "phone" not in b
        created["token"] = b["token"]
        created["code"] = b["code"]
        t = s.get(f"{BASE_URL}/api/tickets/{b['token']}").json()
        assert t["booking"]["code"] == b["code"]
        q = s.get(f"{BASE_URL}/api/tickets/{b['token']}/qr.png")
        assert q.status_code == 200 and q.headers["content-type"] == "image/png"
        assert s.get(f"{BASE_URL}/api/tickets/nope").status_code == 404
        ev = s.get(f"{BASE_URL}/api/event").json()
        cl = [t for t in ev["tiers"] if t["key"] == "classic"][0]
        assert [x for x in cl["seats"] if x["id"] == TEST_SEAT][0]["taken"] is True

    def test_staff_find_booking(self, s, staff, created):
        d = s.get(f"{BASE_URL}/api/staff/bookings", params={"q": created["code"]}, headers=staff).json()
        assert len(d) == 1 and d[0]["email"] == "delivered@resend.dev" and d[0]["phone"] == "+919000000001"
        created["id"] = d[0]["id"]

    def test_double_booking_409(self, s):
        r = s.post(f"{BASE_URL}/api/bookings", json={"name": "TEST_Dup", "email": "test@example.com",
                                                     "phone": "9000000001", "seats": [TEST_SEAT]})
        assert r.status_code == 409
        assert "taken" in r.json()["detail"]

    def test_bad_seat_400(self, s):
        r = s.post(f"{BASE_URL}/api/bookings", json={"name": "TEST_Bad", "email": "test@example.com",
                                                     "phone": "9000000001", "seats": ["C9"]})
        assert r.status_code == 400

    # Messages logged (background)
    def test_messages_logged(self, s, staff, created):
        mine = []
        for _ in range(12):
            msgs = s.get(f"{BASE_URL}/api/staff/messages", headers=staff).json()
            mine = [m for m in msgs if m["booking_id"] == created["id"]]
            if len(mine) >= 3:
                break
            time.sleep(3)
        kinds = {(m["channel"], m["kind"]): m for m in mine}
        print({k: (v["status"], v["detail"][:80]) for k, v in kinds.items()})
        assert ("email", "ticket") in kinds and ("sms", "ticket") in kinds and ("email", "admin_alert") in kinds
        assert kinds[("email", "ticket")]["status"] == "sent"
        assert kinds[("email", "ticket")]["to"] == "delivered@resend.dev"
        assert kinds[("email", "ticket")]["detail"]  # provider email id
        assert kinds[("sms", "ticket")]["status"] in ("sent", "failed")
        assert "rejected the credentials" not in kinds[("sms", "ticket")]["detail"]

    def test_resend_email(self, s, staff, created):
        r = s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/resend",
                   json={"channel": "email", "to": "x@evil.com"}, headers=staff)
        assert r.status_code == 200
        assert r.json()["results"][0]["status"] == "sent", r.text

    # Stats
    def test_stats(self, s, staff):
        d = s.get(f"{BASE_URL}/api/staff/stats", headers=staff).json()
        cl = [t for t in d["tiers"] if t["key"] == "classic"][0]
        assert cl["booked"] >= 1 and cl["expected"] >= 500
        assert d["sms_configured"]["twilio"] is True

    # Payment
    def test_payment(self, s, staff, created):
        d = s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/payment", json={"paid": True, "method": "upi"},
                   headers=staff).json()
        assert d["payment_status"] == "paid" and d["payment_method"] == "upi"
        st = s.get(f"{BASE_URL}/api/staff/stats", headers=staff).json()
        assert [t for t in st["tiers"] if t["key"] == "classic"][0]["collected"] >= 500
        d = s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/payment", json={"paid": False},
                   headers=staff).json()
        assert d["payment_status"] == "pending" and d["payment_method"] is None

    # Check-in
    def test_checkin_flow(self, s, staff, created):
        u = f"{BASE_URL}/api/staff/checkin"
        assert s.post(u, json={"code": created["code"].lower()}, headers=staff).json()["result"] == "admitted"
        assert s.post(u, json={"code": created["code"]}, headers=staff).json()["result"] == "already"
        assert s.post(u, json={"code": "NWS-ZZZZZZ"}, headers=staff).json()["result"] == "invalid"
        s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/undo-checkin", headers=staff)
        assert s.post(u, json={"code": f"NWS:{created['token']}"}, headers=staff).json()["result"] == "admitted"
        s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/undo-checkin", headers=staff)
        assert s.post(u, json={"code": f"{BASE_URL}/ticket/{created['token']}"}, headers=staff).json()["result"] == "admitted"

    def test_filters_and_export(self, s, staff, created):
        d = s.get(f"{BASE_URL}/api/staff/bookings", params={"status": "checked_in"}, headers=staff).json()
        assert any(b["id"] == created["id"] for b in d)
        d = s.get(f"{BASE_URL}/api/staff/bookings", params={"status": "not_checked_in"}, headers=staff).json()
        assert not any(b["id"] == created["id"] for b in d)
        r = s.get(f"{BASE_URL}/api/staff/bookings/export", headers=staff)
        assert r.status_code == 200 and "text/csv" in r.headers["content-type"]
        assert created["code"] in r.text and r.text.startswith("Code,Name")

    # Event settings: capacity guard
    def test_capacity_guard(self, s, staff):
        ev = s.get(f"{BASE_URL}/api/staff/event", headers=staff).json()
        body = {k: ev[k] for k in ("title", "description", "date_label", "time_label", "venue", "payment_note",
                                   "sms_provider", "max_seats_per_booking")}
        body["tiers"] = [{k: t[k] for k in ("key", "name", "row", "description", "price", "capacity")} for t in ev["tiers"]]
        bad = {**body, "tiers": [{**t, "capacity": 3} if t["key"] == "classic" else t for t in body["tiers"]]}
        r = s.put(f"{BASE_URL}/api/staff/event", json=bad, headers=staff)
        assert r.status_code == 400 and "C4" in r.json()["detail"]
        # edit price then restore
        upd = {**body, "tiers": [{**t, "price": 600} if t["key"] == "classic" else t for t in body["tiers"]]}
        assert s.put(f"{BASE_URL}/api/staff/event", json=upd, headers=staff).status_code == 200
        pub = s.get(f"{BASE_URL}/api/event").json()
        assert [t for t in pub["tiers"] if t["key"] == "classic"][0]["price"] == 600
        assert s.put(f"{BASE_URL}/api/staff/event", json=body, headers=staff).status_code == 200
        pub = s.get(f"{BASE_URL}/api/event").json()
        assert [t for t in pub["tiers"] if t["key"] == "classic"][0]["price"] == 500
        assert pub["sms_provider"] == "twilio"

    # Cancel
    def test_cancel(self, s, staff, created):
        d = s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/cancel", headers=staff).json()
        assert d["status"] == "cancelled"
        assert s.post(f"{BASE_URL}/api/staff/checkin", json={"code": created["code"]},
                      headers=staff).json()["result"] == "cancelled"
        ev = s.get(f"{BASE_URL}/api/event").json()
        cl = [t for t in ev["tiers"] if t["key"] == "classic"][0]
        assert [x for x in cl["seats"] if x["id"] == TEST_SEAT][0]["taken"] is False
        r = s.post(f"{BASE_URL}/api/staff/bookings/{created['id']}/resend", json={"channel": "email"}, headers=staff)
        assert r.status_code == 400
