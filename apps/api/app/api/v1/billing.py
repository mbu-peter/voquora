import json

import requests
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.subscription import Subscription
from app.services import billing

router = APIRouter(prefix="/billing", tags=["Billing"])
public = APIRouter(prefix="/public/billing", tags=["Billing"])
can_pay = require_roles("owner", "admin")


@router.get("")
def overview(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    org_id = membership.organization_id
    row = db.query(Subscription).filter_by(organization_id=org_id).first()
    return {
        "plan": billing.current_plan(db, org_id),
        "status": row.status if row else None,
        "subscribed": bool(row and row.status in billing.ACTIVE),
        "trial_ends_at": billing.trial_end(db, org_id),
        "providers": billing.providers(),
        "current_period_end": row.current_period_end if row else None,
        "can_manage": membership.role in ("owner", "admin"),
        "environment": settings.PADDLE_ENV,
        "client_token": settings.PADDLE_CLIENT_TOKEN,
        "prices": {plan: price for price, plan in billing.price_plans().items()},
        "custom_data": {"organization_id": org_id, "signature": billing.sign_organization(org_id)},
    }


@router.post("/portal")
def portal(membership: OrganizationMember = Depends(can_pay), db: Session = Depends(get_db)):
    row = db.query(Subscription).filter_by(organization_id=membership.organization_id).first()
    if row is None:
        raise HTTPException(404, "No subscription yet.")
    try:
        open_portal = billing.stripe_portal_url if row.provider == "stripe" else billing.portal_url
        return {"url": open_portal(row.provider_customer_id)}
    except requests.RequestException:
        raise HTTPException(502, "Couldn't open the billing portal. Try again.")


@router.post("/stripe/checkout/{plan}")
def stripe_checkout(
    plan: str,
    membership: OrganizationMember = Depends(can_pay),
    db: Session = Depends(get_db),
):
    price = next((p for p, name in billing.stripe_price_plans().items() if name == plan), None)
    if "stripe" not in billing.providers() or price is None:
        raise HTTPException(404, "Stripe isn't available for this plan.")
    row = db.query(Subscription).filter_by(organization_id=membership.organization_id).first()
    if row and row.status in billing.ACTIVE:
        raise HTTPException(409, "This workspace already has a subscription.")
    try:
        return {"url": billing.stripe_checkout_url(membership.organization_id, membership.user.email, price)}
    except requests.RequestException:
        raise HTTPException(502, "Couldn't start checkout. Try again.")


@public.post("/stripe/webhook")
async def stripe_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    if not billing.valid_stripe_signature(body, request.headers.get("stripe-signature", "")):
        raise HTTPException(401, "Invalid signature.")
    billing.apply_stripe_event(db, json.loads(body))
    return {"received": True}


@public.post("/paddle/webhook")
async def paddle_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    if not billing.valid_signature(body, request.headers.get("paddle-signature", "")):
        raise HTTPException(401, "Invalid signature.")
    billing.apply_event(db, json.loads(body))
    return {"received": True}
