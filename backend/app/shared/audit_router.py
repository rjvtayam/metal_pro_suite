"""audit_logs read router — append-only compliance trail (admin only)."""

import csv
import io
from collections.abc import AsyncIterator
from datetime import UTC, date, datetime, time, timedelta
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import Text, cast, func, or_, select

from app.core.db import SessionDep, SessionLocal
from app.core.rbac import require
from app.modules.users.models import User
from app.schemas.base import BaseSchema
from app.shared.audit_models import AuditLog
from app.shared.audit_targets import build_target_path, resolve_project_ids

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
    target_path: str | None = None
    created_at: datetime


class AuditActorOut(BaseSchema):
    id: UUID
    full_name: str
    email: str


def _apply_filters(
    stmt,
    *,
    entity: str | None,
    action: str | None,
    category: str | None,
    actor_id: UUID | None,
    date_from: date | None,
    date_to: date | None,
    q: str | None,
):
    if entity:
        stmt = stmt.where(AuditLog.entity == entity)
    if action:
        stmt = stmt.where(AuditLog.action == action)
    if actor_id is not None:
        stmt = stmt.where(AuditLog.actor_id == actor_id)
    if date_from is not None:
        start_dt = datetime.combine(date_from, time.min, tzinfo=UTC)
        stmt = stmt.where(AuditLog.created_at >= start_dt)
    if date_to is not None:
        end_dt = datetime.combine(date_to + timedelta(days=1), time.min, tzinfo=UTC)
        stmt = stmt.where(AuditLog.created_at < end_dt)

    if category:
        cat = category.strip().lower()
        if cat == "created":
            stmt = stmt.where(
                or_(
                    AuditLog.action.ilike("%.created"),
                    AuditLog.action.ilike("%.uploaded"),
                    AuditLog.action.ilike("%.recorded"),
                    AuditLog.action.ilike("%.contact_added"),
                )
            )
        elif cat == "updated":
            stmt = stmt.where(
                or_(
                    AuditLog.action.ilike("%.updated"),
                    AuditLog.action.ilike("%.changed"),
                    AuditLog.action.ilike("%.revised"),
                )
            )
        elif cat == "approved":
            stmt = stmt.where(
                or_(
                    AuditLog.action.ilike("%.issued"),
                    AuditLog.action.ilike("%.approved"),
                    AuditLog.action.ilike("%.signed"),
                    AuditLog.action.ilike("%.accepted"),
                )
            )
        elif cat == "deleted":
            stmt = stmt.where(
                or_(
                    AuditLog.action.ilike("%.voided"),
                    AuditLog.action.ilike("%.deleted"),
                    AuditLog.action.ilike("%.purged"),
                    AuditLog.action.ilike("%.rejected"),
                    AuditLog.action.ilike("%.service_ended"),
                )
            )
        elif cat == "auth":
            stmt = stmt.where(
                or_(
                    AuditLog.action.ilike("user.%"),
                    AuditLog.entity == "mail_settings",
                )
            )

    if q and q.strip():
        pattern = f"%{q.strip()}%"
        stmt = stmt.where(
            or_(
                User.full_name.ilike(pattern),
                User.email.ilike(pattern),
                AuditLog.action.ilike(pattern),
                AuditLog.entity.ilike(pattern),
                AuditLog.entity_id.ilike(pattern),
                cast(AuditLog.diff, Text).ilike(pattern),
            )
        )
    return stmt


def _csv_safe(val: object) -> str:
    text = "" if val is None else str(val)
    if text and text[0] in ("=", "+", "-", "@", "\t", "\r"):
        return f"'{text}"
    return text


def _summarize_diff_plain(diff: dict[str, Any] | None) -> str:
    if not diff or not isinstance(diff, dict):
        return ""
    parts: list[str] = []
    for k, v in diff.items():
        label = k.replace("_", " ").strip().title()
        if isinstance(v, dict) and "from" in v and "to" in v:
            parts.append(f"{label}: {v.get('from') or '—'} -> {v.get('to') or '—'}")
        elif k == "size_bytes" and isinstance(v, int | float):
            if v >= 1024 * 1024:
                parts.append(f"File Size: {v / (1024 * 1024):.1f} MB")
            elif v >= 1024:
                parts.append(f"File Size: {v / 1024:.1f} KB")
            else:
                parts.append(f"File Size: {int(v)} B")
        else:
            parts.append(f"{label}: {v}")
    return " · ".join(parts)


@router.get("/actors", response_model=list[AuditActorOut])
async def list_audit_actors(
    session: SessionDep,
    _: object = Depends(require("*")),
):
    stmt = (
        select(User.id, User.full_name, User.email)
        .join(AuditLog, AuditLog.actor_id == User.id)
        .distinct()
        .order_by(User.full_name.asc())
    )
    rows = (await session.execute(stmt)).all()
    return [AuditActorOut(id=uid, full_name=name, email=email) for uid, name, email in rows]


@router.get("", response_model=list[AuditLogOut])
async def list_audit_logs(
    response: Response,
    session: SessionDep,
    entity: str | None = Query(default=None, max_length=64),
    action: str | None = Query(default=None, max_length=64),
    category: str | None = Query(default=None, max_length=32),
    actor_id: UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("*")),
):
    count_stmt = _apply_filters(
        select(func.count(AuditLog.id)).outerjoin(User, User.id == AuditLog.actor_id),
        entity=entity,
        action=action,
        category=category,
        actor_id=actor_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )
    stmt = _apply_filters(
        select(AuditLog, User.full_name, User.email)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .order_by(AuditLog.created_at.desc())
        .offset(offset)
        .limit(limit),
        entity=entity,
        action=action,
        category=category,
        actor_id=actor_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )

    total = int((await session.execute(count_stmt)).scalar_one())
    response.headers["X-Total-Count"] = str(total)

    rows = (await session.execute(stmt)).all()
    proj_lookup = await resolve_project_ids(session, [log for log, _, _ in rows])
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
            target_path=build_target_path(
                log.entity, log.entity_id, log.action, proj_lookup, fallback=None
            ),
            created_at=log.created_at,
        )
        for log, full_name, email in rows
    ]


@router.get("/export")
async def export_audit_logs(
    entity: str | None = Query(default=None, max_length=64),
    action: str | None = Query(default=None, max_length=64),
    category: str | None = Query(default=None, max_length=32),
    actor_id: UUID | None = Query(default=None),
    date_from: date | None = Query(default=None),
    date_to: date | None = Query(default=None),
    q: str | None = Query(default=None, max_length=120),
    _: object = Depends(require("*")),
):
    """Stream the filtered audit trail as CSV — with no row cap.

    A server-side cursor feeds rows in batches straight into the response
    body: the export is complete no matter how large the trail grows (the old
    5,000-row limit silently truncated it) while memory stays bounded to one
    batch. The stream opens its own session — request-scoped dependencies are
    torn down before a streamed body finishes, so the export must not borrow
    the request's session.
    """
    stmt = _apply_filters(
        select(AuditLog, User.full_name, User.email)
        .outerjoin(User, User.id == AuditLog.actor_id)
        .order_by(AuditLog.created_at.desc())
        .execution_options(yield_per=500),
        entity=entity,
        action=action,
        category=category,
        actor_id=actor_id,
        date_from=date_from,
        date_to=date_to,
        q=q,
    )

    slug = entity or "all"
    filename = f"metalpro-audit-{slug}-{datetime.now(tz=UTC).date().isoformat()}.csv"

    async def _csv_stream() -> AsyncIterator[str]:
        async with SessionLocal() as stream_session:
            result = await stream_session.stream(stmt)
            buf = io.StringIO()
            writer = csv.writer(buf)
            writer.writerow(
                [
                    "Timestamp",
                    "Actor",
                    "Actor Email",
                    "Action",
                    "Entity",
                    "Reference ID",
                    "Source IP",
                    "Details",
                ]
            )
            # UTF-8 BOM first — Excel opens the streamed CSV without mojibake.
            yield "\ufeff" + buf.getvalue()
            buf.seek(0)
            buf.truncate(0)
            written = 0
            async for log, full_name, email in result:
                writer.writerow(
                    [
                        _csv_safe(log.created_at.isoformat()),
                        _csv_safe(full_name or "Automated System"),
                        _csv_safe(email or ""),
                        _csv_safe(log.action.replace(".", " ").replace("_", " ").title()),
                        _csv_safe(log.entity.replace("_", " ").title()),
                        _csv_safe(log.entity_id or ""),
                        _csv_safe(log.ip or "Internal"),
                        _csv_safe(_summarize_diff_plain(log.diff)),
                    ]
                )
                written += 1
                if written % 200 == 0:  # flush per batch, not per row
                    yield buf.getvalue()
                    buf.seek(0)
                    buf.truncate(0)
            yield buf.getvalue()

    return StreamingResponse(
        _csv_stream(),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
