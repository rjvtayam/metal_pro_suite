"""Bucket-mode storage (Neon Object Storage / S3-compatible) — SigV4 + branches.

The suite runs in local-disk mode (STORAGE_* empty in backend/.env), so these
tests monkeypatch settings and the HTTP transport to exercise the external
bucket path production uses: signed PUT/GET against the endpoint, the upload
choosing the bucket over local disk, and the serve route reading bytes back
through the same HMAC signature gate.
"""

import hashlib
import io
from datetime import UTC, datetime
from types import SimpleNamespace

import httpx
import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import text

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, NotFoundError
from app.modules.media import service as media_service
from app.shared import storage

ENDPOINT = "https://s3.example.com"


def _png(size=(8, 8), color=(179, 20, 27)) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def _configure_bucket(monkeypatch, handler):
    """Point settings at a fake bucket and route HTTP through `handler`."""
    monkeypatch.setattr(settings, "storage_endpoint", ENDPOINT)
    monkeypatch.setattr(settings, "storage_bucket", "uploads")
    monkeypatch.setattr(settings, "storage_access_key", "AKIAEXAMPLE")
    monkeypatch.setattr(settings, "storage_secret_key", "secretEXAMPLE")
    monkeypatch.setattr(settings, "storage_region", "ap-southeast-1")
    monkeypatch.setattr(
        storage,
        "_bucket_client",
        lambda: httpx.AsyncClient(transport=httpx.MockTransport(handler)),
    )


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    """Rollback-wrapped session (same contract as the other *_db suites)."""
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


# --------------------------------------------------------- configuration ---


def test_bucket_configured_needs_every_credential(monkeypatch):
    monkeypatch.setattr(settings, "storage_endpoint", "")
    monkeypatch.setattr(settings, "storage_bucket", "uploads")
    monkeypatch.setattr(settings, "storage_access_key", "AKIAEXAMPLE")
    monkeypatch.setattr(settings, "storage_secret_key", "secretEXAMPLE")
    assert storage.bucket_configured() is False  # no endpoint

    monkeypatch.setattr(settings, "storage_endpoint", ENDPOINT)
    monkeypatch.setattr(settings, "storage_bucket", "")
    assert storage.bucket_configured() is False  # no bucket

    monkeypatch.setattr(settings, "storage_bucket", "uploads")
    monkeypatch.setattr(settings, "storage_access_key", "")
    assert storage.bucket_configured() is False  # no access key

    monkeypatch.setattr(settings, "storage_access_key", "AKIAEXAMPLE")
    monkeypatch.setattr(settings, "storage_secret_key", "")
    assert storage.bucket_configured() is False  # no secret key

    monkeypatch.setattr(settings, "storage_secret_key", "secretEXAMPLE")
    assert storage.bucket_configured() is True


async def test_bucket_helpers_refuse_unconfigured_storage(monkeypatch):
    monkeypatch.setattr(settings, "storage_endpoint", "")
    with pytest.raises(ConflictError):
        await storage.put_object("image/a.png", b"x", content_type="image/png")
    with pytest.raises(ConflictError):
        await storage.get_object("image/a.png")


# --------------------------------------------------------------- signing ---


async def test_put_object_sends_a_sigv4_signed_request(monkeypatch):
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["method"] = request.method
        seen["url"] = str(request.url)
        seen["headers"] = dict(request.headers)
        seen["body"] = request.content
        return httpx.Response(200)

    _configure_bucket(monkeypatch, handler)
    data = _png()

    await storage.put_object("image/abc.png", data, content_type="image/png")

    assert seen["method"] == "PUT"
    assert seen["url"] == f"{ENDPOINT}/uploads/image/abc.png"
    assert seen["body"] == data
    headers = seen["headers"]
    assert headers["content-type"] == "image/png"
    # the payload hash on the wire must match the bytes actually sent
    assert headers["x-amz-content-sha256"] == hashlib.sha256(data).hexdigest()
    auth = headers["authorization"]
    assert auth.startswith("AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/")
    assert "/ap-southeast-1/s3/aws4_request" in auth
    assert "SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date" in auth
    assert len(auth.rsplit("Signature=", 1)[1]) == 64  # hex HMAC-SHA256


async def test_get_object_returns_bucket_bytes(monkeypatch):
    payload = _png()
    seen: dict = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["method"] = request.method
        seen["url"] = str(request.url)
        seen["headers"] = dict(request.headers)
        return httpx.Response(200, content=payload)

    _configure_bucket(monkeypatch, handler)

    got = await storage.get_object("image/abc.png")

    assert got == payload
    assert seen["method"] == "GET"
    assert seen["url"] == f"{ENDPOINT}/uploads/image/abc.png"
    auth = seen["headers"]["authorization"]
    assert "Credential=AKIAEXAMPLE/" in auth
    assert "SignedHeaders=host;x-amz-content-sha256;x-amz-date" in auth


async def test_get_object_maps_404_to_not_found(monkeypatch):
    _configure_bucket(monkeypatch, lambda request: httpx.Response(404))
    with pytest.raises(NotFoundError):
        await storage.get_object("image/missing.png")


async def test_bucket_transport_failures_surface_as_server_errors(monkeypatch):
    _configure_bucket(monkeypatch, lambda request: httpx.Response(500))
    with pytest.raises(RuntimeError, match="HTTP 500"):
        await storage.put_object("image/a.png", b"x", content_type="image/png")
    with pytest.raises(RuntimeError, match="HTTP 500"):
        await storage.get_object("image/a.png")


def test_sigv4_signature_matches_the_reference_vector(monkeypatch):
    """Golden vector: byte-identical to botocore's SigV4 at a frozen clock.

    Regression for the canonical request needing a blank line between the
    CanonicalHeaders block and SignedHeaders (AWS spec; botocore joins
    `canonical_headers + '\\n'` then `\\n`-separates). Without it every bucket
    request fails with SignatureDoesNotMatch — found against real Neon storage.
    """

    class _FrozenDateTime:
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 1, 2, 3, 4, 5, tzinfo=tz)

    _configure_bucket(monkeypatch, lambda request: httpx.Response(200))
    monkeypatch.setattr(
        storage, "datetime", SimpleNamespace(datetime=_FrozenDateTime, UTC=UTC)
    )

    headers = storage._bucket_auth_headers(
        "GET", f"{ENDPOINT}/uploads/image/probe.png", payload=b""
    )

    assert headers["authorization"] == (
        "AWS4-HMAC-SHA256 Credential=AKIAEXAMPLE/20260102/ap-southeast-1/"
        "s3/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, "
        "Signature=0e633fbc24e0a330c5fce13fdeab7341c9cc5f424d05eac328604d2ed0899203"
    )


# ------------------------------------------------------------- branchings ---


async def test_upload_writes_to_the_bucket_when_configured(db_session, monkeypatch):
    sent: dict = {}

    async def fake_put(key, data, *, content_type):
        sent.update(key=key, data=data, content_type=content_type)

    monkeypatch.setattr(storage, "bucket_configured", lambda: True)
    monkeypatch.setattr(storage, "put_object", fake_put)

    data = _png()
    media = await media_service.upload_media(db_session, filename="shot.png", data=data)

    assert media.storage_key.startswith("image/")
    assert sent["key"] == media.storage_key
    assert sent["data"] == data
    assert sent["content_type"] == "image/png"
    # bucket mode never touches the local directory
    assert not (storage.local_root() / media.storage_key).exists()


def test_serve_route_reads_bytes_from_the_bucket(monkeypatch):
    from app.main import create_app

    payload = _png()
    calls: list[str] = []

    async def fake_get(key: str) -> bytes:
        calls.append(key)
        return payload

    _configure_bucket(monkeypatch, lambda request: httpx.Response(200))
    monkeypatch.setattr(storage, "get_object", fake_get)

    with TestClient(create_app()) as client:
        # unsigned -> 401, exactly like local mode
        res = client.get("/media/image/served.png")
        assert res.status_code == 401

        res = client.get(storage.sign_url("image/served.png", expires_s=60))
        assert res.status_code == 200
        assert res.content == payload
        assert res.headers["content-type"].startswith("image/png")

    assert calls == ["image/served.png"]
