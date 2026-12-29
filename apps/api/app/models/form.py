from datetime import datetime

from sqlalchemy import (
    JSON,
    Boolean,
    DateTime,
    ForeignKey,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class FeedbackForm(Base):
    __tablename__ = "feedback_forms"

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    project_id: Mapped[int] = mapped_column(ForeignKey("projects.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(150))
    description: Mapped[str | None] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(30), default="Survey", server_default="Feedback form")
    status: Mapped[str] = mapped_column(String(20), default="draft")
    public_token: Mapped[str] = mapped_column(String(64), unique=True, index=True)
    questions: Mapped[list] = mapped_column(JSON)
    branding: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FeedbackSubmission(Base):
    __tablename__ = "feedback_submissions"

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    form_id: Mapped[int] = mapped_column(ForeignKey("feedback_forms.id", ondelete="CASCADE"), index=True)
    respondent_name: Mapped[str | None] = mapped_column(String(150))
    respondent_email: Mapped[str | None] = mapped_column(String(255))
    answers: Mapped[list] = mapped_column(JSON)
    link_id: Mapped[int | None] = mapped_column(index=True)
    search_text: Mapped[str] = mapped_column(Text, default="", server_default="")
    score: Mapped[float | None] = mapped_column(index=True)  # average rating, 0 to 1
    has_comment: Mapped[bool] = mapped_column(default=False, server_default="0")
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consent_internal: Mapped[bool] = mapped_column(Boolean)
    consent_publish: Mapped[bool] = mapped_column(Boolean)
    submitted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class FormShare(Base):
    """A published form shared to a connected social account."""

    __tablename__ = "form_shares"
    __table_args__ = (
        UniqueConstraint(
            "form_id", "connection_id", name="uq_form_shares_form_connection"
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    form_id: Mapped[int] = mapped_column(
        ForeignKey("feedback_forms.id", ondelete="CASCADE"), nullable=False, index=True
    )
    connection_id: Mapped[int] = mapped_column(
        ForeignKey("social_connections.id", ondelete="CASCADE"), nullable=False, index=True
    )
    status: Mapped[str] = mapped_column(
        String(20), default="pending", server_default="pending", nullable=False
    )
    external_post_id: Mapped[str | None] = mapped_column(String(300))
    post_url: Mapped[str | None] = mapped_column(String(1000))
    content: Mapped[str | None] = mapped_column(Text)
    published_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(String(500))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
