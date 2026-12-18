"""add content assets

Revision ID: d41e8a6b7c20
Revises: 5c0929618cb3
Create Date: 2026-12-17 13:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'd41e8a6b7c20'
down_revision: Union[str, Sequence[str], None] = '5c0929618cb3'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table('content_assets',
    sa.Column('id', sa.Integer(), nullable=False),
    sa.Column('organization_id', sa.Integer(), nullable=False),
    sa.Column('response_id', sa.Integer(), nullable=True),
    sa.Column('title', sa.String(length=120), nullable=False),
    sa.Column('status', sa.String(length=20), server_default='draft', nullable=False),
    sa.Column('config', sa.JSON(), nullable=False),
    sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.Column('updated_at', sa.DateTime(timezone=True), server_default=sa.text('(CURRENT_TIMESTAMP)'), nullable=False),
    sa.ForeignKeyConstraint(['organization_id'], ['organizations.id'], ondelete='CASCADE'),
    sa.ForeignKeyConstraint(['response_id'], ['feedback_submissions.id'], ondelete='CASCADE'),
    sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_content_assets_organization_id'), 'content_assets', ['organization_id'], unique=False)
    op.create_index(op.f('ix_content_assets_response_id'), 'content_assets', ['response_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_content_assets_response_id'), table_name='content_assets')
    op.drop_index(op.f('ix_content_assets_organization_id'), table_name='content_assets')
    op.drop_table('content_assets')
