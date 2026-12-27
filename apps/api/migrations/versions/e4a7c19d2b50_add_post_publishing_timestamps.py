"""add post publishing timestamps

Revision ID: e4a7c19d2b50
Revises: b784b5949854
"""
from alembic import op
import sqlalchemy as sa

revision = "e4a7c19d2b50"
down_revision = "b784b5949854"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("social_posts", sa.Column("queued_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("social_posts", sa.Column("started_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("social_posts", "started_at")
    op.drop_column("social_posts", "queued_at")
