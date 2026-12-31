import secrets
from collections import defaultdict, deque
from datetime import date
from time import monotonic
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import AfterValidator, BaseModel, ConfigDict, EmailStr, Field, model_validator
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.v1.projects import can_write, find_project
from app.api.v1.responses import as_utc
from app.core.dependencies import get_current_membership
from app.core.config import settings
from app.db.database import get_db
from app.models.campaign import Campaign, CampaignLink
from app.models.form import FeedbackForm, FeedbackSubmission, FormShare
from app.models.membership import OrganizationMember
from app.models.reputation import SocialConnection
from app.models.settings import WorkspaceSettings
from app.services.form_sharing import publish_form
from app.services.notifications import notify
from app.services.mailer import queue_email, smtp_configured

router = APIRouter(tags=["Forms"])


class Strict(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)


class ShowIf(Strict):
    question: str
    equals: str


class Question(Strict):
    id: str = Field(min_length=1, max_length=40)
    label: str = Field(min_length=2, max_length=300)
    help: str = Field(default="", max_length=500)
    type: Literal["section", "text", "long_text", "choice", "multi", "dropdown", "rating", "yes_no", "number", "date", "range"]
    scale: int = Field(default=5, ge=3, le=10)
    required: bool = True
    options: list[str] = Field(default=[], max_length=20)
    show_if: ShowIf | None = None

    @model_validator(mode="after")
    def check_options(self):
        if self.type in ("choice", "multi", "dropdown", "range") and len({o for o in self.options if o}) < 2:
            raise ValueError("Choice questions need at least two different options.")
        return self


def numbers(scale: int) -> list[str]:
    return [str(n) for n in range(1, scale + 1)]


def check_structure(questions: list[Question]) -> list[Question]:
    earlier: dict[str, Question] = {}
    for q in questions:
        if q.id in earlier:
            raise ValueError("Question ids must be unique.")
        if q.show_if:
            source = earlier.get(q.show_if.question)
            allowed = {"yes_no": ["Yes", "No"], "rating": numbers(source.scale if source else 5)}
            if source is None or q.show_if.equals not in allowed.get(source.type, source.options):
                raise ValueError(f"The condition on '{q.label}' must use an earlier question and one of its answers.")
        earlier[q.id] = q
    if all(q.type == "section" for q in questions):
        raise ValueError("Add at least one question.")
    return questions


class Branding(Strict):
    color: Literal["#29483d", "#1d4ed8", "#6d28d9", "#be123c", "#b45309", "#1f2937"] = "#29483d"
    logo: str = Field(default="", max_length=300_000, pattern=r"^(data:image/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+)?$")
    thank_you: str = Field(default="", max_length=500)


class FormCreate(Strict):
    kind: Literal["Survey", "Questionnaire", "Feedback form", "Evaluation", "Registration", "Poll"] = "Survey"
    branding: Branding = Branding()
    project_id: int
    title: str = Field(min_length=2, max_length=150)
    description: str | None = Field(default=None, max_length=2000)
    questions: Annotated[list[Question], AfterValidator(check_structure)] = Field(min_length=1, max_length=60)


class StatusUpdate(BaseModel):
    status: Literal["published", "closed"]


class ShareRequest(Strict):
    connection_ids: list[int] = Field(default_factory=list, max_length=30)
    all_connections: bool = False
    message: str | None = Field(default=None, max_length=1000)


class EmailInviteRequest(Strict):
    recipients: list[EmailStr] = Field(min_length=1, max_length=25)
    message: str = Field(min_length=1, max_length=1000)
    confirms_permission: Literal[True]


# Per-process limit; move to Redis before running several workers.
recent: dict[str, deque] = defaultdict(deque)


def rate_limit(request: Request, token: str, limit: int = 10, bucket: str = "submit") -> None:
    now = monotonic()
    hits = recent[f"{bucket}:{request.client.host}:{token}"]
    while hits and now - hits[0] > 60:
        hits.popleft()
    if len(hits) >= limit:
        raise HTTPException(429, "Too many requests. Please try again in a minute.")
    hits.append(now)


def limit_submissions(request: Request, token: str) -> None:
    rate_limit(request, token)


class SubmissionCreate(Strict):
    website: str = Field(default="", max_length=200)
    ref: str | None = Field(default=None, max_length=32)
    name: str | None = Field(default=None, max_length=150)
    email: EmailStr | None = None
    answers: dict[int, str | list[str]] = Field(max_length=60)
    consent_internal: Literal[True]
    consent_publish: bool = False


def form_shares(form: FeedbackForm, db: Session) -> list[dict]:
    rows = (
        db.query(FormShare, SocialConnection)
        .join(SocialConnection, SocialConnection.id == FormShare.connection_id)
        .filter(FormShare.form_id == form.id)
        .order_by(FormShare.id)
        .all()
    )
    return [
        {
            "id": share.id,
            "connection_id": share.connection_id,
            "provider": connection.provider,
            "connection_name": connection.name,
            "status": share.status,
            "external_post_id": share.external_post_id,
            "post_url": share.post_url,
            "published_at": as_utc(share.published_at).isoformat()
            if share.published_at
            else None,
            "last_error": share.last_error,
        }
        for share, connection in rows
    ]


def form_data(form: FeedbackForm, db: Session | None = None) -> dict:
    keys = ("id", "project_id", "title", "description", "status", "public_token", "questions", "branding", "kind")
    data = {key: getattr(form, key) for key in keys}
    data["shares"] = form_shares(form, db) if db is not None else []
    return data


@router.get("/forms")
def list_forms(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    forms = db.query(FeedbackForm).filter_by(organization_id=membership.organization_id)
    counts = dict(
        db.query(FeedbackSubmission.form_id, func.count())
        .filter(FeedbackSubmission.organization_id == membership.organization_id)
        .group_by(FeedbackSubmission.form_id)
        .all()
    )
    return [{**form_data(form, db), "responses": counts.get(form.id, 0)} for form in forms.order_by(FeedbackForm.id.desc())]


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
    return form_data(form, db)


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
    return form_data(form, db)


@router.put("/forms/{form_id}")
def update_draft(
    form_id: int,
    data: FormCreate,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    form = db.query(FeedbackForm).filter_by(id=form_id, organization_id=membership.organization_id).first()
    if form is None:
        raise HTTPException(404, "Form not found.")
    if form.status != "draft":
        raise HTTPException(409, "Only drafts can be edited.")
    find_project(data.project_id, membership.organization_id, db)
    for key, value in data.model_dump().items():
        setattr(form, key, value)
    db.commit()
    return form_data(form, db)


@router.post("/forms/{form_id}/share")
def share_form(
    form_id: int,
    data: ShareRequest,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    form = db.query(FeedbackForm).filter_by(id=form_id, organization_id=membership.organization_id).first()
    if form is None:
        raise HTTPException(404, "Form not found.")
    if form.status != "published":
        raise HTTPException(409, "Publish this form before sharing it.")

    connection_ids = list(dict.fromkeys(data.connection_ids))
    if data.all_connections:
        connections = (
            db.query(SocialConnection)
            .filter(SocialConnection.organization_id == membership.organization_id)
            .order_by(SocialConnection.id)
            .all()
        )
    elif connection_ids:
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
    else:
        raise HTTPException(422, "Choose at least one connected account to share to.")

    if not connections:
        raise HTTPException(422, "Connect a social account before sharing this form.")

    summary = publish_form(db, form, connections, message=data.message)
    db.refresh(form)
    return {**form_data(form, db), "share_summary": summary}


@router.post("/forms/{form_id}/email-invitations", status_code=202)
def email_form_invitations(
    form_id: int,
    data: EmailInviteRequest,
    request: Request,
    membership: OrganizationMember = Depends(can_write),
    db: Session = Depends(get_db),
):
    form = db.query(FeedbackForm).filter_by(id=form_id, organization_id=membership.organization_id).first()
    if form is None:
        raise HTTPException(404, "Form not found.")
    if form.status != "published":
        raise HTTPException(409, "Publish this form before emailing invitations.")
    if not smtp_configured():
        raise HTTPException(503, "Email sending is not available right now. Please try again later.")
    rate_limit(request, f"org:{membership.organization_id}", limit=3, bucket="email-invite")

    recipients = list(dict.fromkeys(str(email).strip().lower() for email in data.recipients))
    if len(recipients) > 25:
        raise HTTPException(422, "Send invitations to 25 people or fewer at a time.")
    body = f"{data.message.strip()}\n\nOpen the form: {settings.FRONTEND_URL.rstrip('/')}/f/{form.public_token}\n\nYou received this one-time form invitation from a Voquora workspace."
    for recipient in recipients:
        queue_email(db, membership.organization_id, recipient, form.title, body)
    db.commit()
    return {"queued": len(recipients)}


def is_valid(question: dict, value) -> bool:
    kind = question["type"]
    if kind == "multi":
        return isinstance(value, list) and len(value) == len(set(value)) and set(value) <= set(question["options"])
    if not isinstance(value, str) or len(value) > 5000:
        return False
    try:
        if kind == "number":
            return abs(float(value)) < float("inf")
        if kind == "date":
            date.fromisoformat(value)
    except ValueError:
        return False
    allowed = {"rating": numbers(question.get("scale", 5)), "range": question["options"], "yes_no": ["Yes", "No"], "choice": question["options"], "dropdown": question["options"]}.get(kind)
    return allowed is None or value in allowed


def search_text(name: str | None, email: str | None, answers: list[dict]) -> str:
    values = [name, email]
    for item in answers:
        value = item["answer"]
        values.extend(value if isinstance(value, list) else [value])
    return "\n".join(v for v in values if v).lower()


def derived(answers: list[dict]) -> dict:
    """Stored beside the answers so thousands of responses can be filtered and counted quickly."""
    scores = []
    for item in answers:
        if item["type"] == "rating":
            try:
                scores.append(int(item["answer"]) / (item.get("scale") or 5))
            except (TypeError, ValueError):
                pass
    return {"score": sum(scores) / len(scores) if scores else None, "has_comment": any(a["type"] in ("text", "long_text") for a in answers)}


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
        "branding": form.branding,
        "allow_anonymous": allows_anonymous(form, db),
    }


@router.post("/public/forms/{token}/submissions", status_code=201, dependencies=[Depends(limit_submissions)])
def submit(token: str, data: SubmissionCreate, db: Session = Depends(get_db)):
    form = open_form(token, db)

    # Hidden field that only bots fill in.
    if data.website:
        return {"message": "Thank you for your feedback."}

    if not data.name and not allows_anonymous(form, db):
        raise HTTPException(422, "Please enter your name.")

    if any(index not in range(len(form.questions)) for index in data.answers):
        raise HTTPException(422, "Unknown question.")

    answers = []
    given: dict[str, str | list[str]] = {}
    section = None
    for index, question in enumerate(form.questions):
        if question["type"] == "section":
            section = question["label"]
            continue

        rule = question.get("show_if")
        if rule:
            previous = given.get(rule["question"], [])
            if rule["equals"] not in (previous if isinstance(previous, list) else [previous]):
                continue

        value = data.answers.get(index, "")
        if isinstance(value, str):
            value = value.strip()
        if not value:
            if question["required"]:
                raise HTTPException(422, f"Please answer: {question['label']}")
            continue

        if not is_valid(question, value):
            raise HTTPException(422, f"Invalid answer: {question['label']}")

        given[question.get("id", "")] = value
        extra = {"scale": question.get("scale", 5)} if question["type"] == "rating" else {}
        answers.append({**extra, "section": section, "question": question["label"], "type": question["type"], "answer": value})

    if not answers:
        raise HTTPException(422, "Please answer at least one question.")

    link = None
    if data.ref:
        link = (
            db.query(CampaignLink)
            .join(Campaign)
            .filter(CampaignLink.token == data.ref, Campaign.organization_id == form.organization_id)
            .first()
        )

    submission = FeedbackSubmission(
        link_id=link.id if link else None,
        organization_id=form.organization_id,
        form_id=form.id,
        respondent_name=data.name or None,
        respondent_email=data.email,
        answers=answers,
        search_text=search_text(data.name, data.email, answers),
        **derived(answers),
        consent_internal=data.consent_internal,
        consent_publish=data.consent_publish,
    )
    db.add(submission)
    db.flush()
    first_text = next(
        (
            answer["answer"]
            for answer in answers
            if answer["type"] in ("text", "long_text") and isinstance(answer["answer"], str)
        ),
        None,
    )
    notify(
        db,
        form.organization_id,
        "response.new",
        f"New response: {form.title}",
        first_text or "A new response was submitted. Open the inbox to read it.",
        "/responses",
        f"response:{submission.id}",
    )
    db.commit()
    return {"message": "Thank you for your feedback."}
