import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.form import FeedbackSubmission
from app.models.membership import OrganizationMember
from app.models.studio import ContentAsset

router = APIRouter(prefix="/studio", tags=["Content studio"])
can_create = require_roles("owner", "admin", "manager", "marketing")


class Design(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(min_length=1, max_length=120)
    response_id: int | None = None
    quote: str = Field(default="", max_length=600)
    attribution: Literal["full", "first", "anonymous"] = "first"
    author: str = Field(default="", max_length=80)  # Only used for quotes written by hand.
    rating: int | None = Field(default=None, ge=1, le=5)
    show_rating: bool = True
    template: Literal["editorial", "bold", "night", "spotlight"] = "editorial"
    format: Literal["square", "poster", "story", "wide", "a4", "infographic", "banner", "slide", "card", "logo"] = "square"
    color: str = Field(default="#29483d", pattern=r"^#[0-9a-fA-F]{6}$")
    status: Literal["draft", "approved"] = "draft"
    layers: list[dict] | None = Field(default=None, max_length=60)


def squash(text: str) -> str:
    text = text.translate(str.maketrans("‘’“”", "''\"\""))
    return re.sub(r"\s+", " ", text).strip().lower()


def is_verbatim(quote: str, submission: FeedbackSubmission) -> bool:
    """A quote may be trimmed (marked with …) but never reworded."""
    source = squash(" ".join(a["answer"] if isinstance(a["answer"], str) else ", ".join(a["answer"]) for a in submission.answers))
    parts = [squash(p).strip(" .,;:!?\"'") for p in re.split(r"…|\.\.\.", quote)]
    parts = [p for p in parts if p]
    return bool(parts) and all(p in source for p in parts)


def author_for(mode: str, name: str | None) -> str:
    words = (name or "").split()
    if mode == "anonymous" or not words:
        return "A customer"
    if mode == "full" or len(words) == 1:
        return " ".join(words)
    return f"{words[0]} {words[-1][0].upper()}."


def stars_of(submission: FeedbackSubmission) -> int | None:
    for a in submission.answers:
        if a["type"] == "rating" and str(a["answer"]).isdigit():
            return max(1, min(5, round(int(a["answer"]) / a.get("scale", 5) * 5)))
    return None


def build(data: Design, organization_id: int, db: Session) -> tuple[dict, int | None]:
    config = data.model_dump(exclude={"title", "response_id", "status"})
    if data.response_id is None:
        config["author"] = data.author or "A customer"
        return config, None

    submission = db.query(FeedbackSubmission).filter_by(id=data.response_id, organization_id=organization_id).first()
    if submission is None:
        raise HTTPException(404, "Response not found.")
    if not submission.consent_publish:
        raise HTTPException(403, "This customer has not agreed to be quoted.")
    if not is_verbatim(data.quote, submission):
        raise HTTPException(422, "The quote no longer matches what the customer wrote. You can trim it, not reword it.")
    config["author"] = author_for(data.attribution, submission.respondent_name)
    config["rating"] = stars_of(submission)
    return config, submission.id


def present(asset: ContentAsset) -> dict:
    return {
        "id": asset.id,
        "title": asset.title,
        "status": asset.status,
        "response_id": asset.response_id,
        "verified": asset.response_id is not None,
        "config": asset.config,
        "updated_at": asset.updated_at,
    }


def find(asset_id: int, organization_id: int, db: Session) -> ContentAsset:
    asset = db.query(ContentAsset).filter_by(id=asset_id, organization_id=organization_id).first()
    if asset is None:
        raise HTTPException(404, "Content not found.")
    return asset


@router.get("/assets")
def list_assets(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    query = db.query(ContentAsset).filter_by(organization_id=membership.organization_id)
    return [present(a) for a in query.order_by(ContentAsset.id.desc())]


@router.post("/assets", status_code=201)
def create_asset(data: Design, membership: OrganizationMember = Depends(can_create), db: Session = Depends(get_db)):
    config, response_id = build(data, membership.organization_id, db)
    asset = ContentAsset(organization_id=membership.organization_id, response_id=response_id, title=data.title, status=data.status, config=config)
    db.add(asset)
    db.commit()
    return present(asset)


@router.put("/assets/{asset_id}")
def update_asset(asset_id: int, data: Design, membership: OrganizationMember = Depends(can_create), db: Session = Depends(get_db)):
    asset = find(asset_id, membership.organization_id, db)
    config, response_id = build(data, membership.organization_id, db)
    asset.title, asset.status, asset.config, asset.response_id = data.title, data.status, config, response_id
    db.commit()
    return present(asset)


class Status(BaseModel):
    status: Literal["draft", "approved"]


@router.patch("/assets/{asset_id}")
def set_status(asset_id: int, data: Status, membership: OrganizationMember = Depends(can_create), db: Session = Depends(get_db)):
    asset = find(asset_id, membership.organization_id, db)
    asset.status = data.status
    db.commit()
    return present(asset)


@router.delete("/assets/{asset_id}", status_code=204)
def delete_asset(asset_id: int, membership: OrganizationMember = Depends(can_create), db: Session = Depends(get_db)):
    db.delete(find(asset_id, membership.organization_id, db))
    db.commit()
