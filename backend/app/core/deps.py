"""FastAPI dependencies shared across modules."""

from typing import Annotated

from fastapi import Header, Request

from app.core.config import settings

# Resolved user is attached by the auth middleware (Phase 2).
CurrentUser = object


def get_request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "-")


def get_client_ip(request: Request) -> str:
    """Client IP for audit rows and throttling.

    ``cf-connecting-ip`` / ``x-real-ip`` / ``x-forwarded-for`` are
    attacker-controlled unless a reverse proxy overwrites them, so they are
    honoured only when ``TRUST_PROXY_HEADERS=true``. Otherwise the socket
    peer wins. The production Caddy config overwrites all three headers
    (deploy/Caddyfile), so the first XFF hop is the real client — plan P0-4.
    """
    if settings.trust_proxy_headers:
        for header in ("cf-connecting-ip", "x-real-ip"):
            value = request.headers.get(header)
            if value:
                return value.strip()
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


IdempotencyKey = Annotated[str | None, Header(alias="Idempotency-Key")]
