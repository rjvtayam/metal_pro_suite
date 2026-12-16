"""Integration tests for Weekly (WoW), Monthly (MoM), and Yearly (YoY) dashboard comparisons."""

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.security import create_access_token
from app.main import create_app
from app.modules.billing.models import (
    Billing,
    BillingStatus,
    BillingType,
    Payment,
    PaymentMethod,
)
from app.modules.clients.models import Client
from app.modules.dashboard import service as dashboard_service
from app.modules.projects.models import Project, ProjectStatus
from app.modules.quotations.models import Quotation, QuotationStatus, QuotationType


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


async def _seed_billing_and_payment(
    session: AsyncSession,
    *,
    project_id: uuid.UUID,
    tag: str,
    bdate: date,
    net_amount: Decimal,
    pdate: date | None = None,
    paid_amount: Decimal | None = None,
    status: BillingStatus = BillingStatus.APPROVED,
    deleted_at: datetime | None = None,
) -> None:
    b = Billing(
        billing_no=f"CMP-{tag}-{uuid.uuid4().hex[:6]}",
        project_id=project_id,
        billing_type=BillingType.PROGRESS,
        sequence_no=1,
        billing_date=bdate,
        net_amount=net_amount,
        subtotal=net_amount,
        vat_amount=Decimal("0.00"),
        status=status,
        created_at=datetime(bdate.year, bdate.month, bdate.day, 10, 0, tzinfo=UTC),
        deleted_at=deleted_at,
    )
    session.add(b)
    await session.flush()
    if pdate is not None and paid_amount is not None:
        session.add(
            Payment(
                billing_id=b.id,
                payment_date=pdate,
                amount=paid_amount,
                method=PaymentMethod.BANK_TRANSFER,
                created_at=datetime(pdate.year, pdate.month, pdate.day, 11, 0, tzinfo=UTC),
            )
        )


async def test_period_comparison_wow_mom_yoy_accuracy(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:5].upper()
    client = Client(
        client_code=f"CMP-{tag}",
        name=f"Comparison Test Client {tag}",
        created_at=datetime(2088, 1, 5, 9, 0, tzinfo=UTC),
    )
    db_session.add(client)
    await db_session.flush()

    proj = Project(
        project_code=f"PRJ-2090-{tag}",
        client_id=client.id,
        subject="Structural Steel Frame",
        status=ProjectStatus.IN_PROGRESS,
        contract_amount=Decimal("5000.00"),
        created_at=datetime(2090, 3, 10, 8, 0, tzinfo=UTC),
    )
    db_session.add(proj)
    await db_session.flush()

    # Accepted quotation in March 2090 (W2) + rejected draft that must not count in contracted_value
    db_session.add_all(
        [
            Quotation(
                quotation_no=f"QT-90-{tag}-1",
                project_id=proj.id,
                revision_number=1,
                type=QuotationType.ORIGINAL,
                status=QuotationStatus.ACCEPTED,
                total_amount=Decimal("2500.00"),
                created_at=datetime(2090, 3, 10, 9, 0, tzinfo=UTC),
            ),
            Quotation(
                quotation_no=f"QT-90-{tag}-2",
                project_id=proj.id,
                revision_number=1,
                type=QuotationType.VARIATION,
                status=QuotationStatus.DRAFT,
                total_amount=Decimal("9999.00"),
                created_at=datetime(2090, 3, 11, 9, 0, tzinfo=UTC),
            ),
        ]
    )

    # Billings across Feb 2090, Mar 2090, and prior year 2089 + excluded VOID & deleted rows
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2090, 2, 10),
        net_amount=Decimal("1000.00"),
        pdate=date(2090, 2, 12),
        paid_amount=Decimal("500.00"),
    )
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2090, 3, 10),
        net_amount=Decimal("1500.00"),
        pdate=date(2090, 3, 12),
        paid_amount=Decimal("1200.00"),
    )
    # Must be excluded: VOID billing + deleted billing
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2090, 3, 15),
        net_amount=Decimal("8000.00"),
        status=BillingStatus.VOID,
    )
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2090, 3, 16),
        net_amount=Decimal("7000.00"),
        deleted_at=datetime(2090, 3, 17, 0, 0, tzinfo=UTC),
    )
    # Prior year 2089 transaction for YoY
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2089, 3, 5),
        net_amount=Decimal("2000.00"),
        pdate=date(2089, 3, 20),
        paid_amount=Decimal("1000.00"),
    )
    await db_session.flush()

    # 1. Month-over-Month with month-end clamping (Mar 31 -> Feb 28)
    mom = await dashboard_service.get_comparison(
        db_session,
        grain="month",
        mode="ptd",
        anchor_date=date(2090, 3, 31),
        tz_offset_min=0,
    )
    assert mom.current_start == date(2090, 3, 1)
    assert mom.current_end == date(2090, 3, 31)
    assert mom.previous_start == date(2090, 2, 1)
    assert mom.previous_end == date(2090, 2, 28)
    assert mom.kpis.billed_net.current == Decimal("1500.00")
    assert mom.kpis.billed_net.previous == Decimal("1000.00")
    assert mom.kpis.billed_net.delta == Decimal("500.00")
    assert mom.kpis.billed_net.pct_change == Decimal("50.0")
    assert mom.kpis.collected.current == Decimal("1200.00")
    assert mom.kpis.collected.previous == Decimal("500.00")
    assert mom.kpis.collected.pct_change == Decimal("140.0")
    # Zero baseline for accepted quotes in Feb 2090 -> pct_change must be None ("NEW")
    assert mom.kpis.contracted_value.current == Decimal("2500.00")
    assert mom.kpis.contracted_value.previous == Decimal("0.00")
    assert mom.kpis.contracted_value.pct_change is None
    assert len(mom.buckets) == 5
    # Mar 10 & Feb 10 both land in W2 (index 1)
    assert mom.buckets[1].current_billed == Decimal("1500.00")
    assert mom.buckets[1].previous_billed == Decimal("1000.00")

    # 2. Week-over-Week PTD consistency (Wed Mar 14 2090 vs Mon-Wed prior week Mar 5-7)
    await _seed_billing_and_payment(
        db_session,
        project_id=proj.id,
        tag=tag,
        bdate=date(2090, 3, 15),
        net_amount=Decimal("300.00"),
    )
    await db_session.flush()
    # Anchor 2090-03-14 (Tue) in ptd: Mon-Tue (Mar 13-14) vs prior Mon-Tue (Mar 6-7)
    wow_ptd = await dashboard_service.get_comparison(
        db_session, grain="week", mode="ptd", anchor_date=date(2090, 3, 14)
    )
    assert len(wow_ptd.buckets) == 7
    assert wow_ptd.current_start == date(2090, 3, 13)
    assert wow_ptd.current_end == date(2090, 3, 14)
    assert wow_ptd.previous_start == date(2090, 3, 6)
    assert wow_ptd.previous_end == date(2090, 3, 7)

    # 3. Year-over-Year + leap-day clamping + annual benchmark
    yoy_leap = await dashboard_service.get_comparison(
        db_session, grain="year", mode="ptd", anchor_date=date(2092, 2, 29)
    )
    assert yoy_leap.previous_end == date(2091, 2, 28)
    assert len(yoy_leap.buckets) == 12

    yoy = await dashboard_service.get_comparison(
        db_session, grain="year", mode="full", anchor_date=date(2090, 6, 1)
    )
    assert yoy.kpis.billed_net.current == Decimal("2800.00")  # 1000 (Feb) + 1500 + 300 (Mar)
    assert yoy.kpis.billed_net.previous == Decimal("2000.00")
    assert yoy.kpis.billed_net.pct_change == Decimal("40.0")
    by_year = {row.year: row for row in yoy.annual_trend}
    assert by_year[2089].billed_net == Decimal("2000.00")
    assert by_year[2090].billed_net == Decimal("2800.00")


async def test_comparison_endpoint_http_contract():
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    transport = httpx.ASGITransport(app=create_app())
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            unauth = await client.get("/api/v1/dashboard/comparison")
            assert unauth.status_code == 401

            token = create_access_token(user_id=uuid.uuid4(), role="admin")
            for grain, expected_buckets in (("week", 7), ("month", 5), ("year", 12)):
                res = await client.get(
                    f"/api/v1/dashboard/comparison?grain={grain}&mode=ptd&tz_offset_min=480",
                    headers={"Authorization": f"Bearer {token}"},
                )
                assert res.status_code == 200, res.text
                body = res.json()
                assert body["grain"] == grain
                assert len(body["buckets"]) == expected_buckets
                assert len(body["annual_trend"]) >= 2
    finally:
        await engine.dispose()
