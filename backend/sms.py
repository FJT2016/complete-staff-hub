import logging
import os

import httpx

logger = logging.getLogger(__name__)


class SmsError(Exception):
    pass


def provider_status() -> dict:
    return {
        "twilio": all(os.environ.get(k) for k in ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM_NUMBER")),
        "msg91": all(os.environ.get(k) for k in ("MSG91_AUTHKEY", "MSG91_TEMPLATE_ID")),
    }


async def send_twilio(phone_e164: str, body: str) -> str:
    sid = os.environ.get("TWILIO_ACCOUNT_SID")
    token = os.environ.get("TWILIO_AUTH_TOKEN")
    sender = os.environ.get("TWILIO_FROM_NUMBER")
    if not (sid and token and sender):
        raise SmsError("Twilio is not configured yet")
    url = f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json"
    data = {"To": phone_e164, "Body": body}
    data["MessagingServiceSid" if sender.startswith("MG") else "From"] = sender
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as client:
            resp = await client.post(url, data=data, auth=(sid, token))
    except httpx.HTTPError as exc:
        raise SmsError("SMS provider could not be reached") from exc
    if resp.status_code in (401, 403):
        raise SmsError("Twilio rejected the credentials")
    if resp.status_code >= 400:
        try:
            msg = resp.json().get("message", "")
        except ValueError:
            msg = ""
        logger.warning("Twilio error %s: %s", resp.status_code, msg[:200])
        raise SmsError(f"Twilio rejected the SMS{': ' + msg[:120] if msg else ''}")
    return resp.json().get("sid", "")


async def send_msg91(phone_e164: str, variables: dict) -> str:
    authkey = os.environ.get("MSG91_AUTHKEY")
    template_id = os.environ.get("MSG91_TEMPLATE_ID")
    if not (authkey and template_id):
        raise SmsError("MSG91 is not configured yet")
    body = {"template_id": template_id,
            "recipients": [{"mobiles": phone_e164.lstrip("+"), **variables}]}
    headers = {"accept": "application/json", "content-type": "application/json", "authkey": authkey}
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(15.0, connect=5.0)) as client:
            resp = await client.post("https://control.msg91.com/api/v5/flow", headers=headers, json=body)
    except httpx.HTTPError as exc:
        raise SmsError("SMS provider could not be reached") from exc
    try:
        result = resp.json()
    except ValueError:
        result = {}
    if resp.status_code >= 400 or result.get("type") != "success":
        logger.warning("MSG91 error %s: %s", resp.status_code, str(result)[:200])
        raise SmsError(f"MSG91 rejected the SMS{': ' + str(result.get('message'))[:120] if result.get('message') else ''}")
    return str(result.get("message", ""))
