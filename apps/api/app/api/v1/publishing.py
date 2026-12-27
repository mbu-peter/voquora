import logging
import re
from datetime import datetime
from typing import Literal
from urllib.parse import urlsplit

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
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
        reason = "Reconnect this account to post." if (c.needs_reconnect or not c.is_active) else None
        accounts.append({"id": c.id, "provider": c.provider, "name": c.name, "handle": c.handle, "ready": reason is None, "reason": reason})
    return {"accounts": accounts, "images_reachable": not local, "api_public_url": settings.API_PUBLIC_URL}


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
def list_media(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    rows = db.query(MediaAsset).filter_by(organization_id=membership.organization_id).order_by(MediaAsset.id.desc()).limit(60)
    return [media_service.asset_data(a) for a in rows]


class NewPost(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    connection_ids: list[int] = Field(min_length=1, max_length=10)
    caption: str = Field(default="", max_length=60000)
    link: str | None = Field(default=None, max_length=500, pattern=r"^https?://\S+$")
    media_id: int | None = None
    scheduled_at: datetime | None = None


def run_publish(post_id: int) -> None:
    with SessionLocal() as db:
        post = db.get(SocialPost, post_id)
        if post is not None and post.status == "publishing":
            posting.publish_row(db, post)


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


@router.get("/posts")
def list_posts(status: Literal["scheduled", "publishing", "published", "failed", "cancelled"] | None = None, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    query = db.query(SocialPost).filter_by(organization_id=membership.organization_id)
    if status:
        query = query.filter(SocialPost.status == status)
    return with_media(db, query.order_by(SocialPost.created_at.desc(), SocialPost.id.desc()).limit(100).all())


def find_post(post_id: int, organization_id: int, db: Session) -> SocialPost:
    post = db.query(SocialPost).filter_by(id=post_id, organization_id=organization_id).first()
    if post is None:
        raise HTTPException(404, "Post not found.")
    return post


@router.post("/posts/{post_id}/retry")
def retry(post_id: int, background: BackgroundTasks, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    post = find_post(post_id, membership.organization_id, db)
    if post.status != "failed":
        raise HTTPException(409, "Only failed posts can be retried.")
    post.status, post.error = "publishing", ""
    db.commit()
    background.add_task(run_publish, post.id)
    return with_media(db, [post])[0]


@router.post("/posts/{post_id}/cancel")
def cancel(post_id: int, membership: OrganizationMember = Depends(can_write), db: Session = Depends(get_db)):
    post = find_post(post_id, membership.organization_id, db)
    if post.status != "scheduled":
        raise HTTPException(409, "Only scheduled posts can be cancelled.")
    post.status = "cancelled"
    db.commit()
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
