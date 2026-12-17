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
from app.models.form import FeedbackForm, FeedbackSubmission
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


def local(value: datetime, offset: int) -> datetime:
    value = value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    # offset follows JavaScript's getTimezoneOffset: minutes behind UTC.
    return value - timedelta(minutes=offset)


@router.get("/insights")
def insights(
    days: int = Query(default=30, ge=1, le=365),
    offset: int = Query(default=0, ge=-900, le=900),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    org = membership.organization_id
    now = datetime.now(timezone.utc)
    today = local(now, offset).date()
    first = today - timedelta(days=days - 1)
    since = now - timedelta(days=days * 2 + 1)

    events = db.query(Event).filter(Event.organization_id == org, Event.created_at >= since).all()
    replies = db.query(FeedbackSubmission).filter(FeedbackSubmission.organization_id == org, FeedbackSubmission.submitted_at >= since).all()

    def in_period(value):
        return local(value, offset).date() >= first

    def before(value):
        return first - timedelta(days=days) <= local(value, offset).date() < first

    current = [e for e in events if in_period(e.created_at)]
    answered = [r for r in replies if in_period(r.submitted_at)]
    kinds = Counter(e.kind for e in current)
    arrivals = [e for e in current if e.kind in ("form_view", "visit")]
    times = [e.seconds for e in current if e.kind == "form_submit" and e.seconds is not None]

    series = {first + timedelta(days=i): {"opened": 0, "replies": 0} for i in range(days)}
    for e in arrivals:
        series.get(local(e.created_at, offset).date(), {"opened": 0})["opened"] += 1
    heat = [[0] * 6 for _ in range(7)]
    for r in answered:
        when = local(r.submitted_at, offset)
        if when.date() in series:
            series[when.date()]["replies"] += 1
        heat[when.weekday()][when.hour // 4] += 1

    scores = [int(a["answer"]) / a.get("scale", 5) for r in answered for a in r.answers if a["type"] == "rating"]
    moods = Counter("Happy" if s >= 0.8 else "Okay" if s >= 0.6 else "Unhappy" for s in scores)

    titles = dict(db.query(FeedbackForm.id, FeedbackForm.title).filter_by(organization_id=org))
    per_form = Counter((e.form_id, e.kind) for e in current if e.form_id)

    return {
        "opened": kinds["form_view"],
        "started": kinds["form_start"],
        "sent": kinds["form_submit"],
        "replies": len(answered),
        "previous_replies": sum(before(r.submitted_at) for r in replies),
        "quotable": sum(r.consent_publish for r in answered),
        "happiness": round(100 * sum(scores) / len(scores)) if scores else None,
        "moods": [[name, moods[name]] for name in ("Happy", "Okay", "Unhappy") if moods[name]],
        "median_seconds": round(median(times)) if times else None,
        "series": [{"date": day.isoformat(), **values} for day, values in series.items()],
        "heat": heat,
        "devices": Counter(e.device for e in arrivals).most_common(),
        "sources": Counter(e.source for e in arrivals).most_common(5),
        "forms": sorted(
            ({"title": title, "opened": per_form[i, "form_view"], "sent": per_form[i, "form_submit"]} for i, title in titles.items() if per_form[i, "form_view"]),
            key=lambda f: -f["sent"],
        )[:6],
    }
