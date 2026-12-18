"""Workspace business profile used to tailor campaign copy and recommendations."""

from sqlalchemy.orm import Session

from app.models.settings import WorkspaceSettings


def profile_dict(settings: WorkspaceSettings | None) -> dict:
    description = (settings.business_description or "").strip() if settings else ""
    industry = (settings.industry or "").strip() if settings else ""
    audience = (settings.target_audience or "").strip() if settings else ""
    offerings = (settings.offerings or "").strip() if settings else ""
    website = (settings.website or "").strip() if settings else ""
    tone = (settings.brand_tone or "").strip() if settings else ""
    keywords = (settings.brand_keywords or "").strip() if settings else ""
    avoid = (settings.brand_avoid or "").strip() if settings else ""
    return {
        "description": description,
        "industry": industry,
        "audience": audience,
        "offerings": offerings,
        "website": website,
        "tone": tone,
        "keywords": keywords,
        "avoid": avoid,
        "complete": bool(description and audience),
    }


def load_profile(db: Session, organization_id: int) -> dict:
    settings = (
        db.query(WorkspaceSettings)
        .filter_by(organization_id=organization_id)
        .first()
    )
    return profile_dict(settings)
