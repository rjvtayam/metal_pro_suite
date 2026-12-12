"""projects router — thin; lifecycle rules live in service.py."""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.projects import service
from app.modules.projects.schemas import (
    ProjectCreate,
    ProjectOut,
    ProjectOverviewOut,
    ProjectStatsOut,
    ProjectStatusUpdate,
    ProjectUpdate,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("/stats", response_model=ProjectStatsOut)
async def get_project_stats(
    session: SessionDep,
    _: object = Depends(require("project.read")),
):
    return await service.get_project_stats(session)


@router.get("", response_model=list[ProjectOut])
async def list_projects(
    response: Response,
    session: SessionDep,
    status_filter: str | None = Query(default=None, alias="status"),
    search: str | None = Query(default=None, max_length=120),
    client_id: uuid.UUID | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("project.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_projects(
            session, status_filter=status_filter, search=search, client_id=client_id
        )
    )
    return await service.list_project_outs(
        session,
        status_filter=status_filter,
        search=search,
        client_id=client_id,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=ProjectOut, status_code=status.HTTP_201_CREATED)
async def create_project(
    payload: ProjectCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    project = await service.create_project(session, payload, actor_id=_actor_id(request))
    return await service.to_project_out(session, project)


@router.get("/{project_id}", response_model=ProjectOut)
async def get_project(
    project_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("project.read")),
):
    project = await service.get_project(session, project_id)
    return await service.to_project_out(session, project)


@router.get("/{project_id}/overview", response_model=ProjectOverviewOut)
async def get_project_overview(
    project_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("project.read")),
):
    return await service.get_project_overview(session, project_id)


@router.patch("/{project_id}", response_model=ProjectOut)
async def update_project(
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    project = await service.update_project(
        session, project_id, payload, actor_id=_actor_id(request)
    )
    return await service.to_project_out(session, project)


@router.patch("/{project_id}/status", response_model=ProjectOut)
async def transition_project(
    project_id: uuid.UUID,
    payload: ProjectStatusUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    project = await service.transition_status(
        session, project_id, payload.status, actor_id=_actor_id(request)
    )
    return await service.to_project_out(session, project)


@router.delete("/{project_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_project(
    project_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    await service.soft_delete_project(session, project_id, actor_id=_actor_id(request))


@router.post("/{project_id}/restore", response_model=ProjectOut)
async def restore_project(
    project_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("project.write")),
):
    project = await service.restore_project(session, project_id, actor_id=_actor_id(request))
    return await service.to_project_out(session, project)
