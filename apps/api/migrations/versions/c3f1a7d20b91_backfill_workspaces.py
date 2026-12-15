"""lowercase emails and give existing users a workspace

Revision ID: c3f1a7d20b91
Revises: 9b2efafb48c7
"""

import secrets

from alembic import op
import sqlalchemy as sa

revision = "c3f1a7d20b91"
down_revision = "9b2efafb48c7"
branch_labels = None
depends_on = None


def upgrade() -> None:
    db = op.get_bind()

    duplicates = db.execute(
        sa.text("SELECT lower(email) FROM users GROUP BY lower(email) HAVING count(*) > 1")
    ).scalars().all()

    if duplicates:
        raise RuntimeError(f"Resolve duplicate accounts first: {duplicates}")

    db.execute(sa.text("UPDATE users SET email = lower(email)"))

    users = db.execute(
        sa.text(
            "SELECT id, full_name FROM users WHERE id NOT IN "
            "(SELECT user_id FROM organization_members)"
        )
    ).all()

    for user_id, full_name in users:
        slug = f"workspace-{secrets.token_hex(8)}"
        db.execute(
            sa.text(
                "INSERT INTO organizations (name, slug, status) "
                "VALUES (:name, :slug, 'active')"
            ),
            {"name": f"{full_name[:130]}'s workspace", "slug": slug},
        )
        organization_id = db.execute(
            sa.text("SELECT id FROM organizations WHERE slug = :slug"),
            {"slug": slug},
        ).scalar_one()
        db.execute(
            sa.text(
                "INSERT INTO organization_members (organization_id, user_id, role) "
                "VALUES (:org, :user, 'owner')"
            ),
            {"org": organization_id, "user": user_id},
        )
        db.execute(
            sa.text(
                "INSERT INTO workspace_settings "
                "(organization_id, timezone, language, allow_anonymous_feedback) "
                "VALUES (:org, 'Africa/Nairobi', 'en', :anonymous)"
            ),
            {"org": organization_id, "anonymous": True},
        )


def downgrade() -> None:
    pass
