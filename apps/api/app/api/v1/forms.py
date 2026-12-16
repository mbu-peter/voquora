import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write, find_project
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.membership import OrganizationMember
from app.models.settings import WorkspaceSettings

router = APIRouter(tags=["Forms"])


class Strict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class Question(Strict):
    label: str = Field(min_length=2, max_length=300)
    type: Literal["text", "rating", "yes_no", "choice"]
    required: bool = True
    options: list[str] = Field(default=[], max_length=20)

    @model_validator(mode="after")
    def check_options(self):
        if self.type == "choice" and len({o for o in self.options if o}) < 2:
            raise ValueError("Choice questions need at least two different options.")
        return self


class FormCreate(Strict):
    project_id: int
    title: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    questions: list[Question] = Field(min_length=1, max_length=30)


class StatusUpdate(BaseModel):
    status: Literal["published", "closed"]


class SubmissionCreate(Strict):
    name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    answers: dict[int, str] = Field(max_length=30)
    consent_internal: Literal[True]
    consent_publish: bool = False


def form_data(form: FeedbackForm) -> dict:
    keys = ("id", "project_id", "title", "description", "status", "public_token", "questions")
    return {key: getattr(form, key) for key in keys}


@router.get("/forms")
def list_forms(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    forms = db.query(FeedbackForm).filter_by(organization_id=membership.organization_id)
    return [form_data(form) for form in forms.order_by(FeedbackForm.id.desc())]


@router.post("/forms", status_code=201)
def create_form(
    data: FormCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    find_project(data.project_id, membership.organization_id, db)
    form = FeedbackForm(
        **data.model_dump(),
        organization_id=membership.organization_id,
        public_token=secrets.token_urlsafe(24),
    )
    db.add(form)
    db.commit()
    return form_data(form)


@router.patch("/forms/{form_id}")
def set_status(
    form_id: int,
    data: StatusUpdate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    form = db.query(FeedbackForm).filter_by(id=form_id, organization_id=membership.organization_id).first()
    if form is None:
        raise HTTPException(404, "Form not found.")
    form.status = data.status
    db.commit()
    return form_data(form)


def open_form(token: str, db: Session) -> FeedbackForm:
    form = db.query(FeedbackForm).filter_by(public_token=token, status="published").first()
    if form is None:
        raise HTTPException(404, "This form is not accepting responses.")
    return form


def allows_anonymous(form: FeedbackForm, db: Session) -> bool:
    settings = db.query(WorkspaceSettings).filter_by(organization_id=form.organization_id).first()
    return settings is None or settings.allow_anonymous_feedback


@router.get("/public/forms/{token}")
def public_form(token: str, db: Session = Depends(get_db)):
    form = open_form(token, db)
    return {
        "title": form.title,
        "description": form.description,
        "questions": form.questions,
        "allow_anonymous": allows_anonymous(form, db),
    }


@router.post("/public/forms/{token}/submissions", status_code=201)
def submit(token: str, data: SubmissionCreate, db: Session = Depends(get_db)):
    form = open_form(token, db)

    if not data.name and not allows_anonymous(form, db):
        raise HTTPException(422, "Please enter your name.")

    if any(index not in range(len(form.questions)) for index in data.answers):
        raise HTTPException(422, "Unknown question.")

    answers = []
    for index, question in enumerate(form.questions):
        value = data.answers.get(index, "").strip()
        if not value:
            if question["required"]:
                raise HTTPException(422, f"Please answer: {question['label']}")
            continue

        allowed = {
            "rating": ["1", "2", "3", "4", "5"],
            "yes_no": ["Yes", "No"],
            "choice": question["options"],
        }.get(question["type"])

        if len(value) > 5000 or (allowed and value not in allowed):
            raise HTTPException(422, f"Invalid answer: {question['label']}")

        answers.append({"question": question["label"], "type": question["type"], "answer": value})

    if not answers:
        raise HTTPException(422, "Please answer at least one question.")

    db.add(
        FeedbackSubmission(
            organization_id=form.organization_id,
            form_id=form.id,
            respondent_name=data.name or None,
            respondent_email=data.email,
            answers=answers,
            consent_internal=data.consent_internal,
            consent_publish=data.consent_publish,
        )
    )
    db.commit()
    return {"message": "Thank you for your feedback."}
