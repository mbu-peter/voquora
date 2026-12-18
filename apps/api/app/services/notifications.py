from sqlalchemy.orm import Session

from app.models.notification import Notification


def notify(
    db: Session,
    organization_id: int,
    kind: str,
    title: str,
    body: str | None = None,
    link: str | None = None,
    dedupe_key: str | None = None,
) -> Notification | None:
    """Queue an in-app notification, optionally once per dedupe key."""
    if dedupe_key:
        existing = db.query(Notification).filter_by(
            organization_id=organization_id, dedupe_key=dedupe_key[:120]
        ).first()
        if existing is not None:
            return None
    item = Notification(
        organization_id=organization_id,
        kind=kind,
        title=title[:160],
        body=body[:500] if body else None,
        link=link[:300] if link else None,
        dedupe_key=dedupe_key[:120] if dedupe_key else None,
    )
    db.add(item)
    return item
