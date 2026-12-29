"""add response score, comment flag and reviewed time

Revision ID: a9d4e7b21f60
Revises: a9c4e2f7b1d3
"""
from alembic import op
import sqlalchemy as sa

revision = "a9d4e7b21f60"
down_revision = "a9c4e2f7b1d3"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("feedback_submissions", sa.Column("score", sa.Float(), nullable=True))
    op.add_column("feedback_submissions", sa.Column("has_comment", sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column("feedback_submissions", sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_feedback_submissions_score", "feedback_submissions", ["score"])

    # Fill the new columns for responses that already exist.
    table = sa.table("feedback_submissions", sa.column("id", sa.Integer), sa.column("answers", sa.JSON), sa.column("score", sa.Float), sa.column("has_comment", sa.Boolean))
    bind = op.get_bind()
    last = 0
    while True:
        rows = bind.execute(sa.select(table.c.id, table.c.answers).where(table.c.id > last).order_by(table.c.id).limit(500)).fetchall()
        if not rows:
            break
        for row_id, answers in rows:
            scores = []
            for item in answers or []:
                if item.get("type") == "rating":
                    try:
                        scores.append(int(item["answer"]) / (item.get("scale") or 5))
                    except (KeyError, TypeError, ValueError):
                        pass
            bind.execute(table.update().where(table.c.id == row_id).values(
                score=sum(scores) / len(scores) if scores else None,
                has_comment=any(a.get("type") in ("text", "long_text") for a in answers or []),
            ))
        last = rows[-1][0]


def downgrade() -> None:
    op.drop_index("ix_feedback_submissions_score", "feedback_submissions")
    op.drop_column("feedback_submissions", "reviewed_at")
    op.drop_column("feedback_submissions", "has_comment")
    op.drop_column("feedback_submissions", "score")
