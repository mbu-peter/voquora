"""Share published surveys/forms to selected connected social accounts."""

from datetime import datetime, timezone
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.integrations import social_providers
from app.integrations.social_providers import ProviderAuthError, ProviderError
from app.models.form import FeedbackForm, FormShare
from app.models.reputation import SocialConnection
from app.services.social_connections import ensure_fresh_token


def _now() -> datetime:
    return datetime.now(timezone.utc)


def form_public_url(form: FeedbackForm) -> str:
    base = (settings.FRONTEND_URL or "http://localhost:3000").rstrip("/")
    return f"{base}/f/{form.public_token}"


def render_share_text(
    form: FeedbackForm, url: str, message: str | None = None
) -> str:
    if message and message.strip():
        text = message.strip()
    else:
        parts = [form.title]
        if form.description and form.description.strip():
            parts.append(form.description.strip())
        text = "\n\n".join(parts)
    if url not in text:
        text = f"{text}\n\n{url}"
    return text[:5000]


def publish_form(
    db: Session,
    form: FeedbackForm,
    connections: list[SocialConnection],
    *,
    message: str | None = None,
) -> dict[str, Any]:
    """Publish a form link to each selected connected account.

    Each request re-shares the form and updates the latest share state for the
    selected accounts. Provider failures are stored per account so one failing
    network does not block the others.
    """
    url = form_public_url(form)
    text = render_share_text(form, url, message)
    existing_rows = {
        row.connection_id: row
        for row in db.query(FormShare).filter_by(form_id=form.id).all()
    }
    summary: dict[str, Any] = {"published": 0, "failed": 0, "results": []}

    for connection in connections:
        row = existing_rows.get(connection.id)
        if row is None:
            row = FormShare(
                form_id=form.id,
                connection_id=connection.id,
                status="pending",
            )
            db.add(row)
            db.flush()
            existing_rows[connection.id] = row

        if not connection.is_active or connection.needs_reconnect:
            row.status = "failed"
            row.last_error = (
                connection.last_error
                or "This account is paused or disconnected. Reconnect it to share this form."
            )[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )
            continue

        row.content = text
        try:
            token = ensure_fresh_token(db, connection)
            outcome = social_providers.publish_post(
                connection,
                token,
                text=text,
                link=url,
            )
            row.status = "published"
            row.external_post_id = str(outcome.get("external_id") or "")[:300] or None
            post_url = outcome.get("url")
            row.post_url = (
                str(post_url)[:1000] if isinstance(post_url, str) and post_url else None
            )
            row.published_at = _now()
            row.last_error = None
            summary["published"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "published",
                    "post_url": row.post_url,
                }
            )
        except ProviderAuthError as exc:
            connection.needs_reconnect = True
            connection.last_error = str(exc)[:500]
            row.status = "failed"
            row.last_error = str(exc)[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )
        except ProviderError as exc:
            row.status = "failed"
            row.last_error = str(exc)[:500]
            summary["failed"] += 1
            summary["results"].append(
                {
                    "connection_id": connection.id,
                    "status": "failed",
                    "detail": row.last_error,
                }
            )

    db.commit()
    return summary
