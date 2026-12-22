"""Password hashing (argon2id) + JWT issuing/verification.

Tokens carry: sub (user id), role, exp. The auth middleware resolves them into
request.state.user / request.state.role for the RBAC dependency.
"""

import hashlib
from datetime import UTC, datetime, timedelta
from uuid import UUID, uuid4

from argon2 import PasswordHasher
from argon2.exceptions import VerificationError, VerifyMismatchError
from jose import JWTError, jwt

from app.core.config import settings

_hasher = PasswordHasher(time_cost=2, memory_cost=64 * 1024, parallelism=2)


def hash_password(plain: str) -> str:
    return _hasher.hash(plain)


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _hasher.verify(hashed, plain)
    except (VerifyMismatchError, VerificationError):
        return False


def hash_refresh_token(token: str) -> str:
    """Server-side lookup key for a refresh token (auth_sessions).

    Stored instead of the raw JWT so a database leak does not hand out
    live sessions; the hash is what refresh/logout match against.
    """
    return hashlib.sha256(token.encode()).hexdigest()


def create_access_token(*, user_id: UUID, role: str) -> str:
    now = datetime.now(tz=UTC)
    payload = {
        "sub": str(user_id),
        "role": role,
        "typ": "access",
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_ttl_min),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_refresh_token(*, user_id: UUID, role: str) -> str:
    now = datetime.now(tz=UTC)
    payload = {
        "sub": str(user_id),
        "role": role,
        "typ": "refresh",
        # Nonce: without it, two refreshes in the same second encode to a
        # byte-identical JWT (payload is otherwise deterministic), which would
        # make rotation a no-op — the "old" token would still match the
        # rotated auth_sessions hash.
        "jti": str(uuid4()),
        "iat": now,
        "exp": now + timedelta(days=settings.refresh_token_ttl_days),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_access_token(token: str) -> tuple[UUID, str] | None:
    """Return (user_id, role) or None when the token is invalid/expired."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("typ") not in (None, "access"):
            return None
        sub = payload.get("sub")
        role = payload.get("role")
        if not sub or not role:
            return None
        return UUID(sub), str(role)
    except (JWTError, ValueError):
        return None


def decode_refresh_token(token: str) -> tuple[UUID, str] | None:
    """Return (user_id, role) for a valid refresh token, else None."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("typ") != "refresh":
            return None
        sub = payload.get("sub")
        role = payload.get("role")
        if not sub or not role:
            return None
        return UUID(sub), str(role)
    except (JWTError, ValueError):
        return None


def password_fingerprint(password_hash: str) -> str:
    """Short non-secret hash fragment invalidating reset tokens once password changes."""
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()[:16]


def create_password_reset_token(*, user_id: UUID, password_hash: str, ttl_min: int = 15) -> str:
    now = datetime.now(tz=UTC)
    payload = {
        "sub": str(user_id),
        "typ": "pw_reset",
        "pfp": password_fingerprint(password_hash),
        "iat": now,
        "exp": now + timedelta(minutes=ttl_min),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def decode_password_reset_token(token: str) -> tuple[UUID, str] | None:
    """Return (user_id, password_fingerprint) or None when invalid/expired."""
    try:
        payload = jwt.decode(token, settings.jwt_secret, algorithms=[settings.jwt_algorithm])
        if payload.get("typ") != "pw_reset":
            return None
        sub = payload.get("sub")
        pfp = payload.get("pfp")
        if not sub or not pfp:
            return None
        return UUID(sub), str(pfp)
    except (JWTError, ValueError):
        return None
