"""Notifications service — milestone feed + deadline alerts with per-user read state."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rbac import Role, has_permission
from app.modules.billing.models import Billing, Payment
from app.modules.bom.models import Bom
from app.modules.coc.models import CocCertificate
from app.modules.notifications.models import NotificationRead, NotificationWatermark
from app.modules.notifications.schemas import NotificationItemOut, NotificationListOut
from app.modules.projects.models import Project
from app.modules.quotations.models import Quotation
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus
from app.shared.audit_models import AuditLog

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


def _parse_uuid(raw: str | None) -> UUID | None:
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


async def _resolve_project_ids(
    session: AsyncSession, rows: list[tuple[AuditLog, str | None]]
) -> dict[tuple[str, str], UUID]:
    """Batch-resolve document entity IDs → parent project_id for direct workspace links."""
    by_entity: dict[str, set[UUID]] = {
        "quotation": set(),
        "bom": set(),
        "coc": set(),
        "wac": set(),
        "billing": set(),
        "payment": set(),
    }
    for log, _ in rows:
        if log.entity in by_entity:
            uid = _parse_uuid(log.entity_id)
            if uid is not None:
                by_entity[log.entity].add(uid)

    out: dict[tuple[str, str], UUID] = {}
    model_map = [
        ("quotation", Quotation, Quotation.id, Quotation.project_id),
        ("bom", Bom, Bom.id, Bom.project_id),
        ("coc", CocCertificate, CocCertificate.id, CocCertificate.project_id),
        ("wac", WacCertificate, WacCertificate.id, WacCertificate.project_id),
        ("billing", Billing, Billing.id, Billing.project_id),
    ]
    for entity, _, id_col, proj_col in model_map:
        ids = by_entity[entity]
        if not ids:
            continue
        res = (await session.execute(select(id_col, proj_col).where(id_col.in_(ids)))).all()
        for doc_id, proj_id in res:
            out[(entity, str(doc_id))] = proj_id

    if by_entity["payment"]:
        pay_res = (
            await session.execute(
                select(Payment.id, Billing.project_id)
                .join(Billing, Billing.id == Payment.billing_id)
                .where(Payment.id.in_(by_entity["payment"]))
            )
        ).all()
        for pay_id, proj_id in pay_res:
            out[("payment", str(pay_id))] = proj_id

    return out


_TAB_BY_ENTITY = {
    "quotation": "quotation",
    "bom": "bom",
    "coc": "coc",
    "wac": "warranty",
    "billing": "billing",
    "payment": "billing",
}


def _target_path(
    entity: str, entity_id: str | None, action: str, proj_lookup: dict[tuple[str, str], UUID]
) -> str:
    if action.endswith("deleted"):
        return "/bin"
    if entity == "project" and entity_id:
        return f"/projects/{entity_id}"
    if entity in _TAB_BY_ENTITY and entity_id:
        pid = proj_lookup.get((entity, entity_id))
        if pid is not None:
            return f"/projects/{pid}/{_TAB_BY_ENTITY[entity]}"
        return "/projects"
    if entity == "client":
        return "/clients"
    if entity == "user":
        return "/users"
    return "/dashboard"


async def _collect_items(
    session: AsyncSession, *, user_id: UUID, role: str
) -> list[NotificationItemOut]:
    wm_row = await session.get(NotificationWatermark, user_id)
    read_before = wm_row.read_all_before if wm_row is not None else None

    read_keys = set(
        (
            await session.execute(
                select(NotificationRead.notification_key).where(NotificationRead.user_id == user_id)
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
    proj_lookup = await _resolve_project_ids(session, audit_rows)
    include_actor = role == Role.ADMIN

    for log, actor_name in audit_rows:
        meta = _ACTION_META.get(log.action)
        if meta is None:
            continue
        category, severity, req_perm, verb = meta
        if not has_permission(role, req_perm):
            continue

        key = f"audit:{log.id}"
        created = log.created_at
        if created.tzinfo is None:
            created = created.replace(tzinfo=UTC)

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
                target_path=_target_path(log.entity, log.entity_id, log.action, proj_lookup),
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
    )


async def mark_read(
    session: AsyncSession, *, user_id: UUID, role: str, notification_key: str
) -> int:
    stmt = (
        pg_insert(NotificationRead)
        .values(user_id=user_id, notification_key=notification_key)
        .on_conflict_do_nothing(index_elements=["user_id", "notification_key"])
    )
    await session.execute(stmt)
    await session.flush()
    remaining = await _collect_items(session, user_id=user_id, role=role)
    return sum(1 for it in remaining if not it.is_read)


async def mark_all_read(session: AsyncSession, *, user_id: UUID, role: str) -> int:
    now = datetime.now(tz=UTC)
    wm_stmt = (
        pg_insert(NotificationWatermark)
        .values(user_id=user_id, read_all_before=now)
        .on_conflict_do_update(
            index_elements=["user_id"],
            set_={"read_all_before": now},
        )
    )
    await session.execute(wm_stmt)

    # Mark active synthesized deadline alerts read too so badge resets cleanly to 0.
    visible = await _collect_items(session, user_id=user_id, role=role)
    for it in visible:
        if not it.is_read and not it.key.startswith("audit:"):
            await session.execute(
                pg_insert(NotificationRead)
                .values(user_id=user_id, notification_key=it.key)
                .on_conflict_do_nothing(index_elements=["user_id", "notification_key"])
            )

    await session.flush()
    return 0
