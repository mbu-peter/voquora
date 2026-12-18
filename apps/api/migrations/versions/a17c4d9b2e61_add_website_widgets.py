"""add configurable website widgets

Revision ID: a17c4d9b2e61
Revises: c31a7d9e5f42
Create Date: 2026-12-18
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "a17c4d9b2e61"
down_revision: Union[str, Sequence[str], None] = "c31a7d9e5f42"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "website_widgets",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("organization_id", sa.Integer(), nullable=False),
        sa.Column("property_id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("widget_type", sa.String(length=40), server_default="lead_capture", nullable=False),
        sa.Column("settings", sa.JSON(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.text("(CURRENT_TIMESTAMP)"), nullable=False),
        sa.ForeignKeyConstraint(["organization_id"], ["organizations.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["property_id"], ["website_properties.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_website_widgets_property_active", "website_widgets", ["property_id", "is_active"])
    op.create_index("ix_website_widgets_organization", "website_widgets", ["organization_id"])
    with op.batch_alter_table("leads") as batch_op:
        batch_op.add_column(sa.Column("widget_id", sa.Integer(), nullable=True))
        batch_op.create_foreign_key("fk_leads_widget_id_website_widgets", "website_widgets", ["widget_id"], ["id"], ondelete="SET NULL")
        batch_op.create_index("ix_leads_widget_id", ["widget_id"])


def downgrade() -> None:
    with op.batch_alter_table("leads") as batch_op:
        batch_op.drop_index("ix_leads_widget_id")
        batch_op.drop_constraint("fk_leads_widget_id_website_widgets", type_="foreignkey")
        batch_op.drop_column("widget_id")
    op.drop_index("ix_website_widgets_organization", table_name="website_widgets")
    op.drop_index("ix_website_widgets_property_active", table_name="website_widgets")
    op.drop_table("website_widgets")
