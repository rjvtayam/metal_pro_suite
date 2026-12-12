"""bom router — thin; business logic lives in service.py (spec §3.5).

Endpoints under /api/v1/boms:
  GET     ""                 list (project/status filters, limit <= 100)  bom.read
  POST    ""                 create draft (version bumps per type)       bom.write
  GET     "/{bom_id}"        detail with line items                      bom.read
  PUT     "/{bom_id}/items"  replace draft line items                    bom.write
  PATCH   "/{bom_id}/status" lifecycle transition                         bom.write
"""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.bom import service
from app.modules.bom.schemas import (
    BomCreate,
    BomItemsUpdate,
    BomOut,
    BomStatusUpdate,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    actor = getattr(request.state, "user", None)
    return actor["id"] if actor else None


@router.get("", response_model=list[BomOut])
async def list_boms(
    response: Response,
    session: SessionDep,
    project_id: uuid.UUID | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("bom.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_boms(session, project_id=project_id, status=status_filter)
    )
    return await service.list_boms(
        session, project_id=project_id, status=status_filter, limit=limit, offset=offset
    )


@router.post("", response_model=BomOut, status_code=status.HTTP_201_CREATED)
async def create_bom(
    payload: BomCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("bom.write")),
):
    return await service.create_bom(session, payload, actor_id=_actor_id(request))


@router.get("/{bom_id}", response_model=BomOut)
async def get_bom(
    bom_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("bom.read")),
):
    return await service.get_bom(session, bom_id)


@router.put("/{bom_id}/items", response_model=BomOut)
async def replace_bom_items(
    bom_id: uuid.UUID,
    payload: BomItemsUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("bom.write")),
):
    return await service.update_bom_items(
        session, bom_id, payload.items, actor_id=_actor_id(request)
    )


@router.patch("/{bom_id}/status", response_model=BomOut)
async def change_bom_status(
    bom_id: uuid.UUID,
    payload: BomStatusUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("bom.write")),
):
    return await service.transition_status(
        session, bom_id, payload.status, actor_id=_actor_id(request)
    )


@router.delete("/{bom_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_bom(
    bom_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("bom.write")),
):
    await service.soft_delete_bom(session, bom_id, actor_id=_actor_id(request))


@router.post("/{bom_id}/restore", response_model=BomOut)
async def restore_bom(
    bom_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("bom.write")),
):
    return await service.restore_bom(session, bom_id, actor_id=_actor_id(request))
