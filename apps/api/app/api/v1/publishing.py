import logging
import re
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write
from app.core.config import settings
from app.core.dependencies import get_current_membership
from app.db.database import SessionLocal, get_db
from app.models.membership import OrganizationMember
from app.models.publishing import MediaAsset, SocialPost
from app.models.reputation import SocialConnection
from app.services import media as media_service
from app.services import posting
from app.services.campaign_publishing import PROVIDER_CHANNELS

log = logging.getLogger("voquora.publishing")
router = APIRouter(prefix="/publishing", tags=["Publishing"])
public = APIRouter(prefix="/public/media", tags=["Publishing"])


def post_data(post: SocialPost, media: MediaAsset | None) -> dict:
    return {
        "id": post.id, "group_id": post.group_id, "provider": post.provider, "account_name": post.account_name, "caption": post.caption,
        "link": post.link, "status": post.status, "scheduled_at": post.scheduled_at, "published_at": post.published_at, "url": post.url,
        "error": post.error, "metrics": post.metrics, "engagement": posting.engagement(post.metrics) if post.metrics else None,
        "image": media_service.public_url(media.token) if media else None, "created_at": post.created_at,
    }


def with_media(db: Session, posts: list[SocialPost]) -> list[dict]:
    ids = {p.media_id for p in posts if p.media_id}
    assets = {a.id: a for a in db.query(MediaAsset).filter(MediaAsset.id.in_(ids))} if ids else {}
    return [post_data(p, assets.get(p.media_id)) for p in posts]


@router.get("/readiness")
def readiness(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    host = (urlsplit(settings.API_PUBLIC_URL or "http://localhost").hostname or "").lower()
    local = host in {"localhost", "127.0.0.1", "0.0.0.0", ""} or host.endswith(".local")
    accounts = []
    for c in db.query(SocialConnection).filter(SocialConnection.organization_id == membership.organization_id, SocialConnection.provider.in_(posting.PROVIDERS)).order_by(SocialConnection.id):
        if c.needs_reconnect:
            status, reason = "reconnect", "Reconnect this account to keep publishing."
        elif not c.is_active:
            status, reason = "paused", "Resume this account before publishing."
        else:
            status, reason = "ready", None
        accounts.append({"id": c.id, "provider": c.provider, "name": c.name, "handle": c.handle, "status": status, "ready": status == "ready", "reason": reason})
    return {
        "accounts": accounts,
        "images_reachable": not local,
        "api_public_url": settings.API_PUBLIC_URL,
        "publishing": {
            "direct_post": list(posting.PROVIDERS),
            "campaign_post": list(PROVIDER_CHANNELS),
        },
    }


class Upload(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    filename: str = Field(default="image", max_length=160)
    data_url: str = Field(max_length=15_000_000)


@router.post("/media", status_code=201)
def upload(body: Upload, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    try:
        return media_service.asset_data(media_service.store_image(db, membership.organization_id, body.filename, body.data_url))
    except media_service.MediaError as exc:
        raise HTTPException(422, str(exc))


@router.get("/media")
def list_media(before: int | None = None, q: str = "", limit: int = Query(default=24, ge=1, le=60), membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    query = db.query(MediaAsset).filter(MediaAsset.organization_id == membership.organization_id, MediaAsset.removed_at.is_(None))
    if q.strip():
        query = query.filter(MediaAsset.filename.icontains(q.strip(), autoescape=True))
    if before:
        query = query.filter(MediaAsset.id < before)
    return [media_service.asset_data(a) for a in query.order_by(MediaAsset.id.desc()).limit(limit)]


@router.delete("/media/{media_id}", status_code=204)
def delete_media(media_id: int, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    asset = db.query(MediaAsset).filter_by(id=media_id, organization_id=membership.organization_id, removed_at=None).first()
    if asset is None:
        raise HTTPException(404, "Image not found.")
    media_service.remove_asset(db, asset)


class NewPost(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    connection_ids: list[int] = Field(min_length=1, max_length=10)
    caption: str = Field(default="", max_length=60000)
    link: str | None = Field(default=None, max_length=500, pattern=r"^https?://\S+$")
    media_id: int | None = None
    scheduled_at: datetime | None = None


def run_publish(post_id: int) -> None:
    with SessionLocal() as db:
        posting.publish_queued(db, post_id)


@router.post("/posts", status_code=201)
def create_post(body: NewPost, background: BackgroundTasks, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    try:
        posts = posting.create_posts(db, membership.organization_id, membership.user_id, body.connection_ids, body.caption, body.link, body.media_id, body.scheduled_at)
    except ValueError as exc:
        raise HTTPException(422, str(exc))
    for post in posts:
        if post.status == "publishing":
            background.add_task(run_publish, post.id)
    return with_media(db, posts)


VIEWS = {"queue": ("scheduled", "publishing", "failed"), "history": ("published", "cancelled")}


@router.get("/posts")
def list_posts(
    status: Literal["scheduled", "publishing", "published", "failed", "cancelled"] | None = None,
    view: Literal["queue", "history"] | None = None,
    connection_id: int | None = None,
    q: str = "",
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=25, ge=1, le=100),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = db.query(SocialPost).filter_by(organization_id=membership.organization_id)
    if status:
        query = query.filter(SocialPost.status == status)
    if view:
        query = query.filter(SocialPost.status.in_(VIEWS[view]))
    if connection_id:
        query = query.filter(SocialPost.connection_id == connection_id)
    if q.strip():
        query = query.filter(SocialPost.caption.icontains(q.strip(), autoescape=True))
    if view == "queue":  # soonest first
        order = (func.coalesce(SocialPost.scheduled_at, SocialPost.created_at), SocialPost.id)
    else:
        order = (SocialPost.created_at.desc(), SocialPost.id.desc())
    return with_media(db, query.order_by(*order).offset(offset).limit(limit).all())


@router.get("/posts/counts")
def post_counts(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    rows = dict(db.query(SocialPost.status, func.count(SocialPost.id)).filter(SocialPost.organization_id == membership.organization_id).group_by(SocialPost.status).all())
    return {"queue": sum(rows.get(s, 0) for s in VIEWS["queue"]), "publishing": rows.get("publishing", 0)}


def find_post(post_id: int, organization_id: int, db: Session) -> SocialPost:
    post = db.query(SocialPost).filter_by(id=post_id, organization_id=organization_id).first()
    if post is None:
        raise HTTPException(404, "Post not found.")
    return post


@router.post("/posts/{post_id}/retry")
def retry(post_id: int, background: BackgroundTasks, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    post = find_post(post_id, membership.organization_id, db)
    if not posting.transition(db, post.id, "failed", status="publishing", error="", queued_at=posting.now(), started_at=None):
        raise HTTPException(409, "Only failed posts can be retried.")
    db.refresh(post)
    background.add_task(run_publish, post.id)
    return with_media(db, [post])[0]


@router.post("/posts/{post_id}/cancel")
def cancel(post_id: int, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    post = find_post(post_id, membership.organization_id, db)
    if not posting.transition(db, post.id, "scheduled", status="cancelled"):
        raise HTTPException(409, "Only scheduled posts can be cancelled.")
    db.refresh(post)
    return with_media(db, [post])[0]


@router.get("/performance")
def performance(offset: int = Query(default=0, ge=-900, le=900), membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    return posting.performance(db, membership.organization_id, offset)


@public.get("/{filename}")
def serve_media(filename: str):
    # The strict pattern also blocks path traversal.
    if not media_service.FILENAME.match(filename):
        raise HTTPException(404, "Not found.")
    path = media_service.media_dir() / filename
    if not path.is_file():
        raise HTTPException(404, "Not found.")
    return FileResponse(path, media_type="image/jpeg", headers={"Cache-Control": "public, max-age=31536000, immutable"})
