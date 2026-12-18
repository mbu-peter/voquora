"""add campaign social accounts

Revision ID: b7e3d9c2a4f1
Revises: f4c2a8d6e1b9
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7e3d9c2a4f1"
down_revision: Union[str, Sequence[str], None] = "f4c2a8d6e1b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "campaign_social_accounts",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("campaign_id", sa.Integer(), nullable=False),
        sa.Column("connection_id", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default="pending",
            nullable=False,
        ),
        sa.Column("external_post_id", sa.String(length=300), nullable=True),
        sa.Column("post_url", sa.String(length=1000), nullable=True),
        sa.Column("content", sa.Text(), nullable=True),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=500), nullable=True),
        sa.Column("metrics", sa.JSON(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["campaign_id"], ["campaigns.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(
            ["connection_id"], ["social_connections.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "campaign_id",
            "connection_id",
            name="uq_campaign_social_accounts_campaign_connection",
        ),
    )
    op.create_index(
        "ix_campaign_social_accounts_campaign_id",
        "campaign_social_accounts",
        ["campaign_id"],
    )
    op.create_index(
        "ix_campaign_social_accounts_connection_id",
        "campaign_social_accounts",
        ["connection_id"],
    )
    # Preserve accounts that were attributed directly to a campaign before this table.
    op.execute(
        """
        INSERT INTO campaign_social_accounts
            (campaign_id, connection_id, status, content, created_at, updated_at)
        SELECT campaign_id, id, 'pending', NULL, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
        FROM social_connections
        WHERE campaign_id IS NOT NULL
        """
    )


def downgrade() -> None:
    op.drop_index(
        "ix_campaign_social_accounts_connection_id",
        table_name="campaign_social_accounts",
    )
    op.drop_index(
        "ix_campaign_social_accounts_campaign_id",
        table_name="campaign_social_accounts",
    )
    op.drop_table("campaign_social_accounts")
