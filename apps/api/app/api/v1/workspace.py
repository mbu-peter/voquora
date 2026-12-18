from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.settings import WorkspaceSettings
from app.schemas.workspace import (
    BusinessProfileUpdate,
    WorkspaceResponse,
    WorkspaceUpdate,
)
from app.services.business_profile import load_profile, profile_dict

router = APIRouter(prefix="/workspace", tags=["Workspace"])
can_write = require_roles("owner", "admin", "manager")


def to_response(membership: OrganizationMember) -> WorkspaceResponse:
    organization = membership.organization
    return WorkspaceResponse(
        id=organization.id,
        name=organization.name,
        slug=organization.slug,
        role=membership.role,
    )


def settings_for_edit(membership: OrganizationMember, db: Session) -> WorkspaceSettings:
    settings = (
        db.query(WorkspaceSettings)
        .filter_by(organization_id=membership.organization_id)
        .first()
    )
    if settings is None:
        settings = WorkspaceSettings(organization_id=membership.organization_id)
        db.add(settings)
        db.commit()
        db.refresh(settings)
    return settings


@router.get("", response_model=WorkspaceResponse)
def get_workspace(
    membership: OrganizationMember = Depends(get_current_membership),
):
    return to_response(membership)


@router.patch("", response_model=WorkspaceResponse)
def update_workspace(
    data: WorkspaceUpdate,
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    membership.organization.name = data.name
    db.commit()
    return to_response(membership)


@router.get("/profile")
def get_business_profile(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    return load_profile(db, membership.organization_id)


@router.put("/profile")
def update_business_profile(
    data: BusinessProfileUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    settings = settings_for_edit(membership, db)
    settings.business_description = data.description or None
    settings.industry = data.industry or None
    settings.target_audience = data.audience or None
    settings.offerings = data.offerings or None
    settings.website = data.website or None
    settings.brand_tone = data.tone or None
    settings.brand_keywords = data.keywords or None
    settings.brand_avoid = data.avoid or None
    db.commit()
    db.refresh(settings)
    return profile_dict(settings)
