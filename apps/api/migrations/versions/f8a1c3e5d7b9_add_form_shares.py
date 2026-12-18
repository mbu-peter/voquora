"""add form shares

Revision ID: f8a1c3e5d7b9
Revises: b7e3d9c2a4f1
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "f8a1c3e5d7b9"
down_revision: Union[str, Sequence[str], None] = "b7e3d9c2a4f1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "form_shares",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("form_id", sa.Integer(), nullable=False),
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
        sa.Column("last_error", sa.String(length=500), nullable=True),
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
        sa.ForeignKeyConstraint(
            ["form_id"], ["feedback_forms.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["connection_id"], ["social_connections.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "form_id", "connection_id", name="uq_form_shares_form_connection"
        ),
    )
    op.create_index("ix_form_shares_form_id", "form_shares", ["form_id"])
    op.create_index("ix_form_shares_connection_id", "form_shares", ["connection_id"])


def downgrade() -> None:
    op.drop_index("ix_form_shares_connection_id", table_name="form_shares")
    op.drop_index("ix_form_shares_form_id", table_name="form_shares")
    op.drop_table("form_shares")
