from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.project import Project
from app.schemas.workspace import ProjectCreate, ProjectResponse, ProjectUpdate
from app.services.workspace_service import make_slug

router = APIRouter(prefix="/projects", tags=["Projects"])

can_write = require_roles("owner", "admin", "manager")


def find_project(project_id: int, organization_id: int, db: Session) -> Project:
    project = (
        db.query(Project)
        .filter(
            Project.id == project_id,
            Project.organization_id == organization_id,
        )
        .first()
    )

    if project is None:
        raise HTTPException(status_code=404, detail="Project not found.")

    return project


@router.get("", response_model=list[ProjectResponse])
def list_projects(
    include_archived: bool = False,
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = db.query(Project).filter(
        Project.organization_id == membership.organization_id
    )

    if not include_archived:
        query = query.filter(Project.status == "active")

    return query.order_by(Project.id.desc()).all()


@router.post("", response_model=ProjectResponse, status_code=201)
def create_project(
    data: ProjectCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    project = Project(
        organization_id=membership.organization_id,
        name=data.name,
        slug=make_slug(data.name),
        description=data.description,
        details=data.details.model_dump(mode="json") if data.details else None,
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


@router.get("/{project_id}", response_model=ProjectResponse)
def get_project(
    project_id: int,
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    return find_project(project_id, membership.organization_id, db)


@router.patch("/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: int,
    data: ProjectUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    project = find_project(project_id, membership.organization_id, db)

    for field, value in data.model_dump(mode="json", exclude_unset=True).items():
        setattr(project, field, value)

    db.commit()
    db.refresh(project)
    return project
