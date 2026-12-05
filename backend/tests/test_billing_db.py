"""Unified billing integration tests (spec §3.6 + review point C, sample 3).

Covers: PB/DP/FB/RR numbering, contract lines from the approved baseline,
PREVIOUS/TODATE line matching, frozen issue snapshots, DP recoupment,
overbilling + percentage-regression guards, payments, void, immutability.
"""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.billing import service as billing_service
from app.modules.billing.models import BillingStatus, BillingType, PaymentMethod
from app.modules.billing.schemas import (
    BillingCreate,
    BillingHeaderUpdate,
    BillingItemIn,
    BillingOut,
    PaymentCreate,
)
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotations_service
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn

MONEY = Decimal("0.01")


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")
    session = SessionLocal()
    transaction = await session.begin()
    try:
        yield session
    finally:
        await transaction.rollback()
        await session.close()
        await engine.dispose()


async def _awarded_project(session: AsyncSession):
    """Client + project + ACCEPTED baseline quotation (1 line: 10 × 1,000.00).

    Baseline total = 10,000.00 subtotal, 1,120.00 VAT -> contract 11,200.00.
    Contract line available for billings: line 1, amount 10,000.00.
    """
    client = await clients_service.create_client(session, ClientCreate(name="Bill Corp"))
    project = await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject="Canopy works")
    )
    quotation = await quotations_service.create_quotation(
        session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    description="Fabricate canopy",
                    qty=Decimal("10"),
                    unit="pcs",
                    unit_price=Decimal("1000.00"),
                )
            ],
        ),
    )
    await quotations_service.issue_quotation(session, quotation.id)
    await quotations_service.accept_quotation(session, quotation.id)
    return project


def _progress(project_id, *, pct: str, billing_date: date, items=None) -> BillingCreate:
    return BillingCreate(
        project_id=project_id,
        billing_type=BillingType.PROGRESS,
        billing_date=billing_date,
        percentage_accomplished=Decimal(pct),
        items=items,
    )


def _period(line_no: int, qty: str, acc: str, amount: str) -> BillingItemIn:
    return BillingItemIn(
        line_no=line_no,
        period_qty=Decimal(qty),
        period_acc_percent=Decimal(acc),
        period_amount=Decimal(amount),
    )


# ---------------------------------------------------------------- numbering ---


async def test_progress_billing_numbering_per_project(db_session):
    project = await _awarded_project(db_session)
    seq = project.project_code.rsplit("-", 1)[-1]  # PRJ-2026-00NN -> 00NN
    b1 = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    b2 = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="70",
            billing_date=date(2026, 7, 31),
            items=[_period(1, "3", "30", "3000.00")],
        ),
    )
    # PB-{year}-{project seq}-{running 2-digit number} (spec §1)
    assert b1.billing_no == f"PB-2026-{seq}-01"
    assert b2.billing_no == f"PB-2026-{seq}-02"
    assert b1.sequence_no == 1
    assert b2.sequence_no == 2


async def test_single_instance_numbering_dp_fb_rr(db_session):
    project = await _awarded_project(db_session)
    seq = project.project_code.rsplit("-", 1)[-1]

    dp = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.DOWNPAYMENT,
            billing_date=date(2026, 5, 1),
            downpayment_amount=Decimal("2000.00"),
        ),
    )
    assert dp.billing_no == f"DP-2026-{seq}"

    # only ONE downpayment billing per project
    with pytest.raises(ConflictError):
        await billing_service.create_billing(
            db_session,
            BillingCreate(
                project_id=project.id,
                billing_type=BillingType.DOWNPAYMENT,
                billing_date=date(2026, 5, 2),
                downpayment_amount=Decimal("500.00"),
            ),
        )

    final = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.FINAL,
            billing_date=date(2026, 12, 31),
            percentage_accomplished=Decimal("100"),
        ),
    )
    assert final.billing_no == f"FB-2026-{seq}"

    rr = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.RETENTION_RELEASE,
            billing_date=date(2027, 1, 15),
            retention_release_amount=Decimal("500.00"),
        ),
    )
    assert rr.billing_no == f"RR-2026-{seq}"


async def test_progress_requires_accepted_baseline(db_session):
    client = await clients_service.create_client(db_session, ClientCreate(name="No Base"))
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="No quote yet")
    )
    with pytest.raises(ConflictError):
        await billing_service.create_billing(
            db_session,
            _progress(project.id, pct="10", billing_date=date(2026, 6, 1)),
        )


# ------------------------------------------------------- contract snapshots ---


async def test_contract_lines_copied_from_baseline(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(project.id, pct="40", billing_date=date(2026, 6, 30)),
    )
    assert len(billing.items) == 1
    line = billing.items[0]
    assert line.line_no == 1
    assert line.description == "Fabricate canopy"
    assert line.contract_qty == Decimal("10")
    assert line.unit_price == Decimal("1000.00")
    assert line.contract_amount == Decimal("10000.00")
    # nothing billed yet
    assert line.period_amount == Decimal("0.00")
    assert line.prev_amount == Decimal("0.00")
    assert line.todate_amount == Decimal("0.00")


async def test_create_returns_serializable_billing(db_session):
    """Regression: the POST response must not trigger a lazy load.

    create_billing used to return the freshly flushed object, leaving the
    `payments` collection uninitialized — FastAPI's response serialization
    then did a sync lazy load -> MissingGreenlet -> 500 (found by the live
    PDF E2E). The returned row must be fully eager-loaded (selectinload).
    """
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(project.id, pct="40", billing_date=date(2026, 6, 30)),
    )
    out = BillingOut.model_validate(billing, from_attributes=True)
    assert out.billing_no == billing.billing_no
    assert out.status == "draft"
    assert out.payments == []
    assert len(out.items) == 1


async def test_prev_and_todate_carry_forward_between_billings(db_session):
    project = await _awarded_project(db_session)

    first = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    issued_first = await billing_service.issue_billing(db_session, first.id)
    assert issued_first.status == BillingStatus.ISSUED
    line = issued_first.items[0]
    assert line.prev_amount == Decimal("0.00")
    assert line.todate_qty == Decimal("4")
    assert line.todate_amount == Decimal("4000.00")

    second = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="70",
            billing_date=date(2026, 7, 31),
            items=[_period(1, "3", "30", "3000.00")],
        ),
    )
    line2 = second.items[0]
    # PREVIOUS = first billing's THIS PERIOD (matched by line_no)
    assert line2.prev_qty == Decimal("4")
    assert line2.prev_acc_percent == Decimal("40.00")
    assert line2.prev_amount == Decimal("4000.00")
    # TODATE = PREVIOUS + THIS PERIOD
    assert line2.todate_qty == Decimal("7")
    assert line2.todate_acc_percent == Decimal("70.00")
    assert line2.todate_amount == Decimal("7000.00")


def _period_weight(line_no: int, qty: str, acc: str, amount: str, weight: str):
    return BillingItemIn(
        line_no=line_no,
        period_qty=Decimal(qty),
        period_acc_percent=Decimal(acc),
        period_amount=Decimal(amount),
        period_weight_percent=Decimal(weight),
    )


async def test_weight_percent_carries_forward_like_amount(db_session):
    """Sample 3 has a Weight (%) column in all three groups — THIS PERIOD,
    PREVIOUS and TODATE — and follows the same PREVIOUS+TODATE convention as
    the amount/acc-percent groups."""
    project = await _awarded_project(db_session)

    first = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period_weight(1, "4", "40", "4000.00", "40")],
        ),
    )
    line = first.items[0]
    assert line.period_weight_percent == Decimal("40.00")
    assert line.prev_weight_percent == Decimal("0.00")
    assert line.todate_weight_percent == Decimal("40.00")
    await billing_service.issue_billing(db_session, first.id)

    second = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="70",
            billing_date=date(2026, 7, 31),
            items=[_period_weight(1, "3", "30", "3000.00", "30")],
        ),
    )
    line2 = second.items[0]
    assert line2.prev_weight_percent == Decimal("40.00")
    assert line2.period_weight_percent == Decimal("30.00")
    assert line2.todate_weight_percent == Decimal("70.00")


async def test_contract_weight_percent_flows_from_baseline(db_session):
    client = await clients_service.create_client(db_session, ClientCreate(name="Weight Co"))
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="Weighted works")
    )
    quotation = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    description="Weighted line",
                    qty=Decimal("2"),
                    unit="lot",
                    unit_price=Decimal("5000.00"),
                    weight_percent=Decimal("60"),
                )
            ],
        ),
    )
    await quotations_service.issue_quotation(db_session, quotation.id)
    await quotations_service.accept_quotation(db_session, quotation.id)

    billing = await billing_service.create_billing(
        db_session, _progress(project.id, pct="10", billing_date=date(2026, 6, 30))
    )
    assert billing.items[0].weight_percent == Decimal("60.00")


# ------------------------------------------------------------ issue totals ---


async def test_issue_freezes_totals_per_sample3(db_session):
    project = await _awarded_project(db_session)
    # downpayment + recoupment exercise lines 2.0 of the printed form
    await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.DOWNPAYMENT,
            billing_date=date(2026, 5, 1),
            downpayment_amount=Decimal("2000.00"),
        ),
    )

    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="70",
            billing_date=date(2026, 7, 31),
            items=[_period(1, "7", "70", "7000.00")],
        ),
    )
    # recoup the full DP on this billing
    await billing_service.update_header(
        db_session, billing.id, BillingHeaderUpdate(downpayment_recoupment=Decimal("2000.00"))
    )
    issued = await billing_service.issue_billing(db_session, billing.id)

    # 1.0 total accomplishment to date
    assert issued.subtotal == Decimal("7000.00")
    # 3.0/4.0 previous progress billings = 0 (this is the first)
    # 5.0 TOTAL DUE = 7000 - 0 - 2000 recoupment
    assert issued.net_amount == Decimal("5000.00")
    # embedded VAT (VAT-inclusive): 5000 / 1.12 * 0.12
    assert issued.vat_amount == Decimal("535.71")
    assert issued.status == BillingStatus.ISSUED
    assert issued.issued_at is not None


async def test_issue_subtracts_previous_billings(db_session):
    project = await _awarded_project(db_session)
    first = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    await billing_service.issue_billing(db_session, first.id)

    second = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="70",
            billing_date=date(2026, 7, 31),
            items=[_period(1, "3", "30", "3000.00")],
        ),
    )
    issued = await billing_service.issue_billing(db_session, second.id)
    # subtotal (todate 7000) − previous (4000) = 3000 due this billing
    assert issued.subtotal == Decimal("7000.00")
    assert issued.net_amount == Decimal("3000.00")


# ------------------------------------------------------------------ guards ---


async def test_overbilling_is_blocked(db_session):
    project = await _awarded_project(db_session)
    # contract line is 10,000.00 — billing 11,000 todate must be refused
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="100",
            billing_date=date(2026, 8, 31),
            items=[_period(1, "11", "100", "11000.00")],
        ),
    )
    with pytest.raises(ConflictError, match="overbilling"):
        await billing_service.issue_billing(db_session, billing.id)


async def test_percentage_regression_is_blocked(db_session):
    project = await _awarded_project(db_session)
    first = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="60",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "6", "60", "6000.00")],
        ),
    )
    await billing_service.issue_billing(db_session, first.id)

    second = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="30",
            billing_date=date(2026, 7, 31),
            items=[_period(1, "0", "0", "0.00")],
        ),
    )
    with pytest.raises(ConflictError, match="regresses"):
        await billing_service.issue_billing(db_session, second.id)


async def test_issue_requires_percentage(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(project.id, pct="0", billing_date=date(2026, 6, 30)),
    )
    with pytest.raises(ConflictError, match="percentage_accomplished"):
        await billing_service.issue_billing(db_session, billing.id)


async def test_unknown_contract_line_rejected(db_session):
    project = await _awarded_project(db_session)
    with pytest.raises(ConflictError, match="Unknown contract line"):
        await billing_service.create_billing(
            db_session,
            _progress(
                project.id,
                pct="10",
                billing_date=date(2026, 6, 30),
                items=[_period(99, "1", "10", "100.00")],
            ),
        )


# --------------------------------------------------------------- lifecycle ---


async def test_issued_billing_is_immutable(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    await billing_service.issue_billing(db_session, billing.id)

    with pytest.raises(ImmutableDocumentError):
        await billing_service.update_header(
            db_session, billing.id, BillingHeaderUpdate(percentage_accomplished=Decimal("50"))
        )
    with pytest.raises(ImmutableDocumentError):
        await billing_service.update_items(db_session, billing.id, [_period(1, "9", "90", "9000")])


async def test_approve_and_void_flow(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    # drafts cannot be voided — nothing to cancel yet
    with pytest.raises(ConflictError):
        await billing_service.void_billing(db_session, billing.id, "mistake")

    await billing_service.issue_billing(db_session, billing.id)
    approved = await billing_service.approve_billing(db_session, billing.id)
    assert approved.status == BillingStatus.APPROVED

    # approval cannot be repeated
    with pytest.raises(ConflictError):
        await billing_service.approve_billing(db_session, billing.id)

    voided = await billing_service.void_billing(db_session, billing.id, "wrong period")
    assert voided.status == BillingStatus.VOID
    assert voided.void_reason == "wrong period"


async def test_void_rejected_when_payments_exist(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    await billing_service.issue_billing(db_session, billing.id)
    await billing_service.record_payment(
        db_session,
        billing.id,
        PaymentCreate(
            payment_date=date(2026, 7, 15),
            amount=Decimal("1000.00"),
            method=PaymentMethod.CHECK,
            reference_no="CHK-7781",
        ),
    )
    with pytest.raises(ConflictError, match="payments"):
        await billing_service.void_billing(db_session, billing.id, "cancel")


# ----------------------------------------------------------------- payments ---


async def test_payment_cannot_exceed_outstanding(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    # payments only on issued documents
    with pytest.raises(ConflictError, match="issued/approved"):
        await billing_service.record_payment(
            db_session,
            billing.id,
            PaymentCreate(payment_date=date(2026, 7, 1), amount=Decimal("100.00")),
        )

    await billing_service.issue_billing(db_session, billing.id)  # net 4,000.00

    payment = await billing_service.record_payment(
        db_session,
        billing.id,
        PaymentCreate(
            payment_date=date(2026, 7, 15),
            amount=Decimal("2500.00"),
            reference_no="OR-001",
        ),
    )
    assert payment.amount == Decimal("2500.00")

    # outstanding is now 1,500.00 — 2,000.00 must be refused
    with pytest.raises(ConflictError, match="exceeds outstanding"):
        await billing_service.record_payment(
            db_session,
            billing.id,
            PaymentCreate(payment_date=date(2026, 8, 15), amount=Decimal("2000.00")),
        )

    # exactly the remainder is fine
    await billing_service.record_payment(
        db_session,
        billing.id,
        PaymentCreate(payment_date=date(2026, 8, 15), amount=Decimal("1500.00")),
    )


# ------------------------------------------------------------------ ledger ---


async def test_ar_ledger_sums_billed_and_collected(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        _progress(
            project.id,
            pct="40",
            billing_date=date(2026, 6, 30),
            items=[_period(1, "4", "40", "4000.00")],
        ),
    )
    await billing_service.issue_billing(db_session, billing.id)
    await billing_service.record_payment(
        db_session,
        billing.id,
        PaymentCreate(payment_date=date(2026, 7, 15), amount=Decimal("1500.00")),
    )

    ledger = await billing_service.ar_ledger(db_session)
    row = next(r for r in ledger if r.project_id == project.id)
    assert row.project_code == project.project_code
    assert row.contract_amount == Decimal("11200.00")  # baseline incl. VAT
    assert row.billed_amount == Decimal("4000.00")
    assert row.collected_amount == Decimal("1500.00")
    assert row.outstanding_amount == Decimal("2500.00")


# -------------------------------------------------------------------- 404 -----


async def test_get_missing_billing_404(db_session):
    with pytest.raises(NotFoundError):
        await billing_service.get_billing(db_session, uuid.uuid4())
