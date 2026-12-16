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

    # document-flow delta spans all 7 modules (payments included) — exact parity
    # with the FlowChart's 7 series, current AND previous window buckets
    assert len(admin_view.flow_current) == 7
    assert len(admin_view.flow_previous) == 7
    module_total = sum(
        sum(getattr(admin_view.daily_by_module, name))
        for name in (
            "projects",
            "quotations",
            "boms",
            "cocs",
            "wacs",
            "billings",
            "payments",
        )
    )
    assert admin_view.flow_current[-1] == module_total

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


async def test_summary_endpoint_http_contract():
    """HTTP regression: GET /dashboard/summary.

    require() yields request.state.user as a dict ({"id", "role"}) — the
    endpoint must read current_user["role"]; a .role attribute access raised
    AttributeError -> 500 on every dashboard load. Also pins the bucket shapes
    the FlowChart (7 series) and CashflowChart depend on, plus RBAC sanitizing.
    """
    import httpx

    from app.core.security import create_access_token
    from app.main import create_app

    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    # single event loop for app + DB + dispose (no cross-loop socket GC)
    transport = httpx.ASGITransport(app=create_app())
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            # auth gate: 401 without a token
            res = await client.get("/api/v1/dashboard/summary?days=7")
            assert res.status_code == 401
            assert res.json()["error"]["code"] == "unauthorized"

            admin = create_access_token(user_id=uuid.uuid4(), role="admin")
            res = await client.get(
                "/api/v1/dashboard/summary?days=7&tz_offset_min=480",
                headers={"Authorization": f"Bearer {admin}"},
            )
            assert res.status_code == 200, res.text
            body = res.json()

            # exact bucket shapes: FlowChart's 7 series + cashflow time-series
            assert len(body["date_keys"]) == 7
            assert len(body["flow_current"]) == 7
            assert len(body["flow_previous"]) == 7
            assert len(body["daily_by_module"]["payments"]) == 7
            assert len(body["cashflow"]["daily_billed"]) == 7
            assert len(body["cashflow"]["daily_collected"]) == 7

            # RBAC: non-admin sees sanitized team metrics (no actor names)
            fabricator = create_access_token(user_id=uuid.uuid4(), role="fabricator")
            res = await client.get(
                "/api/v1/dashboard/summary?days=7",
                headers={"Authorization": f"Bearer {fabricator}"},
            )
            assert res.status_code == 200, res.text
            assert all(
                a["actor_name"] != "Test Estimator"
                for a in res.json()["team_analytics"]["top_actors"]
            )
    finally:
        await engine.dispose()
