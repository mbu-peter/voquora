import json

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.dependencies import require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.subscription import Subscription
from app.services import billing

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
    return {
        "plan": billing.current_plan(row),
        "status": row.status if row else None,
        "paid_until": row.paid_until if row else None,
        "plans": billing.PLANS,
        "checkout": checkout,
    }


@router.post("/webhook")
async def paddle_webhook(request: Request, db: Session = Depends(get_db)):
    body = await request.body()
    if not billing.valid_signature(request.headers.get("paddle-signature", ""), body):
        raise HTTPException(status_code=401, detail="Invalid signature.")
    return {"applied": billing.apply_event(json.loads(body), db)}
