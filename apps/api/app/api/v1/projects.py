from datetime import timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission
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


def utc(value):
    return value if value is None or value.tzinfo else value.replace(tzinfo=timezone.utc)


def visible_answers(db: Session, membership: OrganizationMember, *columns):
    query = db.query(*columns).select_from(FeedbackForm).join(FeedbackSubmission, FeedbackSubmission.form_id == FeedbackForm.id).filter(FeedbackForm.organization_id == membership.organization_id)
    if membership.role == "marketing":  # same limit as the responses page
        query = query.filter(FeedbackSubmission.consent_publish.is_(True))
    return query


@router.get("/stats")
def project_stats(membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    stats: dict[int, dict] = {}
    forms = db.query(FeedbackForm.project_id, FeedbackForm.status, func.count(FeedbackForm.id)).filter(FeedbackForm.organization_id == membership.organization_id).group_by(FeedbackForm.project_id, FeedbackForm.status)
    for project_id, status, count in forms:
        entry = stats.setdefault(project_id, {"forms": 0, "live_forms": 0, "answers": 0, "last_answer_at": None})
        entry["forms"] += count
        entry["live_forms"] += count if status == "published" else 0
    answers = visible_answers(db, membership, FeedbackForm.project_id, func.count(FeedbackSubmission.id), func.max(FeedbackSubmission.submitted_at)).group_by(FeedbackForm.project_id)
    for project_id, count, latest in answers:
        stats[project_id].update(answers=count, last_answer_at=utc(latest))
    return stats


@router.get("/{project_id}/overview")
def project_overview(project_id: int, membership: OrganizationMember = Depends(get_current_membership), db: Session = Depends(get_db)):
    find_project(project_id, membership.organization_id, db)
    counts = dict(visible_answers(db, membership, FeedbackForm.id, func.count(FeedbackSubmission.id)).filter(FeedbackForm.project_id == project_id).group_by(FeedbackForm.id))
    forms = db.query(FeedbackForm).filter_by(organization_id=membership.organization_id, project_id=project_id).order_by(FeedbackForm.id.desc())
    recent = visible_answers(db, membership, FeedbackSubmission, FeedbackForm.title).filter(FeedbackForm.project_id == project_id).order_by(FeedbackSubmission.id.desc()).limit(200).all()

    scores, latest = [], []
    for submission, title in recent:
        text = None
        for item in submission.answers:
            if item["type"] == "rating" and str(item["answer"]).isdigit():
                scores.append(int(item["answer"]) / (item.get("scale") or 5))
            elif item["type"] in ("text", "long_text") and text is None:
                text = item["answer"]
        if text and len(latest) < 5:
            latest.append({"id": submission.id, "name": submission.respondent_name, "form": title, "text": text, "at": utc(submission.submitted_at)})

    return {
        "forms": [{"id": f.id, "title": f.title, "status": f.status, "public_token": f.public_token, "answers": counts.get(f.id, 0)} for f in forms],
        "rating": round(100 * sum(scores) / len(scores)) if scores else None,
        "latest": latest,
    }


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
