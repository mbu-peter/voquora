from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class Event(Base):
    """Anonymous activity. Never store IP addresses or visitor identifiers here."""

    __tablename__ = "events"

    id: Mapped[int] = mapped_column(primary_key=True)
    organization_id: Mapped[int] = mapped_column(ForeignKey("organizations.id", ondelete="CASCADE"), index=True)
    kind: Mapped[str] = mapped_column(String(20))
    form_id: Mapped[int | None] = mapped_column(index=True)
    link_id: Mapped[int | None] = mapped_column(index=True)
    device: Mapped[str] = mapped_column(String(10))
    source: Mapped[str] = mapped_column(String(100), default="direct")
    seconds: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), index=True)
