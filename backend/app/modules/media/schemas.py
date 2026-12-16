"""media schemas — upload responses and polymorphic attachment links."""

import uuid
from datetime import datetime

from pydantic import model_validator

from app.schemas.base import BaseSchema, BaseSchemaORM
from app.shared.storage import media_url
from app.shared.storage_models import AttachmentEntity, AttachmentKind


class MediaOut(BaseSchemaORM):
    id: uuid.UUID
    storage_key: str
    kind: str
    mime: str | None = None
    size_bytes: int | None = None
    width: int | None = None
    height: int | None = None
    checksum: str | None = None
    original_name: str | None = None
    created_at: datetime
    # presigned absolute link to the bytes — the only URL form clients should use
    url: str = ""

    @model_validator(mode="after")
    def _sign(self) -> "MediaOut":
        if not self.url:
            self.url = media_url(self.storage_key)
        return self


class AttachmentCreate(BaseSchema):
    entity_type: AttachmentEntity
    entity_id: uuid.UUID
    kind: AttachmentKind = AttachmentKind.SUPPORTING
    media_id: uuid.UUID
    sort_order: int = 0


class AttachmentOut(BaseSchemaORM):
    id: uuid.UUID
    entity_type: str
    entity_id: uuid.UUID
    kind: str
    media_id: uuid.UUID
    sort_order: int
    uploaded_by: uuid.UUID | None = None
    created_at: datetime
