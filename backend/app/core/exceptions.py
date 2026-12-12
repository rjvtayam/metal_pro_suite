"""Domain exceptions mapped to the standard error envelope."""

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException


class DomainError(Exception):
    """Base for business-rule violations."""

    code = "domain_error"
    status = 400

    def __init__(self, message: str, details=None):
        super().__init__(message)
        self.message = message
        self.details = details


class NotFoundError(DomainError):
    code = "not_found"
    status = 404


class ConflictError(DomainError):
    code = "conflict"
    status = 409


class PermissionDeniedError(DomainError):
    code = "permission_denied"
    status = 403


class UnauthorizedError(DomainError):
    """No session / invalid / expired token — client should re-login (401)."""

    code = "unauthorized"
    status = 401


class ImmutableDocumentError(DomainError):
    """Raised when mutating an issued/signed/void document (point E)."""

    code = "immutable_document"
    status = 409


class SequenceError(DomainError):
    """Document sequence allocation failure."""

    code = "sequence_error"
    status = 409


class PayloadTooLargeError(DomainError):
    """Uploaded file exceeds settings.upload_max_bytes."""

    code = "payload_too_large"
    status = 413


class RateLimitedError(DomainError):
    """Too many attempts — answered with 429 + Retry-After."""

    code = "rate_limited"
    status = 429

    def __init__(
        self,
        message: str = "Too many attempts. Try again shortly.",
        retry_after: int = 60,
    ):
        super().__init__(message, {"retry_after": max(int(retry_after), 1)})
        self.retry_after = max(int(retry_after), 1)


class UnsupportedMediaError(DomainError):
    """File content is not one of the accepted types (magic-byte checked)."""

    code = "unsupported_media_type"
    status = 415


class UnprocessableError(DomainError):
    """Well-formed request whose contents fail a domain integrity check
    (e.g. an uploaded workbook whose cached totals disagree with its lines)."""

    code = "unprocessable"
    status = 422


def error_payload(code: str, message: str, details=None, request_id: str | None = None) -> dict:
    body = {"code": code, "message": message}
    if details is not None:
        body["details"] = details
    if request_id:
        body["request_id"] = request_id
    return {"error": body}


def error_response(
    status: int, code: str, message: str, details=None, request_id=None, headers=None
):
    payload = error_payload(code, message, details, request_id)
    return JSONResponse(status_code=status, content=payload, headers=headers)


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(RequestValidationError)
    async def _validation(request: Request, exc: RequestValidationError):
        rid = getattr(request.state, "request_id", None)
        return error_response(
            422, "validation_error", "Request failed validation.", exc.errors(), rid
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http(request: Request, exc: StarletteHTTPException):
        rid = getattr(request.state, "request_id", None)
        detail = exc.detail if isinstance(exc.detail, str) else "Request failed."
        return error_response(exc.status_code, "http_error", detail, request_id=rid)

    @app.exception_handler(DomainError)
    async def _domain(request: Request, exc: DomainError):
        rid = getattr(request.state, "request_id", None)
        headers = None
        if isinstance(exc, RateLimitedError):
            headers = {"Retry-After": str(exc.retry_after)}
        return error_response(exc.status, exc.code, exc.message, exc.details, rid, headers)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception):
        import logging

        rid = getattr(request.state, "request_id", None)
        logging.getLogger(__name__).exception("unhandled_error request_id=%s", rid)
        return error_response(
            500, "internal_error", "An unexpected error occurred.", request_id=rid
        )
