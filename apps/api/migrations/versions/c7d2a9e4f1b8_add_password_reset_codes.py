"""add password reset codes

Revision ID: c7d2a9e4f1b8
Revises: a9d4e7b21f60
"""
import sqlalchemy as sa
from alembic import op

revision = "c7d2a9e4f1b8"
down_revision = "a9d4e7b21f60"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "password_reset_codes",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("window_started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("sent", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("password_reset_codes")
