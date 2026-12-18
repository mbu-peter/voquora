from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.api.v1.responses import as_utc
from app.core.dependencies import get_current_membership
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.notification import Notification

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def notification_data(item: Notification) -> dict:
    return {
        "id": item.id,
        "kind": item.kind,
        "title": item.title,
        "body": item.body,
        "link": item.link,
        "is_read": item.is_read,
        "created_at": as_utc(item.created_at),
    }


def find_notification(
    notification_id: int, organization_id: int, db: Session
) -> Notification:
    item = db.query(Notification).filter_by(
        id=notification_id, organization_id=organization_id
    ).first()
    if item is None:
        raise HTTPException(status_code=404, detail="Notification not found.")
    return item


@router.get("")
def list_notifications(
    unread_only: bool = False,
    limit: int = Query(default=20, ge=1, le=50),
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    base = db.query(Notification).filter(
        Notification.organization_id == membership.organization_id
    )
    unread_count = base.filter(Notification.is_read.is_(False)).count()
    query = base.filter(Notification.is_read.is_(False)) if unread_only else base
    rows = query.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit).all()
    return {"items": [notification_data(row) for row in rows], "unread_count": unread_count}


@router.post("/read-all")
def mark_all_read(
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    rows = db.query(Notification).filter(
        Notification.organization_id == membership.organization_id,
        Notification.is_read.is_(False),
    ).all()
    for row in rows:
        row.is_read = True
    db.commit()
    return {"updated": len(rows)}


@router.post("/{notification_id}/read")
def mark_read(
    notification_id: int,
    membership: OrganizationMember = Depends(get_current_membership),
    db: Session = Depends(get_db),
):
    item = find_notification(notification_id, membership.organization_id, db)
    item.is_read = True
    db.commit()
    db.refresh(item)
    return notification_data(item)
