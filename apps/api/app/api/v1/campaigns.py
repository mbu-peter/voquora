import json
import logging
import secrets
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write
from app.api.v1.responses import as_utc
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink, CampaignPublication, CampaignSocialAccount
from app.models.form import FeedbackForm
from app.models.membership import OrganizationMember
from app.models.reputation import ReputationMention, SocialConnection
from app.services import ai as ai_service
from app.services.business_profile import load_profile
from app.services.campaign_metrics import (
    campaign_status as status_of,
    live_link_stats,
)
from app.services.campaign_publishing import (
    publication_data,
    publish_campaign,
    sync_campaign_post_metrics,
)
from app.services.copywriter import generate_copy, write_copy
from app.services.social_connections import connection_data
from app.services.public_rate_limit import public_rate_limit

logger = logging.getLogger(__name__)
router = APIRouter(tags=["Campaigns"])
Channel = Literal[
    "whatsapp",
    "email",
    "sms",
    "facebook",
    "x",
    "linkedin",
    "instagram",
    "google",
    "poster",
]
PROVIDER_CHANNELS = {
    "facebook": "facebook",
    "instagram": "instagram",
    "x": "x",
    "linkedin": "linkedin",
    "google": "google",
}


class Brief(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    headline: str = Field(default="", max_length=160)
    goal: Literal["Product launch", "Event", "Offer", "Occasion", "Feedback drive"]
    message: str = Field(min_length=10, max_length=1000)
    audience: str = Field(default="", max_length=100)
    starts: date | None = None
    ends: date | None = None
    color: str = Field(default="#29483d", pattern=r"^#[0-9a-fA-F]{6}$")
    style: Literal["editorial", "bold", "quote"] = "editorial"
    template_id: Literal["editorial-stack", "bold-type", "quote-card", "minimal-grid", "split-panel", "event-poster"] = "editorial-stack"
    font_family: Literal["system-ui", "Georgia", "Arial"] = "system-ui"
    title_scale: float = Field(default=1.0, ge=0.7, le=1.35)
    body_scale: float = Field(default=1.0, ge=0.7, le=1.35)
    text_align: Literal["left", "center", "right"] = "left"
    title_offset_x: float = Field(default=0, ge=-120, le=120)
    title_offset_y: float = Field(default=0, ge=-120, le=120)
    body_offset_x: float = Field(default=0, ge=-120, le=120)
    body_offset_y: float = Field(default=0, ge=-120, le=120)
    cta_label: str = Field(default="Learn more", min_length=2, max_length=40)
    cta_url: str = Field(default="", max_length=500, pattern=r"^(https?://\S+)?$")
    media_url: str = Field(default="", max_length=500, pattern=r"^(https?://\S+)?$")
    form_id: int | None = None

    @model_validator(mode="after")
    def check_dates(self):
        if self.starts and self.ends and self.ends < self.starts:
            raise ValueError("The end date is before the start date.")
        return self


class CampaignCreate(Brief):
    channels: list[Channel] = Field(default_factory=list)
    connection_ids: list[int] = Field(default_factory=list, max_length=30)
    materials: dict[Channel, str] = Field(default_factory=dict)


class CopyRequest(Brief):
    channels: list[Channel] = Field(min_length=1, max_length=9)


class ConceptRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    goal: Literal["Product launch", "Event", "Offer", "Occasion", "Feedback drive"]
    message: str = Field(min_length=10, max_length=1000)
    audience: str = Field(default="", max_length=100)


def campaign_connections(db: Session, campaign: Campaign) -> list[SocialConnection]:
    """Connected social accounts selected as channels for this campaign."""
    linked = (
        db.query(SocialConnection)
        .join(
            CampaignSocialAccount,
            CampaignSocialAccount.connection_id == SocialConnection.id,
        )
        .filter(
            CampaignSocialAccount.campaign_id == campaign.id,
            SocialConnection.organization_id == campaign.organization_id,
        )
        .order_by(SocialConnection.id)
        .all()
    )
    # Include connections linked by the legacy single-campaign column.
    direct = (
        db.query(SocialConnection)
        .filter(
            SocialConnection.organization_id == campaign.organization_id,
            SocialConnection.campaign_id == campaign.id,
        )
        .order_by(SocialConnection.id)
        .all()
    )
    merged = {item.id: item for item in [*linked, *direct]}
    return sorted(merged.values(), key=lambda item: item.id)


def campaign_social_metrics(
    db: Session, campaign: Campaign, connections: list[SocialConnection]
) -> dict:
    """Summarize real mentions/comments/reviews from the campaign's channels."""
    query = db.query(ReputationMention).filter(
        ReputationMention.organization_id == campaign.organization_id
    )
    connection_ids = [item.id for item in connections]
    if connection_ids:
        query = query.filter(
            or_(
                ReputationMention.connection_id.in_(connection_ids),
                ReputationMention.campaign_id == campaign.id,
            )
        )
    else:
        query = query.filter(ReputationMention.campaign_id == campaign.id)

    brief = campaign.brief or {}
    try:
        starts = date.fromisoformat(brief["starts"]) if brief.get("starts") else None
    except (TypeError, ValueError):
        starts = None
    try:
        ends = date.fromisoformat(brief["ends"]) if brief.get("ends") else None
    except (TypeError, ValueError):
        ends = None
    if starts is not None:
        query = query.filter(
            ReputationMention.published_at
            >= datetime.combine(starts, time.min, tzinfo=timezone.utc)
        )
    elif campaign.created_at is not None:
        created = campaign.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=timezone.utc)
        query = query.filter(ReputationMention.published_at >= created)
    if ends is not None:
        query = query.filter(
            ReputationMention.published_at
            < datetime.combine(
                ends + timedelta(days=1), time.min, tzinfo=timezone.utc
            )
        )

    sentiment_rows = (
        query.with_entities(ReputationMention.sentiment, func.count(ReputationMention.id))
        .group_by(ReputationMention.sentiment)
        .all()
    )
    sentiment = {name: int(count) for name, count in sentiment_rows}
    provider_rows = (
        query.with_entities(ReputationMention.provider, func.count(ReputationMention.id))
        .group_by(ReputationMention.provider)
        .all()
    )
    total = sum(sentiment.values())
    new_count = query.filter(ReputationMention.status == "new").count()
    latest = (
        query.order_by(ReputationMention.published_at.desc(), ReputationMention.id.desc())
        .limit(5)
        .all()
    )
    return {
        "total": total,
        "new": new_count,
        "positive": sentiment.get("positive", 0),
        "neutral": sentiment.get("neutral", 0),
        "negative": sentiment.get("negative", 0),
        "by_provider": [
            {"provider": provider, "count": int(count)}
            for provider, count in provider_rows
        ],
        "latest": [
            {
                "id": row.id,
                "provider": row.provider,
                "kind": row.kind,
                "author_name": row.author_name,
                "author_handle": row.author_handle,
                "content": row.content,
                "url": row.url,
                "rating": row.rating,
                "sentiment": row.sentiment,
                "status": row.status,
                "published_at": as_utc(row.published_at),
            }
            for row in latest
        ],
    }


def campaign_data(campaign: Campaign, db: Session) -> dict:
    stats = live_link_stats(db, campaign.organization_id, campaign.links)
    connections = campaign_connections(db, campaign)
    publication_rows = {
        row.connection_id: row
        for row in db.query(CampaignSocialAccount)
        .filter_by(campaign_id=campaign.id)
        .all()
    }
    social_accounts = [
        {
            **connection_data(item),
            "publication": publication_data(publication_rows.get(item.id)),
        }
        for item in connections
    ]
    engagement: dict[str, int] = {}
    for item in social_accounts:
        metrics = item["publication"]["metrics"] or {}
        for key in ("likes", "comments", "shares", "impressions"):
            if key not in metrics or metrics[key] is None:
                continue
            try:
                engagement[key] = engagement.get(key, 0) + int(metrics[key])
            except (TypeError, ValueError):
                continue
    return {
        "id": campaign.id,
        "brief": campaign.brief,
        "materials": campaign.materials,
        "status": status_of(campaign.brief),
        "links": [
            {
                "channel": link.channel,
                "token": link.token,
                **stats[link.id],
            }
            for link in campaign.links
        ],
        "social_accounts": social_accounts,
        "social": {
            **campaign_social_metrics(db, campaign, connections),
            "engagement": engagement,
        },
    }


def find(campaign_id: int, organization_id: int, db: Session) -> Campaign:
    campaign = db.query(Campaign).filter_by(id=campaign_id, organization_id=organization_id).first()
    if campaign is None:
        raise HTTPException(404, "Campaign not found.")
    return campaign


def publication_history_item(row: CampaignPublication, connection: SocialConnection) -> dict:
    content = row.content or ""
    title = next((line.strip() for line in content.splitlines() if line.strip()), "Untitled post")
    return {
        "id": row.id,
        "campaign_id": row.campaign_id,
        "connection_id": row.connection_id,
        "provider": connection.provider,
        "account_name": connection.name,
        "account_handle": connection.handle,
        "status": row.status,
        "title": title[:120],
        "content": content,
        "external_post_id": row.external_post_id,
        "post_url": row.post_url,
        "published_at": as_utc(row.published_at),
        "last_synced_at": as_utc(row.last_synced_at) if row.last_synced_at else None,
        "last_error": row.last_error,
        "metrics": row.metrics or {},
    }


@router.get("/campaigns/{campaign_id}/publications")
def list_campaign_publications(
    campaign_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    search: str | None = Query(default=None, max_length=200),
    provider: str | None = Query(default=None, max_length=30),
    status: str | None = Query(default=None, max_length=20),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    query = (
        db.query(CampaignPublication, SocialConnection)
        .join(SocialConnection, SocialConnection.id == CampaignPublication.connection_id)
        .filter(
            CampaignPublication.campaign_id == campaign.id,
            SocialConnection.organization_id == membership.organization_id,
        )
    )
    if provider:
        query = query.filter(SocialConnection.provider == provider)
    if status:
        query = query.filter(CampaignPublication.status == status)
    if search:
        term = f"%{search.strip()}%"
        query = query.filter(or_(
            CampaignPublication.content.ilike(term),
            CampaignPublication.external_post_id.ilike(term),
            SocialConnection.name.ilike(term),
        ))
    total = query.count()
    rows = (
        query.order_by(CampaignPublication.published_at.desc(), CampaignPublication.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [publication_history_item(row, connection) for row, connection in rows],
        "page": page,
        "page_size": page_size,
        "total": total,
        "pages": (total + page_size - 1) // page_size,
    }


@router.post("/campaigns/{campaign_id}/publications/{publication_id}/refresh")
def refresh_campaign_publication(
    campaign_id: int,
    publication_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    publication = (
        db.query(CampaignPublication)
        .join(SocialConnection, SocialConnection.id == CampaignPublication.connection_id)
        .filter(
            CampaignPublication.id == publication_id,
            CampaignPublication.campaign_id == campaign.id,
            SocialConnection.organization_id == membership.organization_id,
        )
        .first()
    )
    if publication is None:
        raise HTTPException(404, "Published post not found.")
    result = sync_campaign_post_metrics(
        db, membership.organization_id, publication_id=publication.id
    )
    db.refresh(publication)
    connection = db.get(SocialConnection, publication.connection_id)
    if connection is None:
        raise HTTPException(404, "Connected account not found.")
    return {
        **publication_history_item(publication, connection),
        "sync_result": result,
    }


@router.get("/campaigns")
def list_campaigns(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = db.query(Campaign).filter_by(organization_id=membership.organization_id)
    return [campaign_data(c, db) for c in query.order_by(Campaign.id.desc())]


@router.post("/campaigns/generate-concepts")
def generate_campaign_concepts(
    data: ConceptRequest,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    """Create distinct strategic and creative directions from a campaign brief."""
    if not ai_service.llm_status()["configured"]:
        raise HTTPException(
            status_code=503,
            detail="Campaign concept generation needs an AI provider. Configure the server's LLM settings and try again.",
        )
    profile = load_profile(db, membership.organization_id)
    context = {
        "campaign_brief": data.model_dump(),
        "business_profile": {
            key: value for key, value in profile.items()
            if key not in ("complete",) and value
        },
    }
    system = (
        "You are Voquora's senior creative strategist. Develop four genuinely different "
        "campaign directions from the supplied brief. Each direction must have a distinct "
        "strategic angle and creative treatment, not merely different wording. Ground every "
        "idea in supplied facts; never invent prices, discounts, dates, product features, "
        "testimonials, guarantees, locations or results. Make useful assumptions explicit "
        "as suggestions, not facts. Avoid generic marketing clichés. "
        "Return JSON only with this exact shape: "
        '{"concepts":[{"name":string,"angle":string,"headline":string,"message":string,'
        '"cta":string,"visual_direction":string,"tone":string,"audience_angle":string}]}. '
        "Provide exactly four concepts. Keep each field concise and practical. "
        "Make the concepts diverse: for example emotional/story-led, benefit-led, "
        "community/social-proof only when evidence is supplied, and bold/direct response."
    )
    try:
        raw = ai_service.parse_json_reply(ai_service.provider_request([
            {"role": "system", "content": system},
            {"role": "user", "content": "Create campaign directions from this brief:\\n"
             + json.dumps(context, ensure_ascii=False)},
        ]))
    except ai_service.LLMError as exc:
        code = 503 if "not configured" in str(exc) else 502
        raise HTTPException(status_code=code, detail=str(exc))
    concepts = raw.get("concepts")
    clean = []
    fields = ("name", "angle", "headline", "message", "cta", "visual_direction", "tone", "audience_angle")
    if isinstance(concepts, list):
        for item in concepts:
            if not isinstance(item, dict):
                continue
            concept = {
                key: str(item.get(key) or "").strip()[:500]
                for key in fields
            }
            if all(concept[key] for key in ("name", "angle", "headline", "message", "visual_direction")):
                clean.append(concept)
            if len(clean) == 4:
                break
    if len(clean) < 3:
        raise HTTPException(status_code=502, detail="The AI returned incomplete campaign concepts. Please generate them again.")
    return {
        "concepts": clean,
        "provider": ai_service.llm_status()["provider"],
        "model": ai_service.llm_status()["model"],
    }


@router.post("/campaigns/generate-copy")
def generate_campaign_copy(
    data: CopyRequest,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    channels = list(dict.fromkeys(data.channels))
    brief = data.model_dump(mode="json", exclude={"channels"})
    profile = load_profile(db, membership.organization_id)
    if not brief.get("audience") and profile["audience"]:
        brief["audience"] = profile["audience"][:100]
    try:
        materials = generate_copy(brief, profile, channels)
    except ai_service.LLMError as exc:
        code = 503 if "not configured" in str(exc) else 502
        raise HTTPException(status_code=code, detail=str(exc))
    status = ai_service.llm_status()
    return {
        "materials": materials,
        "source": "ai",
        "provider": status["provider"],
        "model": status["model"],
    }


@router.post("/campaigns", status_code=201)
def create_campaign(
    data: CampaignCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    if data.form_id and not db.query(FeedbackForm).filter_by(
        id=data.form_id, organization_id=membership.organization_id
    ).first():
        raise HTTPException(404, "Form not found.")

    brief = data.model_dump(mode="json", exclude={"channels", "connection_ids", "materials"})
    profile = load_profile(db, membership.organization_id)
    if not brief.get("audience") and profile["audience"]:
        brief["audience"] = profile["audience"][:100]

    connection_ids = list(dict.fromkeys(data.connection_ids))
    connections: list[SocialConnection] = []
    if connection_ids:
        connections = (
            db.query(SocialConnection)
            .filter(
                SocialConnection.organization_id == membership.organization_id,
                SocialConnection.id.in_(connection_ids),
            )
            .order_by(SocialConnection.id)
            .all()
        )
        if len(connections) != len(connection_ids):
            raise HTTPException(404, "Connected account not found.")

    channels = list(dict.fromkeys(data.channels))
    for connection in connections:
        channel = PROVIDER_CHANNELS.get(connection.provider)
        if channel and channel not in channels:
            channels.append(channel)
    if not channels:
        raise HTTPException(422, "Choose at least one channel or connected account.")
    if not set(data.materials) <= set(channels):
        raise HTTPException(422, "Materials can only be supplied for selected channels.")
    if any(len(text) > 3000 for text in data.materials.values()):
        raise HTTPException(422, "Invalid material.")

    materials = {channel: write_copy(brief, channel) for channel in channels}
    missing: list[str] = []
    for channel in channels:
        supplied = data.materials.get(channel, "").strip()
        if supplied:
            materials[channel] = supplied
        else:
            missing.append(channel)
    if missing and ai_service.llm_status()["configured"]:
        try:
            materials.update(generate_copy(brief, profile, missing))
        except ai_service.LLMError as exc:
            logger.warning("AI campaign copy failed; using templates: %s", exc)

    campaign = Campaign(
        organization_id=membership.organization_id,
        brief=brief,
        materials=materials,
        links=[CampaignLink(channel=c, token=secrets.token_urlsafe(12)) for c in channels],
    )
    db.add(campaign)
    db.flush()
    for connection in connections:
        db.add(
            CampaignSocialAccount(
                campaign_id=campaign.id,
                connection_id=connection.id,
                status="pending",
            )
        )
    db.commit()
    if connections and status_of(brief) == "live":
        publish_campaign(db, campaign, connections)
    db.refresh(campaign)
    return campaign_data(campaign, db)


@router.post("/campaigns/{campaign_id}/publish")
def publish_campaign_now(
    campaign_id: int,
    force: bool = Query(default=False),
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    connections = campaign_connections(db, campaign)
    if not connections:
        raise HTTPException(
            422, "Choose at least one connected social account for this campaign."
        )
    publish_campaign(db, campaign, connections, force=force)
    db.refresh(campaign)
    return campaign_data(campaign, db)


@router.put("/campaigns/{campaign_id}/materials")
def save_materials(
    campaign_id: int,
    materials: dict[Channel, str],
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    if any(len(text) > 3000 for text in materials.values()) or not set(materials) <= set(campaign.materials):
        raise HTTPException(422, "Invalid material.")
    campaign.materials = {**campaign.materials, **materials}
    db.commit()
    return campaign_data(campaign, db)


@router.delete("/campaigns/{campaign_id}", status_code=204)
def delete_campaign(
    campaign_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    db.query(CampaignSocialAccount).filter_by(campaign_id=campaign.id).delete()
    db.query(ReputationMention).filter_by(campaign_id=campaign.id).update(
        {"campaign_id": None}, synchronize_session=False
    )
    db.query(SocialConnection).filter(
        SocialConnection.organization_id == membership.organization_id,
        SocialConnection.campaign_id == campaign.id,
    ).update({"campaign_id": None}, synchronize_session=False)
    db.delete(campaign)
    db.commit()


@router.post("/public/campaigns/{token}/visit")
def visit(token: str, request: Request, db: Session = Depends(get_db)):
    public_rate_limit(request, f"campaign-visit:{token}", limit=120)
    link = db.query(CampaignLink).filter_by(token=token).first()
    if link is None:
        raise HTTPException(404, "This campaign link does not exist.")

    campaign = db.get(Campaign, link.campaign_id)
    status = status_of(campaign.brief)
    if status == "live":
        link.visits = CampaignLink.visits + 1
        db.commit()

    form = db.get(FeedbackForm, campaign.brief["form_id"]) if campaign.brief["form_id"] else None
    return {
        "brief": campaign.brief,
        "status": status,
        "channel": link.channel,
        "form_token": form.public_token if form and form.status == "published" else None,
    }
