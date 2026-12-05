"""Audit log — append-only record of every mutation (point 3)."""

import uuid
from typing import Any

from sqlalchemy.ext.asyncio import AsyncSession

from app.shared.audit_models import AuditLog


async def record(
    session: AsyncSession,
    *,
    actor_id: uuid.UUID | None,
    action: str,
    entity: str,
    entity_id: uuid.UUID | str | None = None,
    diff: dict[str, Any] | None = None,
    ip: str | None = None,
) -> AuditLog:
    entry = AuditLog(
        actor_id=actor_id,
        action=action,
        entity=entity,
        entity_id=str(entity_id) if entity_id else None,
        diff=diff,
        ip=ip,
    )
    session.add(entry)
    return entry
