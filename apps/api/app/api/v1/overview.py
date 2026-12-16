from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc, filtered
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.form import FeedbackForm
from app.models.membership import OrganizationMember

router = APIRouter(prefix="/overview", tags=["Overview"])


@router.get("")
def overview(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    forms = db.query(FeedbackForm).filter_by(organization_id=membership.organization_id)
    today = datetime.now(timezone.utc).date()
    days = {today - timedelta(days=n): 0 for n in range(13, -1, -1)}
    scores, total, quotable = [], 0, 0

    for item, _ in filtered(None, "", "all", membership, db):
        total += 1
        quotable += item.consent_publish
        day = as_utc(item.submitted_at).date()
        if day in days:
            days[day] += 1
        scores += [int(a["answer"]) / a.get("scale", 5) for a in item.answers if a["type"] == "rating"]

    return {
        "responses": total,
        "quotable": quotable,
        "forms": forms.count(),
        "published_forms": forms.filter_by(status="published").count(),
        "rating_percent": round(100 * sum(scores) / len(scores)) if scores else None,
        "ratings": len(scores),
        "activity": [{"date": d.isoformat(), "count": c} for d, c in days.items()],
    }
