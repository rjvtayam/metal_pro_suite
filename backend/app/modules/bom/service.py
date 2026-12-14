"""bom service — per (project, type) versions, one released BOM per pair.

Rules (spec §3.5 + §1):
  * version = max(version) + 1 scoped to (project_id, bom_type) — never MAX(id).
  * every line amount = qty * unit_price quantized HALF_UP to 2dp (Decimal only).
  * transitions: draft -> released -> superseded (draft -> superseded allowed);
    releasing a BOM auto-supersedes any other released BOM of the same pair.
  * BOMs are never hard-deleted; line items are only editable while draft.
"""

import uuid
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.bom.models import Bom, BomItem, BomStatus
from app.modules.bom.schemas import BomCreate, BomItemIn
from app.modules.projects.models import Project
from app.modules.projects.service import get_project
from app.shared import audit
from app.shared.events import queue_event
from app.shared.soft_delete import (
    ensure_parent_live,
    fetch_for_restore,
    restore_record,
    soft_delete_record,
)

MONEY = Decimal("0.01")

# Allowed lifecycle transitions (spec §3.5)
TRANSITIONS: dict[str, set[str]] = {
    BomStatus.DRAFT: {BomStatus.RELEASED, BomStatus.SUPERSEDED},
    BomStatus.RELEASED: {BomStatus.SUPERSEDED},
    BomStatus.SUPERSEDED: set(),
}


def line_amount(qty: Decimal, unit_price: Decimal) -> Decimal:
    """qty * unit_price quantized HALF_UP to 2dp — Decimal only, never float."""
    return (qty * unit_price).quantize(MONEY, rounding=ROUND_HALF_UP)


def _item_row(spec: BomItemIn, fallback_line: int) -> BomItem:
    return BomItem(
        line_no=spec.line_no or fallback_line,
        item_code=spec.item_code,
        description=spec.description,
        qty=spec.qty,
        unit=spec.unit,
        unit_price=spec.unit_price,
        amount=line_amount(spec.qty, spec.unit_price),
        phase=spec.phase,
    )


async def create_bom(session: AsyncSession, payload: BomCreate, *, actor_id=None) -> Bom:
    project = await get_project(session, payload.project_id)  # 404 if missing/deleted

    max_version = (
        await session.execute(
            select(func.max(Bom.version)).where(
                Bom.project_id == project.id, Bom.bom_type == payload.bom_type
            )
        )
    ).scalar()
    version = (max_version or 0) + 1

    bom = Bom(
        project_id=project.id,
        version=version,
        bom_type=payload.bom_type,
        status=BomStatus.DRAFT,
        notes=payload.notes,
        created_by=actor_id,
    )
    bom.items = [_item_row(spec, i) for i, spec in enumerate(payload.items, start=1)]
    session.add(bom)
    try:
        await session.flush()
    except IntegrityError as exc:  # unique (project_id, bom_type, version) safety
        raise ConflictError(
            f"BOM version {version} already exists for this project and type"
        ) from exc

    await audit.record(
        session,
        actor_id=actor_id,
        action="bom.created",
        entity="bom",
        entity_id=bom.id,
        diff={"version": version, "bom_type": str(bom.bom_type)},
    )
    queue_event(
        session,
        entity="bom",
        action="created",
        entity_id=bom.id,
        project_id=bom.project_id,
    )
    await session.flush()
    return bom


async def list_boms(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Bom]:
    stmt = (
        select(Bom)
        .options(selectinload(Bom.items))  # avoid N+1 when serializing items
        .order_by(Bom.created_at.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 500))
    )
    if project_id:
        stmt = stmt.where(Bom.project_id == project_id)
    if status:
        stmt = stmt.where(Bom.status == status)
    stmt = stmt.where(Bom.deleted_at.is_(None))
    return list((await session.execute(stmt)).scalars())


async def count_boms(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status: str | None = None,
) -> int:
    stmt = select(func.count(Bom.id)).where(Bom.deleted_at.is_(None))
    if project_id:
        stmt = stmt.where(Bom.project_id == project_id)
    if status:
        stmt = stmt.where(Bom.status == status)
    return int((await session.execute(stmt)).scalar_one())


async def get_bom(session: AsyncSession, bom_id: uuid.UUID) -> Bom:
    stmt = select(Bom).where(Bom.id == bom_id, Bom.deleted_at.is_(None)).options(
        selectinload(Bom.items)
    )
    bom = (await session.execute(stmt)).scalar_one_or_none()
    if bom is None:
        raise NotFoundError(f"BOM {bom_id} not found")
    return bom


async def update_bom_items(
    session: AsyncSession, bom_id: uuid.UUID, items: list[BomItemIn], *, actor_id=None
) -> Bom:
    """Replace the whole line-item set — draft only (delete-orphan cascade)."""
    bom = await get_bom(session, bom_id)
    if bom.status != BomStatus.DRAFT:
        raise ConflictError("Only draft BOMs can be edited")

    bom.items.clear()  # old rows go with the delete-orphan cascade
    for i, spec in enumerate(items, start=1):
        bom.items.append(_item_row(spec, i))

    await audit.record(
        session,
        actor_id=actor_id,
        action="bom.items_updated",
        entity="bom",
        entity_id=bom.id,
        diff={"lines": len(items)},
    )
    queue_event(
        session,
        entity="bom",
        action="items_updated",
        entity_id=bom.id,
        project_id=bom.project_id,
    )
    await session.flush()
    return bom


async def _supersede_pair_mates(session: AsyncSession, bom: Bom, *, actor_id=None) -> None:
    """Keep exactly one released BOM per (project_id, bom_type) pair."""
    stmt = select(Bom).where(
        Bom.project_id == bom.project_id,
        Bom.bom_type == bom.bom_type,
        Bom.status == BomStatus.RELEASED,
        Bom.id != bom.id,
    )
    for other in (await session.execute(stmt)).scalars():
        other.status = BomStatus.SUPERSEDED
        await audit.record(
            session,
            actor_id=actor_id,
            action="bom.status_changed",
            entity="bom",
            entity_id=other.id,
            diff={"from": str(BomStatus.RELEASED), "to": str(BomStatus.SUPERSEDED)},
        )


async def transition_status(
    session: AsyncSession, bom_id: uuid.UUID, new_status, *, actor_id=None
) -> Bom:
    bom = await get_bom(session, bom_id)
    allowed = TRANSITIONS.get(bom.status, set())
    if new_status not in allowed:
        raise ConflictError(
            f"Cannot transition BOM from '{bom.status}' to '{new_status}'"
        )

    old = bom.status
    if new_status == BomStatus.RELEASED:
        await _supersede_pair_mates(session, bom, actor_id=actor_id)
    bom.status = new_status
    await audit.record(
        session,
        actor_id=actor_id,
        action="bom.status_changed",
        entity="bom",
        entity_id=bom.id,
        diff={"from": str(old), "to": str(new_status)},
    )
    queue_event(
        session,
        entity="bom",
        action="status_changed",
        entity_id=bom.id,
        project_id=bom.project_id,
    )
    await session.flush()
    return bom


# --- soft delete / retrieve (bin) -------------------------------------------


async def soft_delete_bom(session: AsyncSession, bom_id: uuid.UUID, *, actor_id=None) -> None:
    """Move to the bin. D1/D2: draft BOMs only — released/superseded are
    part of the fabrication record and stay on the status flow."""
    bom = await get_bom(session, bom_id)
    if bom.status != BomStatus.DRAFT:
        raise ImmutableDocumentError(
            "Only draft BOMs can be moved to the bin — released/superseded "
            "BOMs are part of the fabrication record."
        )
    await soft_delete_record(
        session,
        obj=bom,
        entity="bom",
        actor_id=actor_id,
        project_id=bom.project_id,
        diff={"version": bom.version, "bom_type": str(bom.bom_type)},
    )


async def restore_bom(session: AsyncSession, bom_id: uuid.UUID, *, actor_id=None) -> Bom:
    """Retrieve from the bin. D4: the project must be live first."""
    bom = await fetch_for_restore(session, Bom, bom_id, label="BOM")
    await ensure_parent_live(session, Project, bom.project_id, label="Project")
    await restore_record(
        session,
        obj=bom,
        entity="bom",
        actor_id=actor_id,
        project_id=bom.project_id,
        diff={"version": bom.version, "bom_type": str(bom.bom_type)},
    )
    # Re-fetch so `items` is eager-loaded — see restore_quotation.
    return await get_bom(session, bom.id)
