"""add coarse location fields to leads

Revision ID: b7d2e4f6a8c1
Revises: a3c9e7f1b2d4
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "b7d2e4f6a8c1"
down_revision: Union[str, Sequence[str], None] = "a3c9e7f1b2d4"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("leads") as batch_op:
        batch_op.add_column(sa.Column("country", sa.String(length=60), nullable=True))
        batch_op.add_column(sa.Column("region", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("city", sa.String(length=100), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("leads") as batch_op:
        batch_op.drop_column("city")
        batch_op.drop_column("region")
        batch_op.drop_column("country")
