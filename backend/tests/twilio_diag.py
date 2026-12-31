# Diagnostic only: checks Twilio credentials WITHOUT sending SMS and WITHOUT printing secret values
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv

load_dotenv(Path(__file__).parent.parent / ".env")
sid = os.environ.get("TWILIO_ACCOUNT_SID", "")
tok = os.environ.get("TWILIO_AUTH_TOKEN", "")
frm = os.environ.get("TWILIO_FROM_NUMBER", "")
print("sid starts AC:", sid.startswith("AC"), "sid len:", len(sid), "sid has whitespace:", sid != sid.strip())
print("token len:", len(tok), "token has whitespace/quotes:", tok != tok.strip().strip('"\''))
print("from starts with + or MG:", frm.startswith(("+", "MG")), "from len:", len(frm))
r = httpx.get(f"https://api.twilio.com/2010-04-01/Accounts/{sid.strip()}.json", auth=(sid.strip(), tok.strip()), timeout=15)
print("account GET status:", r.status_code)
try:
    j = r.json()
    print("twilio code:", j.get("code"), "message:", j.get("message"), "account status:", j.get("status"), "type:", j.get("type"))
except Exception:
    print("non-json")
