"""add website properties and analytics events

Revision ID: 8e71c4a9d2f0
Revises: 46c08cb01779
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "8e71c4a9d2f0"
down_revision: Union[str, Sequence[str], None] = "46c08cb01779"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "website_properties",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("domain", sa.String(length=253), nullable=False),
        sa.Column("tracking_key", sa.String(length=64), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("organization_id", "domain", name="uq_website_property_organization_domain"),
    )
    op.create_index("ix_website_properties_organization_id", "website_properties", ["organization_id"])
    op.create_index("ix_website_properties_tracking_key", "website_properties", ["tracking_key"], unique=True)

    op.create_table(
        "website_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("property_id", sa.Integer(), nullable=False),
        sa.Column("event_name", sa.String(length=40), nullable=False),
        sa.Column("page_url", sa.String(length=2048), nullable=False),
        sa.Column("page_title", sa.String(length=300), nullable=True),
        sa.Column("referrer", sa.String(length=2048), nullable=True),
        sa.Column("session_id", sa.String(length=64), nullable=False),
        sa.Column("device", sa.String(length=20), nullable=False),
        sa.Column("utm_source", sa.String(length=150), nullable=True),
        sa.Column("utm_medium", sa.String(length=150), nullable=True),
        sa.Column("utm_campaign", sa.String(length=150), nullable=True),
        sa.Column("utm_term", sa.String(length=150), nullable=True),
        sa.Column("utm_content", sa.String(length=150), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["property_id"], ["website_properties.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_website_events_organization_id", "website_events", ["organization_id"])
    op.create_index("ix_website_events_property_id", "website_events", ["property_id"])
    op.create_index("ix_website_events_session_id", "website_events", ["session_id"])
    op.create_index("ix_website_events_created_at", "website_events", ["created_at"])
    op.create_index("ix_website_events_property_created", "website_events", ["property_id", "created_at"])
    op.create_index("ix_website_events_organization_name", "website_events", ["organization_id", "event_name"])


def downgrade() -> None:
    op.drop_index("ix_website_events_organization_name", table_name="website_events")
    op.drop_index("ix_website_events_property_created", table_name="website_events")
    op.drop_index("ix_website_events_created_at", table_name="website_events")
    op.drop_index("ix_website_events_session_id", table_name="website_events")
    op.drop_index("ix_website_events_property_id", table_name="website_events")
    op.drop_index("ix_website_events_organization_id", table_name="website_events")
    op.drop_table("website_events")
    op.drop_index("ix_website_properties_tracking_key", table_name="website_properties")
    op.drop_index("ix_website_properties_organization_id", table_name="website_properties")
    op.drop_table("website_properties")
