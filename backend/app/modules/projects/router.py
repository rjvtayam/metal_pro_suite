"""projects router — thin; lifecycle rules live in service.py."""

import uuid

from fastapi import APIRouter, Depends, Query, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.projects import service
from app.modules.projects.schemas import ProjectCreate, ProjectOut, ProjectStatusUpdate

router = APIRouter()


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    session: SessionDep,
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=100),
    _: object = Depends(require("project.read")),
):
    return await service.list_projects(session, status_filter=status_filter, limit=limit)


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    return await service.create_project(session, payload)


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("project.read")),
):
    return await service.get_project(session, project_id)


@router.patch("/{project_id}/status", response_model=ProjectOut)
async def transition_project(
    project_id: uuid.UUID,
    payload: ProjectStatusUpdate,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    return await service.transition_status(session, project_id, payload.status)
