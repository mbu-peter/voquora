"""add social connections and OAuth state

Revision ID: f4c2a8d6e1b9
Revises: e5b3a9c1d7f4
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f4c2a8d6e1b9"
down_revision: Union[str, Sequence[str], None] = "e5b3a9c1d7f4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "social_connections",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("campaign_id", sa.Integer(), nullable=True),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("external_account_id", sa.String(length=200), nullable=False),
        sa.Column("name", sa.String(length=160), nullable=False),
        sa.Column("handle", sa.String(length=160), nullable=True),
        sa.Column("access_token", sa.Text(), nullable=True),
        sa.Column("refresh_token", sa.Text(), nullable=True),
        sa.Column("token_expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("scopes", sa.String(length=1000), nullable=True),
        sa.Column("provider_metadata", sa.JSON(), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column("needs_reconnect", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("last_synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=500), nullable=True),
        sa.Column("created_by_user_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["campaign_id"], ["campaigns.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["created_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "organization_id",
            "provider",
            "external_account_id",
            name="uq_social_connections_org_provider_account",
        ),
    )
    op.create_index("ix_social_connections_organization_id", "social_connections", ["organization_id"])
    op.create_index("ix_social_connections_campaign_id", "social_connections", ["campaign_id"])
    op.create_index("ix_social_connections_org_active", "social_connections", ["organization_id", "is_active"])

    op.create_table(
        "oauth_states",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("state_hash", sa.String(length=64), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("code_verifier", sa.String(length=200), nullable=True),
        sa.Column("campaign_id", sa.Integer(), nullable=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["campaign_id"], ["campaigns.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("state_hash"),
    )
    op.create_index("ix_oauth_states_organization_id", "oauth_states", ["organization_id"])
    op.create_index("ix_oauth_states_expires", "oauth_states", ["expires_at"])

    with op.batch_alter_table("reputation_mentions") as batch_op:
        batch_op.add_column(sa.Column("connection_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_reputation_mentions_connection_id", ["connection_id"])
        batch_op.create_foreign_key(
            "fk_reputation_mentions_connection_id_social_connections",
            "social_connections",
            ["connection_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("reputation_mentions") as batch_op:
        batch_op.drop_constraint(
            "fk_reputation_mentions_connection_id_social_connections",
            type_="foreignkey",
        )
        batch_op.drop_index("ix_reputation_mentions_connection_id")
        batch_op.drop_column("connection_id")

    op.drop_index("ix_oauth_states_expires", table_name="oauth_states")
    op.drop_index("ix_oauth_states_organization_id", table_name="oauth_states")
    op.drop_table("oauth_states")

    op.drop_index("ix_social_connections_org_active", table_name="social_connections")
    op.drop_index("ix_social_connections_campaign_id", table_name="social_connections")
    op.drop_index("ix_social_connections_organization_id", table_name="social_connections")
    op.drop_table("social_connections")
