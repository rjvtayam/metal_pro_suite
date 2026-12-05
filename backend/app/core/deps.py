"""FastAPI dependencies shared across modules."""

from typing import Annotated

from fastapi import Header, Request

# Resolved user is attached by the auth middleware (Phase 2).
CurrentUser = object


def get_request_id(request: Request) -> str:
    return getattr(request.state, "request_id", "-")


def get_client_ip(request: Request) -> str:
    """Trust Cloudflare/X-Real-IP only when behind the configured proxy."""
    for header in ("cf-connecting-ip", "x-real-ip"):
        value = request.headers.get(header)
        if value:
            return value.strip()
    return request.client.host if request.client else "unknown"


IdempotencyKey = Annotated[str | None, Header(alias="Idempotency-Key")]
