"""SmtpSettings DB model (single-row runtime override over .env defaults)."""

import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class SmtpSettings(Base):
    __tablename__ = "smtp_settings"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, default=1)
    enabled: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    host: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    port: Mapped[int] = mapped_column(Integer, default=587, nullable=False)
    security: Mapped[str] = mapped_column(String(16), default="starttls", nullable=False)
    username: Mapped[str] = mapped_column(String(255), default="", nullable=False)
    password_enc: Mapped[str | None] = mapped_column(Text, nullable=True)
    from_email: Mapped[str] = mapped_column(
        String(254), default="noreply@metalpro-industrial.com", nullable=False
    )
    from_name: Mapped[str] = mapped_column(String(150), default="METAL-PRO Suite", nullable=False)
    frontend_base_url: Mapped[str] = mapped_column(
        String(300), default="http://localhost:5173", nullable=False
    )
    updated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )
