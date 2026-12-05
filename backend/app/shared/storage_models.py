"""media + attachments — shared storage pointers (points C/E).

No raw URL strings on domain rows; everything references media.id.
Signed scans, before/after photos, annex photos, delivery receipts all flow
through attachments with an entity_type + entity_id polymorphic link.
"""

import uuid
from enum import StrEnum

from sqlalchemy import BigInteger, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import TimestampMixin, UUIDPkMixin


class MediaKind(StrEnum):
    IMAGE = "image"
    DOCUMENT = "document"


class AttachmentEntity(StrEnum):
    COC = "coc"
    WAC = "wac"
    QUOTATION = "quotation"
    BILLING = "billing"
    PROJECT = "project"


class AttachmentKind(StrEnum):
    BEFORE_PHOTO = "before_photo"
    AFTER_PHOTO = "after_photo"
    ANNEX_PHOTO = "annex_photo"
    SIGNED_SCAN = "signed_scan"
    DELIVERY_RECEIPT = "delivery_receipt"
    SUPPORTING = "supporting"


class Media(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "media"

    storage_key: Mapped[str] = mapped_column(String(500), unique=True, nullable=False)
    kind: Mapped[str] = mapped_column(String(16), default=MediaKind.IMAGE, nullable=False)
    mime: Mapped[str | None] = mapped_column(String(100))
    size_bytes: Mapped[int | None] = mapped_column(BigInteger)
    width: Mapped[int | None] = mapped_column(Integer)
    height: Mapped[int | None] = mapped_column(Integer)
    checksum: Mapped[str | None] = mapped_column(String(64), index=True)
    original_name: Mapped[str | None] = mapped_column(String(255))


class Attachment(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "attachments"

    entity_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    entity_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False, index=True)
    kind: Mapped[str] = mapped_column(String(30), default=AttachmentKind.SUPPORTING, nullable=False)
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("media.id"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)
    uploaded_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
