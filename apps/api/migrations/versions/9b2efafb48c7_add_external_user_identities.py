
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9b2efafb48c7"
down_revision: Union[str, Sequence[str], None] = "34d192ee8627"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # The previous attempt created this table before failing.
    # Recreate it to ensure a clean migration.
    op.drop_table("user_identities")

    op.create_table(
        "user_identities",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("provider", sa.String(length=50), nullable=False),
        sa.Column("provider_user_id", sa.String(length=255), nullable=False),
        sa.Column("provider_email", sa.String(length=255), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "provider",
            "provider_user_id",
            name="uq_user_identity_provider_user",
        ),
    )

    op.create_index(
        "ix_user_identities_id",
        "user_identities",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_user_identities_user_id",
        "user_identities",
        ["user_id"],
        unique=False,
    )

    # SQLite requires table recreation to change nullability.
    with op.batch_alter_table("users", recreate="always") as batch_op:
        batch_op.alter_column(
            "password_hash",
            existing_type=sa.String(length=255),
            nullable=True,
        )


def downgrade() -> None:
    op.drop_table("user_identities")

    with op.batch_alter_table("users", recreate="always") as batch_op:
        batch_op.alter_column(
            "password_hash",
            existing_type=sa.String(length=255),
            nullable=False,
        )
