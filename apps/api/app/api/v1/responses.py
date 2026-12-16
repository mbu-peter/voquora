from datetime import timezone
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission as Submission
from app.models.membership import OrganizationMember

router = APIRouter(prefix="/responses", tags=["Responses"])


def as_utc(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


@router.get("")
def list_responses(
    form_id: int | None = None,
    q: str = Query(default="", max_length=100),
    consent: Literal["all", "publish", "internal"] = "all",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Submission, FeedbackForm.title)
        .join(FeedbackForm, FeedbackForm.id == Submission.form_id)
        .filter(Submission.organization_id == membership.organization_id)
    )

    if membership.role == "marketing":
        query = query.filter(Submission.consent_publish.is_(True))
    if form_id is not None:
        query = query.filter(Submission.form_id == form_id)
    if consent != "all":
        query = query.filter(Submission.consent_publish.is_(consent == "publish"))
    if q.strip():
        query = query.filter(Submission.search_text.contains(q.strip().lower(), autoescape=True))

    total = query.count()
    publishable = query.filter(Submission.consent_publish.is_(True)).count()
    rows = query.order_by(Submission.id.desc()).offset(offset).limit(limit).all()

    return {
        "total": total,
        "publishable": publishable,
        "items": [
            {
                "id": s.id,
                "form_title": title,
                "name": s.respondent_name,
                "email": s.respondent_email,
                "answers": s.answers,
                "consent_publish": s.consent_publish,
                "submitted_at": as_utc(s.submitted_at),
            }
            for s, title in rows
        ],
    }
