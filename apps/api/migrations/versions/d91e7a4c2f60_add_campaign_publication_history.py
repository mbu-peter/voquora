"""add campaign publication history

Revision ID: d91e7a4c2f60
Revises: c6f25af9c417
Create Date: 2026-12-26
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d91e7a4c2f60"
down_revision: Union[str, Sequence[str], None] = "c6f25af9c417"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "campaign_publications",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("campaign_id", sa.Integer(), nullable=False),
        sa.Column("connection_id", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="published", nullable=False),
        sa.Column("external_post_id", sa.String(length=300), nullable=True),
        sa.Column("post_url", sa.String(length=1000), nullable=True),
        sa.Column("content", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=500), nullable=True),
        sa.Column("metrics", sa.JSON(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["campaign_id"], ["campaigns.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["connection_id"], ["social_connections.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    # Preserve existing latest-publication records when upgrading.
    op.execute(
        """
        INSERT INTO campaign_publications (
            campaign_id, connection_id, status, external_post_id, post_url,
            content, published_at, last_synced_at, last_error, metrics,
            created_at, updated_at
        )
        SELECT campaign_id, connection_id, status, external_post_id, post_url,
               content, published_at, last_synced_at, last_error, metrics,
               created_at, updated_at
        FROM campaign_social_accounts
        WHERE status = 'published' AND external_post_id IS NOT NULL
        """
    )
    op.create_index("ix_campaign_publications_campaign_id", "campaign_publications", ["campaign_id"])
    op.create_index("ix_campaign_publications_connection_id", "campaign_publications", ["connection_id"])
    op.create_index(
        "ix_campaign_publications_published_at",
        "campaign_publications",
        ["published_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_campaign_publications_sync", table_name="campaign_publications")
    op.drop_index("ix_campaign_publications_campaign_published", table_name="campaign_publications")
    op.drop_index("ix_campaign_publications_published_at", table_name="campaign_publications")
    op.drop_index("ix_campaign_publications_connection_id", table_name="campaign_publications")
    op.drop_index("ix_campaign_publications_campaign_id", table_name="campaign_publications")
    op.drop_table("campaign_publications")
