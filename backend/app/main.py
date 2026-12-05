"""METAL PRO Suite — FastAPI application entrypoint."""

from contextlib import asynccontextmanager

from fastapi import FastAPI

from app.core.auth import AuthMiddleware
from app.core.config import settings
from app.core.db import dispose_engine
from app.core.exceptions import register_exception_handlers
from app.middleware.request_id import RequestIDMiddleware
from app.middleware.upload_guard import BodySizeLimitMiddleware
from app.modules.billing.router import router as billing_router
from app.modules.bom.router import router as bom_router
from app.modules.clients.router import router as clients_router
from app.modules.coc.router import router as coc_router
from app.modules.media.router import (
    attachments_router,
    serve_router,
)
from app.modules.media.router import (
    router as media_router,
)
from app.modules.projects.router import router as projects_router
from app.modules.quotations.router import router as quotations_router
from app.modules.users.router import router as users_router
from app.modules.warranty_acceptance.router import router as wac_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    yield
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
    app.include_router(users_router, prefix=f"{prefix}", tags=["users"])

    @app.get("/healthz", tags=["health"])
    async def healthz():
        return {"status": "ok", "env": settings.env}

    return app


app = create_app()
