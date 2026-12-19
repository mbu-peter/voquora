"""Turns form replies, leads and social mentions into one stored signal stream."""

import hashlib
import re

from sqlalchemy import and_, exists
from sqlalchemy.orm import Session

from app.models.form import FeedbackForm, FeedbackSubmission
from app.models.lead import Lead
from app.models.loop import Signal
from app.models.reputation import ReputationMention
from app.services.ai import redact


def content_hash(text: str) -> str:
    return hashlib.sha256(re.sub(r"\W+", " ", text.lower()).strip().encode()).hexdigest()[:32]


def form_text(answers: list[dict]) -> tuple[str, int | None]:
    parts, ratings = [], []
    for answer in answers:
        value = answer.get("answer")
        if answer.get("type") in ("text", "long_text") and isinstance(value, str) and value.strip():
            parts.append(value.strip())
        elif answer.get("type") == "rating":
            try:
                ratings.append(int(value) / answer.get("scale", 5))
            except (TypeError, ValueError):
                pass
    return " | ".join(parts), round(100 * sum(ratings) / len(ratings)) if ratings else None


def missing(model, source: str):
    return ~exists().where(and_(Signal.organization_id == model.organization_id, Signal.source == source, Signal.source_id == model.id))


def sync_signals(db: Session, limit: int = 300) -> int:
    """Pull-based and idempotent, so ingestion code elsewhere never has to change."""
    added = 0
    rows = (
        db.query(FeedbackSubmission, FeedbackForm.title)
        .join(FeedbackForm, FeedbackForm.id == FeedbackSubmission.form_id)
        .filter(missing(FeedbackSubmission, "form"))
        .order_by(FeedbackSubmission.id)
        .limit(limit)
    )
    for item, title in rows:
        text, rating = form_text(item.answers)
        if text or rating is not None:
            text = redact(text)[:1500]
            db.add(Signal(organization_id=item.organization_id, source="form", source_id=item.id, label=title, text=text, content_hash=content_hash(text), rating_pct=rating, happened_at=item.submitted_at))
            added += 1
    for item in db.query(Lead).filter(missing(Lead, "lead")).order_by(Lead.id).limit(limit):
        text = redact(item.message or "")[:1500]
        db.add(Signal(organization_id=item.organization_id, source="lead", source_id=item.id, label="Website lead", text=text, content_hash=content_hash(text), happened_at=item.created_at))
        added += 1
    for item in db.query(ReputationMention).filter(missing(ReputationMention, "mention")).order_by(ReputationMention.id).limit(limit):
        text = redact(item.content or "")[:1500]
        db.add(Signal(organization_id=item.organization_id, source="mention", source_id=item.id, label=item.provider, text=text, content_hash=content_hash(text), happened_at=item.published_at))
        added += 1
    db.commit()
    return added
