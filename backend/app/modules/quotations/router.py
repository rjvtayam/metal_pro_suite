"""quotations router — thin; revision/baseline logic lives in service.py.

Flow: POST (draft R1) → PUT items (draft edits) → POST /issue (snapshot) →
POST /accept (baseline + contract) or /reject. POST /revisions spawns R2, R3 …
"""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.quotations import service
from app.modules.quotations.schemas import (
    AcceptResult,
    QuotationCreate,
    QuotationListOut,
    QuotationOut,
    QuotationStatusUpdate,
    QuotationUpdate,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("", response_model=list[QuotationListOut])
async def list_quotations(
    response: Response,
    session: SessionDep,
    project_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    type_filter: str | None = Query(default=None, alias="type"),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("quotation.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_quotations(
            session,
            project_id=project_id,
            status_filter=status_filter,
            type_filter=type_filter,
        )
    )
    return await service.list_quotations(
        session,
        project_id=project_id,
        status_filter=status_filter,
        type_filter=type_filter,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=QuotationOut, status_code=status.HTTP_201_CREATED)
async def create_quotation(
    payload: QuotationCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    return await service.create_quotation(session, payload, actor_id=_actor_id(request))


@router.get("/{quotation_id}", response_model=QuotationOut)
async def get_quotation(
    quotation_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("quotation.read")),
):
    return await service.get_quotation(session, quotation_id)


@router.put("/{quotation_id}", response_model=QuotationOut)
async def update_quotation(
    quotation_id: uuid.UUID,
    payload: QuotationUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    return await service.update_quotation(
        session, quotation_id, payload, actor_id=_actor_id(request)
    )


@router.post("/{quotation_id}/revisions", response_model=QuotationOut, status_code=201)
async def revise_quotation(
    quotation_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    return await service.revise_quotation(session, quotation_id, actor_id=_actor_id(request))


@router.post("/{quotation_id}/issue", response_model=QuotationOut)
async def issue_quotation(
    quotation_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.issue")),
):
    return await service.issue_quotation(session, quotation_id, actor_id=_actor_id(request))


@router.post("/{quotation_id}/accept", response_model=AcceptResult)
async def accept_quotation(
    quotation_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    return await service.accept_quotation(session, quotation_id, actor_id=_actor_id(request))


@router.post("/{quotation_id}/reject", response_model=QuotationOut)
async def reject_quotation(
    quotation_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    return await service.reject_quotation(session, quotation_id, actor_id=_actor_id(request))


@router.patch("/{quotation_id}/status", response_model=QuotationOut)
async def expire_quotation(
    quotation_id: uuid.UUID,
    payload: QuotationStatusUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("quotation.write")),
):
    """Only the expiry transition uses PATCH (sent -> expired)."""
    from app.core.exceptions import ConflictError
    from app.modules.quotations.models import QuotationStatus

    if payload.status != QuotationStatus.EXPIRED:
        raise ConflictError("PATCH only supports expiring an issued (sent) quotation.")
    return await service.expire_quotation(session, quotation_id, actor_id=_actor_id(request))
