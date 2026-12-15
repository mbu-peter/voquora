from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.schemas.workspace import WorkspaceResponse, WorkspaceUpdate

router = APIRouter(prefix="/workspace", tags=["Workspace"])


def to_response(membership: OrganizationMember) -> WorkspaceResponse:
    organization = membership.organization
    return WorkspaceResponse(
        id=organization.id,
        name=organization.name,
        slug=organization.slug,
        role=membership.role,
    )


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
