import csv
import io
from datetime import timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission as Submission
from app.models.membership import OrganizationMember
from app.models.studio import ContentAsset

router = APIRouter(prefix="/responses", tags=["Responses"])


def as_utc(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def filtered(
    form_id: int | None = None,
    q: str = Query(default="", max_length=100),
    consent: Literal["all", "publish", "internal"] = "all",
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    query = (
        db.query(Submission, FeedbackForm.title)
        .join(FeedbackForm, FeedbackForm.id == Submission.form_id)
        .filter(Submission.organization_id == membership.organization_id)
    )

    if membership.role == "marketing":
        query = query.filter(Submission.consent_publish.is_(True))
    if form_id is not None:
        query = query.filter(Submission.form_id == form_id)
    if consent != "all":
        query = query.filter(Submission.consent_publish.is_(consent == "publish"))
    if q.strip():
        query = query.filter(Submission.search_text.contains(q.strip().lower(), autoescape=True))

    return query


@router.get("")
def list_responses(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    query=Depends(filtered),
):
    total = query.count()
    publishable = query.filter(Submission.consent_publish.is_(True)).count()
    rows = query.order_by(Submission.id.desc()).offset(offset).limit(limit).all()

    return {
        "total": total,
        "publishable": publishable,
        "items": [
            {
                "id": s.id,
                "form_title": title,
                "name": s.respondent_name,
                "email": s.respondent_email,
                "answers": s.answers,
                "consent_publish": s.consent_publish,
                "submitted_at": as_utc(s.submitted_at),
            }
            for s, title in rows
        ],
    }


def safe_cell(value) -> str:
    text = ", ".join(value) if isinstance(value, list) else str(value or "")
    # Stop spreadsheets from running a response as a formula.
    return "'" + text if text.startswith(("=", "+", "-", "@", "\t", "\r")) else text


@router.get("/export")
def export_responses(query=Depends(filtered)):
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Response", "Submitted (UTC)", "Form", "Name", "Email", "Can be quoted", "Question", "Answer"])
    for s, title in query.order_by(Submission.id.desc()):
        for item in s.answers:
            cells = [s.id, as_utc(s.submitted_at).isoformat(), title, s.respondent_name, s.respondent_email,
                     "Yes" if s.consent_publish else "No", item["question"], item["answer"]]
            writer.writerow([safe_cell(c) for c in cells])
    return Response(
        "\ufeff" + output.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="responses.csv"'},
    )


@router.delete("/{response_id}", status_code=204)
def delete_response(
    response_id: int,
    membership: OrganizationMember = Depends(require_roles("owner", "admin")),
    db: Session = Depends(get_db),
):
    item = db.query(Submission).filter_by(id=response_id, organization_id=membership.organization_id).first()
    if item is None:
        raise HTTPException(404, "Response not found.")
    # Content made from this response must go with it.
    db.query(ContentAsset).filter_by(response_id=item.id).delete()
    db.delete(item)
    db.commit()
