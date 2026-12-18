
from datetime import datetime

from sqlalchemy import (
    Boolean,
    DateTime,
    ForeignKey,
    String,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.database import Base


class WorkspaceSettings(Base):
    __tablename__ = "workspace_settings"

    id: Mapped[int] = mapped_column(primary_key=True)

    organization_id: Mapped[int] = mapped_column(
        ForeignKey("organizations.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
    )

    website: Mapped[str | None] = mapped_column(
        String(255), nullable=True
    )

    industry: Mapped[str | None] = mapped_column(
        String(100), nullable=True
    )

    business_description: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    target_audience: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    offerings: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    brand_tone: Mapped[str | None] = mapped_column(
        String(160), nullable=True
    )

    brand_keywords: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    brand_avoid: Mapped[str | None] = mapped_column(
        Text, nullable=True
    )

    timezone: Mapped[str] = mapped_column(
        String(80), default="Africa/Nairobi", nullable=False
    )

    language: Mapped[str] = mapped_column(
        String(10), default="en", nullable=False
    )

    allow_anonymous_feedback: Mapped[bool] = mapped_column(
        Boolean, default=True, nullable=False
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    organization = relationship(
        "Organization",
        back_populates="settings",
    )
