"""projects service — creation at first inquiry, status lifecycle, contract amount.

Projects are the anchor: every other module depends on them, never the reverse.
Cross-module reads go through summary functions here or a dedicated aggregator.
"""

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.modules.clients.service import get_client
from app.modules.projects.models import Project, ProjectStatus
from app.modules.projects.schemas import ProjectCreate
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, year_scope

# Allowed lifecycle transitions (Option 1)
TRANSITIONS: dict[str, set[str]] = {
    ProjectStatus.INQUIRY: {ProjectStatus.QUOTING, ProjectStatus.CANCELLED},
    ProjectStatus.QUOTING: {ProjectStatus.AWARDED, ProjectStatus.CANCELLED},
    ProjectStatus.AWARDED: {ProjectStatus.IN_PROGRESS, ProjectStatus.CANCELLED},
    ProjectStatus.IN_PROGRESS: {ProjectStatus.COMPLETED, ProjectStatus.CANCELLED},
    ProjectStatus.COMPLETED: set(),
    ProjectStatus.CANCELLED: set(),
}


async def create_project(
    session: AsyncSession, payload: ProjectCreate, *, actor_id=None
) -> Project:
    await get_client(session, payload.client_id)  # 404 if client missing/deleted
    code = await allocate_number(session, "project", year_scope())

    project = Project(
        project_code=code,
        client_id=payload.client_id,
        subject=payload.subject,
        location=payload.location,
        network_no=payload.network_no,
        po_number=payload.po_number,
        status=ProjectStatus.INQUIRY,
        created_by=actor_id,
    )
    session.add(project)
    await audit.record(
        session,
        actor_id=actor_id,
        action="project.created",
        entity="project",
        entity_id=project.id,
        diff={"project_code": code, "subject": payload.subject},
    )
    queue_event(
        session,
        entity="project",
        action="created",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project


async def list_projects(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Project]:
    stmt = select(Project).where(Project.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    stmt = stmt.order_by(Project.created_at.desc()).offset(max(offset, 0)).limit(min(limit, 100))
    return list((await session.execute(stmt)).scalars())


async def count_projects(session: AsyncSession, *, status_filter: str | None = None) -> int:
    stmt = select(func.count(Project.id)).where(Project.deleted_at.is_(None))
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    return int((await session.execute(stmt)).scalar_one())


async def get_project(session: AsyncSession, project_id: uuid.UUID) -> Project:
    project = await session.get(Project, project_id)
    if project is None or project.deleted_at is not None:
        raise NotFoundError(f"Project {project_id} not found")
    return project


async def transition_status(
    session: AsyncSession, project_id: uuid.UUID, new_status: str, *, actor_id=None
) -> Project:
    project = await get_project(session, project_id)
    allowed = TRANSITIONS.get(project.status, set())
    if new_status not in allowed:
        raise ConflictError(
            f"Cannot transition project from '{project.status}' to '{new_status}'"
        )
    old = project.status
    project.status = new_status
    if new_status == ProjectStatus.IN_PROGRESS and project.started_at is None:
        project.started_at = datetime.now(tz=UTC)
    if new_status == ProjectStatus.COMPLETED and project.completion_date is None:
        project.completion_date = date.today()

    await audit.record(
        session,
        actor_id=actor_id,
        action="project.status_changed",
        entity="project",
        entity_id=project.id,
        diff={"from": old, "to": new_status},
    )
    queue_event(
        session,
        entity="project",
        action="status_changed",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project


async def set_contract_amount(
    session: AsyncSession, project_id: uuid.UUID, amount: Decimal, *, actor_id=None
) -> Project:
    """Called when a variation quotation is accepted (point D)."""
    project = await get_project(session, project_id)
    old = str(project.contract_amount)
    project.contract_amount = amount
    await audit.record(
        session,
        actor_id=actor_id,
        action="project.contract_amount_changed",
        entity="project",
        entity_id=project.id,
        diff={"from": old, "to": str(amount)},
    )
    queue_event(
        session,
        entity="project",
        action="contract_amount_changed",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project
