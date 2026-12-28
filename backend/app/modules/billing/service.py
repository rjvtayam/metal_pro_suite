"""billing service — unified progress/final/downpayment/retention billing.

Form mapping (sample 3, spec §3.6) — frozen at issue:
  1.0 total accomplishment to date = subtotal   = Σ items.todate_amount
  2.0 recoupment of DP            = downpayment_recoupment (input)
  3.0 / 4.0 prior progress bill.  = Σ items.prev_amount (line-matched)
  5.0 TOTAL DUE THIS BILLING     = net_amount  = subtotal − previous
                                               − recoupment − retention − tax
  embedded VAT                   = vat_amount  = net × 12/112 (VAT-inclusive)

Rules:
  * Numbers are allocated at creation (gapless per issued document type):
    PB-2026-0001-01 · FB-2026-0001 · DP-2026-0001 · RR-2026-0001
  * DP/FB/RR are single-instance per project (reusing a voided number).
  * CONTRACT columns come from the approved baseline quotation (progress/final);
    PREVIOUS columns come from issued progress/final billings, matched by
    line_no; TODATE = PREVIOUS + THIS PERIOD. All recomputed at issue.
  * Drafts are editable; issued/approved are immutable (void only).
  * Payments can never exceed the outstanding amount of a live billing.
"""

from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import TYPE_CHECKING
from uuid import UUID

if TYPE_CHECKING:
    from app.modules.users.models import User

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.billing.models import (
    Billing,
    BillingItem,
    BillingStatus,
    BillingType,
    Payment,
)
from app.modules.billing.schemas import (
    BillingCreate,
    BillingHeaderUpdate,
    BillingItemIn,
    LedgerRow,
    PaymentCreate,
)
from app.modules.clients.models import Client
from app.modules.projects.models import Project
from app.modules.projects.service import get_project
from app.modules.quotations.models import Quotation, QuotationItem, QuotationStatus, QuotationType
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, project_scope
from app.shared.soft_delete import (
    ensure_parent_live,
    fetch_for_restore,
    restore_record,
    soft_delete_record,
)

MONEY = Decimal("0.01")
VAT_DIVISOR = Decimal("1.12")
LIVE_STATUSES = (BillingStatus.ISSUED, BillingStatus.APPROVED)
PRIOR_LINE_TYPES = (BillingType.PROGRESS, BillingType.FINAL)


def _q(value: Decimal) -> Decimal:
    return value.quantize(MONEY, rounding=ROUND_HALF_UP)


def _project_seq(project_code: str) -> int:
    """PRJ-2026-0001 -> 1 (used by PB/FB/DP/RR scope keys)."""
    return int(project_code.rsplit("-", 1)[-1])


async def _baseline_lines(session: AsyncSession, project_id: UUID) -> list[QuotationItem]:
    """Contract lines: approved ORIGINAL baseline + any accepted VARIATION items."""
    stmt = (
        select(Quotation)
        .where(
            Quotation.project_id == project_id,
            Quotation.type == QuotationType.ORIGINAL,
            Quotation.is_approved_baseline.is_(True),
            Quotation.deleted_at.is_(None),
        )
        .options(selectinload(Quotation.items))
    )
    baseline = (await session.execute(stmt)).scalars().first()
    if baseline is None:
        raise ConflictError(
            "No approved baseline quotation for this project — accept a quotation first."
        )
    lines: list[QuotationItem] = list(baseline.items)

    var_stmt = (
        select(Quotation)
        .where(
            Quotation.project_id == project_id,
            Quotation.type == QuotationType.VARIATION,
            Quotation.status == QuotationStatus.ACCEPTED,
            Quotation.deleted_at.is_(None),
        )
        .order_by(Quotation.created_at.asc())
        .options(selectinload(Quotation.items))
    )
    for var_q in (await session.execute(var_stmt)).scalars():
        lines.extend(var_q.items)
    return lines


async def _prior_progress_billings(session: AsyncSession, billing: Billing) -> list[Billing]:
    """Issued progress/final billings positioned before this document.

    Ordering key: (billing_date, created_at) — deterministic and auditable.
    """
    others = list(
        (
            await session.execute(
                select(Billing).where(
                    Billing.project_id == billing.project_id,
                    Billing.status.in_(LIVE_STATUSES),
                    Billing.billing_type.in_(PRIOR_LINE_TYPES),
                    Billing.id != billing.id,
                )
            )
        )
        .scalars()
    )
    self_key = (billing.billing_date, billing.created_at)
    return [b for b in others if (b.billing_date, b.created_at) < self_key]


async def _recompute_prev_and_todate(session: AsyncSession, billing: Billing) -> None:
    """PREVIOUS = Σ period columns (qty, acc%, amount, weight%) of prior issued
    progress/final billings matched by line_no; TODATE = PREVIOUS + THIS PERIOD
    (spec §3.6, sample 3)."""
    prior = await _prior_progress_billings(session, billing)
    agg: dict[int, tuple[Decimal, Decimal, Decimal, Decimal]] = {}
    if prior:
        rows = (
            (
                await session.execute(
                    select(BillingItem).where(BillingItem.billing_id.in_([b.id for b in prior]))
                )
            )
            .scalars()
            .all()
        )
        sums: dict[int, list[Decimal]] = {}
        for row in rows:
            acc = sums.setdefault(
                row.line_no,
                [Decimal("0"), Decimal("0.00"), Decimal("0.00"), Decimal("0.00")],
            )
            acc[0] += row.period_qty
            acc[1] += row.period_acc_percent
            acc[2] += row.period_amount
            acc[3] += row.period_weight_percent
        agg = {k: (v[0], _q(v[1]), _q(v[2]), _q(v[3])) for k, v in sums.items()}

    for item in billing.items:
        pq, pp, pa, pw = agg.get(
            item.line_no,
            (Decimal("0"), Decimal("0.00"), Decimal("0.00"), Decimal("0.00")),
        )
        item.prev_qty, item.prev_acc_percent, item.prev_amount = pq, pp, pa
        item.prev_weight_percent = pw
        item.todate_qty = item.prev_qty + item.period_qty
        item.todate_acc_percent = _q(item.prev_acc_percent + item.period_acc_percent)
        item.todate_amount = _q(item.prev_amount + item.period_amount)
        item.todate_weight_percent = _q(
            item.prev_weight_percent + item.period_weight_percent
        )


async def _assert_within_contract(session: AsyncSession, billing: Billing) -> None:
    """No line may be billed beyond its contract amount (overbilling guard)."""
    if billing.billing_type not in PRIOR_LINE_TYPES:
        return
    for item in billing.items:
        if item.todate_amount > item.contract_amount:
            raise ConflictError(
                f"Line {item.line_no} todate {_q(item.todate_amount)} exceeds "
                f"contract {item.contract_amount} — overbilling blocked."
            )


def _synthesize_single_line(description: str, amount: Decimal) -> BillingItem:
    """DP/RR documents carry one line equal to their amount."""
    return BillingItem(
        line_no=1,
        description=description,
        contract_qty=Decimal("1"),
        unit="lot",
        unit_price=amount,
        contract_amount=amount,
        weight_percent=Decimal("0"),
        period_qty=Decimal("1"),
        period_acc_percent=Decimal("0"),
        period_amount=amount,
        period_weight_percent=Decimal("0"),
        prev_qty=Decimal("0"),
        prev_acc_percent=Decimal("0.00"),
        prev_amount=Decimal("0.00"),
        prev_weight_percent=Decimal("0"),
        todate_qty=Decimal("1"),
        todate_acc_percent=Decimal("0.00"),
        todate_amount=amount,
        todate_weight_percent=Decimal("0"),
    )


async def create_billing(
    session: AsyncSession, payload: BillingCreate, *, actor_id: UUID | None = None
) -> Billing:
    project = await get_project(session, payload.project_id)
    scope = project_scope(_project_seq(project.project_code))

    # --- single-instance types: one live document per project -------------
    if payload.billing_type in (
        BillingType.DOWNPAYMENT,
        BillingType.FINAL,
        BillingType.RETENTION_RELEASE,
    ):
        doc_type = {
            BillingType.DOWNPAYMENT: "downpayment_billing",
            BillingType.FINAL: "final_billing",
            BillingType.RETENTION_RELEASE: "retention_billing",
        }[payload.billing_type]
        existing = (
            await session.execute(
                select(Billing).where(
                    Billing.project_id == project.id,
                    Billing.billing_type == payload.billing_type,
                    Billing.status != BillingStatus.VOID,
                    Billing.deleted_at.is_(None),  # a binned draft must not block a new one
                )
            )
        ).scalars().first()
        if existing is not None:
            raise ConflictError(
                f"A {payload.billing_type.value} billing already exists "
                f"({existing.billing_no}) — only one is allowed per project."
            )
        # reuse the number of a voided predecessor so the audit trail lines up
        voided = (
            await session.execute(
                select(Billing).where(
                    Billing.project_id == project.id,
                    Billing.billing_type == payload.billing_type,
                    Billing.status == BillingStatus.VOID,
                )
            )
        ).scalars().first()
        billing_no = (
            voided.billing_no
            if voided is not None
            else await allocate_number(session, doc_type, scope)
        )
        sequence_no = 1
    else:
        billing_no = await allocate_number(session, "progress_billing", scope)
        sequence_no = int(billing_no.rsplit("-", 1)[-1])

    billing = Billing(
        billing_no=billing_no,
        project_id=project.id,
        billing_type=payload.billing_type,
        sequence_no=sequence_no,
        billing_date=payload.billing_date,
        period_start=payload.period_start,
        period_end=payload.period_end,
        percentage_accomplished=payload.percentage_accomplished or Decimal("0"),
        status=BillingStatus.DRAFT,
        prepared_by=actor_id,
    )

    # --- CONTRACT lines ----------------------------------------------------
    if payload.billing_type == BillingType.DOWNPAYMENT:
        if payload.downpayment_amount is None or payload.downpayment_amount <= 0:
            raise ConflictError("downpayment_amount is required for a downpayment billing.")
        billing.downpayment_amount = payload.downpayment_amount
        billing.items.append(
            _synthesize_single_line("Downpayment", payload.downpayment_amount)
        )
    elif payload.billing_type == BillingType.RETENTION_RELEASE:
        if payload.retention_release_amount is None or payload.retention_release_amount <= 0:
            raise ConflictError(
                "retention_release_amount is required for a retention release."
            )
        billing.items.append(
            _synthesize_single_line("Retention release", payload.retention_release_amount)
        )
    else:
        # CONTRACT lines come from the baseline quotation items (line_no 1..n)
        contract_lines = await _baseline_lines(session, project.id)
        requested = {item.line_no: item for item in (payload.items or [])}
        for i, line in enumerate(contract_lines, start=1):
            seed = requested.get(i)
            billing.items.append(
                BillingItem(
                    line_no=i,
                    description=line.description,
                    contract_qty=line.qty,
                    unit=line.unit,
                    unit_price=line.unit_price,
                    contract_amount=line.amount,
                    weight_percent=line.weight_percent or Decimal("0"),
                    period_qty=seed.period_qty if seed else Decimal("0"),
                    period_acc_percent=seed.period_acc_percent if seed else Decimal("0.00"),
                    period_amount=seed.period_amount if seed else Decimal("0.00"),
                    period_weight_percent=seed.period_weight_percent if seed else Decimal("0"),
                    prev_qty=Decimal("0"),
                    prev_acc_percent=Decimal("0.00"),
                    prev_amount=Decimal("0.00"),
                    prev_weight_percent=Decimal("0"),
                    todate_qty=Decimal("0"),
                    todate_acc_percent=Decimal("0.00"),
                    todate_amount=Decimal("0.00"),
                    todate_weight_percent=Decimal("0"),
                )
            )
        unknown = set(requested) - set(range(1, len(contract_lines) + 1))
        if unknown:
            raise ConflictError(f"Unknown contract line(s): {sorted(unknown)}")

    session.add(billing)
    await session.flush()
    await _recompute_prev_and_todate(session, billing)
    await session.flush()

    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.created",
        entity="billing",
        entity_id=billing.id,
        diff={"billing_no": billing.billing_no, "type": billing.billing_type},
    )
    queue_event(
        session,
        entity="billing",
        action="created",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    # re-fetch so items + payments are eager-loaded (selectinload); returning
    # the flushed object leaves `payments` uninitialized -> MissingGreenlet
    # during response serialization (same rule as coc/quotation creates)
    return await get_billing(session, billing.id)


async def update_header(
    session: AsyncSession, billing_id: UUID, payload: BillingHeaderUpdate, *, actor_id=None
) -> Billing:
    billing = await get_billing(session, billing_id)
    _require_draft(billing)
    if payload.billing_date is not None:
        billing.billing_date = payload.billing_date
    if payload.period_start is not None:
        billing.period_start = payload.period_start
    if payload.period_end is not None:
        billing.period_end = payload.period_end
    if payload.percentage_accomplished is not None:
        billing.percentage_accomplished = payload.percentage_accomplished
    if payload.downpayment_recoupment is not None:
        billing.downpayment_recoupment = payload.downpayment_recoupment
    if payload.retention_amount is not None:
        billing.retention_amount = payload.retention_amount
    if payload.withholding_tax is not None:
        billing.withholding_tax = payload.withholding_tax
    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.header_updated",
        entity="billing",
        entity_id=billing.id,
    )
    queue_event(
        session,
        entity="billing",
        action="header_updated",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return billing


async def update_items(
    session: AsyncSession, billing_id: UUID, items: list[BillingItemIn], *, actor_id=None
) -> Billing:
    """Set THIS PERIOD columns (draft only); PREVIOUS/TODATE recomputed."""
    billing = await get_billing(session, billing_id)
    _require_draft(billing)
    if billing.billing_type not in PRIOR_LINE_TYPES:
        raise ConflictError("Single-line billings (DP/RR) cannot have line edits.")

    by_line = {item.line_no: item for item in billing.items}
    for seed in items:
        target = by_line.get(seed.line_no)
        if target is None:
            raise ConflictError(f"Unknown contract line: {seed.line_no}")
        target.period_qty = seed.period_qty
        target.period_acc_percent = seed.period_acc_percent
        target.period_amount = seed.period_amount
        target.period_weight_percent = seed.period_weight_percent

    await _recompute_prev_and_todate(session, billing)
    await _assert_within_contract(session, billing)
    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.items_updated",
        entity="billing",
        entity_id=billing.id,
        diff={"lines": len(items)},
    )
    queue_event(
        session,
        entity="billing",
        action="items_updated",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return billing


async def issue_billing(
    session: AsyncSession, billing_id: UUID, *, actor_id: UUID | None = None
) -> Billing:
    """Freeze everything: prev/todate recompute, overbilling guard, totals."""
    billing = await get_billing(session, billing_id)
    _require_draft(billing)

    if billing.billing_type in PRIOR_LINE_TYPES:
        pct = billing.percentage_accomplished
        if pct <= 0:
            raise ConflictError("percentage_accomplished must be set before issuing.")
        if pct > 100:
            raise ConflictError("percentage_accomplished cannot exceed 100%.")
        prior = await _prior_progress_billings(session, billing)
        if prior:
            max_prior = max(b.percentage_accomplished for b in prior)
            if pct < max_prior:
                raise ConflictError(
                    f"percentage_accomplished {pct} regresses below a prior "
                    f"billing ({max_prior})."
                )
        await _recompute_prev_and_todate(session, billing)
        await _assert_within_contract(session, billing)

    subtotal = _q(sum((i.todate_amount for i in billing.items), Decimal("0.00")))
    previous = _q(sum((i.prev_amount for i in billing.items), Decimal("0.00")))
    net = _q(
        subtotal
        - previous
        - billing.downpayment_recoupment
        - billing.retention_amount
        - billing.withholding_tax
    )
    if net < 0:
        raise ConflictError(
            f"Net amount due is negative ({net}) — check recoupment/retention/tax."
        )
    billing.subtotal = subtotal
    billing.net_amount = net
    billing.vat_amount = _q(net / VAT_DIVISOR * Decimal("0.12"))
    billing.status = BillingStatus.ISSUED
    billing.issued_at = date.today()
    billing.evaluated_by = actor_id  # the "Evaluated by" block on the form

    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.issued",
        entity="billing",
        entity_id=billing.id,
        diff={
            "billing_no": billing.billing_no,
            "subtotal": str(subtotal),
            "net_amount": str(net),
        },
    )
    queue_event(
        session,
        entity="billing",
        action="issued",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return billing


async def approve_billing(
    session: AsyncSession, billing_id: UUID, *, actor_id: UUID | None = None
) -> Billing:
    billing = await get_billing(session, billing_id)
    if billing.status != BillingStatus.ISSUED:
        raise ConflictError("Only issued billings can be approved.")
    billing.status = BillingStatus.APPROVED
    billing.approved_by = actor_id  # the "Approved by" block on the form
    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.approved",
        entity="billing",
        entity_id=billing.id,
        diff={"billing_no": billing.billing_no},
    )
    queue_event(
        session,
        entity="billing",
        action="approved",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return billing


async def _paid_total(session: AsyncSession, billing_id: UUID) -> Decimal:
    """Live SUM — never trust the identity-map `billing.payments` collection
    (a payment inserted by FK in this session would not be reflected there)."""
    total = (
        await session.execute(
            select(func.coalesce(func.sum(Payment.amount), 0)).where(
                Payment.billing_id == billing_id
            )
        )
    ).scalar_one()
    return _q(Decimal(str(total)))


async def _has_payments(session: AsyncSession, billing_id: UUID) -> bool:
    row = (
        await session.execute(
            select(Payment.id).where(Payment.billing_id == billing_id).limit(1)
        )
    ).first()
    return row is not None


async def void_billing(
    session: AsyncSession, billing_id: UUID, reason: str, *, actor_id=None
) -> Billing:
    billing = await get_billing(session, billing_id, for_update=True)
    if billing.status not in LIVE_STATUSES:
        raise ConflictError("Only issued/approved billings can be voided.")
    if await _has_payments(session, billing.id):
        raise ConflictError("Cannot void a billing that already has payments.")
    billing.status = BillingStatus.VOID
    billing.voided_at = date.today()
    billing.void_reason = reason
    await audit.record(
        session,
        actor_id=actor_id,
        action="billing.voided",
        entity="billing",
        entity_id=billing.id,
        diff={"billing_no": billing.billing_no, "reason": reason},
    )
    queue_event(
        session,
        entity="billing",
        action="voided",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return billing


async def record_payment(
    session: AsyncSession, billing_id: UUID, payload: PaymentCreate, *, actor_id=None
) -> Payment:
    # Lock the billing row first: the outstanding check below is a
    # read-then-write, and two concurrent payments must not both pass it.
    billing = await get_billing(session, billing_id, for_update=True)
    if billing.status not in LIVE_STATUSES:
        raise ConflictError("Payments can only be recorded on issued/approved billings.")
    paid = await _paid_total(session, billing.id)
    outstanding = _q(billing.net_amount - paid)
    if payload.amount > outstanding:
        raise ConflictError(
            f"Payment {payload.amount} exceeds outstanding {outstanding}."
        )
    payment = Payment(
        billing_id=billing.id,
        payment_date=payload.payment_date,
        amount=payload.amount,
        reference_no=payload.reference_no,
        method=payload.method,
        remarks=payload.remarks,
        received_by=actor_id,
    )
    # append (not bare add) so the loaded collection reflects it in responses
    billing.payments.append(payment)
    await audit.record(
        session,
        actor_id=actor_id,
        action="payment.recorded",
        entity="billing",
        entity_id=billing.id,
        diff={"amount": str(payload.amount), "reference": payload.reference_no},
    )
    queue_event(
        session,
        entity="payment",
        action="recorded",
        entity_id=billing.id,
        project_id=billing.project_id,
    )
    await session.flush()
    return payment


async def get_billing(
    session: AsyncSession, billing_id: UUID, *, for_update: bool = False
) -> Billing:
    billing = (
        await session.execute(_billing_query(billing_id, for_update=for_update))
    ).scalar_one_or_none()
    if billing is None:
        raise NotFoundError(f"Billing {billing_id} not found")
    return billing


def _billing_query(billing_id: UUID, *, for_update: bool = False):
    """Load one live billing with its lines and payments.

    ``for_update`` serializes money mutations on the row: two concurrent
    payments can no longer both read the same outstanding total (D1).
    """
    stmt = (
        select(Billing)
        .where(Billing.id == billing_id, Billing.deleted_at.is_(None))
        .options(selectinload(Billing.items), selectinload(Billing.payments))
    )
    return stmt.with_for_update() if for_update else stmt


async def list_billings(
    session: AsyncSession,
    *,
    project_id: UUID | None = None,
    billing_type: str | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Billing]:
    stmt = (
        select(Billing)
        .where(Billing.deleted_at.is_(None))
        .options(selectinload(Billing.items), selectinload(Billing.payments))
        .order_by(Billing.billing_date.desc(), Billing.created_at.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 500))
    )
    if project_id:
        stmt = stmt.where(Billing.project_id == project_id)
    if billing_type:
        stmt = stmt.where(Billing.billing_type == billing_type)
    if status_filter:
        stmt = stmt.where(Billing.status == status_filter)
    return list((await session.execute(stmt)).scalars())


async def count_billings(
    session: AsyncSession,
    *,
    project_id: UUID | None = None,
    billing_type: str | None = None,
    status_filter: str | None = None,
) -> int:
    stmt = select(func.count(Billing.id)).where(Billing.deleted_at.is_(None))
    if project_id:
        stmt = stmt.where(Billing.project_id == project_id)
    if billing_type:
        stmt = stmt.where(Billing.billing_type == billing_type)
    if status_filter:
        stmt = stmt.where(Billing.status == status_filter)
    return int((await session.execute(stmt)).scalar_one())


async def ar_ledger(session: AsyncSession) -> list[LedgerRow]:
    """Billed vs collected across all live projects (finance view)."""
    project_rows = (
        await session.execute(
            select(Project, Client.name)
            .join(Client, Client.id == Project.client_id)
            .where(Project.deleted_at.is_(None))
            .order_by(Project.project_code)
        )
    ).all()
    if not project_rows:
        return []

    project_ids = [p.id for p, _ in project_rows]
    billed_rows = (
        await session.execute(
            select(Billing.project_id, func.coalesce(func.sum(Billing.net_amount), 0))
            .where(
                Billing.status.in_(LIVE_STATUSES),
                Billing.project_id.in_(project_ids),
            )
            .group_by(Billing.project_id)
        )
    ).all()
    billed = {pid: _q(Decimal(str(total))) for pid, total in billed_rows}

    collected_rows = (
        await session.execute(
            select(Billing.project_id, func.coalesce(func.sum(Payment.amount), 0))
            .join(Payment, Payment.billing_id == Billing.id)
            .where(
                Billing.status != BillingStatus.VOID,
                Billing.deleted_at.is_(None),
                Billing.project_id.in_(project_ids),
            )
            .group_by(Billing.project_id)
        )
    ).all()
    collected = {pid: _q(Decimal(str(total))) for pid, total in collected_rows}

    return [
        LedgerRow(
            project_id=p.id,
            project_code=p.project_code,
            client_name=cname,
            project_status=p.status,
            subject=p.subject,
            contract_amount=p.contract_amount,
            billed_amount=billed.get(p.id, Decimal("0.00")),
            collected_amount=collected.get(p.id, Decimal("0.00")),
            outstanding_amount=_q(
                billed.get(p.id, Decimal("0.00")) - collected.get(p.id, Decimal("0.00"))
            ),
        )
        for p, cname in project_rows
    ]


def _require_draft(billing: Billing) -> None:
    if billing.status == BillingStatus.DRAFT:
        return
    if billing.status == BillingStatus.VOID:
        raise ImmutableDocumentError("Voided billings are read-only.")
    raise ImmutableDocumentError(
        "Issued/approved billings are immutable — void and recreate instead."
    )


# --- soft delete / retrieve (bin) -------------------------------------------


async def soft_delete_billing(
    session: AsyncSession, billing_id: UUID, *, actor_id=None
) -> None:
    """Move to the bin. D1/D2: draft billings only — issued/approved/void are
    financial records; their mistake-recovery path is the void flow."""
    billing = await get_billing(session, billing_id)
    _require_draft(billing)
    await soft_delete_record(
        session,
        obj=billing,
        entity="billing",
        actor_id=actor_id,
        project_id=billing.project_id,
        diff={"billing_no": billing.billing_no, "status": str(billing.status)},
    )


async def restore_billing(
    session: AsyncSession, billing_id: UUID, *, actor_id=None
) -> Billing:
    """Retrieve from the bin. D4: the project must be live first."""
    billing = await fetch_for_restore(session, Billing, billing_id, label="Billing")
    await ensure_parent_live(session, Project, billing.project_id, label="Project")
    await restore_record(
        session,
        obj=billing,
        entity="billing",
        actor_id=actor_id,
        project_id=billing.project_id,
        diff={"billing_no": billing.billing_no, "status": str(billing.status)},
    )
    # Re-fetch so items + payments are eager-loaded — see restore_quotation.
    return await get_billing(session, billing.id)


_TITLE_BY_TYPE: dict[str, str] = {
    BillingType.PROGRESS: "PROGRESS BILLING",
    BillingType.FINAL: "FINAL BILLING",
    BillingType.DOWNPAYMENT: "DOWNPAYMENT BILLING",
    BillingType.RETENTION_RELEASE: "RETENTION RELEASE",
}


async def _user_names(
    session: AsyncSession, *user_ids: UUID | None
) -> dict[UUID, "User"]:
    ids = {uid for uid in user_ids if uid is not None}
    if not ids:
        return {}
    from app.modules.users.models import User

    rows = (await session.execute(select(User).where(User.id.in_(ids)))).scalars()
    return {u.id: u for u in rows}


async def build_pdf_context(session: AsyncSession, billing_id: UUID) -> dict:
    """Context for templates/billing.html (sample 3, 19-column matrix).

    Issued/approved documents print their FROZEN snapshots (point E); drafts
    print live recomputed totals so the preview matches what issue would freeze.
    """
    from app.modules.clients.service import get_client
    from app.shared.pdf import fmt_money, fmt_qty, role_title

    billing = await get_billing(session, billing_id)
    project = await get_project(session, billing.project_id)
    client = await get_client(session, project.client_id)

    rows = []
    for item in billing.items:
        rows.append(
            {
                "item": item.line_no,
                "description": item.description,
                "c_qty": fmt_qty(item.contract_qty),
                "c_unit": item.unit,
                "c_price": fmt_money(item.unit_price),
                "c_amount": fmt_money(item.contract_amount),
                "c_weight": fmt_qty(item.weight_percent),
                "p_qty": fmt_qty(item.period_qty),
                "p_acc": fmt_qty(item.period_acc_percent),
                "p_amount": fmt_money(item.period_amount),
                "p_weight": fmt_qty(item.period_weight_percent),
                "v_qty": fmt_qty(item.prev_qty),
                "v_acc": fmt_qty(item.prev_acc_percent),
                "v_amount": fmt_money(item.prev_amount),
                "v_weight": fmt_qty(item.prev_weight_percent),
                "t_qty": fmt_qty(item.todate_qty),
                "t_acc": fmt_qty(item.todate_acc_percent),
                "t_amount": fmt_money(item.todate_amount),
                "t_weight": fmt_qty(item.todate_weight_percent),
            }
        )

    # --- summary rows 3.0 / 4.0 / … — prior billings, oldest first ---------
    prior = sorted(
        await _prior_progress_billings(session, billing),
        key=lambda b: (b.billing_date, b.created_at),
    )
    prior_rows: list[dict] = []
    if prior:
        items = (
            (
                await session.execute(
                    select(BillingItem).where(
                        BillingItem.billing_id.in_([p.id for p in prior])
                    )
                )
            )
            .scalars()
            .all()
        )
        sums: dict[UUID, Decimal] = {}
        for it in items:
            sums[it.billing_id] = sums.get(it.billing_id, Decimal("0.00")) + it.period_amount
        for i, p in enumerate(prior):
            # sample shows 3.0 then 4.0; extras continue as 4.1, 4.2 …
            no = "3.0" if i == 0 else "4.0" if i == 1 else f"4.{i - 1}"
            label = (
                "FINAL BILLING"
                if p.billing_type == BillingType.FINAL
                else f"PROGRESS BILLING #{p.sequence_no}"
            )
            prior_rows.append(
                {"no": no, "label": label, "amount": fmt_money(sums.get(p.id))}
            )

    live_subtotal = _q(
        sum((i.todate_amount for i in billing.items), Decimal("0.00"))
    )
    live_net = _q(
        live_subtotal
        - sum((i.prev_amount for i in billing.items), Decimal("0.00"))
        - billing.downpayment_recoupment
        - billing.retention_amount
        - billing.withholding_tax
    )
    if billing.status in LIVE_STATUSES:
        accomplishment, due = billing.subtotal, billing.net_amount  # frozen
    else:
        accomplishment, due = live_subtotal, live_net

    users = await _user_names(
        session, billing.prepared_by, billing.evaluated_by, billing.approved_by
    )
    prepared = users.get(billing.prepared_by) if billing.prepared_by is not None else None
    evaluated = users.get(billing.evaluated_by) if billing.evaluated_by is not None else None
    approved = users.get(billing.approved_by) if billing.approved_by is not None else None

    return {
        "billing_no": billing.billing_no,
        "title": _TITLE_BY_TYPE.get(billing.billing_type, "BILLING"),
        "client_name": client.name,
        "project_subject": project.subject,
        "project_location": project.location,
        "po_number": project.po_number,
        "rows": rows,
        "pad_rows": max(0, 8 - len(rows)),
        "summary": {
            "accomplishment": fmt_money(accomplishment),
            "recoupment": fmt_money(billing.downpayment_recoupment),
            "prior": prior_rows,
            "due": fmt_money(due),
        },
        "prepared_by": {
            "name": prepared.full_name if prepared else "",
            "designation": role_title(prepared.role) if prepared else "",
            "company": "METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES",
        },
        "evaluated_by": {
            "name": evaluated.full_name if evaluated else "",
            "position": "Project Manager",  # fixed sign-off block (sample 3)
        },
        "approved_by": {
            "name": approved.full_name if approved else "",
            "position": "Division Manager",  # fixed sign-off block (sample 3)
        },
    }
