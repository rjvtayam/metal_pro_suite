"""Object storage adapter (R2/S3-compatible) — point 3 shared/storage.

Default (no STORAGE_* credentials): uploads are written to a local directory
and served by the media router at /media/{storage_key} behind an HMAC-signed,
expiring query string (same contract a CDN presign would enforce).

Bucket mode (STORAGE_* set — Neon Object Storage, Cloudflare R2): bytes go
straight to the bucket over a server-side SigV4 PUT, and the serve route
fetches them back through the same signature gate — the URL contract the
frontend and PDF renders depend on never changes.
"""

import datetime
import hashlib
import hmac
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import quote, urlparse

import httpx

from app.core.config import settings
from app.core.exceptions import ConflictError, NotFoundError


@dataclass
class StoredObject:
    storage_key: str
    size_bytes: int
    checksum: str
    mime: str
    original_name: str


def build_key(prefix: str, original_name: str) -> str:
    """Randomized key — never client-controlled paths (point E security).

    The extension is the only client-influenced part of the key; strip it
    to [a-z0-9] (capped) so no separator or traversal can sneak in.
    """
    ext = original_name.rsplit(".", 1)[-1].lower() if "." in original_name else ""
    ext = "".join(c for c in ext if c.isalnum())[:12] or "bin"
    return f"{prefix}/{uuid.uuid4().hex}.{ext}"


def sha256_file(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def bucket_configured() -> bool:
    """True when an external S3/R2-compatible bucket backs uploads.

    All four credentials must be present; a half-configured bucket counts as
    unconfigured so dev/local-disk mode keeps working instead of failing
    halfway through an upload.
    """
    return bool(
        settings.storage_endpoint
        and settings.storage_bucket
        and settings.storage_access_key
        and settings.storage_secret_key
    )


def _bucket_url(storage_key: str) -> str:
    """Path-style object URL (`{endpoint}/{bucket}/{key}`) — works on every
    S3-compatible endpoint, including ones without wildcard DNS."""
    return (
        f"{settings.storage_endpoint.rstrip('/')}/{settings.storage_bucket}/{storage_key}"
    )


def _hmac(key: bytes, message: str) -> bytes:
    return hmac.new(key, message.encode(), hashlib.sha256).digest()


def _signing_key(date_stamp: str, region: str) -> bytes:
    """SigV4 signing key derivation (AWS4 date/region/s3/aws4_request)."""
    k_date = _hmac(f"AWS4{settings.storage_secret_key}".encode(), date_stamp)
    return _hmac(_hmac(_hmac(k_date, region), "s3"), "aws4_request")


def _bucket_auth_headers(
    method: str, url: str, *, payload: bytes, content_type: str | None = None
) -> dict[str, str]:
    """Signed headers for a direct bucket request (SigV4, header-based).

    `host` is signed but not returned — httpx sends it from the URL, so the
    value on the wire is always the one that was signed.
    """
    parsed = urlparse(url)
    payload_hash = hashlib.sha256(payload).hexdigest()
    now = datetime.datetime.now(tz=datetime.UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    region = settings.storage_region
    scope = f"{date_stamp}/{region}/s3/aws4_request"

    signed: dict[str, str] = {
        "x-amz-content-sha256": payload_hash,
        "x-amz-date": amz_date,
        "host": parsed.netloc,
    }
    if content_type:
        signed["content-type"] = content_type
    ordered = sorted(signed.items())
    canonical_headers = "".join(f"{name}:{value}\n" for name, value in ordered)
    signed_names = ";".join(name for name, _ in ordered)
    # AWS SigV4: CanonicalHeaders is newline-terminated and the spec adds
    # another '\n' before SignedHeaders — a blank line. Missing it yields a
    # SignatureDoesNotMatch on every request (verified against Neon + botocore).
    canonical_request = (
        f"{method}\n{quote(parsed.path, safe='/')}\n\n"
        f"{canonical_headers}\n{signed_names}\n{payload_hash}"
    )
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{scope}\n"
        f"{hashlib.sha256(canonical_request.encode()).hexdigest()}"
    )
    signature = hmac.new(
        _signing_key(date_stamp, region), string_to_sign.encode(), hashlib.sha256
    ).hexdigest()

    headers = {name: value for name, value in signed.items() if name != "host"}
    headers["authorization"] = (
        f"AWS4-HMAC-SHA256 Credential={settings.storage_access_key}/{scope}, "
        f"SignedHeaders={signed_names}, Signature={signature}"
    )
    return headers


def _bucket_client() -> httpx.AsyncClient:
    """Fresh client per request — no cross-event-loop reuse (tests, SSE)."""
    return httpx.AsyncClient(timeout=httpx.Timeout(60.0))


async def bucket_reachable() -> bool:
    """Readiness probe: one signed GET on the bucket root (plan H9/H10).

    Local-disk mode (no bucket configured) has nothing to probe and counts
    as reachable. In bucket mode a 200 proves endpoint, credentials and
    SigV4 region are all correct — a wrong region or key answers 403, a
    missing bucket 404, an unreachable endpoint raises — so a broken
    STORAGE_* configuration fails /readyz instead of surfacing as 403s on
    every upload. Short timeout: the probe sits inside the health check.
    """
    if not bucket_configured():
        return True
    url = _bucket_url("")
    headers = _bucket_auth_headers("GET", url, payload=b"")
    try:
        async with httpx.AsyncClient(timeout=httpx.Timeout(3.0)) as client:
            response = await client.get(url, headers=headers)
    except httpx.HTTPError:
        return False
    return response.status_code == 200


async def put_object(storage_key: str, data: bytes, *, content_type: str) -> None:
    """Upload bytes to the configured bucket (server-side SigV4 PUT)."""
    if not bucket_configured():
        raise ConflictError("External storage is not configured.")
    url = _bucket_url(storage_key)
    headers = _bucket_auth_headers("PUT", url, payload=data, content_type=content_type)
    async with _bucket_client() as client:
        response = await client.put(url, content=data, headers=headers)
    if response.status_code >= 400:
        raise RuntimeError(
            f"bucket PUT failed with HTTP {response.status_code} for {storage_key}"
        )


async def get_object(storage_key: str) -> bytes:
    """Fetch object bytes from the configured bucket (SigV4 GET).

    404 maps to NotFoundError so the serve route answers exactly like the
    local-disk path does.
    """
    if not bucket_configured():
        raise ConflictError("External storage is not configured.")
    url = _bucket_url(storage_key)
    headers = _bucket_auth_headers("GET", url, payload=b"")
    async with _bucket_client() as client:
        response = await client.get(url, headers=headers)
    if response.status_code == 404:
        raise NotFoundError("Media object not found.")
    if response.status_code >= 400:
        raise RuntimeError(
            f"bucket GET failed with HTTP {response.status_code} for {storage_key}"
        )
    return response.content


def presign_put(storage_key: str, *, content_type: str, expires_s: int = 600) -> str:
    """Generate an AWS SigV4 presigned PUT URL for S3/R2-compatible buckets.

    Requires `storage_endpoint`, `storage_bucket`, `storage_access_key`, and
    `storage_secret_key`. Raises ConflictError when object storage is not
    configured (local-disk mode uploads through POST /api/v1/media).
    """
    if not bucket_configured():
        raise ConflictError(
            "External S3/R2 storage is not configured; upload via POST /api/v1/media."
        )

    parsed = urlparse(settings.storage_endpoint.rstrip("/"))
    host = parsed.netloc
    scheme = parsed.scheme or "https"
    now = datetime.datetime.now(tz=datetime.UTC)
    amz_date = now.strftime("%Y%m%dT%H%M%SZ")
    date_stamp = now.strftime("%Y%m%d")
    region = settings.storage_region
    service = "s3"
    credential_scope = f"{date_stamp}/{region}/{service}/aws4_request"
    canonical_uri = f"/{quote(settings.storage_bucket)}/{quote(storage_key)}"
    query_params = [
        ("X-Amz-Algorithm", "AWS4-HMAC-SHA256"),
        ("X-Amz-Credential", f"{settings.storage_access_key}/{credential_scope}"),
        ("X-Amz-Date", amz_date),
        ("X-Amz-Expires", str(expires_s)),
        ("X-Amz-SignedHeaders", "content-type;host"),
    ]
    canonical_qs = "&".join(
        f"{quote(k, safe='')}={quote(v, safe='')}" for k, v in sorted(query_params)
    )
    canonical_headers = f"content-type:{content_type}\nhost:{host}\n"
    canonical_request = (
        f"PUT\n{canonical_uri}\n{canonical_qs}\n"
        f"{canonical_headers}\ncontent-type;host\nUNSIGNED-PAYLOAD"
    )
    string_to_sign = (
        f"AWS4-HMAC-SHA256\n{amz_date}\n{credential_scope}\n"
        f"{hashlib.sha256(canonical_request.encode()).hexdigest()}"
    )
    signature = hmac.new(
        _signing_key(date_stamp, region), string_to_sign.encode(), hashlib.sha256
    ).hexdigest()
    return f"{scheme}://{host}{canonical_uri}?{canonical_qs}&X-Amz-Signature={signature}"


def public_url(storage_key: str) -> str:
    base = settings.storage_public_base_url.rstrip("/")
    return f"{base}/{storage_key}" if base else f"/media/{storage_key}"


def _signature(storage_key: str, exp: int) -> str:
    """HMAC-SHA256(secret, "{key}:{exp}") — truncated, constant-time checked."""
    message = f"{storage_key}:{exp}".encode()
    return hmac.new(settings.jwt_secret.encode(), message, hashlib.sha256).hexdigest()[:32]


def sign_url(storage_key: str, *, expires_s: int = 900) -> str:
    """Presigned GET link (default TTL 15 min) — the only shareable URL form.

    The media serve route rejects anything without a live signature, so a
    leaked link stops working once it expires.
    """
    exp = int(time.time()) + expires_s
    return f"{public_url(storage_key)}?exp={exp}&sig={_signature(storage_key, exp)}"


def verify_signature(storage_key: str, exp, sig) -> bool:
    if not exp or not sig:
        return False
    try:
        exp_int = int(exp)
    except (TypeError, ValueError):
        return False
    if exp_int < int(time.time()):
        return False
    return hmac.compare_digest(_signature(storage_key, exp_int), str(sig))


def media_url(storage_key: str, *, expires_s: int = 900) -> str:
    """Absolute signed URL for embedding in rendered PDFs.

    CDN base when configured; otherwise the internal base + local serve path
    (relative /media/... cannot resolve inside a Playwright set_content
    render). Signed at call time so the link is fresh for the whole render.
    """
    url = sign_url(storage_key, expires_s=expires_s)
    if url.startswith("/"):
        return settings.internal_base_url.rstrip("/") + url
    return url


def local_root() -> Path:
    return Path(settings.storage_local_dir)


def write_local(storage_key: str, data: bytes) -> None:
    """Persist bytes under the local root (key is server-generated)."""
    root = local_root()
    path = root / storage_key
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def read_local(storage_key: str) -> bytes:
    """Read bytes back, refusing any path that escapes the storage root."""
    root = local_root().resolve()
    path = (root / storage_key).resolve()
    if path == root or root not in path.parents:
        raise NotFoundError("Media object not found.")
    if not path.is_file():
        raise NotFoundError("Media object not found.")
    return path.read_bytes()
