import secrets
from datetime import date
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.membership import OrganizationMember
from app.services.copywriter import write_copy

router = APIRouter(tags=["Campaigns"])
Channel = Literal["whatsapp", "email", "sms", "facebook", "x", "linkedin", "instagram", "poster"]


class Brief(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=2, max_length=120)
    goal: Literal["Product launch", "Event", "Offer", "Occasion", "Feedback drive"]
    message: str = Field(min_length=10, max_length=1000)
    audience: str = Field(default="", max_length=100)
    starts: date | None = None
    ends: date | None = None
    color: str = Field(default="#29483d", pattern=r"^#[0-9a-fA-F]{6}$")
    style: Literal["editorial", "bold", "quote"] = "editorial"
    cta_label: str = Field(default="Learn more", min_length=2, max_length=40)
    cta_url: str = Field(default="", max_length=500, pattern=r"^(https?://\S+)?$")
    form_id: int | None = None

    @model_validator(mode="after")
    def check_dates(self):
        if self.starts and self.ends and self.ends < self.starts:
            raise ValueError("The end date is before the start date.")
        return self


class CampaignCreate(Brief):
    channels: list[Channel] = Field(min_length=1)


def status_of(brief: dict) -> str:
    today = date.today().isoformat()
    if brief["ends"] and brief["ends"] < today:
        return "ended"
    return "scheduled" if brief["starts"] and brief["starts"] > today else "live"


def campaign_data(campaign: Campaign, db: Session) -> dict:
    counts = dict(
        db.query(FeedbackSubmission.link_id, func.count())
        .filter(FeedbackSubmission.link_id.in_([link.id for link in campaign.links]))
        .group_by(FeedbackSubmission.link_id)
        .all()
    )
    return {
        "id": campaign.id,
        "brief": campaign.brief,
        "materials": campaign.materials,
        "status": status_of(campaign.brief),
        "links": [
            {"channel": l.channel, "metrics": l.metrics or {}, "token": l.token, "visits": l.visits, "responses": counts.get(l.id, 0)}
            for l in campaign.links
        ],
    }


def find(campaign_id: int, organization_id: int, db: Session) -> Campaign:
    campaign = db.query(Campaign).filter_by(id=campaign_id, organization_id=organization_id).first()
    if campaign is None:
        raise HTTPException(404, "Campaign not found.")
    return campaign


@router.get("/campaigns")
def list_campaigns(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = db.query(Campaign).filter_by(organization_id=membership.organization_id)
    return [campaign_data(c, db) for c in query.order_by(Campaign.id.desc())]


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

    brief = data.model_dump(mode="json", exclude={"channels"})
    channels = list(dict.fromkeys(data.channels))
    campaign = Campaign(
        organization_id=membership.organization_id,
        brief=brief,
        materials={c: write_copy(brief, c) for c in channels},
        links=[CampaignLink(channel=c, token=secrets.token_urlsafe(12)) for c in channels],
    )
    db.add(campaign)
    db.commit()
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


class Metrics(BaseModel):
    reach: int = Field(default=0, ge=0, le=1_000_000_000)
    likes: int = Field(default=0, ge=0, le=1_000_000_000)
    comments: int = Field(default=0, ge=0, le=1_000_000_000)
    shares: int = Field(default=0, ge=0, le=1_000_000_000)
    negative: int = Field(default=0, ge=0, le=1_000_000_000)


@router.put("/campaigns/{campaign_id}/channels/{channel}/metrics")
def save_metrics(
    campaign_id: int,
    channel: Channel,
    data: Metrics,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    campaign = find(campaign_id, membership.organization_id, db)
    link = next((l for l in campaign.links if l.channel == channel), None)
    if link is None:
        raise HTTPException(404, "Channel not found.")
    link.metrics = data.model_dump()
    db.commit()
    return campaign_data(campaign, db)


@router.delete("/campaigns/{campaign_id}", status_code=204)
def delete_campaign(
    campaign_id: int,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    db.delete(find(campaign_id, membership.organization_id, db))
    db.commit()


@router.post("/public/campaigns/{token}/visit")
def visit(token: str, db: Session = Depends(get_db)):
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
        "form_token": form.public_token if form and form.status == "published" else None,
    }
