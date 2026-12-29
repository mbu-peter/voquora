"""add subscriptions

Revision ID: a9c4e2f7b1d3
Revises: f2b8d4a61c37
"""
import sqlalchemy as sa
from alembic import op

revision = "a9c4e2f7b1d3"
down_revision = "f2b8d4a61c37"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "subscriptions",
        sa.Column("organization_id", sa.Integer(), sa.ForeignKey("organizations.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("provider_subscription_id", sa.String(80), nullable=False, unique=True),
        sa.Column("plan", sa.String(30), nullable=False),
        sa.Column("status", sa.String(30), nullable=False),
        sa.Column("paid_until", sa.DateTime(timezone=True)),
        sa.Column("last_event_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade():
    op.drop_table("subscriptions")
