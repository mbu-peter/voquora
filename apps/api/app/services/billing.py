import hashlib
import hmac
import time
from datetime import datetime, timedelta, timezone

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.organization import Organization
from app.models.subscription import Subscription

# Keep in step with the landing page. The features are not enforced yet.
TRIAL_DAYS = 3  # must match the trial set on each Paddle price
PLANS = [
    {"id": "free", "name": "Free", "price": 0, "features": [
        "Surveys, forms and QR codes", "Responses inbox", "Basic insights"]},
    {"id": "starter", "name": "Starter", "price": 19, "features": [
        "Everything in Free", "Ask Voquora", "Reputation inbox", "Content studio and publishing"]},
    {"id": "growth", "name": "Growth", "price": 49, "features": [
        "Everything in Starter", "Automation rules", "Campaigns", "Lead capture",
        "Website performance", "Monday digest"]},
]
PAID_STATUSES = {"active", "trialing", "past_due"}
GRACE = timedelta(days=3)


def price_ids() -> dict[str, str]:
    pairs = {"starter": settings.PADDLE_PRICE_STARTER, "growth": settings.PADDLE_PRICE_GROWTH}
    return {plan: price for plan, price in pairs.items() if price}


def _utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def current_plan(row: Subscription | None) -> str:
    if row is None or row.status not in PAID_STATUSES:
        return "free"
    if row.paid_until and _utc(row.paid_until) + GRACE < datetime.now(timezone.utc):
        return "free"
    return row.plan


def sign_organization(organization_id: int) -> str:
    """Stops a buyer from attaching a checkout to somebody else's workspace."""
    message = f"billing:{organization_id}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def valid_signature(header: str, body: bytes) -> bool:
    secret = settings.PADDLE_WEBHOOK_SECRET
    parts = [item.split("=", 1) for item in header.split(";") if "=" in item]
    stamp = next((value for key, value in parts if key == "ts"), "")
    if not secret or not stamp.isdigit() or abs(time.time() - int(stamp)) > 300:
        return False
    expected = hmac.new(secret.encode(), stamp.encode() + b":" + body, hashlib.sha256).hexdigest()
    return any(key == "h1" and hmac.compare_digest(value.encode(), expected.encode()) for key, value in parts)


def _time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def apply_event(event: dict, db: Session) -> bool:
    """Apply a Paddle subscription event. Returns False when it is ignored."""
    if not str(event.get("event_type", "")).startswith("subscription."):
        return False
    data = event["data"]
    custom = data.get("custom_data") or {}
    organization_id = str(custom.get("organization_id", ""))
    if not organization_id.isdigit() or not hmac.compare_digest(
        str(custom.get("signature", "")).encode(), sign_organization(int(organization_id)).encode()
    ):
        return False
    price = data["items"][0]["price"]["id"]
    plan = next((name for name, value in price_ids().items() if value == price), None)
    if plan is None or db.get(Organization, int(organization_id)) is None:
        return False

    happened = _time(event["occurred_at"])
    row = db.get(Subscription, int(organization_id))
    if row is None:
        row = Subscription(organization_id=int(organization_id))
        db.add(row)
    elif row.provider_subscription_id == data["id"]:
        if happened <= _utc(row.last_event_at):
            return False  # duplicate or out of order
    elif current_plan(row) != "free" and data["status"] not in PAID_STATUSES:
        return False  # an old subscription must not cancel the current one

    period = data.get("current_billing_period")
    row.provider_subscription_id = data["id"]
    row.plan = plan
    row.status = data["status"]
    row.paid_until = _time(period["ends_at"]) if period else None
    row.last_event_at = happened
    db.commit()
    return True
