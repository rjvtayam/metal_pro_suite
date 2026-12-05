"""Auth middleware — resolves the Bearer token into request.state.

Sets:
  request.state.user  -> dict(id, role) or None
  request.state.role  -> role string or None (read by app.core.rbac.require)
"""

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request

from app.core.security import decode_access_token


class AuthMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next):
        request.state.user = None
        request.state.role = None

        header = request.headers.get("authorization", "")
        if header.lower().startswith("bearer "):
            resolved = decode_access_token(header[7:].strip())
            if resolved is not None:
                user_id, role = resolved
                request.state.user = {"id": user_id, "role": role}
                request.state.role = role

        return await call_next(request)
