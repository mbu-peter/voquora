"""add reputation sources and mentions

Revision ID: e7a1c3d5f9b2
Revises: a17c4d9b2e61
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e7a1c3d5f9b2"
down_revision: Union[str, Sequence[str], None] = "a17c4d9b2e61"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "reputation_sources",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("query", sa.String(length=200), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "organization_id",
            "provider",
            "query",
            name="uq_reputation_sources_org_provider_query",
        ),
    )
    op.create_index("ix_reputation_sources_organization_id", "reputation_sources", ["organization_id"])
    op.create_index("ix_reputation_sources_org_active", "reputation_sources", ["organization_id", "is_active"])

    op.create_table(
        "reputation_mentions",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("source_id", sa.Integer(), nullable=True),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("external_id", sa.String(length=300), nullable=False),
        sa.Column("kind", sa.String(length=20), server_default="mention", nullable=False),
        sa.Column("author_name", sa.String(length=150), nullable=True),
        sa.Column("author_handle", sa.String(length=150), nullable=True),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("url", sa.String(length=1000), nullable=True),
        sa.Column("rating", sa.Integer(), nullable=True),
        sa.Column("sentiment", sa.String(length=10), server_default="neutral", nullable=False),
        sa.Column("sentiment_score", sa.Float(), nullable=True),
        sa.Column("topics", sa.JSON(), nullable=True),
        sa.Column("status", sa.String(length=20), server_default="new", nullable=False),
        sa.Column("provider_data", sa.JSON(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.Column("ingested_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_id"], ["reputation_sources.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "organization_id",
            "provider",
            "external_id",
            name="uq_reputation_mentions_org_provider_external",
        ),
    )
    op.create_index("ix_reputation_mentions_organization_id", "reputation_mentions", ["organization_id"])
    op.create_index("ix_reputation_mentions_source_id", "reputation_mentions", ["source_id"])
    op.create_index("ix_reputation_mentions_org_published", "reputation_mentions", ["organization_id", "published_at"])
    op.create_index("ix_reputation_mentions_org_status", "reputation_mentions", ["organization_id", "status"])
    op.create_index("ix_reputation_mentions_org_sentiment", "reputation_mentions", ["organization_id", "sentiment"])


def downgrade() -> None:
    op.drop_index("ix_reputation_mentions_org_sentiment", table_name="reputation_mentions")
    op.drop_index("ix_reputation_mentions_org_status", table_name="reputation_mentions")
    op.drop_index("ix_reputation_mentions_org_published", table_name="reputation_mentions")
    op.drop_index("ix_reputation_mentions_source_id", table_name="reputation_mentions")
    op.drop_index("ix_reputation_mentions_organization_id", table_name="reputation_mentions")
    op.drop_table("reputation_mentions")
    op.drop_index("ix_reputation_sources_org_active", table_name="reputation_sources")
    op.drop_index("ix_reputation_sources_organization_id", table_name="reputation_sources")
    op.drop_table("reputation_sources")
