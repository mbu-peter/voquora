from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.services import ai

router = APIRouter(prefix="/ai", tags=["AI insights"])
can_generate = require_roles("owner", "admin", "manager", "marketing")


@router.get("/status")
def ai_status(membership: OrganizationMember = Depends(get_current_membership)):
    return ai.llm_status()


@router.post("/insights")
def generate_insights(
    days: int = Query(default=30, ge=7, le=90),
    membership: OrganizationMember = Depends(can_generate),
    db: Session = Depends(get_db),
):
    try:
        return ai.generate_insights(db, membership.organization_id, days)
    except ai.LLMError as exc:
        raise HTTPException(status_code=503 if "not configured" in str(exc) else 422 if "no written" in str(exc) else 502, detail=str(exc))
