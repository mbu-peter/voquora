import csv
import io
from collections import Counter
from datetime import datetime, timedelta, timezone
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, case, extract, func
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_membership, require_roles
from app.db.database import get_db
from app.models.form import FeedbackForm, FeedbackSubmission as Submission
from app.models.membership import OrganizationMember
from app.models.studio import ContentAsset

router = APIRouter(prefix="/responses", tags=["Responses"])


def as_utc(value):
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# Same bands as the Insights page.
MOODS = {
    "happy": Submission.score >= 0.8,
    "okay": and_(Submission.score >= 0.6, Submission.score < 0.8),
    "unhappy": Submission.score < 0.6,
    "none": Submission.score.is_(None),
}


def filtered(
    form_id: int | None = None,
    q: str = Query(default="", max_length=100),
    consent: Literal["all", "publish", "internal"] = "all",
    mood: Literal["happy", "okay", "unhappy", "none"] | None = None,
    unread: bool = False,
    comment: bool = False,
    days: Annotated[int | None, Query(ge=1, le=3650)] = None,
    month: Annotated[str | None, Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")] = None,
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
    if mood:
        query = query.filter(MOODS[mood])
    if unread:
        query = query.filter(Submission.reviewed_at.is_(None))
    if comment:
        query = query.filter(Submission.has_comment.is_(True))
    if days:
        query = query.filter(Submission.submitted_at >= datetime.now(timezone.utc) - timedelta(days=days))
    if month:
        year, number = map(int, month.split("-"))
        query = query.filter(extract("year", Submission.submitted_at) == year, extract("month", Submission.submitted_at) == number)

    return query


def mood_of(score: float | None) -> str:
    return "none" if score is None else "happy" if score >= 0.8 else "okay" if score >= 0.6 else "unhappy"


@router.get("")
def list_responses(
    offset: int = Query(default=0, ge=0),
    limit: int = Query(default=20, ge=1, le=100),
    query=Depends(filtered),
):
    total = query.count()
    publishable = query.filter(Submission.consent_publish.is_(True)).count()
    unread = query.filter(Submission.reviewed_at.is_(None)).count()
    unhappy = query.filter(MOODS["unhappy"]).count()
    rows = query.order_by(Submission.id.desc()).offset(offset).limit(limit).all()

    return {
        "total": total,
        "publishable": publishable,
        "unread": unread,
        "unhappy": unhappy,
        "items": [
            {
                "id": s.id,
                "form_title": title,
                "name": s.respondent_name,
                "email": s.respondent_email,
                "answers": s.answers,
                "consent_publish": s.consent_publish,
                "submitted_at": as_utc(s.submitted_at),
                "mood": mood_of(s.score),
                "read": s.reviewed_at is not None,
            }
            for s, title in rows
        ],
    }


@router.get("/groups")
def group_responses(by: Literal["form", "mood", "month", "person"] = "form", query=Depends(filtered)):
    totals = (
        func.count(Submission.id),
        func.sum(case((MOODS["unhappy"], 1), else_=0)),
        func.sum(case((Submission.reviewed_at.is_(None), 1), else_=0)),
        func.avg(Submission.score),
    )
    if by == "form":
        keys, order = (Submission.form_id, FeedbackForm.title), (totals[0].desc(),)
    elif by == "mood":
        keys, order = (case((MOODS["happy"], "happy"), (MOODS["okay"], "okay"), (MOODS["unhappy"], "unhappy"), else_="none"),), (totals[0].desc(),)
    elif by == "month":
        keys = (extract("year", Submission.submitted_at), extract("month", Submission.submitted_at))
        order = (keys[0].desc(), keys[1].desc())
    else:
        query = query.filter(Submission.respondent_email.isnot(None))
        keys, order = (func.lower(Submission.respondent_email),), (totals[0].desc(),)
    rows = query.with_entities(*keys, *totals).group_by(*keys).order_by(*order).limit(100).all()

    def describe(row):
        if by == "form":
            return str(row[0]), row[1]
        if by == "month":
            key = f"{int(row[0])}-{int(row[1]):02d}"
            return key, key
        return row[0], row[0]

    return [
        {"key": key, "label": label, "count": row[-4], "unhappy": row[-3] or 0, "unread": row[-2] or 0, "score": None if row[-1] is None else round(100 * row[-1])}
        for row in rows
        for key, label in [describe(row)]
    ]


@router.get("/summary")
def summarise_form(form_id: int, query=Depends(filtered)):
    """Answer counts per question. Reads in batches so large forms do not fill memory."""
    questions: dict[str, dict] = {}
    total = 0
    for submission, _ in query.order_by(Submission.id.desc()).yield_per(500):
        total += 1
        for item in submission.answers:
            entry = questions.setdefault(item["question"], {"question": item["question"], "type": item["type"], "answered": 0, "counts": Counter(), "samples": []})
            entry["answered"] += 1
            if item["type"] in ("text", "long_text"):
                if len(entry["samples"]) < 5:
                    entry["samples"].append(item["answer"])
            elif item["type"] != "date":
                entry["counts"].update(item["answer"] if isinstance(item["answer"], list) else [item["answer"]])
    return {"total": total, "questions": [{**q, "counts": q["counts"].most_common(12)} for q in questions.values()]}


class ReviewRequest(BaseModel):
    ids: list[int] | None = Field(default=None, max_length=500)  # none means everything that matches
    read: bool = True


@router.post("/review")
def review_responses(data: ReviewRequest, query=Depends(filtered), db: Session = Depends(get_db)):
    matching = query.with_entities(Submission.id)
    if data.ids is not None:
        matching = matching.filter(Submission.id.in_(data.ids))
    changed = db.query(Submission).filter(Submission.id.in_(matching.subquery().select())).update(
        {"reviewed_at": datetime.now(timezone.utc) if data.read else None}, synchronize_session=False
    )
    db.commit()
    return {"changed": changed}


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
