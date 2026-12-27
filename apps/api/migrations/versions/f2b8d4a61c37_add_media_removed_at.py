"""add media removed_at

Revision ID: f2b8d4a61c37
Revises: e4a7c19d2b50
"""
from alembic import op
import sqlalchemy as sa

revision = "f2b8d4a61c37"
down_revision = "e4a7c19d2b50"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("media_assets", sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("media_assets", "removed_at")
