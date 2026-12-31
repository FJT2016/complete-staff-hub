import io

import qrcode
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfgen import canvas

NAVY, AZURE, SKY, SLATE, MUTED, LINE = (HexColor(c) for c in ("#07111f", "#0369a1", "#7dd3fc", "#0f172a", "#475569", "#e2e8f0"))


def _label_value(c, x, y, label, value, size=12):
    c.setFont("Helvetica", 9)
    c.setFillColor(MUTED)
    c.drawString(x, y, label)
    c.setFont("Helvetica-Bold", size)
    c.setFillColor(SLATE)
    c.drawString(x, y - size - 3, value)


def ticket_pdf(b: dict, ev: dict, ticket_url: str) -> bytes:
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    c.setTitle(f"Ticket {b['code']}")
    w, h = A4
    x0, top, cw = 50, h - 50, w - 100

    c.setFillColor(NAVY)
    c.roundRect(x0, top - 150, cw, 150, 12, stroke=0, fill=1)
    c.setFillColor(SKY)
    c.setFont("Helvetica-Bold", 9)
    c.drawString(x0 + 24, top - 34, "ADMISSION PASS")
    c.setFillColor(HexColor("#ffffff"))
    c.setFont("Helvetica-Bold", 24)
    c.drawString(x0 + 24, top - 66, ev["title"])
    c.setFont("Helvetica", 11)
    c.setFillColor(HexColor("#cbd5e1"))
    c.drawString(x0 + 24, top - 92, f"{ev['date_label']}  ·  {ev['time_label']}")
    for i, line in enumerate(simpleSplit(ev["venue"], "Helvetica", 11, cw - 48)[:2]):
        c.drawString(x0 + 24, top - 112 - i * 15, line)

    y = top - 150
    c.setStrokeColor(LINE)
    c.setDash(4, 4)
    c.line(x0, y - 18, x0 + cw, y - 18)
    c.setDash()

    qr_img = qrcode.make(f"NWS:{b['token']}", box_size=10, border=1)
    qb = io.BytesIO()
    qr_img.save(qb, format="PNG")
    qb.seek(0)
    c.drawImage(ImageReader(qb), x0, y - 230, 200, 200)

    dx = x0 + 230
    c.setFont("Helvetica", 9)
    c.setFillColor(MUTED)
    c.drawString(dx, y - 50, "Ticket code")
    c.setFont("Helvetica-Bold", 22)
    c.setFillColor(AZURE)
    c.drawString(dx, y - 76, b["code"])
    _label_value(c, dx, y - 106, "Guest", b["name"][:40])
    _label_value(c, dx, y - 146, "Seats", ", ".join(b["seats"]))
    _label_value(c, dx, y - 186, "Pay after the show", f"INR {b['total']:,}")

    ty = y - 262
    c.setStrokeColor(LINE)
    c.line(x0, ty, x0 + cw, ty)
    ty -= 22
    for t in b["tiers"]:
        c.setFont("Helvetica", 11)
        c.setFillColor(MUTED)
        c.drawString(x0, ty, f"{t['name']} × {t['count']}  (INR {t['price']:,} each)")
        c.setFillColor(SLATE)
        c.drawRightString(x0 + cw, ty, f"INR {t['count'] * t['price']:,}")
        ty -= 20
    c.setFont("Helvetica-Bold", 12)
    c.drawString(x0, ty - 4, "Total, pay at the venue after the show")
    c.drawRightString(x0 + cw, ty - 4, f"INR {b['total']:,}")
    ty -= 36

    c.setFont("Helvetica", 10)
    c.setFillColor(MUTED)
    for line in [ev["payment_note"], "Show this QR code at the gate. One scan admits everyone on this booking.",
                 f"Online ticket: {ticket_url}"]:
        for part in simpleSplit(line, "Helvetica", 10, cw):
            c.drawString(x0, ty, part)
            ty -= 15
    if b.get("status") == "cancelled":
        c.setFillColor(HexColor("#b91c1c"))
        c.setFont("Helvetica-Bold", 14)
        c.drawString(x0, ty - 10, "THIS BOOKING WAS CANCELLED")

    c.setFont("Helvetica", 8)
    c.setFillColor(MUTED)
    c.drawString(x0, 40, "Mysore Water Show · New Years Water Show")
    c.showPage()
    c.save()
    return buf.getvalue()
