"""coc router — Certificate of Completion (sample format 1, spec §3.7).

Thin; the lifecycle lives in service.py. Endpoints under
/api/v1/certificates/coc:
  GET     ""             list (project/status filters, limit <= 100)  certificate.read
  POST    ""             create draft (allocates COC-2026-0001)       certificate.write
  GET     "/{coc_id}"    detail with scope rows + annex photos        certificate.read
  PUT     "/{coc_id}"    draft-only full content replacement          certificate.write
  POST    "/{coc_id}/issue"  snapshot client, freeze dates            certificate.issue
  POST    "/{coc_id}/sign"   record the verifier block                certificate.write
  POST    "/{coc_id}/void"   void with a reason (never delete)        certificate.write
"""

import uuid
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.coc import service
from app.modules.coc.schemas import (
    CocCreate,
    CocIssue,
    CocListOut,
    CocOrientation,
    CocOut,
    CocSign,
    CocUpdate,
    VoidRequest,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("", response_model=list[CocListOut])
async def list_cocs(
    response: Response,
    session: SessionDep,
    project_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("certificate.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_cocs(session, project_id=project_id, status_filter=status_filter)
    )
    return await service.list_cocs(
        session,
        project_id=project_id,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=CocOut, status_code=status.HTTP_201_CREATED)
async def create_coc(
    payload: CocCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.create_coc(session, payload, actor_id=_actor_id(request))


@router.get("/{coc_id}", response_model=CocOut)
async def get_coc(
    coc_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("certificate.read")),
):
    return await service.get_coc(session, coc_id)


@router.put("/{coc_id}", response_model=CocOut)
async def update_coc(
    coc_id: uuid.UUID,
    payload: CocUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.update_coc(session, coc_id, payload, actor_id=_actor_id(request))


@router.post("/{coc_id}/issue", response_model=CocOut)
async def issue_coc(
    coc_id: uuid.UUID,
    payload: CocIssue,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.issue")),
):
    return await service.issue_coc(session, coc_id, payload, actor_id=_actor_id(request))


@router.post("/{coc_id}/sign", response_model=CocOut)
async def sign_coc(
    coc_id: uuid.UUID,
    payload: CocSign,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.sign_coc(session, coc_id, payload, actor_id=_actor_id(request))


@router.post("/{coc_id}/void", response_model=CocOut)
async def void_coc(
    coc_id: uuid.UUID,
    payload: VoidRequest,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.void_coc(session, coc_id, payload.reason, actor_id=_actor_id(request))


@router.delete("/{coc_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_coc(
    coc_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    await service.soft_delete_coc(session, coc_id, actor_id=_actor_id(request))


@router.post("/{coc_id}/restore", response_model=CocOut)
async def restore_coc(
    coc_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("certificate.write")),
):
    return await service.restore_coc(session, coc_id, actor_id=_actor_id(request))


@router.get("/{coc_id}/pdf")
async def coc_pdf(
    coc_id: uuid.UUID,
    session: SessionDep,
    orientation: Annotated[CocOrientation, Query()] = CocOrientation.PORTRAIT,
    _: object = Depends(require("certificate.read")),
):
    """Render the Certificate of Completion as A4 Portrait (default) or A4 Landscape PDF."""
    from app.shared.pdf import pdf_response, render_pdf

    context = await service.build_pdf_context(session, coc_id)
    template = (
        "coc_portrait.html"
        if orientation == CocOrientation.PORTRAIT
        else "coc.html"
    )
    pdf = await render_pdf(template, context)
    suffix = "-landscape" if orientation == CocOrientation.LANDSCAPE else ""
    return pdf_response(pdf, f"{context['coc_no']}{suffix}.pdf")
