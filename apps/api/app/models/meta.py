from datetime import date, datetime

from sqlalchemy import Date, DateTime, ForeignKey, Integer, String, UniqueConstraint, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class ChannelSnapshot(Base):
    """One row per connected Facebook Page or Instagram account per day."""

    __tablename__ = "channel_snapshots"
    __table_args__ = (UniqueConstraint("connection_id", "day"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    connection_id: Mapped[int] = mapped_column(ForeignKey("social_connections.id", ondelete="CASCADE"), index=True)
    day: Mapped[date] = mapped_column(Date)
    followers: Mapped[int | None] = mapped_column(Integer)
    posts_30d: Mapped[int] = mapped_column(Integer, default=0)
    likes_30d: Mapped[int] = mapped_column(Integer, default=0)
    comments_30d: Mapped[int] = mapped_column(Integer, default=0)
    shares_30d: Mapped[int] = mapped_column(Integer, default=0)
    captured_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class MetaDeletionRequest(Base):
    __tablename__ = "meta_deletion_requests"

    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True, index=True)
    meta_user_id: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(12), default="completed")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
