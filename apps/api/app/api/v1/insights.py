from collections import Counter
from datetime import datetime, time, timedelta, timezone
from statistics import median
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.event import Event
from app.models.loop import Action, Signal
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.lead import Lead
from app.models.membership import OrganizationMember
from app.models.reputation import ReputationMention
from app.models.website import WebsiteEvent
from app.services.enrichment import enrich_waiting
from app.services.signals import sync_signals
from app.services.public_rate_limit import public_rate_limit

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
    public_rate_limit(request, f"campaign-event:{token}", limit=120)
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


def answer_rating(answer: dict) -> float | None:
    try:
        value = float(answer.get("answer"))
        scale = float(answer.get("scale") or 5)
    except (TypeError, ValueError):
        return None
    return value / scale if scale > 0 else None


def place_label(row: dict) -> str:
    return ", ".join(part for part in (row.get("city"), row.get("country")) if part)


def build_worth_looking_into(
    *,
    current_leads: int,
    leads_waiting: int,
    lead_locations: list[dict],
    website_sessions: int,
    scores: list[float],
    feedback_topics: Counter[str],
    mention_count: int,
    negative_mentions: int,
    new_negative_mentions: int,
    evidence: dict[str, list[int]],
) -> list[dict]:
    """Plain-language directions grounded only in this period's real data."""
    items: list[tuple[int, dict]] = []

    def add(priority: int, tone: str, title: str, detail: str, href: str, action_label: str, kind: str = "", theme: str | None = None):
        items.append((
            priority,
            {
                "tone": tone,
                "title": title,
                "detail": detail,
                "href": href,
                "action_label": action_label,
                "theme": theme,
                "evidence": evidence.get(kind, [])[:20],
            },
        ))

    if leads_waiting:
        add(
            1,
            "urgent",
            f"Follow up with {leads_waiting} new lead{'s' if leads_waiting != 1 else ''}",
            f"{leads_waiting} enquiry{'s' if leads_waiting != 1 else ''} in this period still {'have' if leads_waiting != 1 else 'has'} no follow-up recorded. Reach out before they choose someone else.",
            "/leads",
            "Open leads",
        )

    if negative_mentions:
        unreviewed = (
            f" {new_negative_mentions} not reviewed yet."
            if new_negative_mentions
            else ""
        )
        add(
            1 if new_negative_mentions else 2,
            "attention",
            f"Review {negative_mentions} negative mention{'s' if negative_mentions != 1 else ''}",
            f"{negative_mentions} of {mention_count} social comments, reviews or mentions in this period are negative.{unreviewed} Read what customers said and decide what to fix.",
            "/reputation?sentiment=negative",
            "Open reputation",
            "mentions",
        )

    if feedback_topics:
        word, count = feedback_topics.most_common(1)[0]
        if count >= 2:
            add(
                2,
                "attention",
                f"Customers keep mentioning “{word}”",
                f"{count} unhappy replies mention “{word}”. Read the comments and consider what to change in that part of your product, service or communication.",
                "/responses",
                "Read feedback",
                "theme",
                word,
            )

    if scores:
        satisfaction = round(100 * sum(scores) / len(scores))
        low_ratings = sum(1 for score in scores if score < 0.6)
        if low_ratings:
            add(
                2 if satisfaction < 60 else 3,
                "attention",
                f"{low_ratings} of {len(scores)} rating{'s' if len(scores) != 1 else ''} were low",
                f"Customer satisfaction is {satisfaction}% in this period. Read the low-rated replies and look for a pattern you can fix.",
                "/responses",
                "Read low ratings",
                "ratings",
            )

    if website_sessions >= 10:
        if not current_leads:
            add(
                2,
                "attention",
                "Your website had visits but no leads",
                f"{website_sessions} visits in this period produced no leads. Check that your enquiry button is easy to find and the form works.",
                "/analytics",
                "Review website",
            )
        else:
            rate = round(100 * current_leads / website_sessions, 1)
            if rate < 2:
                add(
                    2,
                    "attention",
                    "Website visits are not turning into leads",
                    f"{website_sessions} visits produced {current_leads} lead{'s' if current_leads != 1 else ''} ({rate}%). Make the enquiry button more visible and keep the form short.",
                    "/analytics",
                    "Review website",
                )

    if lead_locations and current_leads >= 3:
        top = lead_locations[0]
        if top["leads"] >= 2:
            label = place_label(top)
            share = round(100 * top["leads"] / current_leads)
            add(
                4,
                "opportunity",
                f"Most leads come from {label}",
                f"{top['leads']} of {current_leads} leads ({share}%) came from {label}. Consider focusing follow-up or local offers there.",
                "/leads",
                "View leads",
            )

    items.sort(key=lambda item: item[0])
    return [item for _, item in items[:5]]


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
    start_utc = datetime.combine(first, time.min, tzinfo=timezone.utc) + timedelta(minutes=offset)

    events = db.query(Event).filter(Event.organization_id == org, Event.created_at >= since).all()
    replies = db.query(FeedbackSubmission).filter(FeedbackSubmission.organization_id == org, FeedbackSubmission.submitted_at >= since).all()
    leads = db.query(Lead).filter(Lead.organization_id == org, Lead.created_at >= since).all()
    mentions = db.query(ReputationMention).filter(
        ReputationMention.organization_id == org,
        ReputationMention.published_at >= since,
    ).all()

    try:
        sync_signals(db)
    except IntegrityError:  # the background worker added the same rows first
        db.rollback()
    enrich_waiting(db, org)
    signals = db.query(Signal).filter(Signal.organization_id == org, Signal.happened_at >= since).order_by(Signal.happened_at.desc()).all()

    def in_period(value):
        return local(value, offset).date() >= first

    def before(value):
        return first - timedelta(days=days) <= local(value, offset).date() < first

    current = [e for e in events if in_period(e.created_at)]
    answered = [r for r in replies if in_period(r.submitted_at)]
    current_leads = [lead for lead in leads if in_period(lead.created_at)]
    current_mentions = [mention for mention in mentions if in_period(mention.published_at)]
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

    scores: list[float] = []
    for reply in answered:
        scores.extend(
            score for answer in reply.answers
            if answer.get("type") == "rating" and (score := answer_rating(answer)) is not None
        )
    current_signals = [signal for signal in signals if in_period(signal.happened_at)]
    unhappy_replies = [s for s in current_signals if s.source == "form" and s.sentiment in ("negative", "mixed")]
    feedback_topics: Counter[str] = Counter(theme for s in unhappy_replies for theme in (s.themes or []))
    moods = Counter("Happy" if s >= 0.8 else "Okay" if s >= 0.6 else "Unhappy" for s in scores)

    titles = dict(db.query(FeedbackForm.id, FeedbackForm.title).filter_by(organization_id=org))
    per_form = Counter((e.form_id, e.kind) for e in current if e.form_id)

    lead_location_counts: Counter[tuple[str, str]] = Counter()
    for lead in current_leads:
        city = (lead.city or "").strip()
        country = (lead.country or "").strip().upper()
        if city or country:
            lead_location_counts[(city, country)] += 1
    lead_locations = [
        {"city": city, "country": country, "leads": count}
        for (city, country), count in lead_location_counts.most_common(6)
    ]
    leads_with_location = sum(lead_location_counts.values())

    website_base = db.query(WebsiteEvent).filter(
        WebsiteEvent.organization_id == org,
        WebsiteEvent.created_at >= start_utc,
        WebsiteEvent.event_name == "page_view",
    )
    website_sessions = (
        db.query(func.count(func.distinct(WebsiteEvent.session_id)))
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= start_utc,
        )
        .scalar()
        or 0
    )
    city_rows = (
        website_base.filter(WebsiteEvent.city.isnot(None))
        .with_entities(
            WebsiteEvent.city,
            WebsiteEvent.country,
            func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
        )
        .group_by(WebsiteEvent.city, WebsiteEvent.country)
        .order_by(func.count(func.distinct(WebsiteEvent.session_id)).desc())
        .limit(6)
        .all()
    )
    if city_rows:
        visitor_locations = [
            {"city": city or "", "country": country or "", "sessions": count}
            for city, country, count in city_rows
        ]
    else:
        country_rows = (
            website_base.filter(WebsiteEvent.country.isnot(None))
            .with_entities(
                WebsiteEvent.country,
                func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
            )
            .group_by(WebsiteEvent.country)
            .order_by(func.count(func.distinct(WebsiteEvent.session_id)).desc())
            .limit(6)
            .all()
        )
        visitor_locations = [
            {"city": "", "country": country or "", "sessions": count}
            for country, count in country_rows
        ]

    negative = [s for s in current_signals if s.source == "mention" and s.sentiment == "negative"]
    unreviewed = {m.id for m in current_mentions if m.status == "new"}
    new_negative_mentions = sum(1 for s in negative if s.source_id in unreviewed)
    top_theme = feedback_topics.most_common(1)[0][0] if feedback_topics else None
    evidence = {
        "mentions": [s.id for s in negative],
        "theme": [s.id for s in unhappy_replies if top_theme in (s.themes or [])],
        "ratings": [s.id for s in current_signals if s.source == "form" and s.rating_pct is not None and s.rating_pct < 60],
    }
    leads_waiting = sum(1 for lead in current_leads if lead.status == "new")

    worth_looking_into = build_worth_looking_into(
        current_leads=len(current_leads),
        leads_waiting=leads_waiting,
        lead_locations=lead_locations,
        website_sessions=website_sessions,
        scores=scores,
        feedback_topics=feedback_topics,
        mention_count=len(current_mentions),
        negative_mentions=len(negative),
        new_negative_mentions=new_negative_mentions,
        evidence=evidence,
    )
    handled = {i for a in db.query(Action).filter(Action.organization_id == org, Action.status.in_(("todo", "doing"))) for i in (a.evidence or [])}
    for item in worth_looking_into:
        item["has_action"] = bool(handled.intersection(item["evidence"]))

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
        "leads": len(current_leads),
        "previous_leads": sum(before(lead.created_at) for lead in leads),
        "leads_waiting": leads_waiting,
        "ratings": len(scores),
        "mentions": len(current_mentions),
        "negative_mentions": len(negative),
        "website_sessions": website_sessions,
        "lead_locations": lead_locations,
        "leads_with_location": leads_with_location,
        "visitor_locations": visitor_locations,
        "worth_looking_into": worth_looking_into,
    }
