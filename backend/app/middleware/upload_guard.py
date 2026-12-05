"""Reject oversized request bodies before they are buffered (uploads, point E).

Multipart parsing spools the whole body before route dependencies run, so the
cap has to live in middleware. Only Content-Length is checked here (chunked
encoding has no declared size — the media service still enforces the exact
per-file limit after buffering). Reverse proxies should enforce their own
global cap on top of this.
"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse

from app.core.config import settings
from app.core.exceptions import error_payload

# multipart framing (boundaries, part headers) around the file bytes
_MULTIPART_OVERHEAD = 1024 * 1024


class BodySizeLimitMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        declared = request.headers.get("content-length", "")
        limit = settings.upload_max_bytes + _MULTIPART_OVERHEAD
        if declared.isdigit() and int(declared) > limit:
            rid = getattr(request.state, "request_id", None)
            return JSONResponse(
                status_code=413,
                content=error_payload(
                    "payload_too_large",
                    f"Request body exceeds {settings.upload_max_bytes} bytes.",
                    request_id=rid,
                ),
            )
        return await call_next(request)
