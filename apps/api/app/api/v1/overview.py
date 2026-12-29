import re
from collections import Counter
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import case, func
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc, filtered
from app.api.v1.websites import readable_source
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.form import FeedbackForm, FeedbackSubmission as Submission
from app.models.lead import Lead
from app.models.membership import OrganizationMember
from app.models.project import Project
from app.models.reputation import ReputationMention, SocialConnection
from app.models.website import WebsiteEvent, WebsiteProperty
from app.services.business_profile import load_profile
from app.services.campaign_metrics import (
    campaign_status as status_of,
    channel_scoreboard,
    live_link_stats,
)

router = APIRouter(prefix="/overview", tags=["Overview"])

STOPWORDS = set("the and for was were are with that this have has had but not you your our they them very would could should from just really about when what which been being there their than then also more some all can will its it's did does good great nice better bad worse need needs much many only still even get got".split())
CHANNEL_NAMES = {
    "whatsapp": "WhatsApp",
    "email": "Email",
    "sms": "SMS",
    "facebook": "Facebook",
    "x": "X",
    "linkedin": "LinkedIn",
    "instagram": "Instagram",
    "google": "Google Business Profile",
    "poster": "Poster & QR",
}


def recurring(replies: list[dict]) -> list[dict]:
    """Words that appear in two or more written replies, with an example of each."""
    counts, examples = Counter(), {}
    for reply in replies:
        for word in set(re.findall(r"[a-z][a-z'-]{2,}", reply["text"].lower())) - STOPWORDS:
            counts[word] += 1
            examples.setdefault(word, reply["text"][:160])
    return [{"word": w, "count": n, "example": examples[w]} for w, n in counts.most_common(8) if n > 1]


def build_actions(
    *,
    business: dict,
    projects_count: int,
    forms_count: int,
    responses: int,
    complaints: list[dict],
    campaigns: dict,
    channels: list[dict],
    leads: dict,
    reputation: dict,
    website: dict,
    audience: dict,
    websites_count: int,
) -> list[dict]:
    """Deterministic next steps computed only from real workspace data."""
    actions: list[tuple[int, dict]] = []

    def add(priority: int, tone: str, title: str, detail: str, href: str, label: str):
        actions.append((
            priority,
            {
                "tone": tone,
                "title": title,
                "detail": detail,
                "href": href,
                "action_label": label,
            },
        ))

    new_leads = leads["new"]
    if new_leads:
        add(
            1,
            "urgent",
            f"Follow up with {new_leads} new lead{'s' if new_leads != 1 else ''}",
            f"{new_leads} enquir{'ies have' if new_leads != 1 else 'y has'} contact details but no one has marked {'them' if new_leads != 1 else 'it'} as contacted yet.",
            "/leads",
            "Open leads inbox",
        )
    if reputation["negative_new"]:
        count = reputation["negative_new"]
        add(
            1,
            "urgent",
            f"Review {count} new negative mention{'s' if count != 1 else ''}",
            "A customer raised a negative mention that has not been reviewed or actioned yet.",
            "/reputation?sentiment=negative",
            "Open reputation",
        )
    if reputation.get("reconnecting"):
        broken = reputation["reconnecting"]
        first = broken[0]
        title = (
            f"Reconnect {first['name']}"
            if len(broken) == 1
            else f"Reconnect {len(broken)} social accounts"
        )
        add(
            2,
            "attention",
            title,
            first["last_error"]
            or "An authorization expired, so automatic monitoring is paused for this account.",
            "/reputation",
            "Reconnect accounts",
        )
    if complaints:
        top = complaints[0]
        add(
            2,
            "attention",
            f"Recurring complaint: {top['word']}",
            f"{top['count']} negative replies mention “{top['word']}”. Read the quotes and decide what to fix.",
            "/insights",
            "Investigate in insights",
        )
    if campaigns["visits"] >= 5 and campaigns["cta_clicks"] * 5 < campaigns["visits"]:
        rate = round(100 * campaigns["cta_clicks"] / campaigns["visits"])
        add(
            2,
            "attention",
            "Campaign visitors are not clicking through",
            f"{campaigns['visits']} visits produced {campaigns['cta_clicks']} button click{'s' if campaigns['cta_clicks'] != 1 else ''} ({rate}%). Make the campaign message and button action clearer.",
            "/campaigns",
            "Review campaigns",
        )
    if campaigns["form_starts"] >= 4 and campaigns["responses"] * 2 <= campaigns["form_starts"]:
        add(
            2,
            "attention",
            "People start your surveys but do not finish",
            f"{campaigns['form_starts']} form starts led to {campaigns['responses']} response{'s' if campaigns['responses'] != 1 else ''}. Shorten the form or remove optional questions.",
            "/forms",
            "Review forms",
        )
    if website["sessions"] >= 10 and website["bounce_rate"] >= 70:
        add(
            2,
            "attention",
            "Most website visitors leave after one page",
            f"{website['bounce_rate']}% of {website['sessions']} sessions in the last 30 days viewed only one page. Check your landing pages and navigation.",
            "/analytics",
            "See website performance",
        )
    top_channel = next(
        (row for row in channels if row["responses"] or row["leads"]),
        None,
    )
    if top_channel:
        name = CHANNEL_NAMES.get(top_channel["channel"], top_channel["channel"])
        parts = [f"{top_channel['visits']} visits"]
        if top_channel["responses"]:
            parts.append(f"{top_channel['responses']} response{'s' if top_channel['responses'] != 1 else ''}")
        if top_channel["leads"]:
            parts.append(f"{top_channel['leads']} lead{'s' if top_channel['leads'] != 1 else ''}")
        add(
            3,
            "good",
            f"{name} is your strongest tracked channel",
            "It brought " + ", ".join(parts) + " from real campaign activity.",
            "/campaigns",
            "Compare channels",
        )
    if audience["sources"]:
        top_source = audience["sources"][0]
        device = audience["devices"][0]["device"] if audience["devices"] else None
        detail = f"{top_source['source']} brought {top_source['visits']} page view{'s' if top_source['visits'] != 1 else ''} in the last 30 days."
        if device and device != "unknown":
            detail += f" Most visitors use {device}."
        add(
            3,
            "opportunity",
            f"Top traffic source: {top_source['source']}",
            detail,
            "/analytics",
            "View audience details",
        )
    if not business["complete"]:
        add(
            4,
            "setup",
            "Describe your business",
            "Tell Voquora what you sell and who you serve. Campaign copy and AI recommendations use this profile.",
            "/settings",
            "Complete business profile",
        )
    if websites_count == 0:
        add(
            4,
            "setup",
            "Connect your website",
            "Add your website and tracker to see which pages, sources and devices bring visitors and leads.",
            "/websites",
            "Connect website",
        )
    if campaigns["total"] == 0:
        add(
            4,
            "setup",
            "Start a campaign with tracked links",
            "Create a campaign for a product, event or offer. Every channel gets a tracked link so visits, clicks, responses and leads are counted automatically.",
            "/campaigns",
            "Plan a campaign",
        )
    if forms_count == 0 and projects_count > 0:
        add(
            4,
            "setup",
            "Create a survey or feedback form",
            "Attach it to a campaign to collect replies and measure completion from the same tracked link.",
            "/forms",
            "Create a form",
        )
    if reputation["sources"] == 0 and reputation["total"] == 0:
        add(
            4,
            "setup",
            "Connect your social accounts",
            "Connect Facebook, Instagram, X, LinkedIn or Google Business Profile. Choose connected accounts when you create a campaign, and Voquora will send it there, pull real comments, mentions and reviews, classify sentiment and alert you to negative feedback.",
            "/reputation",
            "Connect accounts",
        )

    actions.sort(key=lambda item: item[0])
    return [action for _, action in actions[:5]]


def locations(db: Session, org: int, cutoff: datetime) -> list[dict]:
    """Website visitors and leads per country since the cutoff. Unknown countries are left out."""
    found: dict[str, dict] = {}
    for key, model, counted in (("visitors", WebsiteEvent, func.count(func.distinct(WebsiteEvent.session_id))), ("leads", Lead, func.count(Lead.id))):
        rows = db.query(model.country, counted).filter(model.organization_id == org, model.created_at >= cutoff, model.country.isnot(None)).group_by(model.country)
        for country, total in rows:
            found.setdefault(country, {"country": country, "visitors": 0, "leads": 0})[key] = total
    return sorted(found.values(), key=lambda row: (row["visitors"] + row["leads"], row["country"]), reverse=True)


@router.get("")
def overview(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    org = membership.organization_id
    forms = db.query(FeedbackForm).filter_by(organization_id=org)
    today = datetime.now(timezone.utc).date()
    days = {today - timedelta(days=n): 0 for n in range(13, -1, -1)}
    scores, total, quotable = [], 0, 0
    written, recent = [], []

    for item, title in filtered(None, "", "all", membership=membership, db=db).order_by(Submission.submitted_at.desc()):
        total += 1
        quotable += item.consent_publish
        day = as_utc(item.submitted_at).date()
        if day in days:
            days[day] += 1
        text = " ".join(a["answer"] for a in item.answers if a["type"] in ("text", "long_text"))
        rated = [int(a["answer"]) / a.get("scale", 5) for a in item.answers if a["type"] == "rating"]
        entry = {"id": item.id, "name": item.respondent_name or "Anonymous", "form": title, "text": text,
                 "score": round(100 * sum(rated) / len(rated)) if rated else None, "at": as_utc(item.submitted_at).isoformat()}
        recent.append(entry)
        if text:
            written.append(entry)
        scores += [int(a["answer"]) / a.get("scale", 5) for a in item.answers if a["type"] == "rating"]

    unhappy = [r for r in recent if r["score"] is not None and r["score"] < 60]
    topics = recurring(written)
    complaints = recurring([r for r in unhappy if r["text"]])

    campaign_rows = (
        db.query(Campaign)
        .filter_by(organization_id=org)
        .order_by(Campaign.id.desc())
        .all()
    )
    links = [link for campaign in campaign_rows for link in campaign.links]
    link_stats = live_link_stats(db, org, links)
    channels = channel_scoreboard(db, org, links, link_stats)
    campaign_counts = Counter(status_of(campaign.brief) for campaign in campaign_rows)
    campaigns = {
        "total": len(campaign_rows),
        "live": campaign_counts["live"],
        "scheduled": campaign_counts["scheduled"],
        "ended": campaign_counts["ended"],
        "visits": sum(link_stats[link.id]["visits"] for link in links),
        "cta_clicks": sum(link_stats[link.id]["cta_clicks"] for link in links),
        "form_starts": sum(link_stats[link.id]["form_starts"] for link in links),
        "responses": sum(link_stats[link.id]["responses"] for link in links),
        "leads": sum(link_stats[link.id]["leads"] for link in links),
    }

    lead_rows = (
        db.query(Lead)
        .filter_by(organization_id=org)
        .order_by(Lead.created_at.desc(), Lead.id.desc())
        .all()
    )
    lead_counts = Counter(row.status for row in lead_rows)
    leads = {
        "total": len(lead_rows),
        "new": lead_counts["new"],
        "contacted": lead_counts["contacted"],
        "qualified": lead_counts["qualified"],
        "converted": lead_counts["converted"],
        "archived": lead_counts["archived"],
        "recent": [
            {
                "id": row.id,
                "name": row.name,
                "email": row.email,
                "status": row.status,
                "utm_source": row.utm_source,
                "utm_campaign": row.utm_campaign,
                "created_at": as_utc(row.created_at).isoformat(),
            }
            for row in lead_rows[:5]
        ],
    }

    mentions = db.query(ReputationMention).filter_by(organization_id=org)
    reputation_counts = dict(
        db.query(ReputationMention.sentiment, func.count(ReputationMention.id))
        .filter(ReputationMention.organization_id == org)
        .group_by(ReputationMention.sentiment)
        .all()
    )
    average_rating = (
        db.query(func.avg(ReputationMention.rating))
        .filter(
            ReputationMention.organization_id == org,
            ReputationMention.rating.isnot(None),
        )
        .scalar()
    )
    latest_mention = (
        mentions.order_by(ReputationMention.published_at.desc(), ReputationMention.id.desc())
        .first()
    )
    connection_rows = (
        db.query(SocialConnection).filter_by(organization_id=org).all()
    )
    reconnecting = [
        {
            "id": row.id,
            "name": row.name,
            "provider": row.provider,
            "last_error": row.last_error,
        }
        for row in connection_rows
        if row.needs_reconnect
    ]
    reputation = {
        "total": mentions.count(),
        "new": mentions.filter(ReputationMention.status == "new").count(),
        "negative": reputation_counts.get("negative", 0),
        "negative_new": mentions.filter(
            ReputationMention.sentiment == "negative",
            ReputationMention.status == "new",
        ).count(),
        "positive": reputation_counts.get("positive", 0),
        "neutral": reputation_counts.get("neutral", 0),
        "sources": len(connection_rows),
        "needs_reconnect": len(reconnecting),
        "reconnecting": reconnecting,
        "average_rating": round(float(average_rating), 1) if average_rating is not None else None,
        "latest": {
            "id": latest_mention.id,
            "content": latest_mention.content[:200],
            "author_name": latest_mention.author_name,
            "provider": latest_mention.provider,
            "sentiment": latest_mention.sentiment,
            "status": latest_mention.status,
            "rating": latest_mention.rating,
            "published_at": as_utc(latest_mention.published_at).isoformat(),
        } if latest_mention else None,
    }
    cutoff = datetime.now(timezone.utc) - timedelta(days=30)
    website_count = db.query(WebsiteProperty).filter_by(organization_id=org).count()
    website_events = db.query(WebsiteEvent).filter(
        WebsiteEvent.organization_id == org,
        WebsiteEvent.created_at >= cutoff,
    )
    page_view_events = website_events.filter(WebsiteEvent.event_name == "page_view")
    site_sessions = (
        db.query(func.count(func.distinct(WebsiteEvent.session_id)))
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= cutoff,
        )
        .scalar()
        or 0
    )
    page_views = page_view_events.count()
    session_views = (
        db.query(
            WebsiteEvent.session_id.label("session_id"),
            func.count(WebsiteEvent.id).label("views"),
        )
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(WebsiteEvent.session_id)
        .subquery()
    )
    viewed_sessions = db.query(func.count()).select_from(session_views).scalar() or 0
    single_view_sessions = (
        db.query(func.count())
        .select_from(session_views)
        .filter(session_views.c.views == 1)
        .scalar()
        or 0
    )
    bounce_rate = (
        round(100 * single_view_sessions / viewed_sessions, 1) if viewed_sessions else 0
    )
    lead_count_30d = (
        db.query(func.count(Lead.id))
        .filter(Lead.organization_id == org, Lead.created_at >= cutoff)
        .scalar()
        or 0
    )
    website = {
        "websites": website_count,
        "page_views": page_views,
        "sessions": site_sessions,
        "leads": lead_count_30d,
        "bounce_rate": bounce_rate,
    }

    source_label = case(
        (WebsiteEvent.utm_source.isnot(None), WebsiteEvent.utm_source),
        (WebsiteEvent.referrer.isnot(None), WebsiteEvent.referrer),
        else_="Direct / untagged",
    )
    source_rows = (
        db.query(source_label.label("source"), func.count(WebsiteEvent.id).label("visits"))
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(source_label)
        .order_by(func.count(WebsiteEvent.id).desc())
        .limit(4)
        .all()
    )
    device_rows = (
        db.query(
            WebsiteEvent.device,
            func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
        )
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
        )
        .group_by(WebsiteEvent.device)
        .order_by(func.count(func.distinct(WebsiteEvent.session_id)).desc())
        .limit(3)
        .all()
    )
    country_rows = (
        db.query(
            WebsiteEvent.country,
            func.count(func.distinct(WebsiteEvent.session_id)).label("sessions"),
        )
        .filter(
            WebsiteEvent.organization_id == org,
            WebsiteEvent.created_at >= cutoff,
            WebsiteEvent.event_name == "page_view",
            WebsiteEvent.country.isnot(None),
        )
        .group_by(WebsiteEvent.country)
        .order_by(func.count(func.distinct(WebsiteEvent.session_id)).desc())
        .limit(3)
        .all()
    )
    audience = {
        "sources": [
            {"source": readable_source(source), "visits": count}
            for source, count in source_rows
        ],
        "devices": [
            {"device": device or "unknown", "sessions": count}
            for device, count in device_rows
        ],
        "countries": [
            {"country": country, "sessions": count}
            for country, count in country_rows
        ],
    }

    business = load_profile(db, org)
    projects_count = (
        db.query(func.count(Project.id))
        .filter_by(organization_id=org, status="active")
        .scalar()
        or 0
    )

    actions = build_actions(
        business=business,
        projects_count=projects_count,
        forms_count=forms.count(),
        responses=total,
        complaints=complaints,
        campaigns=campaigns,
        channels=channels,
        leads=leads,
        reputation=reputation,
        website=website,
        audience=audience,
        websites_count=website_count,
    )

    return {
        "channels": channels,
        "campaigns": campaigns,
        "leads": leads,
        "reputation": reputation,
        "website": website,
        "audience": audience,
        "locations": locations(db, org, cutoff),
        "business": business,
        "actions": actions,
        "topics": topics,
        "complaints": complaints,
        "attention": unhappy[:4],
        "unhappy": len(unhappy),
        "recent": recent[:6],
        "responses": total,
        "quotable": quotable,
        "forms": forms.count(),
        "published_forms": forms.filter_by(status="published").count(),
        "rating_percent": round(100 * sum(scores) / len(scores)) if scores else None,
        "ratings": len(scores),
        "activity": [{"date": d.isoformat(), "count": c} for d, c in days.items()],
        "period_days": 30,
    }
