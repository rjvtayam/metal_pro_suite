"""Notifications service — milestone feed + deadline alerts with per-user read state."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import Role, has_permission
from app.modules.notifications.models import (
    NotificationDismissal,
    NotificationRead,
    NotificationWatermark,
)
from app.modules.notifications.schemas import (
    NotificationItemOut,
    NotificationListOut,
    NotificationReadAckOut,
)
from app.modules.projects.models import Project
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus
from app.shared.audit_models import AuditLog
from app.shared.audit_targets import build_target_path, resolve_project_ids

# (category, severity, required_permission, verb)
_ACTION_META: dict[str, tuple[str, str, str, str]] = {
    "project.created": ("project", "info", "project.read", "Project created"),
    "project.status_changed": ("project", "info", "project.read", "Project stage updated"),
    "project.cascade_deleted": ("bin", "warning", "project.read", "Project moved to Bin"),
    "project.cascade_restored": ("project", "success", "project.read", "Project restored"),
    "quotation.created": ("quotation", "info", "quotation.read", "Quotation drafted"),
    "quotation.revised": ("quotation", "info", "quotation.read", "Quotation revised"),
    "quotation.issued": ("quotation", "urgent", "quotation.read", "Quotation sent to client"),
    "quotation.accepted": ("quotation", "success", "quotation.read", "Quotation accepted"),
    "quotation.rejected": ("quotation", "warning", "quotation.read", "Quotation rejected"),
    "quotation.expired": ("quotation", "warning", "quotation.read", "Quotation expired"),
    "bom.created": ("bom", "info", "bom.read", "BOM drafted"),
    "bom.status_changed": ("bom", "success", "bom.read", "BOM status updated"),
    "coc.created": ("certificate", "info", "certificate.read", "COC drafted"),
    "coc.issued": ("certificate", "urgent", "certificate.read", "COC issued for verification"),
    "coc.signed": ("certificate", "success", "certificate.read", "COC signed"),
    "coc.voided": ("certificate", "warning", "certificate.read", "COC voided"),
    "wac.created": ("certificate", "info", "certificate.read", "WAC drafted"),
    "wac.issued": ("certificate", "urgent", "certificate.read", "WAC issued for acceptance"),
    "wac.signed": ("certificate", "success", "certificate.read", "WAC signed"),
    "wac.voided": ("certificate", "warning", "certificate.read", "WAC voided"),
    "billing.created": ("billing", "info", "billing.read", "Billing drafted"),
    "billing.issued": ("billing", "urgent", "billing.read", "Billing issued for approval"),
    "billing.approved": ("billing", "success", "billing.read", "Billing approved"),
    "billing.voided": ("billing", "warning", "billing.read", "Billing voided"),
    "payment.recorded": ("payment", "success", "billing.read", "Payment recorded"),
    "client.created": ("client", "info", "client.read", "Client added"),
    "user.created": ("admin", "info", "*", "User account created"),
    "user.updated": ("admin", "info", "*", "User account updated"),
    "user.service_ended": ("admin", "warning", "*", "Staff account service ended"),
    "user.service_reinstated": ("admin", "success", "*", "Staff account reinstated"),
    "user.password_reset_requested": ("admin", "warning", "*", "Password reset requested"),
    "user.password_reset": ("admin", "info", "*", "User password reset"),
}

_TRACKED_ACTIONS = tuple(_ACTION_META.keys())

_DOC_LABEL_KEYS = (
    "billing_no",
    "quotation_no",
    "coc_no",
    "wac_no",
    "project_code",
    "client_code",
    "email",
)


def _extract_subject_token(entity: str, diff: dict | None) -> str:
    if isinstance(diff, dict):
        for key in _DOC_LABEL_KEYS:
            if diff.get(key):
                return str(diff[key])
        if diff.get("amount"):
            return f"PHP {diff['amount']}"
        if diff.get("to"):
            return f"→ {diff['to']}"
        if diff.get("version") is not None:
            return f"v{diff['version']}"
    return entity.title()


# Shared entity route lookup lives in app.shared.audit_targets.


async def _collect_items(
    session: AsyncSession, *, user_id: UUID, role: str
) -> list[NotificationItemOut]:
    wm_row = await session.get(NotificationWatermark, user_id)
    read_before = wm_row.read_all_before if wm_row is not None else None
    dismissed_before = wm_row.dismissed_all_before if wm_row is not None else None

    read_keys = set(
        (
            await session.execute(
                select(NotificationRead.notification_key).where(NotificationRead.user_id == user_id)
            )
        )
        .scalars()
        .all()
    )
    dismissed_keys = set(
        (
            await session.execute(
                select(NotificationDismissal.notification_key).where(
                    NotificationDismissal.user_id == user_id
                )
            )
        )
        .scalars()
        .all()
    )

    items: list[NotificationItemOut] = []

    # 1. Urgent / deadline alerts: signed warranties expiring within 30 days.
    if has_permission(role, "certificate.read"):
        today = datetime.now(tz=UTC).date()
        cutoff = today + timedelta(days=30)
        expiring_rows = (
            await session.execute(
                select(WacCertificate, Project.project_code, Project.subject)
                .join(Project, Project.id == WacCertificate.project_id)
                .where(
                    WacCertificate.status == WacStatus.SIGNED,
                    WacCertificate.warranty_end_date.is_not(None),
                    WacCertificate.warranty_end_date >= today,
                    WacCertificate.warranty_end_date <= cutoff,
                    Project.deleted_at.is_(None),
                )
                .order_by(WacCertificate.warranty_end_date.asc())
                .limit(5)
            )
        ).all()
        for wac, pcode, psubj in expiring_rows:
            if wac.warranty_end_date is None:
                continue
            days_left = (wac.warranty_end_date - today).days
            key = f"wac-expiring:{wac.id}:{wac.warranty_end_date.isoformat()}"
            if key in dismissed_keys:
                continue
            ts = datetime.combine(today, datetime.min.time(), tzinfo=UTC)
            items.append(
                NotificationItemOut(
                    key=key,
                    category="certificate",
                    severity="warning",
                    title=f"Warranty expiring in {days_left}d · {wac.wac_no}",
                    message=f"{pcode} · {psubj}",
                    actor_name=None,
                    target_path=f"/projects/{wac.project_id}/warranty",
                    is_read=(key in read_keys),
                    created_at=ts,
                )
            )

    # 2. Recent milestone events from AuditLog filtered by caller RBAC permissions.
    audit_rows = (
        await session.execute(
            select(AuditLog, User.full_name)
            .outerjoin(User, User.id == AuditLog.actor_id)
            .where(AuditLog.action.in_(_TRACKED_ACTIONS))
            .order_by(AuditLog.created_at.desc())
            .limit(80)
        )
    ).all()
    proj_lookup = await resolve_project_ids(session, [log for log, _ in audit_rows])
    include_actor = role == Role.ADMIN

    for log, actor_name in audit_rows:
        meta = _ACTION_META.get(log.action)
        if meta is None:
            continue
        category, severity, req_perm, verb = meta
        if not has_permission(role, req_perm):
            continue

        key = f"audit:{log.id}"
        if key in dismissed_keys:
            continue
        created = log.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)
        if dismissed_before is not None and created <= dismissed_before:
            continue

        is_own = log.actor_id == user_id
        already_read = (
            key in read_keys
            or is_own
            or (read_before is not None and created <= read_before)
        )
        token = _extract_subject_token(log.entity, log.diff)
        actor_text = actor_name if (include_actor and actor_name) else "Team"
        msg = f"{token} · by {actor_text}" if not is_own else f"{token} · by you"

        items.append(
            NotificationItemOut(
                key=key,
                category=category,
                severity=severity,
                title=verb,
                message=msg,
                actor_name=actor_name if include_actor else None,
                target_path=build_target_path(
                    log.entity,
                    log.entity_id,
                    log.action,
                    proj_lookup,
                    fallback="/dashboard",
                )
                or "/dashboard",
                is_read=already_read,
                created_at=created,
            )
        )

    # Keep unread deadline alerts first, then pure reverse-chronological feed so
    # marking an item read never jumps it out from under the user's cursor.
    items.sort(
        key=lambda it: (
            0 if (it.key.startswith("wac-expiring:") and not it.is_read) else 1,
            -it.created_at.timestamp(),
        )
    )
    return items


async def list_notifications(
    session: AsyncSession,
    *,
    user_id: UUID,
    role: str,
    unread_only: bool = False,
    limit: int = 30,
) -> NotificationListOut:
    all_items = await _collect_items(session, user_id=user_id, role=role)
    unread_count = sum(1 for it in all_items if not it.is_read)
    urgent_count = sum(
        1 for it in all_items if not it.is_read and it.severity in ("urgent", "warning")
    )
    filtered = [it for it in all_items if not it.is_read] if unread_only else all_items
    return NotificationListOut(
        items=filtered[:limit],
        unread_count=unread_count,
        urgent_count=urgent_count,
        total_count=len(all_items),
    )


async def _bulk_insert_keys(
    session: AsyncSession,
    model_cls: type[NotificationRead] | type[NotificationDismissal],
    *,
    user_id: UUID,
    keys: list[str],
) -> None:
    unique_keys = list(dict.fromkeys(k.strip() for k in keys if k and k.strip()))
    if not unique_keys:
        return
    stmt = (
        pg_insert(model_cls)
        .values([{"user_id": user_id, "notification_key": k} for k in unique_keys])
        .on_conflict_do_nothing(index_elements=["user_id", "notification_key"])
    )
    await session.execute(stmt)


async def _build_ack(
    session: AsyncSession, *, user_id: UUID, role: str
) -> NotificationReadAckOut:
    items = await _collect_items(session, user_id=user_id, role=role)
    unread = sum(1 for it in items if not it.is_read)
    urgent = sum(1 for it in items if not it.is_read and it.severity in ("urgent", "warning"))
    return NotificationReadAckOut(
        ok=True,
        unread_count=unread,
        urgent_count=urgent,
        total_count=len(items),
    )


async def mark_read(
    session: AsyncSession, *, user_id: UUID, role: str, notification_key: str
) -> int:
    await _bulk_insert_keys(
        session, NotificationRead, user_id=user_id, keys=[notification_key]
    )
    await session.flush()
    return (await _build_ack(session, user_id=user_id, role=role)).unread_count


async def mark_many_read(
    session: AsyncSession, *, user_id: UUID, role: str, notification_keys: list[str]
) -> NotificationReadAckOut:
    await _bulk_insert_keys(
        session, NotificationRead, user_id=user_id, keys=notification_keys
    )
    await session.flush()
    return await _build_ack(session, user_id=user_id, role=role)


async def mark_all_read(session: AsyncSession, *, user_id: UUID, role: str) -> int:
    visible = await _collect_items(session, user_id=user_id, role=role)
    cutoff = max(
        [it.created_at for it in visible if it.key.startswith("audit:")]
        + [datetime.now(tz=UTC)]
    )
    wm_stmt = (
        pg_insert(NotificationWatermark)
        .values(user_id=user_id, read_all_before=cutoff)
        .on_conflict_do_update(
            index_elements=["user_id"],
            set_={"read_all_before": cutoff},
        )
    )
    await session.execute(wm_stmt)

    # Mark active synthesized deadline alerts read too so badge resets cleanly to 0.
    non_audit_unread = [
        it.key for it in visible if not it.is_read and not it.key.startswith("audit:")
    ]
    await _bulk_insert_keys(
        session, NotificationRead, user_id=user_id, keys=non_audit_unread
    )

    await session.flush()
    return 0


async def dismiss_notifications(
    session: AsyncSession, *, user_id: UUID, role: str, notification_keys: list[str]
) -> NotificationReadAckOut:
    await _bulk_insert_keys(
        session, NotificationDismissal, user_id=user_id, keys=notification_keys
    )
    await session.flush()
    return await _build_ack(session, user_id=user_id, role=role)


async def dismiss_all(
    session: AsyncSession, *, user_id: UUID, role: str, read_only: bool = False
) -> NotificationReadAckOut:
    visible = await _collect_items(session, user_id=user_id, role=role)
    if read_only:
        await _bulk_insert_keys(
            session,
            NotificationDismissal,
            user_id=user_id,
            keys=[it.key for it in visible if it.is_read],
        )
        await session.flush()
        return await _build_ack(session, user_id=user_id, role=role)

    now = datetime.now(tz=UTC)
    cutoff = max(
        [it.created_at for it in visible if it.key.startswith("audit:")] + [now]
    )
    wm_stmt = (
        pg_insert(NotificationWatermark)
        .values(user_id=user_id, read_all_before=cutoff, dismissed_all_before=cutoff)
        .on_conflict_do_update(
            index_elements=["user_id"],
            set_={"dismissed_all_before": cutoff},
        )
    )
    await session.execute(wm_stmt)

    non_audit_keys = [it.key for it in visible if not it.key.startswith("audit:")]
    await _bulk_insert_keys(
        session, NotificationDismissal, user_id=user_id, keys=non_audit_keys
    )
    await session.flush()
    return await _build_ack(session, user_id=user_id, role=role)
