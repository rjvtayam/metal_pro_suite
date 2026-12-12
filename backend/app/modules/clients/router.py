"""clients router — thin; business logic lives in service.py."""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.clients import service
from app.modules.clients.schemas import (
    ClientContactCreate,
    ClientContactOut,
    ClientCreate,
    ClientDetailOut,
    ClientOut,
    ClientStatsOut,
    ClientUpdate,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("/stats", response_model=ClientStatsOut)
async def get_client_stats(
    session: SessionDep,
    _: object = Depends(require("client.read")),
):
    return await service.get_client_stats(session)


@router.get("", response_model=list[ClientOut])
async def list_clients(
    response: Response,
    session: SessionDep,
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    search: str | None = Query(default=None, max_length=100),
    is_active: bool | None = Query(default=None),
    _: object = Depends(require("client.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_clients(session, search=search, is_active=is_active)
    )
    return await service.list_client_outs(
        session, limit=limit, offset=offset, search=search, is_active=is_active
    )


@router.post("", response_model=ClientOut, status_code=status.HTTP_201_CREATED)
async def create_client(
    payload: ClientCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    return await service.create_client(session, payload, actor_id=_actor_id(request))


@router.get("/{client_id}", response_model=ClientDetailOut)
async def get_client(
    client_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("client.read")),
):
    return await service.get_client_detail(session, client_id)


@router.patch("/{client_id}", response_model=ClientDetailOut)
async def update_client(
    client_id: uuid.UUID,
    payload: ClientUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    return await service.update_client(session, client_id, payload, actor_id=_actor_id(request))


@router.post(
    "/{client_id}/contacts",
    response_model=ClientContactOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_client_contact(
    client_id: uuid.UUID,
    payload: ClientContactCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    return await service.add_client_contact(
        session, client_id, payload, actor_id=_actor_id(request)
    )


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_client(
    client_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    await service.soft_delete_client(session, client_id, actor_id=_actor_id(request))


@router.post("/{client_id}/restore", response_model=ClientOut)
async def restore_client(
    client_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    return await service.restore_client(session, client_id, actor_id=_actor_id(request))
