"""quotations service — revisions, issue snapshots, baseline acceptance.

Rules (spec §3.4 + review points A/D):
  * Numbering: the ORIGINAL (or a variation) allocates a fresh base number
    QT-2026-0001 and stores the full display number QT-2026-0001-R1.
    Revisions reuse the parent's base: QT-2026-0001-R2, -R3 … (no new sequence
    number consumed — counters stay gapless per issued chain).
  * Money: every line amount = qty * unit_price quantized HALF_UP to 2dp;
    subtotal = Σ lines; vat = 12%; total = subtotal + vat. Recomputed on every
    create/update/issue and frozen as snapshots on the record.
  * Accept ORIGINAL: exactly one baseline per project (partial unique index
    enforces it), old baseline → superseded, projects.contract_amount = total.
  * Accept VARIATION: projects.contract_amount += total (never a baseline).
  * Issued (sent) quotations are immutable except accept/reject; draft-only
    edits via update_quotation.
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.clients.service import get_client
from app.modules.projects.models import Project, ProjectStatus
from app.modules.projects.service import get_project, transition_status
from app.modules.quotations.models import (
    Quotation,
    QuotationItem,
    QuotationStatus,
    QuotationType,
)
from app.modules.quotations.schemas import (
    AcceptResult,
    QuotationCreate,
    QuotationItemIn,
    QuotationUpdate,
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
from app.shared.storage_models import Attachment, AttachmentEntity, AttachmentKind

VAT_RATE = Decimal("0.12")
MONEY = Decimal("0.01")


def line_amount(qty: Decimal, unit_price: Decimal) -> Decimal:
    return (qty * unit_price).quantize(MONEY, rounding=ROUND_HALF_UP)


def compute_totals(items: list[tuple[Decimal, Decimal]]) -> tuple[Decimal, Decimal, Decimal]:
    """(qty, unit_price) pairs -> (subtotal, vat, total). Decimal only."""
    subtotal = sum((line_amount(q, p) for q, p in items), Decimal("0.00"))
    subtotal = subtotal.quantize(MONEY, rounding=ROUND_HALF_UP)
    vat = (subtotal * VAT_RATE).quantize(MONEY, rounding=ROUND_HALF_UP)
    return subtotal, vat, (subtotal + vat).quantize(MONEY, rounding=ROUND_HALF_UP)


def _client_address(client) -> str:
    parts = [
        client.address_line1,
        client.address_line2,
        client.city,
        client.region,
        client.postal_code,
    ]
    return ", ".join(p for p in parts if p)


def _split_base(quotation_no: str) -> str:
    """QT-2026-0001-R2 -> QT-2026-0001 (generated format, safe to split)."""
    return quotation_no.rsplit("-R", 1)[0]


async def _insert_items(
    session: AsyncSession, quotation: Quotation, items: list[QuotationItemIn]
) -> None:
    for i, spec in enumerate(items, start=1):
        quotation.items.append(
            QuotationItem(
                line_no=spec.line_no or i,
                description=spec.description,
                qty=spec.qty,
                unit=spec.unit,
                unit_price=spec.unit_price,
                amount=line_amount(spec.qty, spec.unit_price),
                weight_percent=spec.weight_percent,
                category=spec.category,
            )
        )


def _apply_totals(quotation: Quotation) -> None:
    pairs = [(i.qty, i.unit_price) for i in quotation.items]
    subtotal, vat, total = compute_totals(pairs)
    quotation.subtotal, quotation.vat_amount, quotation.total_amount = subtotal, vat, total


async def create_quotation(
    session: AsyncSession, payload: QuotationCreate, *, actor_id: UUID | None = None
) -> Quotation:
    project = await get_project(session, payload.project_id)

    # A variation only makes sense once an original contract is the baseline.
    if payload.type == QuotationType.VARIATION:
        baseline = (
            await session.execute(
                select(Quotation.id).where(
                    Quotation.project_id == project.id,
                    Quotation.type == QuotationType.ORIGINAL,
                    Quotation.is_approved_baseline.is_(True),
                    Quotation.deleted_at.is_(None),
                )
            )
        ).first()
        if baseline is None:
            raise ConflictError(
                "Variations require an accepted original quotation (baseline)."
            )

    # First quotation on an inquiry project means we are now quoting.
    if project.status == ProjectStatus.INQUIRY:
        await transition_status(session, project.id, ProjectStatus.QUOTING, actor_id=actor_id)

    base = await allocate_number(session, "quotation", year_scope())
    quotation = Quotation(
        quotation_no=f"{base}-R1",
        project_id=project.id,
        revision_number=1,
        type=payload.type,
        status=QuotationStatus.DRAFT,
        issue_date=payload.issue_date,
        valid_until=payload.valid_until,
        po_number=payload.po_number,
        notes=payload.notes,
        prepared_by=actor_id,
        client_ref_no=payload.client_ref_no,
        client_attention=payload.client_attention,
        client_cc=payload.client_cc,
        lead_time_text=payload.lead_time_text,
        payment_terms=payload.payment_terms,
        validity_terms=payload.validity_terms,
        figure_caption=payload.figure_caption,
    )
    # Append items while the quotation is still TRANSIENT: on a persistent
    # object the first append would trigger a sync lazy-load (MissingGreenlet
    # in async sessions). The flush below cascades parent + children together.
    await _insert_items(session, quotation, payload.items)
    session.add(quotation)
    await session.flush()
    _apply_totals(quotation)

    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.created",
        entity="quotation",
        entity_id=quotation.id,
        diff={"quotation_no": quotation.quotation_no, "type": quotation.type},
    )
    queue_event(
        session,
        entity="quotation",
        action="created",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return quotation


async def revise_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id: UUID | None = None
) -> Quotation:
    parent = await get_quotation(session, quotation_id)
    if parent.status == QuotationStatus.SUPERSEDED:
        raise ConflictError("Superseded quotations cannot be revised.")

    child = Quotation(
        quotation_no=f"{_split_base(parent.quotation_no)}-R{parent.revision_number + 1}",
        project_id=parent.project_id,
        revision_number=parent.revision_number + 1,
        parent_quotation_id=parent.id,
        type=parent.type,
        status=QuotationStatus.DRAFT,
        valid_until=parent.valid_until,
        po_number=parent.po_number,
        notes=parent.notes,
        prepared_by=actor_id,
        # the printed header travels with the revision (same document, new Rn)
        client_ref_no=parent.client_ref_no,
        client_attention=parent.client_attention,
        client_cc=parent.client_cc,
        lead_time_text=parent.lead_time_text,
        payment_terms=parent.payment_terms,
        validity_terms=parent.validity_terms,
        figure_caption=parent.figure_caption,
    )

    specs = [
        QuotationItemIn(
            description=i.description,
            qty=i.qty,
            unit=i.unit,
            unit_price=i.unit_price,
            weight_percent=i.weight_percent,
            category=i.category,
            line_no=i.line_no,
        )
        for i in parent.items
    ]
    # transient: safe to populate the collection before the first flush
    await _insert_items(session, child, specs)
    session.add(child)
    await session.flush()
    _apply_totals(child)

    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.revised",
        entity="quotation",
        entity_id=child.id,
        diff={"from": parent.quotation_no, "to": child.quotation_no},
    )
    queue_event(
        session,
        entity="quotation",
        action="revised",
        entity_id=child.id,
        project_id=child.project_id,
    )
    await session.flush()
    return child


async def update_quotation(
    session: AsyncSession, quotation_id: UUID, payload: QuotationUpdate, *, actor_id=None
) -> Quotation:
    quotation = await get_quotation(session, quotation_id)
    if quotation.status != QuotationStatus.DRAFT:
        raise ConflictError("Only draft quotations can be edited.")

    quotation.valid_until = payload.valid_until
    quotation.po_number = payload.po_number
    quotation.notes = payload.notes

    # delete-orphan cascade removes the old lines on flush
    quotation.items.clear()
    await _insert_items(session, quotation, payload.items)
    await session.flush()
    _apply_totals(quotation)

    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.updated",
        entity="quotation",
        entity_id=quotation.id,
        diff={"lines": len(payload.items)},
    )
    queue_event(
        session,
        entity="quotation",
        action="updated",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return quotation


async def issue_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id: UUID | None = None
) -> Quotation:
    """draft -> sent: snapshot the client, freeze money, set issue date."""
    quotation = await get_quotation(session, quotation_id)
    if quotation.status != QuotationStatus.DRAFT:
        raise ConflictError("Only draft quotations can be issued.")
    if not quotation.items:
        raise ConflictError("Cannot issue a quotation with no line items.")

    project = await get_project(session, quotation.project_id)
    client = await get_client(session, project.client_id)

    quotation.client_name_snapshot = client.name
    quotation.client_address_snapshot = _client_address(client) or None
    quotation.client_tin_snapshot = client.tin
    quotation.issue_date = date.today()
    quotation.status = QuotationStatus.SENT
    _apply_totals(quotation)  # freeze at issue

    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.issued",
        entity="quotation",
        entity_id=quotation.id,
        diff={"quotation_no": quotation.quotation_no, "total": str(quotation.total_amount)},
    )
    queue_event(
        session,
        entity="quotation",
        action="issued",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return quotation


async def accept_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id: UUID | None = None
) -> AcceptResult:
    quotation = await get_quotation(session, quotation_id)
    if quotation.status != QuotationStatus.SENT:
        raise ConflictError("Only issued (sent) quotations can be accepted.")

    project = await get_project(session, quotation.project_id)
    quotation.status = QuotationStatus.ACCEPTED

    if quotation.type == QuotationType.ORIGINAL:
        # Move the baseline to this row; older baselines become superseded.
        old_baselines = (
            (
                await session.execute(
                    select(Quotation).where(
                        Quotation.project_id == project.id,
                        Quotation.type == QuotationType.ORIGINAL,
                        Quotation.is_approved_baseline.is_(True),
                        Quotation.id != quotation.id,
                        Quotation.deleted_at.is_(None),
                    )
                )
            )
            .scalars()
            .all()
        )
        for old in old_baselines:
            old.is_approved_baseline = False
            old.status = QuotationStatus.SUPERSEDED
        quotation.is_approved_baseline = True
        project.contract_amount = quotation.total_amount
    else:
        # Variation: add to the contract, never becomes the baseline.
        project.contract_amount = (project.contract_amount + quotation.total_amount).quantize(
            MONEY, rounding=ROUND_HALF_UP
        )

    # Lifecycle push: inquiry -> quoting -> awarded (variation keeps status).
    if project.status == ProjectStatus.INQUIRY:
        await transition_status(session, project.id, ProjectStatus.QUOTING, actor_id=actor_id)
    if project.status == ProjectStatus.QUOTING:
        await transition_status(session, project.id, ProjectStatus.AWARDED, actor_id=actor_id)

    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.accepted",
        entity="quotation",
        entity_id=quotation.id,
        diff={
            "quotation_no": quotation.quotation_no,
            "type": quotation.type,
            "contract_amount": str(project.contract_amount),
        },
    )
    queue_event(
        session,
        entity="quotation",
        action="accepted",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return AcceptResult(
        quotation_id=quotation.id,
        quotation_no=quotation.quotation_no,
        status=quotation.status,
        project_contract_amount=project.contract_amount,
        project_status=project.status,
    )


async def reject_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id: UUID | None = None
) -> Quotation:
    quotation = await get_quotation(session, quotation_id)
    if quotation.status != QuotationStatus.SENT:
        raise ConflictError("Only issued (sent) quotations can be rejected.")
    quotation.status = QuotationStatus.REJECTED
    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.rejected",
        entity="quotation",
        entity_id=quotation.id,
        diff={"quotation_no": quotation.quotation_no},
    )
    queue_event(
        session,
        entity="quotation",
        action="rejected",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return quotation


async def expire_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id: UUID | None = None
) -> Quotation:
    """Transition an issued (sent) quotation to expired with audit trail."""
    quotation = await get_quotation(session, quotation_id)
    if quotation.status != QuotationStatus.SENT:
        raise ConflictError("PATCH only supports expiring an issued (sent) quotation.")
    quotation.status = QuotationStatus.EXPIRED
    await audit.record(
        session,
        actor_id=actor_id,
        action="quotation.expired",
        entity="quotation",
        entity_id=quotation.id,
        diff={"quotation_no": quotation.quotation_no},
    )
    queue_event(
        session,
        entity="quotation",
        action="expired",
        entity_id=quotation.id,
        project_id=quotation.project_id,
    )
    await session.flush()
    return quotation


async def get_quotation(session: AsyncSession, quotation_id: UUID) -> Quotation:
    stmt = (
        select(Quotation)
        .where(Quotation.id == quotation_id, Quotation.deleted_at.is_(None))
        .options(selectinload(Quotation.items))
    )
    quotation = (await session.execute(stmt)).scalar_one_or_none()
    if quotation is None:
        raise NotFoundError(f"Quotation {quotation_id} not found")
    # Detail payload advertises whether the original working .xlsx is stored
    # (drives the Detailed-export button in the UI). One extra indexed query.
    source = await session.scalar(
        select(Attachment.id)
        .where(
            Attachment.entity_type == str(AttachmentEntity.QUOTATION),
            Attachment.entity_id == quotation.id,
            Attachment.kind == str(AttachmentKind.SUPPORTING),
        )
        .limit(1)
    )
    quotation.has_source_file = source is not None
    return quotation


async def list_quotations(
    session: AsyncSession,
    *,
    project_id: UUID | None = None,
    status_filter: str | None = None,
    type_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Quotation]:
    stmt = (
        select(Quotation)
        .where(Quotation.deleted_at.is_(None))
        .options(selectinload(Quotation.items))
        .order_by(Quotation.created_at.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 500))
    )
    if project_id:
        stmt = stmt.where(Quotation.project_id == project_id)
    if status_filter:
        stmt = stmt.where(Quotation.status == status_filter)
    if type_filter:
        stmt = stmt.where(Quotation.type == type_filter)
    return list((await session.execute(stmt)).scalars())


async def count_quotations(
    session: AsyncSession,
    *,
    project_id: UUID | None = None,
    status_filter: str | None = None,
    type_filter: str | None = None,
) -> int:
    stmt = select(func.count(Quotation.id)).where(Quotation.deleted_at.is_(None))
    if project_id:
        stmt = stmt.where(Quotation.project_id == project_id)
    if status_filter:
        stmt = stmt.where(Quotation.status == status_filter)
    if type_filter:
        stmt = stmt.where(Quotation.type == type_filter)
    return int((await session.execute(stmt)).scalar_one())


# --- soft delete / retrieve (bin) -------------------------------------------


async def soft_delete_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id=None
) -> None:
    """Move to the bin. D1/D2: working states only — an accepted quotation is
    the approved baseline and drives billing CONTRACT lines, so it is locked."""
    quotation = await get_quotation(session, quotation_id)
    if quotation.status == QuotationStatus.ACCEPTED:
        raise ImmutableDocumentError(
            "Accepted quotations are the approved baseline and cannot be "
            "moved to the bin."
        )
    await soft_delete_record(
        session,
        obj=quotation,
        entity="quotation",
        actor_id=actor_id,
        project_id=quotation.project_id,
        diff={"quotation_no": quotation.quotation_no, "status": str(quotation.status)},
    )


async def restore_quotation(
    session: AsyncSession, quotation_id: UUID, *, actor_id=None
) -> Quotation:
    """Retrieve from the bin. D4: the project must be live first."""
    quotation = await fetch_for_restore(session, Quotation, quotation_id, label="Quotation")
    await ensure_parent_live(session, Project, quotation.project_id, label="Project")
    await restore_record(
        session,
        obj=quotation,
        entity="quotation",
        actor_id=actor_id,
        project_id=quotation.project_id,
        diff={"quotation_no": quotation.quotation_no, "status": str(quotation.status)},
    )
    # Re-fetch so `items` is eager-loaded (selectinload): returning the flushed
    # object leaves the collection uninitialized -> MissingGreenlet during
    # response serialization (same rule as the create path).
    return await get_quotation(session, quotation.id)
