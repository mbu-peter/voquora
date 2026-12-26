"""Publish campaign posts to selected connected social accounts and refresh metrics."""

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations import social_providers
from app.integrations.social_providers import ProviderAuthError, ProviderError
from app.models.campaign import Campaign, CampaignPublication, CampaignSocialAccount
from app.models.reputation import SocialConnection
from app.services.campaign_metrics import campaign_status
from app.services.copywriter import write_copy
from app.services.social_connections import ensure_fresh_token

logger = logging.getLogger(__name__)

PROVIDER_CHANNELS = {
    "facebook": "facebook",
    "instagram": "instagram",
    "x": "x",
    "linkedin": "linkedin",
    "google": "google",
}


def _now() -> datetime:
    return datetime.now(timezone.utc)


def publication_data(row: CampaignSocialAccount | None) -> dict[str, Any]:
    if row is None:
        return {
            "status": "pending",
            "external_post_id": None,
            "post_url": None,
            "published_at": None,
            "last_synced_at": None,
            "last_error": None,
            "metrics": {},
            "content": None,
        }
    return {
        "status": row.status,
        "external_post_id": row.external_post_id,
        "post_url": row.post_url,
        "published_at": row.published_at,
        "last_synced_at": row.last_synced_at,
        "last_error": row.last_error,
        "metrics": row.metrics or {},
        "content": row.content,
    }


def tracked_link_url(campaign: Campaign, channel: str) -> str:
    base = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
    link = next(
        (item for item in campaign.links if item.channel == channel),
        campaign.links[0] if campaign.links else None,
    )
    return f"{base}/c/{link.token}" if link is not None else base


def render_post(campaign: Campaign, channel: str, link_url: str) -> str:
    brief = campaign.brief or {}
    text = (campaign.materials or {}).get(channel)
    if not isinstance(text, str) or not text.strip():
        text = write_copy(brief, channel)
    rendered = text.replace("{link}", link_url).strip()
    if link_url not in rendered:
        rendered = f"{rendered}\n\n{link_url}"
    return rendered[:5000]


def publish_campaign(
    db: Session,
    campaign: Campaign,
    connections: list[SocialConnection],
    *,
    force: bool = False,
) -> dict[str, Any]:
    """Send a campaign's material to each selected connected account.

    Publishing is idempotent: accounts that already published are skipped
    unless ``force`` is set. Individual provider failures are recorded on the
    campaign account instead of losing the other successful publications.
    """
    existing_rows = {
        row.connection_id: row
        for row in db.query(CampaignSocialAccount)
        .filter_by(campaign_id=campaign.id)
        .all()
    }
    brief = campaign.brief or {}
    media_url = brief.get("media_url") if isinstance(brief.get("media_url"), str) else None
    summary: dict[str, Any] = {
        "published": 0,
        "failed": 0,
        "skipped": 0,
        "results": [],
    }

    for connection in connections:
        row = existing_rows.get(connection.id)
        if row is None:
            row = CampaignSocialAccount(
                campaign_id=campaign.id,
                connection_id=connection.id,
                status="pending",
            )
            db.add(row)
            db.flush()
            existing_rows[connection.id] = row

        if not force and row.status == "published" and row.external_post_id:
            summary["skipped"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "published",
                    "skipped": True,
                }
            )
            continue

        if not connection.is_active or connection.needs_reconnect:
            row.status = "failed"
            row.last_error = (
                connection.last_error
                or "This account is paused or disconnected. Reconnect it to send this campaign."
            )[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )
            continue

        channel = PROVIDER_CHANNELS.get(connection.provider, connection.provider)
        link_url = tracked_link_url(campaign, channel)
        text = render_post(campaign, channel, link_url)
        row.content = text
        try:
            token = ensure_fresh_token(db, connection)
            outcome = social_providers.publish_post(
                connection,
                token,
                text=text,
                link=link_url,
                media_url=media_url or None,
            )
            row.status = "published"
            row.external_post_id = str(outcome.get("external_id") or "")[:300] or None
            row.post_url = (
                str(outcome["url"])[:1000]
                if isinstance(outcome.get("url"), str) and outcome["url"]
                else None
            )
            row.published_at = _now()
            row.last_error = None
            row.metrics = {}
            db.add(CampaignPublication(
                campaign_id=campaign.id,
                connection_id=connection.id,
                status="published",
                external_post_id=row.external_post_id,
                post_url=row.post_url,
                content=text,
                published_at=row.published_at,
                metrics={},
            ))
            summary["published"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "published",
                    "post_url": row.post_url,
                }
            )
        except ProviderAuthError as exc:
            connection.needs_reconnect = True
            connection.last_error = str(exc)[:500]
            row.status = "failed"
            row.last_error = str(exc)[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )
        except ProviderError as exc:
            row.status = "failed"
            row.last_error = str(exc)[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )

    db.commit()
    return summary


def sync_campaign_post_metrics(
    db: Session, organization_id: int | None = None, publication_id: int | None = None
) -> dict[str, int]:
    """Refresh metrics for every retained campaign publication."""
    query = (
        db.query(CampaignPublication)
        .join(
            SocialConnection,
            SocialConnection.id == CampaignPublication.connection_id,
        )
        .filter(
            CampaignPublication.status == "published",
            CampaignPublication.external_post_id.isnot(None),
        )
    )
    if organization_id is not None:
        query = query.filter(SocialConnection.organization_id == organization_id)
    if publication_id is not None:
        query = query.filter(CampaignPublication.id == publication_id)
    # Process a bounded batch each scheduler cycle to respect provider rate limits.
    rows = (
        query.order_by(
            CampaignPublication.last_synced_at.asc().nullsfirst(),
            CampaignPublication.published_at.desc(),
            CampaignPublication.id.desc(),
        )
        .limit(100)
        .all()
    )
    updated = failed = 0
    for row in rows:
        connection = db.get(SocialConnection, row.connection_id)
        if connection is None or not row.external_post_id:
            row.last_error = "The connected account for this post is no longer available."
            failed += 1
            continue
        if not connection.is_active or connection.needs_reconnect:
            row.last_error = (
                connection.last_error
                or "Reconnect this social account to refresh post statistics."
            )[:500]
            failed += 1
            continue
        try:
            token = ensure_fresh_token(db, connection)
            row.metrics = social_providers.fetch_post_metrics(
                connection, token, row.external_post_id
            )
            row.last_synced_at = _now()
            row.last_error = None
            latest = (
                db.query(CampaignSocialAccount)
                .filter_by(campaign_id=row.campaign_id, connection_id=row.connection_id)
                .first()
            )
            if latest and latest.external_post_id == row.external_post_id:
                latest.metrics = row.metrics
                latest.last_synced_at = row.last_synced_at
                latest.last_error = None
            updated += 1
        except ProviderAuthError as exc:
            connection.needs_reconnect = True
            connection.last_error = str(exc)[:500]
            row.last_error = str(exc)[:500]
            failed += 1
        except ProviderError as exc:
            row.last_error = str(exc)[:500]
            failed += 1
    db.commit()
    return {"posts": len(rows), "updated": updated, "failed": failed}


def publish_due_campaigns() -> dict[str, int]:
    """Publish scheduled campaigns whose start date has arrived."""
    from app.db.database import SessionLocal

    totals = {"published": 0, "failed": 0}
    with SessionLocal() as db:
        campaigns = db.query(Campaign).order_by(Campaign.id).all()
        for campaign in campaigns:
            if campaign_status(campaign.brief or {}) != "live":
                continue
            pending_ids = [
                row.connection_id
                for row in db.query(CampaignSocialAccount)
                .filter_by(campaign_id=campaign.id, status="pending")
                .all()
            ]
            if not pending_ids:
                continue
            connections = (
                db.query(SocialConnection)
                .filter(SocialConnection.id.in_(pending_ids))
                .order_by(SocialConnection.id)
                .all()
            )
            if not connections:
                continue
            try:
                summary = publish_campaign(db, campaign, connections)
                totals["published"] += summary["published"]
                totals["failed"] += summary["failed"]
            except Exception:  # pragma: no cover - keep scheduler alive
                db.rollback()
                logger.exception(
                    "Scheduled campaign publish failed for campaign %s", campaign.id
                )
    return totals


def sync_all_campaign_posts() -> dict[str, int]:
    from app.db.database import SessionLocal

    with SessionLocal() as db:
        return sync_campaign_post_metrics(db)
