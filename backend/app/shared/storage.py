"""Object storage adapter (R2/S3-compatible) — point 3 shared/storage.

Uploads go through presigned URLs; the app never proxies file bytes to a
bucket. While no bucket is configured (dev/self-host) objects are written
to a local directory and served by the media router at /media/{storage_key}
behind an HMAC-signed, expiring query string (same contract a CDN presign
would enforce).
"""

import hashlib
import hmac
import time
import uuid
from dataclasses import dataclass
from pathlib import Path

from app.core.config import settings
from app.core.exceptions import NotFoundError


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


def presign_put(storage_key: str, *, content_type: str, expires_s: int = 600) -> str:
    """Phase 2: real presigned PUT/POST policy against R2.

    TTL <= 10 min, single use, content-length-range enforced server-side.
    """
    raise NotImplementedError("Storage provider wiring lands with the upload module (Phase 2).")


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
