"""media router — upload, signed serving and attachment links.

Endpoints:
  POST   /api/v1/media              multipart file upload            media.upload
  GET    /api/v1/media              latest 100, or repeated ?ids=    media.read
  GET    /api/v1/media/{media_id}   metadata + signed URL            media.read
  GET    /media/{storage_key}       bytes behind an HMAC signature   (public)
  POST   /api/v1/attachments        link media to an entity          media.upload
  GET    /api/v1/attachments        links for ?entity_type&entity_id media.read
  DELETE /api/v1/attachments/{id}   unlink (bytes are kept)          media.upload

The serve route is public but presigned: sign_url() mints the exp/expiring
query string, verify_signature() gates every read. That is what lets a
Playwright PDF render fetch photos without a Bearer header while a leaked
link still dies on its own.
"""

import uuid

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status

from app.core.config import settings
from app.core.db import SessionDep
from app.core.exceptions import PayloadTooLargeError, UnauthorizedError
from app.core.rbac import require
from app.modules.media import service
from app.modules.media.schemas import (
    AttachmentCreate,
    AttachmentOut,
    MediaOut,
)
from app.modules.media.service import sniff_mime
from app.shared import storage
from app.shared.storage import verify_signature
from app.shared.storage_models import AttachmentEntity

router = APIRouter()          # /api/v1/media
attachments_router = APIRouter()  # /api/v1/attachments
serve_router = APIRouter()    # /media/{storage_key} (no API prefix)


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.post("", response_model=MediaOut, status_code=status.HTTP_201_CREATED)
async def upload_media(
    request: Request,
    session: SessionDep,
    file: UploadFile = File(...),
    _: object = Depends(require("media.upload")),
):
    if file.size is not None and file.size > settings.upload_max_bytes:
        raise PayloadTooLargeError(
            f"File is {file.size} bytes; the limit is {settings.upload_max_bytes}."
        )
    data = await file.read()
    return await service.upload_media(
        session, filename=file.filename, data=data, actor_id=_actor_id(request)
    )


@router.get("", response_model=list[MediaOut])
async def list_media(
    session: SessionDep,
    ids: list[uuid.UUID] | None = Query(default=None),
    _: object = Depends(require("media.read")),
):
    return await service.list_media(session, ids)


@router.get("/{media_id}", response_model=MediaOut)
async def get_media(
    media_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("media.read")),
):
    return await service.get_media(session, media_id)


@serve_router.get("/media/{storage_key:path}")
async def serve_media(
    storage_key: str,
    exp: str | None = Query(default=None),
    sig: str | None = Query(default=None),
):
    """Serve object bytes; unsigned/expired links are 401 (never public)."""
    if not verify_signature(storage_key, exp, sig):
        raise UnauthorizedError("Media link is invalid or expired.")
    if storage.bucket_configured():
        data = await storage.get_object(storage_key)  # 404 on missing object
    else:
        data = storage.read_local(storage_key)  # 404 on escape or missing file
    mime = sniff_mime(data) or "application/octet-stream"
    return Response(
        content=data,
        media_type=mime,
        headers={"Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff"},
    )


@attachments_router.post("", response_model=AttachmentOut, status_code=status.HTTP_201_CREATED)
async def attach(
    payload: AttachmentCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("media.upload")),
):
    return await service.attach(session, payload, actor_id=_actor_id(request))


@attachments_router.get("", response_model=list[AttachmentOut])
async def list_attachments(
    entity_type: AttachmentEntity,
    entity_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("media.read")),
):
    return await service.list_attachments(session, entity_type, entity_id)


@attachments_router.delete("/{attachment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_attachment(
    attachment_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("media.upload")),
):
    await service.delete_attachment(session, attachment_id, actor_id=_actor_id(request))
    return Response(status_code=status.HTTP_204_NO_CONTENT)
