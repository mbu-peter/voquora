"""add brand voice fields to workspace settings

Revision ID: a3c9e7f1b2d4
Revises: f8a1c3e5d7b9
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a3c9e7f1b2d4"
down_revision: Union[str, Sequence[str], None] = "f8a1c3e5d7b9"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("workspace_settings") as batch_op:
        batch_op.add_column(
            sa.Column("brand_tone", sa.String(length=160), nullable=True)
        )
        batch_op.add_column(
            sa.Column("brand_keywords", sa.Text(), nullable=True)
        )
        batch_op.add_column(
            sa.Column("brand_avoid", sa.Text(), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("workspace_settings") as batch_op:
        batch_op.drop_column("brand_avoid")
        batch_op.drop_column("brand_keywords")
        batch_op.drop_column("brand_tone")
