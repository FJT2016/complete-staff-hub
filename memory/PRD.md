# PRD — New Years Water Show (Mysore)

## Original problem statement
"Clone this website and continue it it's incomplete. https://my-new-app-00.onhercules.app/. The parts which hasn't finished is the staff portal and ticket scanner, email and sms message also."

User choices: No online payment (pay after the show). SMS via Twilio and MSG91. No guest login; staff portal protected by a password. Admin email: fardaan.tareen@gmail.com. Staff portal: bookings list with search + export, sales & check-in numbers per seat type, edit event details/prices/seat limits, resend ticket email/SMS. Date 31 December 2026 – 1 January 2027, 21:00 – 24:30 IST. Classic 4 seats, Premium 3, VIP 3.

## Architecture
- FastAPI + MongoDB (collections: events, bookings, seats [unique seat_id], messages)
- React (CRA) + Tailwind + shadcn; qrcode.react for tickets; html5-qrcode for the camera scanner
- Email: Emergent managed email (emailer.py + email_guard.py)
- SMS: Twilio REST or MSG91 Flow v5 (sms.py); provider chosen in Event settings
- Staff auth: single STAFF_PASSWORD -> 16h JWT (Bearer)

## User personas
- Guest booking seats on a phone
- Gate staff scanning QR tickets
- Box office/admin managing bookings and collecting payment after the show

## Core requirements
- Public event page + seat-map booking, QR ticket page
- Ticket email + SMS on booking; admin alert email
- Staff: dashboard, bookings (search/filter/CSV/resend/paid/cancel/undo check-in), scanner (camera + manual), event settings, messages log

## Implemented (2026-12-31)
- All of the above; tested by testing agent iteration_1 (all flows pass except Twilio SMS: saved Account SID invalid -> 401)
- Fixes: httpx logs no longer print Twilio URL; payment/undo check-in blocked on cancelled bookings

## Backlog
- P0: User re-enters correct TWILIO_ACCOUNT_SID (34 chars, starts with AC)
- P1: MSG91 keys + DLT template (vars name, seat_type, ticket_code) if wanted
- P1: CSV formula-injection escaping; rate-limit IP from trusted proxy hop
- P2: Settings booked-count label while editing; block empty price; scanner button wrap on 390px; neutral "Not arrived" pill colour
