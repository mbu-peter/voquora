import logging
from datetime import datetime
from typing import Literal
from urllib.parse import urlencode

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc
from app.core.config import settings
from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.integrations import oauth, social_providers
from app.services import meta as meta_service
from app.models.campaign import Campaign
from app.models.membership import OrganizationMember
from app.models.reputation import ReputationMention, SocialConnection
from app.services.social_connections import (
    automation_info,
    connection_data,
    consume_oauth_state,
    create_oauth_state,
    disconnect_connection,
    find_connection,
    sync_all_connections,
    sync_connection,
    upsert_connection,
)

router = APIRouter(prefix="/reputation", tags=["Reputation"])
logger = logging.getLogger(__name__)
can_write = require_roles("owner", "admin", "manager")

Sentiment = Literal["positive", "neutral", "negative"]
MentionStatus = Literal["new", "reviewed", "actioned", "archived"]
OAuthKey = Literal["meta", "x", "linkedin", "google"]


class ConnectionUpdate(BaseModel):
    campaign_id: int | None = Field(default=None, ge=1)
    is_active: bool | None = None


class MentionStatusUpdate(BaseModel):
    status: MentionStatus


def utc_or_none(value: datetime | None) -> datetime | None:
    return as_utc(value) if value is not None else None


def verify_campaign(campaign_id: int | None, organization_id: int, db: Session) -> int | None:
    if campaign_id is None:
        return None
    if db.query(Campaign.id).filter_by(id=campaign_id, organization_id=organization_id).first() is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    return campaign_id


def mention_data(item: ReputationMention) -> dict:
    return {
        "id": item.id,
        "source_id": item.source_id,
        "connection_id": item.connection_id,
        "provider": item.provider,
        "campaign_id": item.campaign_id,
        "external_id": item.external_id,
        "kind": item.kind,
        "author_name": item.author_name,
        "author_handle": item.author_handle,
        "content": item.content,
        "url": item.url,
        "rating": item.rating,
        "sentiment": item.sentiment,
        "sentiment_score": item.sentiment_score,
        "topics": item.topics or [],
        "status": item.status,
        "provider_data": item.provider_data,
        "published_at": as_utc(item.published_at),
        "ingested_at": as_utc(item.ingested_at),
    }


def find_mention(mention_id: int, organization_id: int, db: Session) -> ReputationMention:
    item = db.query(ReputationMention).filter_by(
        id=mention_id, organization_id=organization_id
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Mention not found.")
    return item


def require_connection(
    connection_id: int, organization_id: int, db: Session
) -> SocialConnection:
    item = find_connection(db, connection_id, organization_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Connected account not found.")
    return item


def frontend_redirect(**params: str) -> RedirectResponse:
    base = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
    query = urlencode({key: value for key, value in params.items() if value is not None})
    return RedirectResponse(f"{base}/reputation?{query}", status_code=302)


@router.get("/summary")
def reputation_summary(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    org = membership.organization_id
    mentions = db.query(ReputationMention).filter(ReputationMention.organization_id == org)
    sentiment_rows = (
        db.query(ReputationMention.sentiment, func.count(ReputationMention.id))
        .filter(ReputationMention.organization_id == org)
        .group_by(ReputationMention.sentiment)
        .all()
    )
    sentiment = {name: count for name, count in sentiment_rows}
    provider_rows = (
        db.query(ReputationMention.provider, func.count(ReputationMention.id))
        .filter(ReputationMention.organization_id == org)
        .group_by(ReputationMention.provider)
        .all()
    )
    connection_query = db.query(SocialConnection).filter_by(organization_id=org)
    connection_count = connection_query.count()
    active_connections = connection_query.filter(
        SocialConnection.is_active.is_(True),
        SocialConnection.needs_reconnect.is_(False),
    ).count()
    needs_reconnect = connection_query.filter(
        SocialConnection.needs_reconnect.is_(True)
    ).count()
    last_synced = db.query(func.max(SocialConnection.last_synced_at)).filter_by(
        organization_id=org
    ).scalar()
    return {
        "total": mentions.count(),
        "new": mentions.filter(ReputationMention.status == "new").count(),
        "negative": sentiment.get("negative", 0),
        "negative_new": mentions.filter(
            ReputationMention.sentiment == "negative",
            ReputationMention.status == "new",
        ).count(),
        "positive": sentiment.get("positive", 0),
        "neutral": sentiment.get("neutral", 0),
        "sources": connection_count,
        "connections": connection_count,
        "active_connections": active_connections,
        "needs_reconnect": needs_reconnect,
        "by_provider": [{"provider": provider, "count": count} for provider, count in provider_rows],
        "last_synced_at": utc_or_none(last_synced),
    }


@router.get("/providers")
def list_oauth_providers(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    return {
        "providers": oauth.provider_info(),
        "automation": automation_info(db, membership.organization_id),
    }


@router.get("/connections")
def list_connections(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(SocialConnection)
        .filter_by(organization_id=membership.organization_id)
        .order_by(SocialConnection.id.desc())
        .all()
    )
    return {
        "items": [connection_data(row) for row in rows],
        "automation": automation_info(db, membership.organization_id),
    }


@router.patch("/connections/{connection_id}")
def update_connection(
    connection_id: int,
    data: ConnectionUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = require_connection(connection_id, membership.organization_id, db)
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No connection changes were provided.")
    if "campaign_id" in changes:
        changes["campaign_id"] = verify_campaign(
            changes["campaign_id"], membership.organization_id, db
        )
    if "is_active" in changes:
        if changes["is_active"] is None:
            raise HTTPException(status_code=422, detail="is_active cannot be empty.")
        if changes["is_active"] and item.needs_reconnect:
            raise HTTPException(
                status_code=409,
                detail="Reconnect this account before resuming monitoring.",
            )
        if changes["is_active"]:
            item.last_error = None
    for key, value in changes.items():
        setattr(item, key, value)
    db.commit()
    db.refresh(item)
    if "campaign_id" in changes:
        # Keep previously ingested mentions aligned with the connection's campaign.
        db.query(ReputationMention).filter(
            ReputationMention.connection_id == item.id
        ).update({"campaign_id": item.campaign_id}, synchronize_session=False)
        db.commit()
    return connection_data(item)


@router.post("/connections/sync")
def sync_connections(
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    return sync_all_connections(db, membership.organization_id)


@router.post("/connections/{connection_id}/sync")
def sync_one_connection(
    connection_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = require_connection(connection_id, membership.organization_id, db)
    if item.needs_reconnect:
        raise HTTPException(
            status_code=409,
            detail=item.last_error or "Reconnect this account before syncing.",
        )
    try:
        return sync_connection(db, item)
    except social_providers.ProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.delete("/connections/{connection_id}")
def remove_connection(
    connection_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = require_connection(connection_id, membership.organization_id, db)
    disconnect_connection(db, item)
    return {"disconnected": True}


@router.get("/oauth/{provider}/start")
def start_oauth(
    provider: OAuthKey,
    campaign_id: int | None = Query(default=None, ge=1),
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    verify_campaign(campaign_id, membership.organization_id, db)
    try:
        state, challenge = create_oauth_state(
            db,
            organization_id=membership.organization_id,
            user_id=membership.user_id,
            provider=provider,
            campaign_id=campaign_id,
        )
        url = oauth.build_authorization_url(provider, state, challenge)
    except oauth.OAuthError:
        label = oauth.OAUTH_PROVIDERS[provider].label
        return frontend_redirect(
            connect_error=f"{label} can't be connected right now. Please try again later."
        )
    return RedirectResponse(url, status_code=302)


@router.get("/oauth/{provider}/callback")
def oauth_callback(
    provider: OAuthKey,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    db: Session = Depends(get_db),
):
    if error:
        message = (
            "Connection cancelled. You can try again whenever you're ready."
            if error == "access_denied"
            else "The provider couldn't complete the connection. Check its permissions and try again."
        )
        if error != "access_denied":
            logger.warning("Social OAuth provider returned an authorization error: %s", error[:120])
        return frontend_redirect(connect_error=message)
    if not code or not state:
        return frontend_redirect(connect_error="The provider did not return an authorization code.")
    state_data = consume_oauth_state(db, state)
    if state_data is None:
        return frontend_redirect(
            connect_error="That connection request expired or was already used. Try connecting again."
        )
    if state_data["provider"] != provider:
        return frontend_redirect(connect_error="The connection request did not match this provider.")
    try:
        token_payload = oauth.exchange_code(provider, code, state_data["code_verifier"])
    except oauth.OAuthError as exc:
        logger.warning("Social OAuth token exchange failed for %s: %s", provider, str(exc)[:300])
        return frontend_redirect(
            connect_error="We couldn't finish connecting this account. Check its permissions and try again."
        )
    try:
        drafts = social_providers.discover_connections(provider, token_payload)
    except social_providers.ProviderError as exc:
        logger.warning("Social account discovery failed for %s: %s", provider, str(exc)[:300])
        return frontend_redirect(
            connect_error="We couldn't load accounts from this provider. Please try again or contact support."
        )
    except Exception:
        logger.exception("Unexpected social account discovery failure for %s", provider)
        return frontend_redirect(
            connect_error="We couldn't load accounts from this provider. Please try again shortly."
        )

    connections: list[SocialConnection] = []
    for draft in drafts:
        connections.append(
            upsert_connection(
                db,
                organization_id=state_data["organization_id"],
                draft=draft,
                created_by_user_id=state_data["user_id"],
                campaign_id=state_data["campaign_id"],
            )
        )
    db.commit()
    for connection in connections:
        db.refresh(connection)
        if connection.provider == "facebook":
            meta_service.subscribe_connection(db, connection)

    added = 0
    for connection in connections:
        try:
            outcome = sync_connection(db, connection)
            added += outcome.get("added", 0)
        except social_providers.ProviderError:
            # Connection is still saved; its error state is visible on /reputation.
            continue
    return frontend_redirect(
        connected=str(len(connections)),
        added=str(added),
        provider=provider,
    )


@router.get("/mentions")
def list_mentions(
    sentiment: Sentiment | None = Query(default=None),
    status_filter: MentionStatus | None = Query(default=None, alias="status"),
    provider: str | None = Query(default=None, max_length=30),
    campaign_id: int | None = Query(default=None, ge=1),
    q: str = Query(default="", max_length=100),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = db.query(ReputationMention).filter(
        ReputationMention.organization_id == membership.organization_id
    )
    if sentiment:
        query = query.filter(ReputationMention.sentiment == sentiment)
    if status_filter:
        query = query.filter(ReputationMention.status == status_filter)
    if provider:
        query = query.filter(ReputationMention.provider == provider)
    if campaign_id:
        query = query.filter(ReputationMention.campaign_id == campaign_id)
    if q.strip():
        needle = q.strip().lower()
        query = query.filter(or_(
            func.lower(ReputationMention.content).contains(needle, autoescape=True),
            func.lower(func.coalesce(ReputationMention.author_name, "")).contains(needle, autoescape=True),
            func.lower(func.coalesce(ReputationMention.author_handle, "")).contains(needle, autoescape=True),
        ))
    total = query.count()
    rows = (
        query.order_by(ReputationMention.published_at.desc(), ReputationMention.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return {"total": total, "items": [mention_data(row) for row in rows]}


@router.patch("/mentions/{mention_id}")
def update_mention_status(
    mention_id: int,
    data: MentionStatusUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = find_mention(mention_id, membership.organization_id, db)
    item.status = data.status
    db.commit()
    db.refresh(item)
    return mention_data(item)
