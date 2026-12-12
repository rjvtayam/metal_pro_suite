"""wac router — Work Acceptance & Warranty Certificate (sample 2, spec §3.7).

Thin; the lifecycle lives in service.py. Endpoints under
/api/v1/certificates/wac:
  GET     ""             list (project/status filters, limit <= 100)  certificate.read
  POST    ""             create draft (allocates WAC-2026-0001)       certificate.write
  GET     "/{wac_id}"    detail                                       certificate.read
  PUT     "/{wac_id}"    draft-only full content replacement          certificate.write
  POST    "/{wac_id}/issue"  snapshot customer + warranty period      certificate.issue
  POST    "/{wac_id}/sign"   record the customer acceptance           certificate.write
  POST    "/{wac_id}/void"   void with a reason (never delete)        certificate.write
  GET     "/{wac_id}/pdf"    render the 1-page A4 portrait form       certificate.read
"""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.warranty_acceptance import service
from app.modules.warranty_acceptance.schemas import (
    VoidRequest,
    WacCreate,
    WacIssue,
    WacListOut,
    WacOut,
    WacSign,
    WacUpdate,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("", response_model=list[WacListOut])
async def list_wacs(
    response: Response,
    session: SessionDep,
    project_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("certificate.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_wacs(session, project_id=project_id, status_filter=status_filter)
    )
    return await service.list_wacs(
        session,
        project_id=project_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=WacOut, status_code=status.HTTP_201_CREATED)
async def create_wac(
    payload: WacCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.create_wac(session, payload, actor_id=_actor_id(request))


@router.get("/{wac_id}", response_model=WacOut)
async def get_wac(
    wac_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("certificate.read")),
):
    return await service.get_wac(session, wac_id)


@router.put("/{wac_id}", response_model=WacOut)
async def update_wac(
    wac_id: uuid.UUID,
    payload: WacUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.update_wac(session, wac_id, payload, actor_id=_actor_id(request))


@router.post("/{wac_id}/issue", response_model=WacOut)
async def issue_wac(
    wac_id: uuid.UUID,
    payload: WacIssue,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.issue")),
):
    return await service.issue_wac(session, wac_id, payload, actor_id=_actor_id(request))


@router.post("/{wac_id}/sign", response_model=WacOut)
async def sign_wac(
    wac_id: uuid.UUID,
    payload: WacSign,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.sign_wac(session, wac_id, payload, actor_id=_actor_id(request))


@router.post("/{wac_id}/void", response_model=WacOut)
async def void_wac(
    wac_id: uuid.UUID,
    payload: VoidRequest,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.void_wac(session, wac_id, payload.reason, actor_id=_actor_id(request))


@router.delete("/{wac_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_wac(
    wac_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    await service.soft_delete_wac(session, wac_id, actor_id=_actor_id(request))


@router.post("/{wac_id}/restore", response_model=WacOut)
async def restore_wac(
    wac_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.restore_wac(session, wac_id, actor_id=_actor_id(request))


@router.get("/{wac_id}/pdf")
async def wac_pdf(
    wac_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("certificate.read")),
):
    """Render the 1-page A4 portrait certificate (sample 2) as PDF."""
    from app.shared.pdf import pdf_response, render_pdf

    context = await service.build_pdf_context(session, wac_id)
    pdf = await render_pdf("wac.html", context)
    return pdf_response(pdf, f"{context['wac_no']}.pdf")
