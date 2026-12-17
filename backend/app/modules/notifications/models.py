"""Persistence models for per-user notification read state."""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, String, UniqueConstraint, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import UUIDPkMixin


class NotificationWatermark(Base):
    """Stores each user's mark-all-read and clear-all cutoff timestamps."""

    __tablename__ = "notification_watermarks"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    read_all_before: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    dismissed_all_before: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class NotificationRead(Base, UUIDPkMixin):
    """Per-user explicit read marker for an audit event or deadline alert key."""

    __tablename__ = "notification_reads"
    __table_args__ = (
        UniqueConstraint("user_id", "notification_key", name="uq_notification_reads_user_key"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    notification_key: Mapped[str] = mapped_column(String(140), nullable=False)
    read_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class NotificationDismissal(Base, UUIDPkMixin):
    """Per-user explicit deletion/dismissal marker for an audit or alert key."""

    __tablename__ = "notification_dismissals"
    __table_args__ = (
        UniqueConstraint(
            "user_id", "notification_key", name="uq_notification_dismissals_user_key"
        ),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    notification_key: Mapped[str] = mapped_column(String(140), nullable=False)
    dismissed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
