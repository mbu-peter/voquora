"""add utm_content to leads for campaign link attribution

Revision ID: e5b3a9c1d7f4
Revises: d8f2a1c4e9b3
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "e5b3a9c1d7f4"
down_revision: Union[str, Sequence[str], None] = "d8f2a1c4e9b3"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("leads") as batch_op:
        batch_op.add_column(
            sa.Column("utm_content", sa.String(length=150), nullable=True)
        )


def downgrade() -> None:
    with op.batch_alter_table("leads") as batch_op:
        batch_op.drop_column("utm_content")
