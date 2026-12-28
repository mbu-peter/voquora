"""Create, schedule and publish posts to Facebook Pages and Instagram, then learn from the results."""

import logging
import re
import secrets
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.integrations import social_providers
from app.integrations.social_providers import ProviderAuthError, ProviderError
from app.models.publishing import MediaAsset, SocialPost
from app.models.reputation import SocialConnection
from app.services.media import public_url, ratio_ok
from app.services.social_connections import ensure_fresh_token

log = logging.getLogger("voquora.posting")
PROVIDERS = ("facebook", "instagram")
CAPTION_LIMIT = {"instagram": 2200, "facebook": 60000}
STUCK_AFTER = timedelta(minutes=10)


def now() -> datetime:
    return datetime.now(timezone.utc)


def aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def friendly_error(text: str) -> str:
    lowered = text.lower()
    if "aspect ratio" in lowered:
        return "Instagram rejected the image shape. Use a size between 4:5 (portrait) and 1.91:1 (landscape)."
    if "media type" in lowered or "format" in lowered and "image" in lowered:
        return "Instagram could not read the image. Re-upload it as a JPG or PNG."
    if "not available" in lowered or "not ready" in lowered or "still processing" in lowered:
        return "Instagram was still processing the image. Press Retry in a minute."
    if "permission" in lowered or "(#10)" in text or "(#200)" in text:
        return "Meta says this account has not granted posting permission. Reconnect it and accept every permission."
    if "limit" in lowered and ("rate" in lowered or "reached" in lowered):
        return "Meta is limiting how often this account can post. Try again later."
    return text


def validate(connection: SocialConnection, caption: str, link: str | None, media: MediaAsset | None) -> None:
    name = connection.name
    if connection.provider not in PROVIDERS:
        raise ValueError(f"{name}: only Facebook and Instagram can be posted to.")
    if not connection.is_active or connection.needs_reconnect:
        raise ValueError(f"{name} needs to be reconnected before it can post.")
    if not caption.strip() and media is None:
        raise ValueError("Write a caption or add an image.")
    if len(caption) > CAPTION_LIMIT[connection.provider]:
        raise ValueError(f"{name}: captions can be at most {CAPTION_LIMIT[connection.provider]:,} characters.")
    if connection.provider == "instagram":
        if media is None:
            raise ValueError(f"{name}: Instagram posts need an image.")
        if not ratio_ok(media.width, media.height):
            raise ValueError(f"{name}: Instagram needs an image between 4:5 and 1.91:1. Yours is {media.width} by {media.height}.")
        if len(re.findall(r"#\w+", caption)) > 30:
            raise ValueError(f"{name}: Instagram allows at most 30 hashtags.")


def create_posts(db: Session, organization_id: int, user_id: int | None, connection_ids: list[int], caption: str, link: str | None, media_id: int | None, scheduled_at: datetime | None) -> list[SocialPost]:
    media = None
    if media_id is not None:
        media = db.query(MediaAsset).filter_by(id=media_id, organization_id=organization_id, removed_at=None).first()
        if media is None:
            raise ValueError("That image was not found.")
    connections = db.query(SocialConnection).filter(SocialConnection.organization_id == organization_id, SocialConnection.id.in_(set(connection_ids))).all()
    if len(connections) != len(set(connection_ids)):
        raise ValueError("One of the selected accounts was not found.")
    if scheduled_at is not None and not now() + timedelta(minutes=1) <= aware(scheduled_at) <= now() + timedelta(days=75):
        raise ValueError("Choose a time between one minute and 75 days from now.")
    for connection in connections:
        validate(connection, caption, link, media)

    group = secrets.token_hex(8)
    posts = [
        SocialPost(organization_id=organization_id, group_id=group, connection_id=c.id, provider=c.provider, account_name=c.name, caption=caption.strip(), link=link or None, media_id=media_id, status="scheduled" if scheduled_at else "publishing", scheduled_at=aware(scheduled_at) if scheduled_at else None, created_by=user_id, queued_at=None if scheduled_at else now())
        for c in connections
    ]
    db.add_all(posts)
    db.commit()
    return posts


def transition(db: Session, post_id: int, from_status: str, *conditions: Any, **values: Any) -> bool:
    """Change a post only if it is still in from_status. One UPDATE, so only one caller can win."""
    changed = db.query(SocialPost).filter(SocialPost.id == post_id, SocialPost.status == from_status, *conditions).update(values, synchronize_session=False)
    db.commit()
    return changed == 1


def publish_queued(db: Session, post_id: int) -> None:
    """Publish a post waiting in the queue, unless someone else has already started it."""
    if transition(db, post_id, "publishing", SocialPost.started_at.is_(None), started_at=now()):
        publish_row(db, db.get(SocialPost, post_id))


def publish_row(db: Session, post: SocialPost) -> None:
    """Send one post. The caller must have claimed it first."""
    connection = db.get(SocialConnection, post.connection_id) if post.connection_id else None
    media = db.get(MediaAsset, post.media_id) if post.media_id else None
    try:
        if connection is None:
            raise ProviderError("This account has been disconnected.")
        validate(connection, post.caption, post.link, media)
        token = ensure_fresh_token(db, connection)
        outcome = social_providers.publish_post(connection, token, text=post.caption, link=post.link, media_url=public_url(media.token) if media else None)
        post.status, post.published_at = "published", now()
        post.external_id = str(outcome.get("external_id") or "")[:300] or None
        post.url = str(outcome["url"])[:1000] if outcome.get("url") else None
    except ProviderAuthError as exc:
        if connection is not None:
            connection.needs_reconnect, connection.last_error = True, str(exc)[:500]
        post.status, post.error = "failed", friendly_error(str(exc))[:500]
    except (ProviderError, ValueError) as exc:
        post.status, post.error = "failed", friendly_error(str(exc))[:500]
    db.commit()


def publish_due(db: Session) -> dict[str, int]:
    stats = {"published": 0, "failed": 0, "recovered": 0}
    since = func.coalesce(SocialPost.started_at, SocialPost.queued_at, SocialPost.created_at)
    stats["recovered"] = db.query(SocialPost).filter(SocialPost.status == "publishing", SocialPost.external_id.is_(None), since < now() - STUCK_AFTER).update(
        {"status": "failed", "error": "Publishing was interrupted. Check the account first, then press Retry if the post is not there."},
        synchronize_session=False,
    )
    db.commit()
    due = db.query(SocialPost.id).filter(SocialPost.status == "scheduled", SocialPost.scheduled_at <= now()).order_by(SocialPost.scheduled_at).limit(20).all()
    for (post_id,) in due:
        # Claim one at a time, just before sending, so another run skips it.
        if not transition(db, post_id, "scheduled", status="publishing", error="", queued_at=now(), started_at=now()):
            continue
        post = db.get(SocialPost, post_id)
        publish_row(db, post)
        stats["published" if post.status == "published" else "failed"] += 1
    db.commit()
    return stats


def engagement(metrics: dict[str, Any] | None) -> int:
    return sum(int((metrics or {}).get(key) or 0) for key in ("likes", "comments", "shares"))


def refresh_metrics(db: Session) -> int:
    refreshed = 0
    cutoff = now() - timedelta(days=14)
    for post in db.query(SocialPost).filter(SocialPost.status == "published", SocialPost.published_at >= cutoff, SocialPost.external_id.isnot(None)).limit(50):
        if post.metrics_at and now() - aware(post.metrics_at) < timedelta(hours=6):
            continue
        connection = db.get(SocialConnection, post.connection_id) if post.connection_id else None
        if connection is None or not connection.is_active or connection.needs_reconnect:
            continue
        try:
            post.metrics = social_providers.fetch_post_metrics(connection, ensure_fresh_token(db, connection), post.external_id)
            post.metrics_at = now()
            refreshed += 1
        except ProviderError as exc:
            log.info("Metrics skipped for post %s: %s", post.id, exc)
    db.commit()
    return refreshed


def performance(db: Session, organization_id: int, offset: int = 0) -> dict[str, Any]:
    posts = db.query(SocialPost).filter(SocialPost.organization_id == organization_id, SocialPost.status == "published", SocialPost.metrics.isnot(None)).all()
    scored = [(p, engagement(p.metrics)) for p in posts]
    MIN_POSTS = 6
    out: dict[str, Any] = {"posts": len(scored), "needed": max(0, MIN_POSTS - len(scored)), "top": [], "by_weekday": [], "by_slot": []}
    out["top"] = [{"id": p.id, "provider": p.provider, "account_name": p.account_name, "caption": p.caption[:120], "engagement": e, "url": p.url, "published_at": p.published_at} for p, e in sorted(scored, key=lambda x: -x[1])[:5]]
    if len(scored) < MIN_POSTS:
        return out
    days, slots = defaultdict(list), defaultdict(list)
    for post, value in scored:
        local = aware(post.published_at) - timedelta(minutes=offset)
        days[local.strftime("%A")].append(value)
        slots[["Night (12am-6am)", "Morning (6am-12pm)", "Afternoon (12pm-6pm)", "Evening (6pm-12am)"][local.hour // 6]].append(value)
    pack = lambda groups: sorted(({"label": k, "average": round(sum(v) / len(v), 1), "posts": len(v)} for k, v in groups.items()), key=lambda r: -r["average"])
    out["by_weekday"], out["by_slot"] = pack(days), pack(slots)
    return out
