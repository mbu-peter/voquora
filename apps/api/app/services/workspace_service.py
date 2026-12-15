import re
import secrets

from sqlalchemy.orm import Session

from app.models.membership import OrganizationMember
from app.models.organization import Organization
from app.models.settings import WorkspaceSettings
from app.models.user import User


def make_slug(name: str) -> str:
    base = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")[:100] or "item"
    return f"{base}-{secrets.token_hex(4)}"


def create_workspace(user: User, db: Session) -> Organization:
    name = f"{user.full_name[:130]}'s workspace"
    organization = Organization(name=name, slug=make_slug(name))
    organization.settings = WorkspaceSettings()
    organization.memberships.append(OrganizationMember(user=user, role="owner"))
    db.add(organization)
    return organization
