"""audit_logs read router — append-only compliance trail (admin only)."""

from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy import func, select

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.users.models import User
from app.schemas.base import BaseSchema
from app.shared.audit_models import AuditLog

router = APIRouter()


class AuditLogOut(BaseSchema):
    id: UUID
    actor_id: UUID | None = None
    actor_name: str | None = None
    actor_email: str | None = None
    action: str
    entity: str
    entity_id: str | None = None
    ip: str | None = None
    diff: dict[str, Any] | None = None
    created_at: datetime


@router.get("", response_model=list[AuditLogOut])
async def list_audit_logs(
    response: Response,
    session: SessionDep,
    entity: str | None = Query(default=None, max_length=64),
    action: str | None = Query(default=None, max_length=64),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("*")),
):
    count_stmt = select(func.count(AuditLog.id))
    stmt = (
        select(AuditLog, User.full_name, User.email)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .order_by(AuditLog.created_at.desc())
        .offset(offset)
        .limit(limit)
    )
    if entity:
        count_stmt = count_stmt.where(AuditLog.entity == entity)
        stmt = stmt.where(AuditLog.entity == entity)
    if action:
        count_stmt = count_stmt.where(AuditLog.action == action)
        stmt = stmt.where(AuditLog.action == action)

    total = int((await session.execute(count_stmt)).scalar_one())
    response.headers["X-Total-Count"] = str(total)

    rows = (await session.execute(stmt)).all()
    return [
        AuditLogOut(
            id=log.id,
            actor_id=log.actor_id,
            actor_name=full_name,
            actor_email=email,
            action=log.action,
            entity=log.entity,
            entity_id=log.entity_id,
            ip=log.ip,
            diff=log.diff,
            created_at=log.created_at,
        )
        for log, full_name, email in rows
    ]
