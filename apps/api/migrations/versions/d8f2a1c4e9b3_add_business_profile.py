"""add business profile fields to workspace settings

Revision ID: d8f2a1c4e9b3
Revises: c4e8a1f2d6b7
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "d8f2a1c4e9b3"
down_revision: Union[str, Sequence[str], None] = "c4e8a1f2d6b7"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("workspace_settings") as batch_op:
        batch_op.add_column(
            sa.Column("business_description", sa.Text(), nullable=True)
        )
        batch_op.add_column(
            sa.Column("target_audience", sa.Text(), nullable=True)
        )
        batch_op.add_column(sa.Column("offerings", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("workspace_settings") as batch_op:
        batch_op.drop_column("offerings")
        batch_op.drop_column("target_audience")
        batch_op.drop_column("business_description")
