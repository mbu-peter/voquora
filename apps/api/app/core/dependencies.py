
import jwt

from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.database import get_db
from app.models.membership import OrganizationMember
from app.models.user import User
from app.services.billing import current_plan

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    token = (
        credentials.credentials
        if credentials
        else request.cookies.get("voquora_access_token")
    )

    if not token:
        raise unauthorized

    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )

        subject = payload.get("sub")

        if subject is None:
            raise unauthorized

        user_id = int(subject)

    except (jwt.InvalidTokenError, ValueError, TypeError):
        raise unauthorized

    user = db.query(User).filter(User.id == user_id).first()

    if user is None or not user.is_active:
        raise unauthorized

    return user


def get_current_membership(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> OrganizationMember:
    membership = (
        db.query(OrganizationMember)
        .filter(OrganizationMember.user_id == user.id)
        .order_by(OrganizationMember.id)
        .first()
    )

    if membership is None or membership.organization.status != "active":
        raise HTTPException(status_code=403, detail="No active workspace.")

    return membership


def require_roles(*roles: str):
    def check(
        membership: OrganizationMember = Depends(get_current_membership),
    ) -> OrganizationMember:
        if membership.role not in roles:
            raise HTTPException(status_code=403, detail="Insufficient permissions.")
        return membership

    return check


def require_plan(*plans: str):
    """Use on paid routes: Depends(require_plan("pro", "business"))."""

    def check(
        membership: OrganizationMember = Depends(get_current_membership),
        db: Session = Depends(get_db),
    ) -> OrganizationMember:
        if current_plan(db, membership.organization_id) not in plans:
            raise HTTPException(status_code=402, detail="Upgrade your plan to use this.")
        return membership

    return check
