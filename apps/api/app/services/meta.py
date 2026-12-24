"""Facebook and Instagram: connection health, audience snapshots, replies and webhooks."""

import base64
import hashlib
import hmac
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import requests
from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations import oauth, social_providers as sp
from app.models.meta import ChannelSnapshot
from app.models.reputation import SocialConnection

log = logging.getLogger("voquora.meta")
META_PROVIDERS = ("facebook", "instagram")
HEALTH_EVERY = timedelta(hours=12)
SNAPSHOT_EVERY = timedelta(hours=6)


def now() -> datetime:
    return datetime.now(timezone.utc)


def required_scopes() -> set[str]:
    return set(oauth.META_BASE_SCOPES) | set(oauth.feature_scopes())


def _iso(value: Any) -> str | None:
    try:
        stamp = int(value)
    except (TypeError, ValueError):
        return None
    return datetime.fromtimestamp(stamp, timezone.utc).isoformat() if stamp > 0 else None


def inspect_token(token: str) -> dict[str, Any]:
    """Ask Meta whether a token is valid and which permissions it really has."""
    if not (settings.META_APP_ID and settings.META_APP_SECRET):
        raise sp.ProviderError("Meta is not configured on the server.")
    try:
        response = requests.get(
            f"{sp.GRAPH_API}/debug_token",
            params={"input_token": token, "access_token": f"{settings.META_APP_ID}|{settings.META_APP_SECRET}"},
            timeout=15,
        )
    except requests.RequestException as exc:
        raise sp.ProviderError("Meta could not be reached. Try again.") from exc
    if response.status_code >= 400:
        message, _ = sp._error_message(response, f"Meta returned an error (HTTP {response.status_code}).")
        raise sp.ProviderError(message)
    data = response.json().get("data")
    if not isinstance(data, dict):
        raise sp.ProviderError("Meta returned an unreadable token report.")
    return data


def check_health(db: Session, connection: SocialConnection, token: str) -> dict[str, Any]:
    data = inspect_token(token)
    granted = sorted(str(s) for s in (data.get("scopes") or []))
    valid = bool(data.get("is_valid"))
    # Without a scope list we cannot tell what is missing, so we do not guess.
    missing = sorted(required_scopes() - set(granted)) if granted else []
    access_ends = _iso(data.get("data_access_expires_at"))
    health = {
        "checked_at": now().isoformat(),
        "valid": valid,
        "verified": bool(granted),
        "expires_at": _iso(data.get("expires_at")),
        "data_access_expires_at": access_ends,
        "granted": granted,
        "missing": missing,
    }
    meta = dict(connection.provider_metadata or {})
    meta["health"] = health
    if data.get("user_id"):
        meta["meta_user_id"] = str(data["user_id"])
    connection.provider_metadata = meta
    if not valid:
        connection.needs_reconnect = True
        connection.last_error = "Meta says this connection is no longer valid. Reconnect to continue."
    return health


def snapshot_account(db: Session, connection: SocialConnection, token: str) -> ChannelSnapshot:
    stats = sp.fetch_account_stats(connection, token)
    today = now().date()
    row = db.query(ChannelSnapshot).filter_by(connection_id=connection.id, day=today).first()
    if row is None:
        row = ChannelSnapshot(organization_id=connection.organization_id, connection_id=connection.id, day=today)
        db.add(row)
        db.flush()
    row.followers, row.posts_30d = stats["followers"], stats["posts"]
    row.likes_30d, row.comments_30d, row.shares_30d = stats["likes"], stats["comments"], stats["shares"]
    row.captured_at = now()
    return row


def _stale(value: str | None, every: timedelta) -> bool:
    if not value:
        return True
    try:
        return now() - datetime.fromisoformat(value) >= every
    except ValueError:
        return True


def after_sync(db: Session, connection: SocialConnection, token: str) -> None:
    """Best effort: a statistics problem must never break comment syncing."""
    if connection.provider not in META_PROVIDERS:
        return
    try:
        health = (connection.provider_metadata or {}).get("health") or {}
        if _stale(health.get("checked_at"), HEALTH_EVERY):
            check_health(db, connection, token)
        latest = db.query(ChannelSnapshot).filter_by(connection_id=connection.id).order_by(ChannelSnapshot.captured_at.desc()).first()
        if latest is None or now() - (latest.captured_at if latest.captured_at.tzinfo else latest.captured_at.replace(tzinfo=timezone.utc)) >= SNAPSHOT_EVERY:
            snapshot_account(db, connection, token)
    except sp.ProviderError as exc:
        log.info("Meta statistics skipped for connection %s: %s", connection.id, exc)
    except Exception:
        log.exception("Meta statistics failed for connection %s", connection.id)


def subscribe_page(connection: SocialConnection, token: str) -> bool:
    """Ask Meta to push new comments and ratings for this Page to our webhook."""
    if connection.provider != "facebook":
        return False
    try:
        response = requests.post(
            f"{sp.GRAPH_API}/{connection.external_account_id}/subscribed_apps",
            params={"subscribed_fields": "feed,ratings"},
            headers={"Authorization": f"Bearer {token}"},
            timeout=15,
        )
        return response.status_code < 400
    except requests.RequestException:
        return False


def subscribe_connection(db: Session, connection: SocialConnection) -> bool:
    from app.services.social_connections import ensure_fresh_token  # imported here to avoid a cycle

    try:
        return subscribe_page(connection, ensure_fresh_token(db, connection))
    except Exception:
        return False


def reply_to_comment(connection: SocialConnection, token: str, comment_id: str, message: str) -> str | None:
    path = {"facebook": "comments", "instagram": "replies"}.get(connection.provider)
    if path is None:
        raise sp.ProviderError("Replies are only available for Facebook and Instagram comments.")
    try:
        response = requests.post(
            f"{sp.GRAPH_API}/{comment_id}/{path}",
            data={"message": message},
            headers={"Authorization": f"Bearer {token}"},
            timeout=20,
        )
    except requests.RequestException as exc:
        raise sp.ProviderError("Meta could not be reached. Try again.") from exc
    if response.status_code >= 400:
        text, auth_failure = sp._error_message(response, "Meta did not accept the reply.")
        if "permission" in text.lower() or "(#200)" in text or "(#10)" in text:
            text = "Meta needs the pages_manage_engagement permission to reply. Add META_FEATURES=engage, get it approved in your Meta app, then reconnect."
        raise (sp.ProviderAuthError if auth_failure else sp.ProviderError)(text)
    return str(response.json().get("id") or "") or None


def valid_signature(raw_body: bytes, header: str | None) -> bool:
    if not (header and header.startswith("sha256=") and settings.META_APP_SECRET):
        return False
    expected = hmac.new(settings.META_APP_SECRET.encode(), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(expected, header.removeprefix("sha256="))


def parse_signed_request(value: str) -> dict[str, Any] | None:
    """Verify and decode the signed_request Meta sends to deauthorize and deletion callbacks."""
    if not settings.META_APP_SECRET or "." not in value:
        return None
    signature, payload = value.split(".", 1)
    pad = lambda text: text + "=" * (-len(text) % 4)
    try:
        expected = hmac.new(settings.META_APP_SECRET.encode(), payload.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(base64.urlsafe_b64decode(pad(signature)), expected):
            return None
        data = json.loads(base64.urlsafe_b64decode(pad(payload)))
    except (ValueError, TypeError):
        return None
    return data if isinstance(data, dict) else None
