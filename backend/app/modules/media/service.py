"""media service — validated upload, signed serving, attachment links.

Rules:
  * Bytes are trusted over the declared Content-Type: magic-byte sniffed,
    then Pillow-verified for images (JPG/PNG/WEBP/GIF; PDF for documents).
  * Size capped at settings.upload_max_bytes -> 413 (the middleware also
    rejects oversized bodies before buffering).
  * storage keys are server-generated UUIDs; the original name is sanitized
    and only influences the extension (point E security).
  * attachments are polymorphic links — entity_type/entity_id are checked
    for existence here because there is no FK on that pair.
"""

import asyncio
import io
import re
import uuid

from PIL import Image, UnidentifiedImageError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import Base
from app.core.exceptions import (
    NotFoundError,
    PayloadTooLargeError,
    UnsupportedMediaError,
)
from app.modules.media.schemas import AttachmentCreate
from app.shared import audit, storage
from app.shared.storage_models import (
    Attachment,
    AttachmentEntity,
    Media,
    MediaKind,
)

# entity_type -> physical table; kept as names so this module never imports
# sibling module models (the polymorphic link stays decoupled)
ENTITY_TABLES: dict[str, str] = {
    str(AttachmentEntity.PROJECT): "projects",
    str(AttachmentEntity.QUOTATION): "quotations",
    str(AttachmentEntity.COC): "coc_certificates",
    str(AttachmentEntity.WAC): "wac_certificates",
    str(AttachmentEntity.BILLING): "billings",
}

_MAGIC: tuple[tuple[bytes, str], ...] = (
    (b"\xff\xd8\xff", "image/jpeg"),
    (b"\x89PNG\r\n\x1a\n", "image/png"),
    (b"GIF87a", "image/gif"),
    (b"GIF89a", "image/gif"),
    # OOXML containers (xlsx/docx/…) are zip files; the quotations import
    # validates the workbook for real by opening it before anything is stored.
    (b"PK\x03\x04", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
)

_IMAGE_FORMATS = {"jpeg": "image/jpeg", "png": "image/png", "webp": "image/webp",
                  "gif": "image/gif"}


def sniff_mime(data: bytes) -> str | None:
    """Content type from magic bytes; None when the bytes are not accepted."""
    if len(data) >= 12 and data[0:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if len(data) >= 5 and data[0:5] == b"%PDF-":
        return "application/pdf"
    for magic, mime in _MAGIC:
        if data.startswith(magic):
            return mime
    return None


def _probe_image(data: bytes, mime: str) -> tuple[int, int]:
    """Pillow verify + reopen pass; returns (width, height)."""
    try:
        with Image.open(io.BytesIO(data)) as img:
            img.verify()
        with Image.open(io.BytesIO(data)) as img:
            width, height = img.size
            fmt = (img.format or "").lower()
    except (UnidentifiedImageError, OSError, ValueError, SyntaxError) as exc:
        raise UnsupportedMediaError("File signature looks like an image but is corrupt.") from exc
    except Image.DecompressionBombError as exc:
        raise UnsupportedMediaError("Image dimensions are too large.") from exc
    if _IMAGE_FORMATS.get(fmt) != mime:
        raise UnsupportedMediaError("Image content does not match its file signature.")
    return width, height


def _clean_name(filename: str | None) -> str:
    raw = (filename or "").strip().replace("\\", "/").rsplit("/", 1)[-1][:255]
    cleaned = re.sub(r"[^\w.-]", "_", raw, flags=re.ASCII)
    return cleaned or "upload"


async def ensure_media_ids(session: AsyncSession, media_ids) -> None:
    """404 on any id that was never uploaded (avoids FK IntegrityErrors)."""
    wanted = {m for m in media_ids if m is not None}
    if not wanted:
        return
    found = set((await session.scalars(select(Media.id).where(Media.id.in_(wanted)))).all())
    missing = sorted(wanted - found, key=str)
    if missing:
        raise NotFoundError(f"Media not found: {missing[0]}")


async def upload_media(
    session: AsyncSession,
    *,
    filename: str | None,
    data: bytes,
    actor_id: uuid.UUID | None = None,
) -> Media:
    if len(data) > settings.upload_max_bytes:
        raise PayloadTooLargeError(
            f"File is {len(data)} bytes; the limit is {settings.upload_max_bytes}."
        )
    mime = sniff_mime(data)
    if mime is None:
        raise UnsupportedMediaError(
            "Unsupported file type. Allowed: JPG, PNG, WEBP, GIF, PDF, XLSX."
        )

    kind = MediaKind.IMAGE if mime.startswith("image/") else MediaKind.DOCUMENT
    width = height = None
    if kind == MediaKind.IMAGE:
        # Pillow decode/verify is CPU-bound; keep it off the event loop.
        width, height = await asyncio.to_thread(_probe_image, data, mime)

    name = _clean_name(filename)
    key = storage.build_key(str(kind), name)
    if storage.bucket_configured():
        await storage.put_object(key, data, content_type=mime)
    else:
        storage.write_local(key, data)

    media = Media(
        storage_key=key,
        kind=str(kind),
        mime=mime,
        size_bytes=len(data),
        width=width,
        height=height,
        checksum=storage.sha256_file(data),
        original_name=name,
    )
    session.add(media)
    await session.flush()
    await audit.record(
        session,
        actor_id=actor_id,
        action="media.uploaded",
        entity="media",
        entity_id=media.id,
        diff={"mime": mime, "size_bytes": len(data)},
    )
    return media


async def get_media(session: AsyncSession, media_id: uuid.UUID) -> Media:
    media = await session.get(Media, media_id)
    if media is None:
        raise NotFoundError("Media not found.")
    return media


async def list_media(
    session: AsyncSession, ids: list[uuid.UUID] | None = None
) -> list[Media]:
    if not ids:
        rows = await session.scalars(
            select(Media).order_by(Media.created_at.desc()).limit(100)
        )
        return list(rows)
    found = await session.scalars(select(Media).where(Media.id.in_(ids)))
    by_id = {m.id: m for m in found}
    return [by_id[i] for i in ids if i in by_id]


async def _ensure_entity(
    session: AsyncSession, entity_type: str, entity_id: uuid.UUID
) -> None:
    """Existence check for the FK-less polymorphic pair (404 when absent)."""
    table_name = ENTITY_TABLES.get(entity_type)
    table = Base.metadata.tables.get(table_name) if table_name else None
    if table is None:  # unknown type, or the owning module was never imported
        raise NotFoundError(f"Unknown entity type: {entity_type}")
    stmt = select(table.c.id).where(table.c.id == entity_id)
    if "deleted_at" in table.c:
        stmt = stmt.where(table.c.deleted_at.is_(None))
    if await session.scalar(stmt) is None:
        raise NotFoundError(f"{entity_type} not found.")


async def attach(
    session: AsyncSession, payload: AttachmentCreate, *, actor_id: uuid.UUID | None = None
) -> Attachment:
    """Link an uploaded media row to an entity (COC photos, signed scans...)."""
    await ensure_media_ids(session, [payload.media_id])
    await _ensure_entity(session, str(payload.entity_type), payload.entity_id)

    link = Attachment(
        entity_type=str(payload.entity_type),
        entity_id=payload.entity_id,
        kind=str(payload.kind),
        media_id=payload.media_id,
        sort_order=payload.sort_order,
        uploaded_by=actor_id,
    )
    session.add(link)
    await session.flush()
    await audit.record(
        session,
        actor_id=actor_id,
        action="attachment.linked",
        entity=str(payload.entity_type),
        entity_id=payload.entity_id,
        diff={"kind": str(payload.kind), "media_id": str(payload.media_id)},
    )
    return link


async def list_attachments(
    session: AsyncSession, entity_type: str, entity_id: uuid.UUID
) -> list[Attachment]:
    rows = await session.scalars(
        select(Attachment)
        .where(
            Attachment.entity_type == str(entity_type),
            Attachment.entity_id == entity_id,
        )
        .order_by(Attachment.sort_order, Attachment.created_at)
    )
    return list(rows)


async def delete_attachment(
    session: AsyncSession, attachment_id: uuid.UUID, *, actor_id: uuid.UUID | None = None
) -> None:
    """Unlink only — the media bytes stay (they may back a certificate photo)."""
    link = await session.get(Attachment, attachment_id)
    if link is None:
        raise NotFoundError("Attachment not found.")
    await session.delete(link)
    await audit.record(
        session,
        actor_id=actor_id,
        action="attachment.unlinked",
        entity=link.entity_type,
        entity_id=link.entity_id,
        diff={"kind": link.kind, "media_id": str(link.media_id)},
    )
