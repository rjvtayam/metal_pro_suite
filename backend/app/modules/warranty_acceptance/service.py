"""wac service — Work Acceptance & Warranty Certificate lifecycle (sample 2).

Rules:
  * Numbering: allocate_number('wac', <year>) at creation -> WAC-2026-0001
    (gapless, year-scoped; a voided number is never reused).
  * Draft is the only editable state. Issue snapshots the customer and freezes
    the completion date and the warranty period.
  * Warranty dates are an ADDITION over the sample (the format has no warranty
    field). On issue, warranty_start defaults to the completion date and
    warranty_end to warranty_start + 1 year when not supplied explicitly.
  * Sign records the customer's acceptance; void (with reason) is the only
    post-issue mutation — certificates are never hard-deleted (point E).
"""

import uuid
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.clients.service import get_client
from app.modules.projects.models import Project
from app.modules.projects.service import get_project
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus
from app.modules.warranty_acceptance.schemas import (
    WacCreate,
    WacIssue,
    WacSign,
    WacUpdate,
)
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, year_scope
from app.shared.soft_delete import (
    ensure_parent_live,
    fetch_for_restore,
    restore_record,
    soft_delete_record,
)

WARRANTY_YEARS = 1


def _add_years(value: date, years: int) -> date:
    """Calendar-year addition; 29 Feb clamps to 28 Feb on a non-leap target."""
    try:
        return value.replace(year=value.year + years)
    except ValueError:
        return value.replace(year=value.year + years, day=28)


async def _actor_name(session: AsyncSession, actor_id: uuid.UUID | None) -> str | None:
    if actor_id is None:
        return None
    return (
        await session.execute(select(User.full_name).where(User.id == actor_id))
    ).scalar_one_or_none()


async def _actor_title(session: AsyncSession, actor_id: uuid.UUID | None) -> str | None:
    """Role-derived designation for the 'Certified By' block."""
    if actor_id is None:
        return None
    from app.shared.pdf import role_title

    role = (
        await session.execute(select(User.role).where(User.id == actor_id))
    ).scalar_one_or_none()
    return role_title(role)


async def create_wac(
    session: AsyncSession, payload: WacCreate, *, actor_id: uuid.UUID | None = None
) -> WacCertificate:
    project = await get_project(session, payload.project_id)

    wac = WacCertificate(
        wac_no=await allocate_number(session, "wac", year_scope()),
        project_id=project.id,
        po_number=payload.po_number if payload.po_number is not None else project.po_number,
        scope_of_supply=payload.scope_of_supply,
        network_no=payload.network_no if payload.network_no is not None else project.network_no,
        location=payload.location if payload.location is not None else project.location,
        completion_date=payload.completion_date or project.completion_date,
        warranty_start_date=payload.warranty_start_date,
        warranty_end_date=payload.warranty_end_date,
        status=WacStatus.DRAFT,
    )
    session.add(wac)
    await session.flush()
    await audit.record(
        session,
        actor_id=actor_id,
        action="wac.created",
        entity="wac",
        entity_id=wac.id,
        diff={"wac_no": wac.wac_no},
    )
    queue_event(
        session,
        entity="wac",
        action="created",
        entity_id=wac.id,
        project_id=wac.project_id,
    )
    await session.flush()
    return wac


async def update_wac(
    session: AsyncSession,
    wac_id: uuid.UUID,
    payload: WacUpdate,
    *,
    actor_id: uuid.UUID | None = None,
) -> WacCertificate:
    """Draft-only full replacement of the editable content."""
    wac = await get_wac(session, wac_id)
    _require_draft(wac)

    wac.po_number = payload.po_number
    wac.scope_of_supply = payload.scope_of_supply
    wac.network_no = payload.network_no
    wac.location = payload.location
    wac.completion_date = payload.completion_date
    wac.warranty_start_date = payload.warranty_start_date
    wac.warranty_end_date = payload.warranty_end_date

    await audit.record(
        session,
        actor_id=actor_id,
        action="wac.updated",
        entity="wac",
        entity_id=wac.id,
        diff={"wac_no": wac.wac_no},
    )
    queue_event(
        session,
        entity="wac",
        action="updated",
        entity_id=wac.id,
        project_id=wac.project_id,
    )
    await session.flush()
    return wac


async def issue_wac(
    session: AsyncSession,
    wac_id: uuid.UUID,
    payload: WacIssue,
    *,
    actor_id: uuid.UUID | None = None,
) -> WacCertificate:
    """draft -> issued: snapshot the customer, freeze dates + warranty period."""
    wac = await get_wac(session, wac_id)
    if wac.status != WacStatus.DRAFT:
        raise ConflictError("Only draft certificates can be issued.")

    project = await get_project(session, wac.project_id)
    client = await get_client(session, project.client_id)

    wac.customer_snapshot = client.name

    if payload.completion_date is not None:
        wac.completion_date = payload.completion_date
    wac.completion_date = wac.completion_date or project.completion_date

    if payload.warranty_start_date is not None:
        wac.warranty_start_date = payload.warranty_start_date
    wac.warranty_start_date = wac.warranty_start_date or wac.completion_date or date.today()

    if payload.warranty_end_date is not None:
        wac.warranty_end_date = payload.warranty_end_date
    wac.warranty_end_date = wac.warranty_end_date or _add_years(
        wac.warranty_start_date, WARRANTY_YEARS
    )

    wac.certified_by_name = payload.certified_by_name or await _actor_name(session, actor_id)
    wac.certified_by_position = payload.certified_by_position or await _actor_title(
        session, actor_id
    )

    wac.status = WacStatus.ISSUED
    wac.issued_at = date.today()

    await audit.record(
        session,
        actor_id=actor_id,
        action="wac.issued",
        entity="wac",
        entity_id=wac.id,
        diff={
            "wac_no": wac.wac_no,
            "customer": wac.customer_snapshot,
            "warranty_end": str(wac.warranty_end_date),
        },
    )
    queue_event(
        session,
        entity="wac",
        action="issued",
        entity_id=wac.id,
        project_id=wac.project_id,
    )
    await session.flush()
    return wac


async def sign_wac(
    session: AsyncSession,
    wac_id: uuid.UUID,
    payload: WacSign,
    *,
    actor_id: uuid.UUID | None = None,
) -> WacCertificate:
    """issued -> signed: record the customer's acceptance."""
    wac = await get_wac(session, wac_id)
    if wac.status != WacStatus.ISSUED:
        raise ConflictError("Only issued certificates can be signed.")

    wac.accepted_by_name = payload.accepted_by_name
    wac.accepted_by_position = payload.accepted_by_position
    wac.accepted_by_org = payload.accepted_by_org
    wac.accepted_at = date.today()
    wac.status = WacStatus.SIGNED

    await audit.record(
        session,
        actor_id=actor_id,
        action="wac.signed",
        entity="wac",
        entity_id=wac.id,
        diff={"wac_no": wac.wac_no, "accepted_by": payload.accepted_by_name},
    )
    queue_event(
        session,
        entity="wac",
        action="signed",
        entity_id=wac.id,
        project_id=wac.project_id,
    )
    await session.flush()
    return wac


async def void_wac(
    session: AsyncSession,
    wac_id: uuid.UUID,
    reason: str,
    *,
    actor_id: uuid.UUID | None = None,
) -> WacCertificate:
    """Void (never delete) a draft/issued/signed certificate."""
    wac = await get_wac(session, wac_id)
    if wac.status == WacStatus.VOID:
        raise ConflictError("Certificate is already void.")
    wac.status = WacStatus.VOID
    wac.voided_at = date.today()
    wac.void_reason = reason
    await audit.record(
        session,
        actor_id=actor_id,
        action="wac.voided",
        entity="wac",
        entity_id=wac.id,
        diff={"wac_no": wac.wac_no, "reason": reason},
    )
    queue_event(
        session,
        entity="wac",
        action="voided",
        entity_id=wac.id,
        project_id=wac.project_id,
    )
    await session.flush()
    return wac


async def get_wac(session: AsyncSession, wac_id: uuid.UUID) -> WacCertificate:
    wac = (
        await session.execute(
            select(WacCertificate).where(
                WacCertificate.id == wac_id, WacCertificate.deleted_at.is_(None)
            )
        )
    ).scalar_one_or_none()
    if wac is None:
        raise NotFoundError(f"WAC {wac_id} not found")
    return wac


async def list_wacs(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[WacCertificate]:
    stmt = (
        select(WacCertificate)
        .where(WacCertificate.deleted_at.is_(None))
        .order_by(WacCertificate.created_at.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 500))
    )
    if project_id:
        stmt = stmt.where(WacCertificate.project_id == project_id)
    if status_filter:
        stmt = stmt.where(WacCertificate.status == status_filter)
    return list((await session.execute(stmt)).scalars())


async def count_wacs(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status_filter: str | None = None,
) -> int:
    stmt = select(func.count(WacCertificate.id)).where(WacCertificate.deleted_at.is_(None))
    if project_id:
        stmt = stmt.where(WacCertificate.project_id == project_id)
    if status_filter:
        stmt = stmt.where(WacCertificate.status == status_filter)
    return int((await session.execute(stmt)).scalar_one())


def _require_draft(wac: WacCertificate) -> None:
    if wac.status == WacStatus.DRAFT:
        return
    if wac.status == WacStatus.VOID:
        raise ImmutableDocumentError("Voided certificates are read-only.")
    raise ImmutableDocumentError(
        "Issued/signed certificates are immutable — void and recreate instead."
    )


async def build_pdf_context(session: AsyncSession, wac_id: uuid.UUID) -> dict:
    """Context for templates/wac.html (sample 2, + our warranty-period row)."""
    from app.shared.pdf import fmt_date

    wac = await get_wac(session, wac_id)
    project = await get_project(session, wac.project_id)

    customer = wac.customer_snapshot
    if not customer:  # draft preview — resolve the live client name
        client = await get_client(session, project.client_id)
        customer = client.name

    warranty_period = "—"
    if wac.warranty_start_date and wac.warranty_end_date:
        warranty_period = (
            f"{fmt_date(wac.warranty_start_date)} – {fmt_date(wac.warranty_end_date)}"
        )

    return {
        "wac_no": wac.wac_no,
        "po_number": wac.po_number,
        "scope_of_supply": wac.scope_of_supply,
        "customer_name": customer,
        "project_subject": project.subject,
        "network_no": wac.network_no,
        "location": wac.location,
        "completion_date": fmt_date(wac.completion_date),
        "warranty_period": warranty_period,
        "certified_by_name": wac.certified_by_name,
        "certified_by_position": wac.certified_by_position,
        "accepted_by_org": wac.accepted_by_org,
        "accepted_by_name": wac.accepted_by_name,
        "accepted_by_position": wac.accepted_by_position,
    }


# --- soft delete / retrieve (bin) -------------------------------------------


async def soft_delete_wac(
    session: AsyncSession, wac_id: uuid.UUID, *, actor_id=None
) -> None:
    """Move to the bin. D1/D2: draft certificates only — issued/signed/void
    are compliance records; their mistake-recovery path is the void flow."""
    wac = await get_wac(session, wac_id)
    _require_draft(wac)
    await soft_delete_record(
        session,
        obj=wac,
        entity="wac",
        actor_id=actor_id,
        project_id=wac.project_id,
        diff={"wac_no": wac.wac_no, "status": str(wac.status)},
    )


async def restore_wac(
    session: AsyncSession, wac_id: uuid.UUID, *, actor_id=None
) -> WacCertificate:
    """Retrieve from the bin. D4: the project must be live first."""
    wac = await fetch_for_restore(session, WacCertificate, wac_id, label="WAC")
    await ensure_parent_live(session, Project, wac.project_id, label="Project")
    await restore_record(
        session,
        obj=wac,
        entity="wac",
        actor_id=actor_id,
        project_id=wac.project_id,
        diff={"wac_no": wac.wac_no, "status": str(wac.status)},
    )
    return wac
