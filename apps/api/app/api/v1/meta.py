import logging
import secrets
from datetime import date, datetime, timedelta, timezone

from urllib.parse import parse_qs

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write
from app.core.config import settings
from app.core.dependencies import get_current_membership
from app.db.database import SessionLocal, get_db
from app.integrations import social_providers as sp
from app.models.meta import ChannelSnapshot, MetaDeletionRequest
from app.models.membership import OrganizationMember
from app.models.reputation import ReputationMention, SocialConnection
from app.services import meta as meta_service
from app.services.social_connections import disconnect_connection, ensure_fresh_token, sync_connection

log = logging.getLogger("voquora.meta")
router = APIRouter(prefix="/channels", tags=["Channels"])
public = APIRouter(prefix="/meta", tags=["Meta"])


def connection_or_404(connection_id: int, organization_id: int, db: Session) -> SocialConnection:
    item = db.query(SocialConnection).filter_by(id=connection_id, organization_id=organization_id).first()
    if item is None or item.provider not in meta_service.META_PROVIDERS:
        raise HTTPException(404, "Connection not found.")
    return item


def utc(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


@router.get("/stats")
def channel_stats(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    connections = db.query(SocialConnection).filter(SocialConnection.organization_id == membership.organization_id, SocialConnection.provider.in_(meta_service.META_PROVIDERS)).order_by(SocialConnection.id).all()
    since = date.today() - timedelta(days=30)
    out = []
    for item in connections:
        rows = db.query(ChannelSnapshot).filter(ChannelSnapshot.connection_id == item.id, ChannelSnapshot.day >= since).order_by(ChannelSnapshot.day).all()
        latest = rows[-1] if rows else None
        known = [r for r in rows if r.followers is not None]
        change = known[-1].followers - known[0].followers if len(known) > 1 else None
        engagement = (latest.likes_30d + latest.comments_30d + latest.shares_30d) if latest else None
        health = (item.provider_metadata or {}).get("health")
        out.append({
            "id": item.id, "provider": item.provider, "name": item.name, "handle": item.handle,
            "status": "reconnect" if item.needs_reconnect else "paused" if not item.is_active else "error" if item.last_error else "active",
            "last_error": item.last_error, "last_synced_at": item.last_synced_at, "health": health,
            "followers": known[-1].followers if known else None, "followers_change_30d": change,
            "posts_30d": latest.posts_30d if latest else None, "likes_30d": latest.likes_30d if latest else None,
            "comments_30d": latest.comments_30d if latest else None, "shares_30d": latest.shares_30d if latest else None,
            "engagement_30d": engagement,
            "engagement_rate": round(100 * engagement / known[-1].followers, 2) if latest and known and known[-1].followers else None,
            "history": [{"day": r.day.isoformat(), "followers": r.followers, "engagement": r.likes_30d + r.comments_30d + r.shares_30d} for r in rows],
        })
    return {"connections": out, "graph_version": settings.META_GRAPH_VERSION, "webhooks_ready": bool(settings.META_WEBHOOK_VERIFY_TOKEN and settings.META_APP_SECRET)}


@router.post("/{connection_id}/check")
def check_connection(connection_id: int, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    item = connection_or_404(connection_id, membership.organization_id, db)
    try:
        token = ensure_fresh_token(db, item)
        health = meta_service.check_health(db, item, token)
        try:
            meta_service.snapshot_account(db, item, token)
        except sp.ProviderError:
            pass  # the health report is the point of this call; statistics will retry on the next sync
    except sp.ProviderAuthError as exc:
        item.needs_reconnect, item.last_error = True, str(exc)[:500]
        db.commit()
        raise HTTPException(409, str(exc))
    except sp.ProviderError as exc:
        db.rollback()
        raise HTTPException(502, str(exc))
    db.commit()
    return health


class Reply(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    message: str = Field(min_length=1, max_length=2000)


def reply_target(mention_id: int, organization_id: int, db: Session):
    mention = db.query(ReputationMention).filter_by(id=mention_id, organization_id=organization_id).first()
    if mention is None:
        raise HTTPException(404, "Mention not found.")
    connection = db.get(SocialConnection, mention.connection_id) if mention.connection_id else None
    reason = None
    if mention.provider not in meta_service.META_PROVIDERS or mention.kind != "comment":
        reason = "Only Facebook and Instagram comments can be answered from here."
    elif connection is None or not connection.is_active or connection.needs_reconnect:
        reason = "Reconnect this account to reply."
    return mention, connection, reason


@router.get("/mentions/{mention_id}/reply")
def reply_info(mention_id: int, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    mention, _, reason = reply_target(mention_id, membership.organization_id, db)
    return {"can_reply": reason is None, "reason": reason, "replied": (mention.provider_data or {}).get("reply")}


@router.post("/mentions/{mention_id}/reply")
def reply(mention_id: int, body: Reply, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    mention, connection, reason = reply_target(mention_id, membership.organization_id, db)
    if reason:
        raise HTTPException(422, reason)
    try:
        token = ensure_fresh_token(db, connection)
        reply_id = meta_service.reply_to_comment(connection, token, mention.external_id.split(":", 1)[-1], body.message)
    except sp.ProviderAuthError as exc:
        connection.needs_reconnect, connection.last_error = True, str(exc)[:500]
        db.commit()
        raise HTTPException(409, str(exc))
    except sp.ProviderError as exc:
        raise HTTPException(502, str(exc))
    data = dict(mention.provider_data or {})
    data["reply"] = {"id": reply_id, "at": datetime.now(timezone.utc).isoformat()}
    mention.provider_data = data
    db.commit()
    return data["reply"]


def run_background_sync(connection_id: int) -> None:
    with SessionLocal() as db:
        item = db.get(SocialConnection, connection_id)
        if item is None or not item.is_active or item.needs_reconnect:
            return
        if item.last_synced_at and datetime.now(timezone.utc) - utc(item.last_synced_at) < timedelta(seconds=20):
            return
        try:
            sync_connection(db, item)
        except Exception:
            log.info("Webhook-triggered sync failed for connection %s", connection_id)


@public.get("/webhook")
def verify_webhook(mode: str = Query(alias="hub.mode", default=""), token: str = Query(alias="hub.verify_token", default=""), challenge: str = Query(alias="hub.challenge", default="")):
    expected = settings.META_WEBHOOK_VERIFY_TOKEN
    if mode != "subscribe" or not expected or not secrets.compare_digest(token, expected):
        raise HTTPException(403, "Verification failed.")
    return PlainTextResponse(challenge)


@public.post("/webhook")
async def receive_webhook(request: Request, background: BackgroundTasks, db: Session = Depends(get_db)):
    raw = await request.body()
    if not meta_service.valid_signature(raw, request.headers.get("X-Hub-Signature-256")):
        raise HTTPException(403, "Invalid signature.")
    try:
        payload = await request.json()
    except ValueError:
        raise HTTPException(400, "Unreadable payload.")
    ids = {str(e.get("id")) for e in payload.get("entry", []) if isinstance(e, dict) and e.get("id")} if isinstance(payload, dict) else set()
    if ids:
        for item in db.query(SocialConnection).filter(SocialConnection.external_account_id.in_(ids), SocialConnection.provider.in_(meta_service.META_PROVIDERS), SocialConnection.is_active.is_(True)):
            background.add_task(run_background_sync, item.id)
    return PlainTextResponse("EVENT_RECEIVED")


async def signed_user(request: Request) -> str:
    """Meta posts a form body containing a signed_request. Parsed by hand to avoid a form-parsing dependency."""
    fields = parse_qs((await request.body()).decode(errors="ignore"))
    data = meta_service.parse_signed_request((fields.get("signed_request") or [""])[0])
    if data is None or not data.get("user_id"):
        raise HTTPException(400, "Invalid request.")
    return str(data["user_id"])


def meta_connections(db: Session, user_id: str) -> list[SocialConnection]:
    rows = db.query(SocialConnection).filter(SocialConnection.provider.in_(meta_service.META_PROVIDERS)).all()
    return [c for c in rows if (c.provider_metadata or {}).get("meta_user_id") == user_id]


@public.post("/deauthorize")
async def deauthorize(request: Request, db: Session = Depends(get_db)):
    for item in meta_connections(db, await signed_user(request)):
        item.is_active, item.needs_reconnect, item.access_token, item.refresh_token = False, True, None, None
        item.last_error = "Access was removed in Facebook settings. Reconnect to continue."
    db.commit()
    return {"success": True}


@public.post("/data-deletion")
async def data_deletion(request: Request, db: Session = Depends(get_db)):
    user_id = await signed_user(request)
    for item in meta_connections(db, user_id):
        db.query(ChannelSnapshot).filter_by(connection_id=item.id).delete()
        disconnect_connection(db, item)
    code = secrets.token_urlsafe(12)
    db.add(MetaDeletionRequest(code=code, meta_user_id=user_id))
    db.commit()
    base = (settings.API_PUBLIC_URL or "http://localhost:8000").rstrip("/")
    return {"url": f"{base}/api/v1/meta/data-deletion/{code}", "confirmation_code": code}


@public.get("/data-deletion/{code}")
def deletion_status(code: str, db: Session = Depends(get_db)):
    item = db.query(MetaDeletionRequest).filter_by(code=code).first()
    if item is None:
        raise HTTPException(404, "Unknown confirmation code.")
    return {"status": item.status, "message": "Your Facebook and Instagram connection data has been deleted from Voquora.", "requested_at": item.created_at}
