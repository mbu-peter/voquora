from datetime import datetime, timezone
from typing import Literal
from urllib.parse import urlsplit
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field, field_validator
from sqlalchemy import func, or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc
from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.integrations import bluesky
from app.models.membership import OrganizationMember
from app.models.reputation import ReputationMention, ReputationSource
from app.services.reputation import analyze_sentiment, extract_topics
from app.services.notifications import notify

router = APIRouter(prefix="/reputation", tags=["Reputation"])
can_write = require_roles("owner", "admin", "manager")

Sentiment = Literal["positive", "neutral", "negative"]
MentionStatus = Literal["new", "reviewed", "actioned", "archived"]
MentionKind = Literal["mention", "review", "comment"]


class SourceCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    provider: Literal["bluesky"]
    name: str = Field(min_length=2, max_length=120)
    query: str = Field(min_length=2, max_length=200)


class SourceUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str | None = Field(default=None, min_length=2, max_length=120)
    query: str | None = Field(default=None, min_length=2, max_length=200)
    is_active: bool | None = None


class ManualMentionCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    content: str = Field(min_length=2, max_length=5000)
    author_name: str | None = Field(default=None, max_length=150)
    author_handle: str | None = Field(default=None, max_length=150)
    kind: MentionKind = "mention"
    rating: int | None = Field(default=None, ge=1, le=5)
    url: str | None = Field(default=None, max_length=1000)
    published_at: datetime | None = None

    @field_validator("url")
    @classmethod
    def validate_url(cls, value: str | None) -> str | None:
        if value is None:
            return value
        parsed = urlsplit(value)
        if parsed.scheme not in {"http", "https"} or not parsed.netloc:
            raise ValueError("Links must use HTTP or HTTPS.")
        return value


class MentionStatusUpdate(BaseModel):
    status: MentionStatus


def utc_or_none(value: datetime | None) -> datetime | None:
    return as_utc(value) if value is not None else None


def source_data(item: ReputationSource) -> dict:
    return {
        "id": item.id,
        "provider": item.provider,
        "name": item.name,
        "query": item.query,
        "is_active": item.is_active,
        "last_synced_at": utc_or_none(item.last_synced_at),
        "last_error": item.last_error,
        "created_at": as_utc(item.created_at),
    }


def mention_data(item: ReputationMention) -> dict:
    return {
        "id": item.id,
        "source_id": item.source_id,
        "provider": item.provider,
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


def find_source(source_id: int, organization_id: int, db: Session) -> ReputationSource:
    item = db.query(ReputationSource).filter_by(
        id=source_id, organization_id=organization_id
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Listening source not found.")
    return item


def find_mention(mention_id: int, organization_id: int, db: Session) -> ReputationMention:
    item = db.query(ReputationMention).filter_by(
        id=mention_id, organization_id=organization_id
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Mention not found.")
    return item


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
    source_count = db.query(func.count(ReputationSource.id)).filter_by(
        organization_id=org
    ).scalar() or 0
    last_synced = db.query(func.max(ReputationSource.last_synced_at)).filter_by(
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
        "sources": source_count,
        "by_provider": [{"provider": provider, "count": count} for provider, count in provider_rows],
        "last_synced_at": utc_or_none(last_synced),
    }


@router.get("/sources")
def list_sources(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    rows = (
        db.query(ReputationSource)
        .filter_by(organization_id=membership.organization_id)
        .order_by(ReputationSource.id.desc())
        .all()
    )
    return [source_data(row) for row in rows]


@router.post("/sources", status_code=status.HTTP_201_CREATED)
def create_source(
    data: SourceCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = ReputationSource(
        organization_id=membership.organization_id,
        provider=data.provider,
        name=data.name,
        query=data.query,
    )
    db.add(item)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This search is already being monitored.")
    db.refresh(item)
    return source_data(item)


@router.patch("/sources/{source_id}")
def update_source(
    source_id: int,
    data: SourceUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = find_source(source_id, membership.organization_id, db)
    changes = data.model_dump(exclude_unset=True)
    if not changes:
        raise HTTPException(status_code=422, detail="No source changes were provided.")
    if any(key in changes and changes[key] is None for key in ("name", "query", "is_active")):
        raise HTTPException(status_code=422, detail="Source fields cannot be empty.")
    for key, value in changes.items():
        setattr(item, key, value)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="This search is already being monitored.")
    db.refresh(item)
    return source_data(item)


@router.post("/sources/{source_id}/sync")
def sync_source(
    source_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    item = find_source(source_id, membership.organization_id, db)
    if item.provider != "bluesky":
        raise HTTPException(status_code=400, detail="This source does not support syncing yet.")
    try:
        fetched = bluesky.fetch_bluesky_mentions(item.query, limit=50)
    except bluesky.BlueskyError as exc:
        item.last_error = str(exc)[:500]
        db.commit()
        raise HTTPException(status_code=502, detail=str(exc))

    ids = [row["external_id"] for row in fetched]
    existing = {
        row.external_id: row
        for row in db.query(ReputationMention).filter(
            ReputationMention.organization_id == membership.organization_id,
            ReputationMention.provider == item.provider,
            ReputationMention.external_id.in_(ids),
        ).all()
    } if ids else {}
    now = datetime.now(timezone.utc)
    added = updated = 0
    negative_new = 0
    first_negative: str | None = None
    for row in fetched:
        content = row["content"]
        published_at = row.get("published_at") or now
        if published_at.tzinfo is None:
            published_at = published_at.replace(tzinfo=timezone.utc)
        sentiment, score = analyze_sentiment(content)
        values = {
            "source_id": item.id,
            "author_name": row.get("author_name"),
            "author_handle": row.get("author_handle"),
            "content": content,
            "url": row.get("url"),
            "rating": row.get("rating"),
            "sentiment": sentiment,
            "sentiment_score": score,
            "topics": extract_topics(content),
            "published_at": published_at,
            "provider_data": row.get("provider_data"),
        }
        mention = existing.get(row["external_id"])
        if mention is None:
            mention = ReputationMention(
                organization_id=membership.organization_id,
                provider=item.provider,
                external_id=row["external_id"],
                kind=row.get("kind") or "mention",
                status="new",
                **values,
            )
            db.add(mention)
            existing[row["external_id"]] = mention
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
        notify(
            db,
            membership.organization_id,
            "reputation.negative",
            f"{negative_new} new negative mention{'s' if negative_new != 1 else ''}",
            first_negative,
            "/reputation?sentiment=negative",
        )
    item.last_synced_at = now
    item.last_error = None
    db.commit()
    db.refresh(item)
    return {"fetched": len(fetched), "added": added, "updated": updated, "source": source_data(item)}


@router.get("/mentions")
def list_mentions(
    sentiment: Sentiment | None = Query(default=None),
    status_filter: MentionStatus | None = Query(default=None, alias="status"),
    provider: str | None = Query(default=None, max_length=30),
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


@router.post("/mentions", status_code=status.HTTP_201_CREATED)
def create_manual_mention(
    data: ManualMentionCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    now = datetime.now(timezone.utc)
    published_at = data.published_at or now
    if published_at.tzinfo is None:
        published_at = published_at.replace(tzinfo=timezone.utc)
    sentiment, score = analyze_sentiment(data.content)
    item = ReputationMention(
        organization_id=membership.organization_id,
        source_id=None,
        provider="manual",
        external_id=f"manual-{uuid4().hex}",
        kind=data.kind,
        author_name=data.author_name,
        author_handle=data.author_handle,
        content=data.content,
        url=data.url,
        rating=data.rating,
        sentiment=sentiment,
        sentiment_score=score,
        topics=extract_topics(data.content),
        status="new",
        published_at=published_at,
    )
    db.add(item)
    db.flush()
    if sentiment == "negative":
        notify(
            db,
            membership.organization_id,
            "reputation.negative",
            "New negative mention",
            data.content,
            "/reputation?sentiment=negative",
            f"manual-mention:{item.id}",
        )
    db.commit()
    db.refresh(item)
    return mention_data(item)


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
