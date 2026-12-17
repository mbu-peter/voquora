from collections import Counter
from datetime import datetime, timedelta, timezone
from statistics import median
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.v1.forms import rate_limit
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.event import Event
from app.models.form import FeedbackForm
from app.models.membership import OrganizationMember

router = APIRouter(tags=["Insights"])


class EventIn(BaseModel):
    kind: Literal["form_view", "form_start", "form_submit", "cta_click", "visit"]
    ref: str | None = Field(default=None, max_length=32)
    referrer: str = Field(default="", max_length=500)
    seconds: int | None = Field(default=None, ge=0, le=86400)


def device_of(agent: str) -> str:
    agent = agent.lower()
    if "ipad" in agent or "tablet" in agent or ("android" in agent and "mobile" not in agent):
        return "tablet"
    return "mobile" if "mobi" in agent or "iphone" in agent else "desktop"


def source_of(referrer: str) -> str:
    # Keep only the site name: full addresses can carry personal data.
    try:
        return (urlsplit(referrer).hostname or "direct")[:100]
    except ValueError:
        return "direct"


@router.post("/public/events/{token}", status_code=204)
def record(token: str, data: EventIn, request: Request, db: Session = Depends(get_db)):
    rate_limit(request, token, limit=120, bucket="event")
    form = None
    link = None
    if data.kind.startswith("form_"):
        form = db.query(FeedbackForm).filter_by(public_token=token, status="published").first()
        organization_id = form.organization_id if form else None
        if form and data.ref:
            link = (
                db.query(CampaignLink)
                .join(Campaign)
                .filter(CampaignLink.token == data.ref, Campaign.organization_id == organization_id)
                .first()
            )
    else:
        link = db.query(CampaignLink).filter_by(token=token).first()
        organization_id = db.get(Campaign, link.campaign_id).organization_id if link else None

    if organization_id is None:
        raise HTTPException(404, "Not found.")

    db.add(
        Event(
            organization_id=organization_id,
            kind=data.kind,
            form_id=form.id if form else None,
            link_id=link.id if link else None,
            device=device_of(request.headers.get("user-agent", "")),
            source=source_of(data.referrer),
            seconds=data.seconds,
        )
    )
    db.commit()


@router.get("/insights")
def insights(
    days: int = Query(default=30, ge=1, le=365),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    events = (
        db.query(Event)
        .filter(Event.organization_id == membership.organization_id, Event.created_at >= since)
        .all()
    )
    kinds = Counter(e.kind for e in events)
    times = [e.seconds for e in events if e.kind == "form_submit" and e.seconds is not None]
    arrivals = [e for e in events if e.kind in ("form_view", "visit")]

    titles = dict(db.query(FeedbackForm.id, FeedbackForm.title).filter_by(organization_id=membership.organization_id))
    per_form = Counter((e.form_id, e.kind) for e in events if e.form_id)

    return {
        "views": kinds["form_view"],
        "starts": kinds["form_start"],
        "submissions": kinds["form_submit"],
        "visits": kinds["visit"],
        "clicks": kinds["cta_click"],
        "median_seconds": round(median(times)) if times else None,
        "devices": Counter(e.device for e in arrivals).most_common(),
        "sources": Counter(e.source for e in arrivals).most_common(6),
        "forms": [
            {"title": title, "views": per_form[i, "form_view"], "starts": per_form[i, "form_start"], "submissions": per_form[i, "form_submit"]}
            for i, title in titles.items()
            if per_form[i, "form_view"]
        ],
    }
