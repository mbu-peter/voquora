"""link reputation sources and mentions to campaigns

Revision ID: c4e8a1f2d6b7
Revises: a9c4e2f6b1d3
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c4e8a1f2d6b7"
down_revision: Union[str, Sequence[str], None] = "a9c4e2f6b1d3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("reputation_sources") as batch_op:
        batch_op.add_column(sa.Column("campaign_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_reputation_sources_campaign_id", ["campaign_id"])
        batch_op.create_foreign_key(
            "fk_reputation_sources_campaign_id_campaigns",
            "campaigns",
            ["campaign_id"],
            ["id"],
            ondelete="SET NULL",
        )
    with op.batch_alter_table("reputation_mentions") as batch_op:
        batch_op.add_column(sa.Column("campaign_id", sa.Integer(), nullable=True))
        batch_op.create_index("ix_reputation_mentions_campaign_id", ["campaign_id"])
        batch_op.create_foreign_key(
            "fk_reputation_mentions_campaign_id_campaigns",
            "campaigns",
            ["campaign_id"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    with op.batch_alter_table("reputation_mentions") as batch_op:
        batch_op.drop_constraint("fk_reputation_mentions_campaign_id_campaigns", type_="foreignkey")
        batch_op.drop_index("ix_reputation_mentions_campaign_id")
        batch_op.drop_column("campaign_id")
    with op.batch_alter_table("reputation_sources") as batch_op:
        batch_op.drop_constraint("fk_reputation_sources_campaign_id_campaigns", type_="foreignkey")
        batch_op.drop_index("ix_reputation_sources_campaign_id")
        batch_op.drop_column("campaign_id")
