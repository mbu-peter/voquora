import hashlib
import hmac
import time
from datetime import datetime, timedelta, timezone

import requests
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.organization import Organization
from app.models.subscription import Subscription

# past_due keeps access while Paddle retries the card.
ACTIVE = {"active", "trialing", "past_due"}


def price_plans() -> dict[str, str]:
    pairs = {settings.PADDLE_PRICE_PRO: "pro", settings.PADDLE_PRICE_BUSINESS: "business"}
    pairs.pop("", None)
    return pairs


def stripe_price_plans() -> dict[str, str]:
    pairs = {settings.STRIPE_PRICE_PRO: "pro", settings.STRIPE_PRICE_BUSINESS: "business"}
    pairs.pop("", None)
    return pairs


def providers() -> list[str]:
    enabled = []
    if settings.PADDLE_CLIENT_TOKEN and settings.PADDLE_WEBHOOK_SECRET and price_plans():
        enabled.append("paddle")
    if settings.STRIPE_SECRET_KEY and settings.STRIPE_WEBHOOK_SECRET and stripe_price_plans():
        enabled.append("stripe")
    return enabled


def sign_organization(organization_id: int) -> str:
    """Stops a buyer attaching a payment to someone else's workspace."""
    return hmac.new(settings.SECRET_KEY.encode(), f"billing:{organization_id}".encode(), hashlib.sha256).hexdigest()


def valid_signature(body: bytes, header: str) -> bool:
    secret = settings.PADDLE_WEBHOOK_SECRET
    parts = [p.split("=", 1) for p in header.split(";") if "=" in p]
    ts = next((v for k, v in parts if k == "ts"), "")
    if not secret or not ts.isdigit() or abs(time.time() - int(ts)) > 300:
        return False
    expected = hmac.new(secret.encode(), ts.encode() + b":" + body, hashlib.sha256).hexdigest()
    return any(k == "h1" and hmac.compare_digest(v, expected) for k, v in parts)


def parse_time(value: str | None) -> datetime | None:
    return datetime.fromisoformat(value.replace("Z", "+00:00")) if value else None


def utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def save(db: Session, provider: str, sub_id: str, customer_id: str, plan: str,
         status: str, period_end: datetime | None, occurred: datetime, custom: dict) -> None:
    row = db.query(Subscription).filter_by(provider_subscription_id=sub_id).first()
    if row is None:
        org_id = str(custom.get("organization_id", ""))
        if not org_id.isdigit() or not hmac.compare_digest(
            str(custom.get("signature", "")), sign_organization(int(org_id))
        ):
            return
        if db.get(Organization, int(org_id)) is None:
            return
        row = db.query(Subscription).filter_by(organization_id=int(org_id)).first()
        # A late event for an old subscription must not replace a live one.
        if row and row.status in ACTIVE and status not in ACTIVE:
            return
        if row is None:
            row = Subscription(organization_id=int(org_id))
            db.add(row)
    elif occurred < utc(row.event_at):
        return  # webhooks can arrive out of order
    row.provider = provider
    row.provider_subscription_id = sub_id
    row.provider_customer_id = customer_id
    row.plan = plan
    row.status = status
    row.current_period_end = period_end
    row.event_at = occurred
    db.commit()


def apply_event(db: Session, event: dict) -> None:
    if not event.get("event_type", "").startswith("subscription."):
        return
    data = event["data"]
    save(db, "paddle", data["id"], data["customer_id"],
         price_plans().get(data["items"][0]["price"]["id"], "free"), data["status"],
         parse_time((data.get("current_billing_period") or {}).get("ends_at")),
         parse_time(event["occurred_at"]), data.get("custom_data") or {})


def valid_stripe_signature(body: bytes, header: str) -> bool:
    secret = settings.STRIPE_WEBHOOK_SECRET
    parts = [p.split("=", 1) for p in header.split(",") if "=" in p]
    ts = next((v for k, v in parts if k == "t"), "")
    if not secret or not ts.isdigit() or abs(time.time() - int(ts)) > 300:
        return False
    expected = hmac.new(secret.encode(), ts.encode() + b"." + body, hashlib.sha256).hexdigest()
    return any(k == "v1" and hmac.compare_digest(v, expected) for k, v in parts)


def apply_stripe_event(db: Session, event: dict) -> None:
    if not event.get("type", "").startswith("customer.subscription."):
        return
    data = event["data"]["object"]
    item = data["items"]["data"][0]
    end = item.get("current_period_end") or data.get("current_period_end")
    save(db, "stripe", data["id"], data["customer"],
         stripe_price_plans().get(item["price"]["id"], "free"), data["status"],
         datetime.fromtimestamp(end, timezone.utc) if end else None,
         datetime.fromtimestamp(event["created"], timezone.utc), data.get("metadata") or {})


def trial_end(db: Session, organization_id: int) -> datetime | None:
    """Trial runs from workspace creation and ends for good once someone subscribes."""
    organization = db.get(Organization, organization_id)
    if settings.TRIAL_DAYS <= 0 or organization is None:
        return None
    if db.query(Subscription).filter_by(organization_id=organization_id).first():
        return None
    end = utc(organization.created_at) + timedelta(days=settings.TRIAL_DAYS)
    return end if end > datetime.now(timezone.utc) else None


def current_plan(db: Session, organization_id: int) -> str:
    row = db.query(Subscription).filter_by(organization_id=organization_id).first()
    if row and row.status in ACTIVE:
        return row.plan
    return "pro" if trial_end(db, organization_id) else "free"


def stripe_post(path: str, data: dict) -> str:
    response = requests.post(
        f"https://api.stripe.com/v1/{path}",
        auth=(settings.STRIPE_SECRET_KEY, ""),
        data=data,
        timeout=15,
    )
    response.raise_for_status()
    return response.json()["url"]


def stripe_checkout_url(organization_id: int, email: str, price_id: str) -> str:
    return stripe_post("checkout/sessions", {
        "mode": "subscription",
        "line_items[0][price]": price_id,
        "line_items[0][quantity]": 1,
        "customer_email": email,
        "success_url": f"{settings.FRONTEND_URL}/billing?paid=1",
        "cancel_url": f"{settings.FRONTEND_URL}/billing",
        "subscription_data[metadata][organization_id]": organization_id,
        "subscription_data[metadata][signature]": sign_organization(organization_id),
    })


def stripe_portal_url(customer_id: str) -> str:
    return stripe_post("billing_portal/sessions", {
        "customer": customer_id,
        "return_url": f"{settings.FRONTEND_URL}/billing",
    })


def portal_url(customer_id: str) -> str:
    host = "api.paddle.com" if settings.PADDLE_ENV == "production" else "sandbox-api.paddle.com"
    response = requests.post(
        f"https://{host}/customers/{customer_id}/portal-sessions",
        headers={"Authorization": f"Bearer {settings.PADDLE_API_KEY}"},
        json={},
        timeout=15,
    )
    response.raise_for_status()
    return response.json()["data"]["urls"]["general"]["overview"]
