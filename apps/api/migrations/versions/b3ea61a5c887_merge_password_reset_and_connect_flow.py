"""merge password reset and connect flow

Revision ID: b3ea61a5c887
Revises: b7e2f9a4c1d8, c7d2a9e4f1b8
Create Date: 2026-12-31 11:17:28.855456

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b3ea61a5c887'
down_revision: Union[str, Sequence[str], None] = ('b7e2f9a4c1d8', 'c7d2a9e4f1b8')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
