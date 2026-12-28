import hashlib
import hmac
import json
import time

from app.core.config import settings

URL = "/api/v1/public/billing/paddle/webhook"


def send(client, custom, status="active", at="2026-12-28T10:00:00Z", secret="whsec"):
    body = json.dumps({
        "event_type": "subscription.updated",
        "occurred_at": at,
        "data": {"id": "sub_1", "customer_id": "ctm_1", "status": status,
                 "custom_data": custom, "items": [{"price": {"id": "pri_pro"}}]},
    }).encode()
    ts = str(int(time.time()))
    digest = hmac.new(secret.encode(), ts.encode() + b":" + body, hashlib.sha256).hexdigest()
    return client.post(URL, content=body, headers={"Paddle-Signature": f"ts={ts};h1={digest}"})


def test_webhook_controls_plan(make_client, monkeypatch):
    monkeypatch.setattr(settings, "PADDLE_WEBHOOK_SECRET", "whsec")
    monkeypatch.setattr(settings, "PADDLE_PRICE_PRO", "pri_pro")
    monkeypatch.setattr(settings, "TRIAL_DAYS", 0)
    client = make_client("pay@example.com")
    plan = lambda: client.get("/api/v1/billing").json()["plan"]
    custom = client.get("/api/v1/billing").json()["custom_data"]

    assert send(client, custom, secret="wrong").status_code == 401
    assert send(client, {**custom, "signature": "forged"}).status_code == 200
    assert plan() == "free"
    send(client, custom)
    assert plan() == "pro"
    send(client, custom, status="canceled", at="2026-12-28T11:00:00Z")
    assert plan() == "free"
    send(client, custom, at="2026-12-28T10:30:00Z")  # stale event
    assert plan() == "free"


def test_trial_then_stripe(make_client, monkeypatch):
    monkeypatch.setattr(settings, "STRIPE_WEBHOOK_SECRET", "whsec")
    monkeypatch.setattr(settings, "STRIPE_PRICE_BUSINESS", "price_biz")
    client = make_client("trial@example.com")
    info = lambda: client.get("/api/v1/billing").json()

    assert info()["plan"] == "pro" and info()["trial_ends_at"]
    assert info()["providers"] == []
    assert client.post("/api/v1/billing/stripe/checkout/business").status_code == 404
    monkeypatch.setattr(settings, "TRIAL_DAYS", 0)
    assert info()["plan"] == "free"

    body = json.dumps({
        "type": "customer.subscription.created",
        "created": int(time.time()),
        "data": {"object": {"id": "sub_s", "customer": "cus_1", "status": "active",
                            "metadata": info()["custom_data"],
                            "items": {"data": [{"price": {"id": "price_biz"}}]}}},
    }).encode()
    ts = str(int(time.time()))
    digest = hmac.new(b"whsec", ts.encode() + b"." + body, hashlib.sha256).hexdigest()
    response = client.post("/api/v1/public/billing/stripe/webhook", content=body,
                           headers={"Stripe-Signature": f"t={ts},v1={digest}"})
    assert response.status_code == 200
    assert info()["plan"] == "business"
