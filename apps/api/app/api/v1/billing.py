import json
import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.subscription import Subscription
from app.services import billing, paddle

router = APIRouter(prefix="/billing", tags=["Billing"])


@router.get("")
def billing_status(
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    organization_id = membership.organization_id
    row = db.get(Subscription, organization_id)
    checkout = None
    if settings.PADDLE_CLIENT_TOKEN and billing.price_ids():
        checkout = {
            "token": settings.PADDLE_CLIENT_TOKEN,
            "environment": settings.PADDLE_ENVIRONMENT,
            "prices": billing.price_ids(),
            "custom_data": {
                "organization_id": str(organization_id),
                "signature": billing.sign_organization(organization_id),
            },
        }
    manage, cancels_at = False, None
    if settings.PADDLE_API_KEY and billing.current_plan(row) != "free":
        try:
            live = paddle.call("GET", f"/subscriptions/{row.provider_subscription_id}")
            change = live.get("scheduled_change") or {}
            cancels_at = change.get("effective_at") if change.get("action") == "cancel" else None
            manage = True
        except paddle.PaddleError:
            pass  # still show the plan; hide the buttons
    return {
        "manage": manage,
        "cancels_at": cancels_at,
        "plan": billing.current_plan(row),
        "status": row.status if row else None,
        "paid_until": row.paid_until if row else None,
        "plans": billing.PLANS,
        "trial_days": billing.TRIAL_DAYS,
        "checkout": checkout,
    }


class PlanChange(BaseModel):
    plan: str


def paid_subscription(membership: OrganizationMember, db: Session) -> Subscription:
    row = db.get(Subscription, membership.organization_id)
    if billing.current_plan(row) == "free":
        raise HTTPException(status_code=409, detail="This workspace has no paid plan.")
    if not settings.PADDLE_API_KEY:
        raise HTTPException(status_code=503, detail="Plan changes are not set up yet.")
    return row


def send(method: str, path: str, payload: dict) -> None:
    try:
        paddle.call(method, path, payload)
    except paddle.PaddleError as error:
        logging.getLogger("voquora.billing").error("Paddle %s %s failed: %s", method, path, error)
        raise HTTPException(
            status_code=502,
            detail="We couldn't update your subscription. Please try again in a few minutes.",
        ) from error


@router.post("/change")
def change_plan(
    change: PlanChange,
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    row = paid_subscription(membership, db)
    price = billing.price_ids().get(change.plan)
    if price is None or change.plan == row.plan:
        raise HTTPException(status_code=422, detail="Choose a different paid plan.")
    send("PATCH", f"/subscriptions/{row.provider_subscription_id}", {
        "items": [{"price_id": price, "quantity": 1}],
        # Paddle does not allow charging during a trial.
        "proration_billing_mode": "do_not_bill" if row.status == "trialing" else "prorated_immediately",
        "on_payment_failure": "prevent_change",
    })
    row.plan = change.plan  # the webhook confirms this shortly after
    db.commit()
    return {"ok": True}


@router.post("/cancel")
def cancel_plan(
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    row = paid_subscription(membership, db)
    send("POST", f"/subscriptions/{row.provider_subscription_id}/cancel", {"effective_from": "next_billing_period"})
    return {"ok": True}


@router.post("/resume")
def resume_plan(
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    row = paid_subscription(membership, db)
    send("PATCH", f"/subscriptions/{row.provider_subscription_id}", {"scheduled_change": None})
    return {"ok": True}


@router.post("/webhook")
async def paddle_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    if not billing.valid_signature(request.headers.get("paddle-signature", ""), body):
        raise HTTPException(status_code=401, detail="Invalid signature.")
    return {"applied": billing.apply_event(json.loads(body), db)}
