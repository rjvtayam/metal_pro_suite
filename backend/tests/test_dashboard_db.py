"""Dashboard summary integration tests (extended streams, cashflow, commercial, team, clients)."""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.modules.billing import service as billing_service
from app.modules.billing.models import BillingType
from app.modules.billing.schemas import BillingCreate, PaymentCreate, PaymentMethod
from app.modules.bom import service as bom_service
from app.modules.bom.schemas import BomCreate, BomItemIn
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.dashboard import service as dashboard_service
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotation_service
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.modules.users.models import User, UserRole
from app.modules.warranty_acceptance import service as wac_service
from app.modules.warranty_acceptance.schemas import WacCreate
from app.shared import audit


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


async def test_dashboard_summary_streams_cashflow_and_team(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].upper()
    actor = User(
        email=f"est-{tag}@metalpro.test",
        password_hash="not-needed-for-db-test",
        full_name="Test Estimator",
        role=UserRole.SALES_ESTIMATOR,
        is_active=True,
    )
    db_session.add(actor)
    await db_session.flush()

    client = await clients_service.create_client(
        db_session,
        ClientCreate(name=f"Dashboard Client {tag}"),
        actor_id=actor.id,
    )
    project = await projects_service.create_project(
        db_session,
        ProjectCreate(client_id=client.id, subject=f"Roof Framing {tag}"),
        actor_id=actor.id,
    )

    quote = await quotation_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    line_no=1,
                    description="Steel truss",
                    qty=Decimal("1"),
                    unit="lot",
                    unit_price=Decimal("1000.00"),
                )
            ],
        ),
        actor_id=actor.id,
    )
    await quotation_service.issue_quotation(db_session, quote.id, actor_id=actor.id)
    await quotation_service.accept_quotation(db_session, quote.id, actor_id=actor.id)

    await bom_service.create_bom(
        db_session,
        BomCreate(
            project_id=project.id,
            bom_type="estimating",
            items=[
                BomItemIn(
                    line_no=1,
                    description="Angle bar",
                    qty=Decimal("2"),
                    unit="len",
                    unit_price=Decimal("250.00"),
                )
            ],
        ),
        actor_id=actor.id,
    )
    await wac_service.create_wac(
        db_session, WacCreate(project_id=project.id), actor_id=actor.id
    )

    dp = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.DOWNPAYMENT,
            billing_date=date.today(),
            downpayment_amount=Decimal("400.00"),
        ),
        actor_id=actor.id,
    )
    await billing_service.issue_billing(db_session, dp.id, actor_id=actor.id)
    await billing_service.record_payment(
        db_session,
        dp.id,
        PaymentCreate(
            payment_date=date.today(),
            amount=Decimal("150.00"),
            method=PaymentMethod.BANK_TRANSFER,
        ),
        actor_id=actor.id,
    )

    await audit.record(
        db_session,
        actor_id=actor.id,
        action="project.create",
        entity="project",
        entity_id=project.id,
    )

    admin_view = await dashboard_service.get_summary(
        db_session, days=7, tz_offset_min=480, include_actor_names=True
    )
    assert len(admin_view.date_keys) == 7
    assert len(admin_view.daily_by_module.wacs) == 7
    assert len(admin_view.daily_by_module.billings) == 7
    assert len(admin_view.daily_by_module.payments) == 7
    assert sum(admin_view.daily_by_module.wacs) >= 1
    assert sum(admin_view.daily_by_module.billings) >= 1
    assert sum(admin_view.daily_by_module.payments) >= 1

    assert len(admin_view.cashflow.daily_billed) == 7
    assert len(admin_view.cashflow.daily_collected) == 7
    assert admin_view.cashflow.billing_by_type["downpayment"] >= Decimal("400.00")
    assert admin_view.cashflow.payment_by_method["bank_transfer"] >= Decimal("150.00")

    assert admin_view.commercial_breakdown.bom_estimating_count >= 1
    assert admin_view.commercial_breakdown.quotation_original_count >= 1
    assert any(c.client_id == client.id for c in admin_view.top_clients)
    assert any(a.actor_name == "Test Estimator" for a in admin_view.team_analytics.top_actors)

    staff_view = await dashboard_service.get_summary(
        db_session, days=7, tz_offset_min=480, include_actor_names=False
    )
    assert all(a.actor_name != "Test Estimator" for a in staff_view.team_analytics.top_actors)
