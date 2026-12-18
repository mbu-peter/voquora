"""Live, first-party metrics for campaign links.

Everything here is computed from stored activity: landing page visits, tracked
button clicks, form opens/starts/submissions, and website leads tagged with the
campaign link token through UTM parameters. No metric is typed in by hand.
"""

from datetime import date

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.campaign import Campaign, CampaignLink
from app.models.event import Event
from app.models.form import FeedbackSubmission
from app.models.lead import Lead

EVENT_FIELDS = {
    "cta_click": "cta_clicks",
    "form_start": "form_starts",
    "form_view": "form_views",
}


def campaign_status(brief: dict) -> str:
    today = date.today().isoformat()
    if brief.get("ends") and brief["ends"] < today:
        return "ended"
    return "scheduled" if brief.get("starts") and brief["starts"] > today else "live"


def organization_links(db: Session, organization_id: int) -> list[CampaignLink]:
    return (
        db.query(CampaignLink)
        .join(Campaign)
        .filter(Campaign.organization_id == organization_id)
        .order_by(CampaignLink.id.asc())
        .all()
    )


def empty_link_stats(link: CampaignLink) -> dict:
    return {
        "visits": int(link.visits or 0),
        "cta_clicks": 0,
        "form_views": 0,
        "form_starts": 0,
        "responses": 0,
        "leads": 0,
    }


def live_link_stats(
    db: Session,
    organization_id: int,
    links: list[CampaignLink] | None = None,
) -> dict[int, dict]:
    links = list(links) if links is not None else organization_links(db, organization_id)
    stats = {link.id: empty_link_stats(link) for link in links}
    if not stats:
        return stats

    ids = list(stats)
    event_counts = (
        db.query(Event.link_id, Event.kind, func.count(Event.id))
        .filter(
            Event.organization_id == organization_id,
            Event.link_id.in_(ids),
        )
        .group_by(Event.link_id, Event.kind)
        .all()
    )
    for link_id, kind, count in event_counts:
        field = EVENT_FIELDS.get(kind)
        if link_id in stats and field:
            stats[link_id][field] += int(count)

    for link_id, count in (
        db.query(FeedbackSubmission.link_id, func.count(FeedbackSubmission.id))
        .filter(
            FeedbackSubmission.organization_id == organization_id,
            FeedbackSubmission.link_id.in_(ids),
        )
        .group_by(FeedbackSubmission.link_id)
        .all()
    ):
        if link_id in stats:
            stats[link_id]["responses"] += int(count)

    tokens = {link.token: link.id for link in links}
    if tokens:
        for token, count in (
            db.query(Lead.utm_content, func.count(Lead.id))
            .filter(
                Lead.organization_id == organization_id,
                Lead.utm_content.in_(list(tokens)),
            )
            .group_by(Lead.utm_content)
            .all()
        ):
            link_id = tokens.get(token)
            if link_id in stats:
                stats[link_id]["leads"] += int(count)

    return stats


def channel_scoreboard(
    db: Session,
    organization_id: int,
    links: list[CampaignLink] | None = None,
    stats: dict[int, dict] | None = None,
) -> list[dict]:
    links = list(links) if links is not None else organization_links(db, organization_id)
    if stats is None:
        stats = live_link_stats(db, organization_id, links)
    channels: dict[str, dict] = {}
    for link in links:
        row = channels.setdefault(
            link.channel,
            {
                "channel": link.channel,
                "campaigns": set(),
                "visits": 0,
                "cta_clicks": 0,
                "form_views": 0,
                "form_starts": 0,
                "responses": 0,
                "leads": 0,
            },
        )
        row["campaigns"].add(link.campaign_id)
        link_row = stats[link.id]
        for field in (
            "visits",
            "cta_clicks",
            "form_views",
            "form_starts",
            "responses",
            "leads",
        ):
            row[field] += link_row[field]

    result = []
    for row in channels.values():
        campaigns = row.pop("campaigns")
        result.append(
            {
                **row,
                "campaigns": len(campaigns),
                "response_rate": round(100 * row["responses"] / row["visits"], 1)
                if row["visits"]
                else 0.0,
            }
        )
    result.sort(
        key=lambda row: (-row["visits"], -row["responses"], -row["leads"], row["channel"])
    )
    return result
