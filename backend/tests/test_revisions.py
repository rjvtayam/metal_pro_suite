"""Tests for new/revised backend features:
- Users route prefix (/api/v1/users) & user update
- Billing PDF weight columns & prepared_by
- Variation items flowing into billing lines
- Dashboard summary endpoint (no truncation)
- Audit logs endpoint & router actor_id propagation
- SSE EventBus & session post-commit event publishing
- Storage SigV4 presign_put
"""

from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.security import create_access_token
from app.main import create_app
from app.modules.billing import service as billing_service
from app.modules.billing.models import BillingType
from app.modules.billing.schemas import BillingCreate, BillingItemIn
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.dashboard import service as dashboard_service
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotations_service
from app.modules.quotations.models import QuotationType
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.modules.users import service as users_service
from app.shared import storage
from app.shared.events import event_bus, queue_event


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


def test_users_mounted_under_users_prefix_and_cors_enabled():
    with TestClient(create_app()) as client:
        # /api/v1 should NOT list users anymore
        res = client.get("/api/v1")
        assert res.status_code == 404

        # /api/v1/users requires auth
        res = client.get("/api/v1/users")
        assert res.status_code == 401

        # CORS preflight responds for configured origin
        res = client.options(
            "/api/v1/auth/login",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": "POST",
            },
        )
        assert res.status_code == 200
        assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_events_stream_requires_auth():
    with TestClient(create_app()) as client:
        res = client.get("/api/v1/events/stream")
        assert res.status_code == 401


def test_presign_put_sigv4_or_conflict(monkeypatch):
    from app.core.exceptions import ConflictError

    monkeypatch.setattr(settings, "storage_endpoint", "")
    with pytest.raises(ConflictError):
        storage.presign_put("image/test.png", content_type="image/png")

    monkeypatch.setattr(settings, "storage_endpoint", "https://r2.example.com")
    monkeypatch.setattr(settings, "storage_bucket", "metalpro")
    monkeypatch.setattr(settings, "storage_access_key", "AKIAEXAMPLE")
    monkeypatch.setattr(settings, "storage_secret_key", "secretEXAMPLE")
    url = storage.presign_put("image/test.png", content_type="image/png", expires_s=300)
    assert url.startswith("https://r2.example.com/metalpro/image/test.png?")
    assert "X-Amz-Algorithm=AWS4-HMAC-SHA256" in url
    assert "X-Amz-Signature=" in url


async def test_event_bus_local_pubsub():
    q = event_bus.subscribe()
    try:
        await event_bus.publish({"entity": "project", "action": "created", "entity_id": "1"})
        evt = q.get_nowait()
        assert evt["entity"] == "project"
        assert evt["action"] == "created"
    finally:
        event_bus.unsubscribe(q)


async def test_billing_pdf_weights_and_variation_lines_and_prepared_by(db_session: AsyncSession):
    user = await users_service.create_user(
        db_session,
        email="billing.prep@metalpro.test",
        password="StrongPassword123!",
        full_name="Engr. Clara Reyes",
        role="project_manager",
    )
    client = await clients_service.create_client(
        db_session, ClientCreate(name="Revision Corp"), actor_id=user.id
    )
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="Revamp"), actor_id=user.id
    )
    q1 = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    description="Base work",
                    qty=Decimal("1"),
                    unit="lot",
                    unit_price=Decimal("1000.00"),
                    weight_percent=Decimal("80"),
                )
            ],
        ),
        actor_id=user.id,
    )
    await quotations_service.issue_quotation(db_session, q1.id, actor_id=user.id)
    await quotations_service.accept_quotation(db_session, q1.id, actor_id=user.id)

    # Variation accepted -> flows into billing items
    q2 = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            type=QuotationType.VARIATION,
            items=[
                QuotationItemIn(
                    description="Extra gate",
                    qty=Decimal("1"),
                    unit="lot",
                    unit_price=Decimal("500.00"),
                    weight_percent=Decimal("20"),
                )
            ],
        ),
        actor_id=user.id,
    )
    await quotations_service.issue_quotation(db_session, q2.id, actor_id=user.id)
    await quotations_service.accept_quotation(db_session, q2.id, actor_id=user.id)

    billing = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.PROGRESS,
            billing_date=date(2026, 8, 1),
            percentage_accomplished=Decimal("50"),
            items=[
                BillingItemIn(
                    line_no=1,
                    period_qty=Decimal("0.5"),
                    period_acc_percent=Decimal("50"),
                    period_amount=Decimal("500.00"),
                    period_weight_percent=Decimal("40"),
                ),
                BillingItemIn(
                    line_no=2,
                    period_qty=Decimal("1"),
                    period_acc_percent=Decimal("100"),
                    period_amount=Decimal("500.00"),
                    period_weight_percent=Decimal("20"),
                ),
            ],
        ),
        actor_id=user.id,
    )
    assert len(billing.items) == 2
    assert billing.prepared_by == user.id

    ctx = await billing_service.build_pdf_context(db_session, billing.id)
    assert ctx["prepared_by"]["name"] == "Engr. Clara Reyes"
    assert ctx["prepared_by"]["designation"] == "Project Manager"
    row1 = ctx["rows"][0]
    assert row1["c_weight"] == "80"
    assert row1["p_weight"] == "40"
    assert row1["v_weight"] == "0"
    assert row1["t_weight"] == "40"


async def test_dashboard_summary_service(db_session: AsyncSession):
    from datetime import timedelta

    from app.modules.warranty_acceptance import service as wac_service
    from app.modules.warranty_acceptance.schemas import WacCreate, WacIssue, WacSign

    client = await clients_service.create_client(db_session, ClientCreate(name="Dash Corp"))
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="Dash Job")
    )
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    soon = date.today() + timedelta(days=10)
    await wac_service.issue_wac(
        db_session,
        wac.id,
        WacIssue(warranty_start_date=date.today(), warranty_end_date=soon),
    )
    await wac_service.sign_wac(
        db_session,
        wac.id,
        WacSign(accepted_by_name="Client QA"),
    )

    summary = await dashboard_service.get_summary(db_session, days=14, tz_offset_min=480)
    assert summary.days == 14
    assert len(summary.date_keys) == 14
    assert len(summary.flow_current) == 14
    assert len(summary.flow_previous) == 14
    assert len(summary.module_coverage) == 6
    assert set(summary.pipeline_counts) == {
        "inquiry",
        "quoting",
        "awarded",
        "in_progress",
        "completed",
        "cancelled",
    }
    assert summary.pipeline_counts["inquiry"] >= 1
    assert summary.open_ar_accounts_count >= 0
    assert summary.issued_billings_count >= 0
    assert summary.live_billings_count >= summary.issued_billings_count
    assert summary.certificate_breakdown.wac_signed >= 1
    assert any(w.id == wac.id for w in summary.certificate_breakdown.expiring_warranties)
    assert all(a.action != "user.login" for a in summary.recent_activity)
    assert any(p.id == project.id and p.client_name == "Dash Corp" for p in summary.recent_projects)


def test_admin_audit_logs_and_dashboard_routes_rbac():
    import uuid

    with TestClient(create_app()) as client:
        fabricator_tok = create_access_token(user_id=uuid.uuid4(), role="fabricator")
        # fabricator cannot read audit logs
        res = client.get(
            "/api/v1/audit-logs", headers={"Authorization": f"Bearer {fabricator_tok}"}
        )
        assert res.status_code == 403
        # queue_event helper sanity
        assert callable(queue_event)


async def test_clients_and_projects_crud_and_overview(db_session: AsyncSession):
    from app.modules.clients.schemas import ClientContactCreate, ClientUpdate
    from app.modules.projects.schemas import ProjectUpdate

    client = await clients_service.create_client(
        db_session,
        ClientCreate(
            name="Visayas Fabrication Corp",
            city="Cebu City",
            tin="123-456-789-000",
            contacts=[
                ClientContactCreate(name="Maria Santos", position="Procurement", is_primary=True)
            ],
        ),
    )
    project = await projects_service.create_project(
        db_session,
        ProjectCreate(
            client_id=client.id,
            subject="Structural roof retrofit",
            location="Mandaue",
            network_no="NET-404",
            notes="Phase 1 priority",
        ),
    )

    detail = await clients_service.get_client_detail(db_session, client.id)
    assert detail.projects_count == 1
    assert len(detail.contacts) == 1
    assert detail.contacts[0].name == "Maria Santos"

    await clients_service.add_client_contact(
        db_session,
        client.id,
        ClientContactCreate(name="Jose Cruz", position="Site Lead"),
    )
    updated_client = await clients_service.update_client(
        db_session,
        client.id,
        ClientUpdate(region="Region VII", is_active=False),
    )
    assert updated_client.region == "Region VII"
    assert updated_client.is_active is False
    assert len(updated_client.contacts) == 2

    archived_list = await clients_service.list_client_outs(
        db_session, search="123-456", is_active=False
    )
    assert any(c.id == client.id for c in archived_list)
    client_stats = await clients_service.get_client_stats(db_session)
    assert client_stats.archived >= 1
    assert client_stats.with_projects >= 1
    assert client_stats.contacts_total >= 2
    assert client_stats.portfolio_total >= Decimal("0.00")

    await projects_service.update_project(
        db_session,
        project.id,
        ProjectUpdate(po_number="PO-2026-991", notes="Updated PO attached"),
    )
    proj_rows = await projects_service.list_project_outs(
        db_session, search="PO-2026-991", client_id=client.id
    )
    assert len(proj_rows) == 1
    assert proj_rows[0].client_name == "Visayas Fabrication Corp"
    assert proj_rows[0].notes == "Updated PO attached"

    proj_stats = await projects_service.get_project_stats(db_session)
    assert proj_stats.total >= 1

    overview = await projects_service.get_project_overview(db_session, project.id)
    assert overview.client.id == client.id
    assert overview.allowed_transitions == ["quoting", "cancelled"]
    assert overview.quotations_count == 0
    assert overview.unbilled_amount == overview.project.contract_amount

    ledger_rows = await billing_service.ar_ledger(db_session)
    assert any(
        r.project_id == project.id
        and r.client_name == "Visayas Fabrication Corp"
        and r.project_status == "inquiry"
        for r in ledger_rows
    )


async def test_password_reset_single_use_and_non_bearer(db_session: AsyncSession):
    from app.core.exceptions import PermissionDeniedError, UnauthorizedError
    from app.core.security import decode_access_token, decode_refresh_token
    from app.modules.users import service as users_service

    user = await users_service.create_user(
        db_session,
        email="recovery@metalpro.ph",
        password="InitialPass!2026",
        full_name="Recovery Tester",
        role="engineer",
    )

    msg_unknown = await users_service.request_password_reset(
        db_session, email="missing@example.com"
    )
    msg_known = await users_service.request_password_reset(
        db_session, email="recovery@metalpro.ph"
    )
    assert msg_unknown == msg_known

    reset_token = await users_service.create_admin_reset_token(db_session, user.id)
    assert decode_access_token(reset_token) is None
    assert decode_refresh_token(reset_token) is None

    await users_service.reset_password_with_token(
        db_session, token=reset_token, new_password="RotatedPass!2026"
    )

    with pytest.raises(PermissionDeniedError):
        await users_service.authenticate(
            db_session, email="recovery@metalpro.ph", password="InitialPass!2026"
        )
    _, _, authed = await users_service.authenticate(
        db_session, email="recovery@metalpro.ph", password="RotatedPass!2026"
    )
    assert authed.id == user.id

    with pytest.raises(UnauthorizedError):
        await users_service.reset_password_with_token(
            db_session, token=reset_token, new_password="ReplayAttempt!2026"
        )
