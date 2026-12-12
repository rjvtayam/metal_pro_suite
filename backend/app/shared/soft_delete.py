"""Soft delete / retrieve (bin) mechanics shared by every module.

Plan: docs/SOFT_DELETE_PLAN.md
- D3 cascade stamp: a parent delete stamps children with ONE timestamp so
  restore can bring back exactly that tree (independently-deleted children
  keep their own stamp and stay in the bin).
- D5 numbering: document numbers are never reused (monotonic sequences), so
  restore can never collide with a newer record.
- Every mutation writes an audit row and queues an SSE domain event.
"""

from datetime import UTC, datetime
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.shared import audit
from app.shared.events import queue_event


async def soft_delete_record(
    session: AsyncSession,
    *,
    obj: Any,
    entity: str,
    actor_id: UUID | None = None,
    project_id: UUID | None = None,
    diff: dict[str, Any] | None = None,
) -> datetime:
    """Stamp `obj.deleted_at`, audit `{entity}.deleted`, queue the SSE event.

    Returns the cascade stamp (D3) so callers can stamp children with the
    exact same timestamp.
    """
    stamp = datetime.now(tz=UTC)
    obj.deleted_at = stamp
    await audit.record(
        session,
        actor_id=actor_id,
        action=f"{entity}.deleted",
        entity=entity,
        entity_id=obj.id,
        diff=diff,
    )
    queue_event(
        session, entity=entity, action="deleted", entity_id=obj.id, project_id=project_id
    )
    await session.flush()
    return stamp


async def restore_record(
    session: AsyncSession,
    *,
    obj: Any,
    entity: str,
    actor_id: UUID | None = None,
    project_id: UUID | None = None,
    diff: dict[str, Any] | None = None,
) -> None:
    """Clear `obj.deleted_at`, audit `{entity}.restored`, queue the SSE event."""
    obj.deleted_at = None
    await audit.record(
        session,
        actor_id=actor_id,
        action=f"{entity}.restored",
        entity=entity,
        entity_id=obj.id,
        diff=diff,
    )
    queue_event(
        session, entity=entity, action="restored", entity_id=obj.id, project_id=project_id
    )
    await session.flush()


async def fetch_for_restore(
    session: AsyncSession,
    model: Any,
    obj_id: UUID,
    *,
    label: str,
) -> Any:
    """The row must exist AND currently be in the bin.

    404 when it never existed · 409 when it is already live.
    """
    row = (
        await session.execute(select(model).where(model.id == obj_id))
    ).scalar_one_or_none()
    if row is None:
        raise NotFoundError(f"{label} {obj_id} not found")
    if row.deleted_at is None:
        raise ConflictError(f"{label} is not in the bin.")
    return row


async def ensure_parent_live(
    session: AsyncSession,
    model: Any,
    parent_id: UUID | None,
    *,
    label: str,
) -> None:
    """D4: a child may only be restored while its parent is out of the bin."""
    if parent_id is None:
        return
    row = (
        await session.execute(select(model.id, model.deleted_at).where(model.id == parent_id))
    ).first()
    if row is None:
        raise NotFoundError(f"{label} not found")
    if row.deleted_at is not None:
        raise ConflictError(f"{label} is in the bin — restore it first.")
