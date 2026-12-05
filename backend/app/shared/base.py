"""Shared model mixins — UUIDv7 PKs, timestamps, scoped soft delete."""

import time
import uuid
from datetime import datetime

from sqlalchemy import DateTime, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column


def uuidv7() -> uuid.UUID:
    """Time-ordered UUIDv7 (Python 3.13+ native, correct bit-layout fallback for 3.12)."""
    native = getattr(uuid, "uuid7", None)
    if native is not None:
        return native()
    ts_ms = int(time.time() * 1000)
    raw = bytearray(uuid.uuid4().bytes)
    raw[0:6] = ts_ms.to_bytes(6, "big")  # unix_ts_ms (48 bits)
    raw[6] = (raw[6] & 0x0F) | 0x70  # version 7
    raw[8] = (raw[8] & 0x3F) | 0x80  # RFC 4122 variant
    return uuid.UUID(bytes=bytes(raw))


class UUIDPkMixin:
    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuidv7
    )


class TimestampMixin:
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )


class SoftDeleteMixin:
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), default=None, nullable=True
    )
