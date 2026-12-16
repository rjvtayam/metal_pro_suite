"""METAL PRO Suite — FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.trustedhost import TrustedHostMiddleware

from app.core.auth import AuthMiddleware
from app.core.config import settings
from app.core.db import dispose_engine
from app.core.exceptions import register_exception_handlers
from app.middleware.request_id import RequestIDMiddleware
from app.middleware.security_headers import SecurityHeadersMiddleware
from app.middleware.upload_guard import BodySizeLimitMiddleware
from app.modules.billing.router import router as billing_router
from app.modules.bom.router import router as bom_router
from app.modules.clients.router import router as clients_router
from app.modules.coc.router import router as coc_router
from app.modules.dashboard.router import router as dashboard_router
from app.modules.mail_settings.router import router as mail_settings_router
from app.modules.media.router import (
    attachments_router,
    serve_router,
)
from app.modules.media.router import (
    router as media_router,
)
from app.modules.notifications.router import router as notifications_router
from app.modules.projects.router import router as projects_router
from app.modules.quotations.router import router as quotations_router
from app.modules.users.router import auth_router
from app.modules.users.router import router as users_router
from app.modules.warranty_acceptance.router import router as wac_router
from app.shared.audit_router import router as audit_router
from app.shared.bin_router import router as bin_router
from app.shared.events import event_bus
from app.shared.events import router as events_router
from app.shared.pdf import close_browser


@asynccontextmanager
async def lifespan(app: FastAPI):
    await event_bus.start()
    try:
        yield
    finally:
        await close_browser()
        await event_bus.stop()
        await dispose_engine()


def create_app() -> FastAPI:
    app = FastAPI(
        title=settings.app_name,
        version=settings.version,
        openapi_url=None if settings.is_production else f"{settings.api_prefix}/openapi.json",
        docs_url=None if settings.is_production else "/docs",
        redoc_url=None,
        lifespan=lifespan,
    )

    # added first -> innermost: the size guard still sees request.state.request_id
    app.add_middleware(BodySizeLimitMiddleware)
    app.add_middleware(RequestIDMiddleware)
    app.add_middleware(AuthMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Total-Count", "X-Request-ID"],
    )
    # Outermost last: reject unknown Host headers, then stamp every response —
    # including CORS preflights and rejections — with security headers.
    app.add_middleware(TrustedHostMiddleware, allowed_hosts=settings.allowed_hosts)
    app.add_middleware(SecurityHeadersMiddleware)
    register_exception_handlers(app)

    prefix = settings.api_prefix
    app.include_router(clients_router, prefix=f"{prefix}/clients", tags=["clients"])
    app.include_router(projects_router, prefix=f"{prefix}/projects", tags=["projects"])
    app.include_router(quotations_router, prefix=f"{prefix}/quotations", tags=["quotations"])
    app.include_router(bom_router, prefix=f"{prefix}/boms", tags=["bom"])
    app.include_router(billing_router, prefix=f"{prefix}/billings", tags=["billing"])
    app.include_router(coc_router, prefix=f"{prefix}/certificates/coc", tags=["coc"])
    app.include_router(wac_router, prefix=f"{prefix}/certificates/wac", tags=["warranty"])
    app.include_router(media_router, prefix=f"{prefix}/media", tags=["media"])
    app.include_router(attachments_router, prefix=f"{prefix}/attachments", tags=["media"])
    app.include_router(serve_router, tags=["media"])  # GET /media/{key} (presigned)
    app.include_router(auth_router, prefix=f"{prefix}", tags=["auth"])
    app.include_router(users_router, prefix=f"{prefix}/users", tags=["users"])
    app.include_router(dashboard_router, prefix=f"{prefix}/dashboard", tags=["dashboard"])
    app.include_router(
        notifications_router, prefix=f"{prefix}/notifications", tags=["notifications"]
    )
    app.include_router(
        mail_settings_router, prefix=f"{prefix}/admin/mail-settings", tags=["mail-settings"]
    )
    app.include_router(events_router, prefix=f"{prefix}/events", tags=["events"])
    app.include_router(audit_router, prefix=f"{prefix}/audit-logs", tags=["audit"])
    app.include_router(bin_router, prefix=f"{prefix}/bin", tags=["bin"])

    @app.get("/healthz", tags=["health"])
    async def healthz():
        return {"status": "ok", "env": settings.env}

    return app


app = create_app()
