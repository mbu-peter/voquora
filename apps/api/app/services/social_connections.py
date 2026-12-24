"""OAuth state, token lifecycle, mention ingestion and automatic sync."""

import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.services import meta as meta_service
from app.integrations import oauth, social_providers
from app.integrations.social_providers import (
    ConnectionDraft,
    ProviderAuthError,
    ProviderError,
)
from app.models.reputation import OAuthState, ReputationMention, SocialConnection
from app.services.notifications import notify
from app.services.reputation import analyze_sentiment, extract_topics
from app.services.token_crypto import TokenCryptoError, decrypt_token, encrypt_token

logger = logging.getLogger(__name__)


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _expiry_from_payload(payload: dict[str, Any]) -> datetime | None:
    expires_in = payload.get("expires_in")
    try:
        seconds = int(expires_in) if expires_in is not None else None
    except (TypeError, ValueError):
        seconds = None
    if not seconds or seconds <= 0:
        return None
    return _now() + timedelta(seconds=seconds)


# ---------------------------------------------------------------------------
# OAuth state
# ---------------------------------------------------------------------------


def _state_hash(state: str) -> str:
    return hashlib.sha256(state.encode()).hexdigest()


def create_oauth_state(
    db: Session,
    *,
    organization_id: int,
    user_id: int,
    provider: str,
    campaign_id: int | None = None,
) -> tuple[str, str | None]:
    """Create a one-time state token; returns (state, pkce_challenge_or_none)."""
    state = secrets.token_urlsafe(32)
    verifier = challenge = None
    provider_config = oauth.OAUTH_PROVIDERS.get(provider)
    if provider_config is None:
        raise oauth.OAuthError("That social network is not supported.")
    # Validate provider credentials before persisting a state row.
    oauth.build_authorization_url(provider, "state-probe", "challenge-probe")
    if provider_config.uses_pkce:
        verifier, challenge = oauth.create_pkce_pair()
    cutoff = _now()
    expired = db.query(OAuthState).filter(OAuthState.expires_at < cutoff).all()
    for row in expired:
        db.delete(row)
    db.add(
        OAuthState(
            state_hash=_state_hash(state),
            organization_id=organization_id,
            user_id=user_id,
            provider=provider,
            code_verifier=verifier,
            campaign_id=campaign_id,
            expires_at=cutoff + timedelta(minutes=10),
        )
    )
    db.commit()
    return state, challenge


def consume_oauth_state(db: Session, state: str) -> dict[str, Any] | None:
    """Atomically consume a valid, unexpired state. Returns None if invalid."""
    if not state or len(state) > 200:
        return None
    row = db.query(OAuthState).filter(OAuthState.state_hash == _state_hash(state)).first()
    if row is None:
        return None
    data = {
        "organization_id": row.organization_id,
        "user_id": row.user_id,
        "provider": row.provider,
        "code_verifier": row.code_verifier,
        "campaign_id": row.campaign_id,
        "expired": _utc(row.expires_at) <= _now(),
    }
    db.delete(row)
    db.commit()
    if data["expired"]:
        return None
    return data


# ---------------------------------------------------------------------------
# Serialization and connections
# ---------------------------------------------------------------------------


def connection_data(item: SocialConnection) -> dict[str, Any]:
    if item.needs_reconnect:
        status = "reconnect"
    elif not item.is_active:
        status = "paused"
    elif item.last_error:
        status = "error"
    else:
        status = "active"
    return {
        "id": item.id,
        "provider": item.provider,
        "name": item.name,
        "handle": item.handle,
        "external_account_id": item.external_account_id,
        "campaign_id": item.campaign_id,
        "is_active": item.is_active,
        "needs_reconnect": item.needs_reconnect,
        "status": status,
        "last_synced_at": item.last_synced_at,
        "last_error": item.last_error,
        "scopes": item.scopes,
        "provider_metadata": item.provider_metadata or {},
        "created_at": item.created_at,
    }


def upsert_connection(
    db: Session,
    *,
    organization_id: int,
    draft: ConnectionDraft,
    created_by_user_id: int | None,
    campaign_id: int | None = None,
) -> SocialConnection:
    item = (
        db.query(SocialConnection)
        .filter_by(
            organization_id=organization_id,
            provider=draft.provider,
            external_account_id=draft.external_account_id,
        )
        .first()
    )
    if item is None:
        item = SocialConnection(
            organization_id=organization_id,
            provider=draft.provider,
            external_account_id=draft.external_account_id,
            created_by_user_id=created_by_user_id,
            campaign_id=campaign_id,
        )
        db.add(item)
    elif campaign_id is not None:
        item.campaign_id = campaign_id
    item.name = draft.name[:160]
    item.handle = draft.handle[:160] if draft.handle else None
    item.access_token = encrypt_token(draft.access_token) if draft.access_token else None
    if draft.refresh_token:
        item.refresh_token = encrypt_token(draft.refresh_token)
    item.token_expires_at = draft.token_expires_at
    item.scopes = draft.scopes[:1000] if draft.scopes else None
    item.provider_metadata = draft.metadata or {}
    item.is_active = True
    item.needs_reconnect = False
    item.last_error = None
    db.flush()
    return item


def _access_token(connection: SocialConnection) -> str:
    try:
        token = decrypt_token(connection.access_token)
    except TokenCryptoError as exc:
        raise ProviderAuthError(str(exc)) from exc
    if not token:
        raise ProviderAuthError(
            f"{social_providers.PROVIDER_NAMES.get(connection.provider, connection.provider)} "
            "is missing an access token. Reconnect this account."
        )
    return token


def ensure_fresh_token(db: Session, connection: SocialConnection) -> str:
    token = _access_token(connection)
    expires_at = connection.token_expires_at
    if expires_at is not None:
        expires_at = _utc(expires_at)
        if expires_at <= _now() + timedelta(seconds=60):
            try:
                refresh = decrypt_token(connection.refresh_token)
            except TokenCryptoError as exc:
                raise ProviderAuthError(str(exc)) from exc
            if not refresh:
                raise ProviderAuthError(
                    f"{social_providers.PROVIDER_NAMES.get(connection.provider, connection.provider)} "
                    "authorization expired. Reconnect this account."
                )
            try:
                payload = oauth.refresh_access_token(connection.provider, refresh)
            except oauth.OAuthError as exc:
                raise ProviderAuthError(str(exc)) from exc
            token = payload["access_token"]
            connection.access_token = encrypt_token(token)
            if payload.get("refresh_token"):
                connection.refresh_token = encrypt_token(payload["refresh_token"])
            connection.token_expires_at = _expiry_from_payload(payload)
            if payload.get("scope"):
                connection.scopes = str(payload["scope"])[:1000]
            db.flush()
    return token


def find_connection(
    db: Session, connection_id: int, organization_id: int
) -> SocialConnection | None:
    return (
        db.query(SocialConnection)
        .filter_by(id=connection_id, organization_id=organization_id)
        .first()
    )


def disconnect_connection(db: Session, connection: SocialConnection) -> None:
    try:
        token = decrypt_token(connection.access_token)
    except TokenCryptoError:
        token = None
    oauth.revoke_token(connection.provider, token)
    db.query(ReputationMention).filter(
        ReputationMention.connection_id == connection.id
    ).update({"connection_id": None}, synchronize_session=False)
    db.delete(connection)
    db.commit()


# ---------------------------------------------------------------------------
# Ingestion and sync
# ---------------------------------------------------------------------------


def ingest_mentions(
    db: Session,
    *,
    organization_id: int,
    connection: SocialConnection,
    rows: list[dict[str, Any]],
) -> dict[str, int]:
    """Upsert normalized provider mentions, preserving workflow status."""
    ids = [str(row.get("external_id") or "")[:300] for row in rows if row.get("external_id")]
    existing = {
        row.external_id: row
        for row in db.query(ReputationMention).filter(
            ReputationMention.organization_id == organization_id,
            ReputationMention.provider == connection.provider,
            ReputationMention.external_id.in_(ids),
        ).all()
    } if ids else {}
    now = _now()
    added = updated = negative_new = 0
    first_negative: str | None = None
    for row in rows:
        external_id = str(row.get("external_id") or "")[:300]
        content = str(row.get("content") or "").strip()[:5000]
        if not external_id or len(content) < 2:
            continue
        rating = row.get("rating")
        try:
            rating = max(1, min(5, int(rating))) if rating is not None else None
        except (TypeError, ValueError):
            rating = None
        sentiment, score = analyze_sentiment(content)
        if rating is not None and sentiment == "neutral":
            if rating >= 4:
                sentiment, score = "positive", 1.0
            elif rating <= 2:
                sentiment, score = "negative", -1.0
        published_at = row.get("published_at") or now
        if isinstance(published_at, str):
            try:
                published_at = datetime.fromisoformat(published_at.replace("Z", "+00:00"))
            except ValueError:
                published_at = now
        if not isinstance(published_at, datetime):
            published_at = now
        if published_at.tzinfo is None:
            published_at = published_at.replace(tzinfo=timezone.utc)
        kind = str(row.get("kind") or "mention")
        if kind not in {"mention", "review", "comment"}:
            kind = "mention"
        values = {
            "connection_id": connection.id,
            "campaign_id": connection.campaign_id,
            "kind": kind,
            "author_name": (str(row.get("author_name"))[:150] if row.get("author_name") else None),
            "author_handle": (str(row.get("author_handle"))[:150] if row.get("author_handle") else None),
            "content": content,
            "url": (str(row.get("url"))[:1000] if row.get("url") else None),
            "rating": rating,
            "sentiment": sentiment,
            "sentiment_score": score,
            "topics": extract_topics(content),
            "published_at": published_at,
            "provider_data": row.get("provider_data") if isinstance(row.get("provider_data"), dict) else None,
        }
        mention = existing.get(external_id)
        if mention is None:
            mention = ReputationMention(
                organization_id=organization_id,
                provider=connection.provider,
                external_id=external_id,
                status="new",
                **values,
            )
            db.add(mention)
            existing[external_id] = mention
            added += 1
            if sentiment == "negative":
                negative_new += 1
                if first_negative is None:
                    first_negative = content
        else:
            for key, value in values.items():
                setattr(mention, key, value)
            updated += 1
    if negative_new:
        provider_label = social_providers.PROVIDER_NAMES.get(connection.provider, connection.provider)
        notify(
            db,
            organization_id,
            "reputation.negative",
            f"{negative_new} new negative mention{'s' if negative_new != 1 else ''} on {provider_label}",
            first_negative,
            "/reputation?sentiment=negative",
        )
    db.flush()
    return {"fetched": len(rows), "added": added, "updated": updated}


def sync_connection(db: Session, connection: SocialConnection, *, commit: bool = True) -> dict[str, Any]:
    """Fetch and store mentions for one connection; records errors on the row."""
    if not connection.is_active:
        return {
            "fetched": 0,
            "added": 0,
            "updated": 0,
            "skipped": True,
            "connection": connection_data(connection),
        }
    now = _now()
    try:
        token = ensure_fresh_token(db, connection)
        rows = social_providers.fetch_mentions(connection, token)
        stats = ingest_mentions(
            db,
            organization_id=connection.organization_id,
            connection=connection,
            rows=rows,
        )
        connection.last_synced_at = now
        connection.last_error = None
        connection.needs_reconnect = False
        meta_service.after_sync(db, connection, token)
        if commit:
            db.commit()
            db.refresh(connection)
        return {**stats, "skipped": False, "connection": connection_data(connection)}
    except ProviderAuthError as exc:
        connection.last_error = str(exc)[:500]
        connection.needs_reconnect = True
        if commit:
            db.commit()
            db.refresh(connection)
        raise
    except ProviderError as exc:
        connection.last_error = str(exc)[:500]
        if commit:
            db.commit()
            db.refresh(connection)
        raise
    except Exception as exc:
        db.rollback()
        logger.exception("Unexpected social sync failure for connection %s", connection.id)
        connection = (
            db.query(SocialConnection)
            .filter(SocialConnection.id == connection.id)
            .first()
            or connection
        )
        connection.last_error = "Sync failed unexpectedly. Voquora will retry on the next run."
        if commit:
            db.commit()
        raise ProviderError("Sync failed unexpectedly. Voquora will retry on the next run.") from exc


def sync_all_connections(db: Session, organization_id: int | None = None) -> dict[str, Any]:
    query = db.query(SocialConnection).filter(
        SocialConnection.is_active.is_(True),
        SocialConnection.needs_reconnect.is_(False),
    )
    if organization_id is not None:
        query = query.filter(SocialConnection.organization_id == organization_id)
    rows = query.order_by(SocialConnection.id).all()
    result: dict[str, Any] = {
        "connections": len(rows),
        "synced": 0,
        "failed": 0,
        "fetched": 0,
        "added": 0,
        "updated": 0,
        "errors": [],
    }
    for connection in rows:
        try:
            outcome = sync_connection(db, connection, commit=True)
            result["synced"] += 1
            result["fetched"] += outcome["fetched"]
            result["added"] += outcome["added"]
            result["updated"] += outcome["updated"]
        except ProviderError as exc:
            result["failed"] += 1
            result["errors"].append(
                {"connection_id": connection.id, "name": connection.name, "detail": str(exc)}
            )
    return result


def sync_all_workspaces() -> dict[str, Any]:
    """Run a scheduled sync across every active connection (used by the worker)."""
    from app.db.database import SessionLocal

    with SessionLocal() as db:
        connections = (
            db.query(SocialConnection)
            .filter(
                SocialConnection.is_active.is_(True),
                SocialConnection.needs_reconnect.is_(False),
            )
            .order_by(SocialConnection.id)
            .all()
        )
        totals = {"connections": len(connections), "synced": 0, "failed": 0}
        for connection in connections:
            try:
                sync_connection(db, connection, commit=True)
                totals["synced"] += 1
            except ProviderError:
                totals["failed"] += 1
            except Exception:  # pragma: no cover - defensive scheduler guard
                logger.exception("Scheduled sync crashed for connection %s", connection.id)
                totals["failed"] += 1
        return totals


def automation_info(db: Session, organization_id: int) -> dict[str, Any]:
    last_synced = (
        db.query(SocialConnection.last_synced_at)
        .filter(
            SocialConnection.organization_id == organization_id,
            SocialConnection.last_synced_at.isnot(None),
        )
        .order_by(SocialConnection.last_synced_at.desc())
        .first()
    )
    return {
        "enabled": settings.SOCIAL_SYNC_INTERVAL_MINUTES > 0,
        "interval_minutes": settings.SOCIAL_SYNC_INTERVAL_MINUTES,
        "last_synced_at": last_synced[0] if last_synced else None,
    }
