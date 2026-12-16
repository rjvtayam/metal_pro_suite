"""Media/upload tests — storage validation, presigned serving, attachments.

Covers points C/E: magic-byte + Pillow validation, size cap, sanitized
server-generated keys, path-traversal refusal, HMAC-signed serving links
and the polymorphic attachment links (existence checked on both sides).
"""

import io
import time
import uuid
from urllib.parse import parse_qs, urlparse

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.exceptions import NotFoundError, PayloadTooLargeError, UnsupportedMediaError
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.media import service as media_service
from app.modules.media.schemas import AttachmentCreate, MediaOut
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.shared import storage
from app.shared.storage_models import AttachmentEntity, AttachmentKind


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")
    session = SessionLocal()
    transaction = await session.begin()
    try:
        yield session
    finally:
        await transaction.rollback()
        await session.close()
        await engine.dispose()


@pytest.fixture()
def local_storage(tmp_path, monkeypatch):
    """Uploads land in a per-test temp dir (auto-cleaned)."""
    monkeypatch.setattr(settings, "storage_local_dir", str(tmp_path))
    return tmp_path


def _png(size=(8, 8), color=(179, 20, 27)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


async def _project(session: AsyncSession):
    client = await clients_service.create_client(
        session,
        ClientCreate(
            name="Media Corp",
            address_line1="3 Foundry Rd",
            city="Cebu",
            region="CEBU",
            postal_code="6000",
        ),
    )
    return await projects_service.create_project(
        session,
        ProjectCreate(client_id=client.id, subject="Upload test job"),
    )


# ------------------------------------------------------------------ upload ---


async def test_upload_stores_bytes_and_row(db_session, local_storage):
    data = _png()
    media = await media_service.upload_media(
        db_session, filename="before.png", data=data, actor_id=None
    )

    assert media.mime == "image/png"
    assert media.kind == "image"
    assert media.size_bytes == len(data)
    assert media.width == 8 and media.height == 8
    assert media.checksum == storage.sha256_file(data)
    assert media.original_name == "before.png"
    # server-generated key: uuid under the kind prefix, no client path parts
    assert media.storage_key.startswith("image/")
    assert "/" not in media.storage_key[len("image/"):]
    path = local_storage / media.storage_key
    assert path.is_file() and path.read_bytes() == data
    # the API hands out an absolute presigned link (usable from any origin)
    out = MediaOut.model_validate(media, from_attributes=True)
    assert out.url.startswith(settings.internal_base_url)
    assert "sig=" in out.url


async def test_upload_rejects_oversize(db_session, local_storage, monkeypatch):
    monkeypatch.setattr(settings, "upload_max_bytes", 64)
    with pytest.raises(PayloadTooLargeError):
        await media_service.upload_media(db_session, filename="big.png", data=_png() * 10)


async def test_upload_rejects_unknown_and_corrupt_bytes(db_session, local_storage):
    with pytest.raises(UnsupportedMediaError):
        await media_service.upload_media(
            db_session, filename="page.html", data=b"<!doctype html><html>"
        )
    # PNG magic but truncated/corrupt payload -> Pillow refuses it
    with pytest.raises(UnsupportedMediaError):
        await media_service.upload_media(
            db_session, filename="broken.png", data=b"\x89PNG\r\n\x1a\n" + b"\x00" * 40
        )


async def test_upload_sanitizes_filename(db_session, local_storage):
    media = await media_service.upload_media(
        db_session, filename="..\\..\\etc\\passwd.png", data=_png(), actor_id=None
    )
    assert media.original_name == "passwd.png"
    assert ".." not in media.storage_key


# -------------------------------------------------------- presigned links ---


def test_sign_url_roundtrip_and_expiry():
    key = "image/abc.png"
    url = storage.sign_url(key, expires_s=60)
    parsed = urlparse(url)
    exp = parse_qs(parsed.query)["exp"][0]
    sig = parse_qs(parsed.query)["sig"][0]

    assert parsed.path == f"/media/{key}"
    assert storage.verify_signature(key, exp, sig)
    # wrong key, wrong sig, garbage exp, expired -> all rejected
    assert not storage.verify_signature("image/other.png", exp, sig)
    assert not storage.verify_signature(key, exp, "0" * 32)
    assert not storage.verify_signature(key, "soon", sig)
    assert not storage.verify_signature(key, None, None)
    assert not storage.verify_signature(key, str(int(time.time()) - 5), sig)


def test_media_url_is_absolute_and_signed():
    url = storage.media_url("image/abc.png")
    assert url.startswith(settings.internal_base_url)
    assert "sig=" in url and "exp=" in url


def test_read_local_refuses_traversal(tmp_path):
    (tmp_path / "secret.txt").write_bytes(b"nope")
    with pytest.raises(NotFoundError):
        storage.read_local("../secret.txt")
    with pytest.raises(NotFoundError):
        storage.read_local("image/definitely-missing.png")


# --------------------------------------------------------------- serving ---


def test_serve_requires_a_live_signature(local_storage):
    from app.main import create_app

    data = _png()
    storage.write_local("image/served.png", data)

    with TestClient(create_app()) as client:
        # unsigned -> 401 envelope
        res = client.get("/media/image/served.png")
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"

        # signed -> bytes with sniffed content type
        res = client.get(storage.sign_url("image/served.png", expires_s=60))
        assert res.status_code == 200
        assert res.content == data
        assert res.headers["content-type"].startswith("image/png")

        # tampered signature / expired link -> still 401
        parsed = urlparse(storage.sign_url("image/served.png", expires_s=60))
        params = parse_qs(parsed.query)
        res = client.get(
            f"/media/image/served.png?exp={params['exp'][0]}&sig={'0' * 32}"
        )
        assert res.status_code == 401
        res = client.get(storage.sign_url("image/served.png", expires_s=-10))
        assert res.status_code == 401

        # valid signature for a *different* key does not unlock this one
        other = urlparse(storage.sign_url("image/other.png", expires_s=60))
        res = client.get(f"/media/image/served.png?{other.query}")
        assert res.status_code == 401


def test_body_size_guard_rejects_oversized_body(monkeypatch):
    from app.main import create_app

    monkeypatch.setattr(settings, "upload_max_bytes", 1000)
    with TestClient(create_app()) as client:
        res = client.post(
            "/api/v1/clients",
            content=b"x" * (1000 + 2 * 1024 * 1024),  # over cap + multipart slack
            headers={"content-type": "application/json"},
        )
        assert res.status_code == 413
        body = res.json()["error"]
        assert body["code"] == "payload_too_large"
        assert body.get("request_id")

        # normal-size body passes the guard (auth/validation answers instead)
        res = client.post("/api/v1/clients", json={"name": "x"})
        assert res.status_code in (401, 422)


def test_upload_endpoint_enforces_auth():
    from app.core.security import create_access_token
    from app.main import create_app

    with TestClient(create_app()) as client:
        files = {"file": ("a.png", _png(), "image/png")}
        # no token -> 401
        res = client.post("/api/v1/media", files=files)
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"

        # fabricator has media.read but not media.upload -> 403
        fabricator = create_access_token(user_id=uuid.uuid4(), role="fabricator")
        res = client.post(
            "/api/v1/media",
            files=files,
            headers={"Authorization": f"Bearer {fabricator}"},
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "permission_denied"


# ------------------------------------------------------------ attachments ---


async def test_attach_requires_existing_media_and_entity(db_session, local_storage):
    project = await _project(db_session)
    media = await media_service.upload_media(
        db_session, filename="scan.png", data=_png()
    )

    with pytest.raises(NotFoundError):  # media never uploaded
        await media_service.attach(
            db_session,
            AttachmentCreate(
                entity_type=AttachmentEntity.PROJECT,
                entity_id=project.id,
                media_id=uuid.uuid4(),
            ),
        )

    with pytest.raises(NotFoundError):  # entity does not exist
        await media_service.attach(
            db_session,
            AttachmentCreate(
                entity_type=AttachmentEntity.PROJECT,
                entity_id=uuid.uuid4(),
                media_id=media.id,
            ),
        )


async def test_attach_list_delete_roundtrip(db_session, local_storage):
    project = await _project(db_session)
    media = await media_service.upload_media(
        db_session, filename="receipt.pdf", data=b"%PDF-1.4 minimal"
    )

    link = await media_service.attach(
        db_session,
        AttachmentCreate(
            entity_type=AttachmentEntity.PROJECT,
            entity_id=project.id,
            kind=AttachmentKind.DELIVERY_RECEIPT,
            media_id=media.id,
            sort_order=2,
        ),
        actor_id=None,
    )
    assert link.uploaded_by is None

    rows = await media_service.list_attachments(
        db_session, AttachmentEntity.PROJECT, project.id
    )
    assert [r.id for r in rows] == [link.id]
    assert rows[0].kind == "delivery_receipt"

    await media_service.delete_attachment(db_session, link.id, actor_id=None)
    assert await media_service.list_attachments(
        db_session, AttachmentEntity.PROJECT, project.id
    ) == []
    # unlinking keeps the bytes + media row (they may back a certificate photo)
    assert await media_service.get_media(db_session, media.id) is not None
    with pytest.raises(NotFoundError):
        await media_service.delete_attachment(db_session, link.id, actor_id=None)


async def test_list_media_batch_preserves_requested_order(db_session, local_storage):
    first = await media_service.upload_media(db_session, filename="a.png", data=_png())
    second = await media_service.upload_media(
        db_session, filename="b.png", data=_png(size=(4, 4))
    )

    rows = await media_service.list_media(db_session, [second.id, first.id])
    assert [m.id for m in rows] == [second.id, first.id]

    # unknown ids are dropped, not errors
    rows = await media_service.list_media(db_session, [first.id, uuid.uuid4()])
    assert [m.id for m in rows] == [first.id]

    latest = await media_service.list_media(db_session, None)
    assert len(latest) >= 2
