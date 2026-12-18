"""add coarse visitor location to website events

Revision ID: f3b8c6d1a2e4
Revises: e7a1c3d5f9b2
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f3b8c6d1a2e4"
down_revision: Union[str, Sequence[str], None] = "e7a1c3d5f9b2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("website_events") as batch_op:
        batch_op.add_column(sa.Column("country", sa.String(length=60), nullable=True))
        batch_op.add_column(sa.Column("region", sa.String(length=80), nullable=True))
        batch_op.add_column(sa.Column("city", sa.String(length=100), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("website_events") as batch_op:
        batch_op.drop_column("city")
        batch_op.drop_column("region")
        batch_op.drop_column("country")
