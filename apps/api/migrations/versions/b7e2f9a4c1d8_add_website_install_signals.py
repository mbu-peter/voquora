"""add website install signals

Revision ID: b7e2f9a4c1d8
Revises: a9d4e7b21f60
"""
from alembic import op
import sqlalchemy as sa

revision = "b7e2f9a4c1d8"
down_revision = "a9d4e7b21f60"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("website_properties", sa.Column("last_seen_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("website_properties", sa.Column("last_blocked_host", sa.String(253), nullable=True))


def downgrade() -> None:
    op.drop_column("website_properties", "last_blocked_host")
    op.drop_column("website_properties", "last_seen_at")
