"""clients router — thin; business logic lives in service.py."""

import uuid

from fastapi import APIRouter, Depends, Query, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.clients import service
from app.modules.clients.schemas import ClientCreate, ClientOut

router = APIRouter()


@router.get("", response_model=list[ClientOut])
async def list_clients(
    session: SessionDep,
    limit: int = Query(default=50, ge=1, le=100),
    search: str | None = Query(default=None, max_length=100),
    _: object = Depends(require("client.read")),
):
    return await service.list_clients(session, limit=limit, search=search)


@router.post("", response_model=ClientOut, status_code=status.HTTP_201_CREATED)
async def create_client(
    payload: ClientCreate,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    return await service.create_client(session, payload)


@router.get("/{client_id}", response_model=ClientOut)
async def get_client(
    client_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("client.read")),
):
    return await service.get_client(session, client_id)


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_client(
    client_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("client.write")),
):
    await service.soft_delete_client(session, client_id)
