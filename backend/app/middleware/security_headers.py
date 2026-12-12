"""Security response headers.

The API answers JSON (plus media/PDF bytes), so the conservative policy below
costs nothing: no inline scripts to allow, no framing. The SPA itself is served
by its own origin and sets its own CSP at the edge (see docs/SECURITY.md).
"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from app.core.config import settings

# Paths where a document is allowed to be framed by the app itself
# (certificate preview) — they get a narrower CSP instead of `none`.
_EMBEDDABLE_PREFIXES = ("/media",)

# Swagger/ReDoc load scripts and styles from a CDN plus inline bootstrap code;
# the API's policy would blank them out. Prod disables the docs entirely.
_DOC_PREFIXES = ("/docs", "/redoc", "/api/v1/openapi.json")

_BASE_HEADERS = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cross-Origin-Opener-Policy": "same-origin",
}

_API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
# Certificates/attachments may be shown in the app's own viewer, never a third
# party's frame.
_MEDIA_CSP = "default-src 'none'; frame-ancestors 'self'"


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)
        headers = response.headers
        for name, value in _BASE_HEADERS.items():
            headers.setdefault(name, value)

        if any(request.url.path.startswith(p) for p in _EMBEDDABLE_PREFIXES):
            headers.setdefault("Content-Security-Policy", _MEDIA_CSP)
        elif any(request.url.path.startswith(p) for p in _DOC_PREFIXES):
            pass  # dev-only interactive API docs need their CDN/inline assets
        else:
            headers.setdefault("X-Frame-Options", "DENY")
            headers.setdefault("Content-Security-Policy", _API_CSP)

        # HSTS only makes sense over TLS; sending it on plain HTTP is ignored by
        # browsers but would pin localhost dev in some of them.
        if settings.is_production or request.url.scheme == "https":
            headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")

        return response
