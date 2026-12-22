"""Soft delete & retrieve (bin) integration tests — docs/SOFT_DELETE_PLAN.md §6.

Covers: per-entity round-trips (7 modules), the D2 deletability matrix, D3
project cascade with a shared stamp, D4 orphan guards, audit + SSE events,
the D6 bin listing (aggregation, restorable flags, permissions), dashboard /
ledger integrity, numbering safety and the partial unique index.
"""

import uuid
from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import (
    ConflictError,
    ImmutableDocumentError,
    NotFoundError,
    UnauthorizedError,
    UnprocessableError,
)
from app.core.rbac import Role, has_permission
from app.modules.billing import service as billing_service
from app.modules.billing.models import Billing, BillingType
from app.modules.billing.schemas import BillingCreate
from app.modules.bom import service as bom_service
from app.modules.bom.models import Bom, BomStatus
from app.modules.bom.schemas import BomCreate, BomItemIn
from app.modules.clients import service as clients_service
from app.modules.clients.models import Client
from app.modules.clients.schemas import ClientCreate
from app.modules.coc import service as coc_service
from app.modules.coc.models import CocCertificate
from app.modules.coc.schemas import CocCreate, CocIssue, CocScopeRowIn
from app.modules.projects import service as projects_service
from app.modules.projects.models import Project
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotations_service
from app.modules.quotations.models import Quotation
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.modules.users import service as users_service
from app.modules.warranty_acceptance import service as wac_service
from app.modules.warranty_acceptance.models import WacCertificate
from app.modules.warranty_acceptance.schemas import WacCreate, WacIssue
from app.shared.bin_router import _SPECS, list_bin
from app.shared.soft_delete import ensure_parent_live, fetch_for_restore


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


# ------------------------------------------------------------------ helpers ---


def _request(role: str | None = Role.ADMIN):
    return SimpleNamespace(state=SimpleNamespace(role=role))


async def _client_project(session: AsyncSession, *, name="Bin Corp", subject="Bin works"):
    client = await clients_service.create_client(session, ClientCreate(name=name))
    project = await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject=subject)
    )
    return client, project


async def _quotation(session: AsyncSession, project_id) -> Quotation:
    return await quotations_service.create_quotation(
        session,
        QuotationCreate(
            project_id=project_id,
            items=[
                QuotationItemIn(
                    description="Fabricate truss",
                    qty=Decimal("10"),
                    unit_price=Decimal("1234.50"),
                )
            ],
        ),
    )


async def _bom(session: AsyncSession, project_id) -> Bom:
    return await bom_service.create_bom(
        session,
        BomCreate(
            project_id=project_id,
            items=[BomItemIn(description="Steel plate", qty=Decimal("5"))],
        ),
    )


async def _coc(session: AsyncSession, project_id) -> CocCertificate:
    return await coc_service.create_coc(
        session,
        CocCreate(
            project_id=project_id,
            scope_rows=[CocScopeRowIn(line_no=1, description="Completed scope 1")],
        ),
    )


async def _wac(session: AsyncSession, project_id) -> WacCertificate:
    return await wac_service.create_wac(session, WacCreate(project_id=project_id))


async def _dp_billing(session: AsyncSession, project_id) -> Billing:
    return await billing_service.create_billing(
        session,
        BillingCreate(
            project_id=project_id,
            billing_type=BillingType.DOWNPAYMENT,
            billing_date=date(2026, 12, 1),
            downpayment_amount=Decimal("5000.00"),
        ),
    )


async def _bin(
    session: AsyncSession, *, role=Role.ADMIN, entity=None, limit=500, offset=0
):
    return await list_bin(_request(role), session, entity=entity, limit=limit, offset=offset)


# ------------------------------------------------------- round-trips (7) ------


async def test_client_delete_restore_round_trip(db_session):
    client = await clients_service.create_client(db_session, ClientCreate(name="RT Client"))
    await clients_service.soft_delete_client(db_session, client.id)
    with pytest.raises(NotFoundError):
        await clients_service.get_client(db_session, client.id)
    restored = await clients_service.restore_client(db_session, client.id)
    assert restored.id == client.id
    assert (await clients_service.get_client(db_session, client.id)).id == client.id


async def test_project_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT project")
    await projects_service.soft_delete_project(db_session, project.id)
    with pytest.raises(NotFoundError):
        await projects_service.get_project(db_session, project.id)
    await projects_service.restore_project(db_session, project.id)
    assert (await projects_service.get_project(db_session, project.id)).id == project.id


async def test_quotation_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT quotation")
    quotation = await _quotation(db_session, project.id)
    await quotations_service.soft_delete_quotation(db_session, quotation.id)
    with pytest.raises(NotFoundError):
        await quotations_service.get_quotation(db_session, quotation.id)
    await quotations_service.restore_quotation(db_session, quotation.id)
    assert (
        await quotations_service.get_quotation(db_session, quotation.id)
    ).id == quotation.id


async def test_bom_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT bom")
    bom = await _bom(db_session, project.id)
    await bom_service.soft_delete_bom(db_session, bom.id)
    with pytest.raises(NotFoundError):
        await bom_service.get_bom(db_session, bom.id)
    await bom_service.restore_bom(db_session, bom.id)
    assert (await bom_service.get_bom(db_session, bom.id)).id == bom.id


async def test_coc_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT coc")
    coc = await _coc(db_session, project.id)
    await coc_service.soft_delete_coc(db_session, coc.id)
    with pytest.raises(NotFoundError):
        await coc_service.get_coc(db_session, coc.id)
    await coc_service.restore_coc(db_session, coc.id)
    assert (await coc_service.get_coc(db_session, coc.id)).id == coc.id


async def test_wac_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT wac")
    wac = await _wac(db_session, project.id)
    await wac_service.soft_delete_wac(db_session, wac.id)
    with pytest.raises(NotFoundError):
        await wac_service.get_wac(db_session, wac.id)
    await wac_service.restore_wac(db_session, wac.id)
    assert (await wac_service.get_wac(db_session, wac.id)).id == wac.id


async def test_billing_delete_restore_round_trip(db_session):
    _, project = await _client_project(db_session, subject="RT billing")
    billing = await _dp_billing(db_session, project.id)
    await billing_service.soft_delete_billing(db_session, billing.id)
    with pytest.raises(NotFoundError):
        await billing_service.get_billing(db_session, billing.id)
    await billing_service.restore_billing(db_session, billing.id)
    assert (await billing_service.get_billing(db_session, billing.id)).id == billing.id


# ------------------------------------------------- D2 deletability matrix -----


async def test_client_with_live_projects_cannot_be_binned(db_session):
    client, _ = await _client_project(db_session)
    with pytest.raises(ConflictError):
        await clients_service.soft_delete_client(db_session, client.id)


async def test_project_with_issued_billing_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Money project")
    billing = await _dp_billing(db_session, project.id)
    await billing_service.issue_billing(db_session, billing.id)
    with pytest.raises(ConflictError):
        await projects_service.soft_delete_project(db_session, project.id)


async def test_project_with_issued_certificate_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Certified project")
    coc = await _coc(db_session, project.id)
    await coc_service.issue_coc(db_session, coc.id, CocIssue())
    with pytest.raises(ConflictError):
        await projects_service.soft_delete_project(db_session, project.id)


async def test_accepted_quotation_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Accepted job")
    quotation = await _quotation(db_session, project.id)
    await quotations_service.issue_quotation(db_session, quotation.id)
    await quotations_service.accept_quotation(db_session, quotation.id)
    with pytest.raises(ImmutableDocumentError):
        await quotations_service.soft_delete_quotation(db_session, quotation.id)


async def test_released_bom_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Released job")
    bom = await _bom(db_session, project.id)
    await bom_service.transition_status(db_session, bom.id, BomStatus.RELEASED)
    with pytest.raises(ImmutableDocumentError):
        await bom_service.soft_delete_bom(db_session, bom.id)


async def test_issued_certificate_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Issued certs")
    coc = await _coc(db_session, project.id)
    await coc_service.issue_coc(db_session, coc.id, CocIssue())
    with pytest.raises(ImmutableDocumentError):
        await coc_service.soft_delete_coc(db_session, coc.id)

    wac = await _wac(db_session, project.id)
    await wac_service.issue_wac(
        db_session, wac.id, WacIssue(completion_date=date(2026, 6, 30))
    )
    with pytest.raises(ImmutableDocumentError):
        await wac_service.soft_delete_wac(db_session, wac.id)


async def test_void_certificate_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Voided certs")
    coc = await _coc(db_session, project.id)
    await coc_service.issue_coc(db_session, coc.id, CocIssue())
    await coc_service.void_coc(db_session, coc.id, "wrong project")
    with pytest.raises(ImmutableDocumentError):
        await coc_service.soft_delete_coc(db_session, coc.id)


async def test_issued_and_void_billing_cannot_be_binned(db_session):
    _, project = await _client_project(db_session, subject="Issued billing")
    billing = await _dp_billing(db_session, project.id)
    await billing_service.issue_billing(db_session, billing.id)
    with pytest.raises(ImmutableDocumentError):
        await billing_service.soft_delete_billing(db_session, billing.id)

    await billing_service.void_billing(db_session, billing.id, "mistake")
    with pytest.raises(ImmutableDocumentError):
        await billing_service.soft_delete_billing(db_session, billing.id)


# ------------------------------------------------- D3 cascade (shared stamp) --


async def test_project_cascade_stamps_children_and_restores_tree(db_session):
    _, project = await _client_project(db_session, subject="Cascade job")
    quotation = await _quotation(db_session, project.id)
    bom = await _bom(db_session, project.id)
    coc = await _coc(db_session, project.id)
    wac = await _wac(db_session, project.id)
    billing = await _dp_billing(db_session, project.id)
    # capture ids BEFORE expire_all (attribute access on expired rows would
    # trigger a lazy load outside the greenlet context)
    ids = {
        Quotation: quotation.id,
        Bom: bom.id,
        CocCertificate: coc.id,
        WacCertificate: wac.id,
        Billing: billing.id,
    }
    project_id = project.id

    await projects_service.soft_delete_project(db_session, project_id)
    db_session.expire_all()  # fresh-session semantics (bulk UPDATE bypasses cache)

    for model, rid in ids.items():
        with pytest.raises(NotFoundError):
            await {
                Quotation: quotations_service.get_quotation,
                Bom: bom_service.get_bom,
                CocCertificate: coc_service.get_coc,
                WacCertificate: wac_service.get_wac,
                Billing: billing_service.get_billing,
            }[model](db_session, rid)

    # D3: every child shares ONE cascade stamp with the project
    project_row = (
        await db_session.execute(select(Project.deleted_at).where(Project.id == project_id))
    ).scalar_one()
    assert project_row is not None
    for model, rid in ids.items():
        child_stamp = (
            await db_session.execute(select(model.deleted_at).where(model.id == rid))
        ).scalar_one()
        assert child_stamp == project_row, model.__tablename__

    await projects_service.restore_project(db_session, project_id)

    for model, rid in ids.items():
        restored = await {
            Quotation: quotations_service.get_quotation,
            Bom: bom_service.get_bom,
            CocCertificate: coc_service.get_coc,
            WacCertificate: wac_service.get_wac,
            Billing: billing_service.get_billing,
        }[model](db_session, rid)
        assert restored.id == rid


async def test_cascade_preserves_independently_deleted_child(db_session):
    _, project = await _client_project(db_session, subject="Mixed deletes")
    quotation = await _quotation(db_session, project.id)
    wac = await _wac(db_session, project.id)
    quotation_id, wac_id, project_id = quotation.id, wac.id, project.id

    await wac_service.soft_delete_wac(db_session, wac_id)  # own stamp, first
    await projects_service.soft_delete_project(db_session, project_id)
    db_session.expire_all()

    await projects_service.restore_project(db_session, project_id)

    # the independently-deleted child keeps its own stamp -> stays binned
    with pytest.raises(NotFoundError):
        await wac_service.get_wac(db_session, wac_id)
    # cascade-stamped children come back with the tree
    restored_q = await quotations_service.get_quotation(db_session, quotation_id)
    assert restored_q.id == quotation_id


# ------------------------------------------------------- D4 orphan guards -----


async def test_restore_child_requires_live_project(db_session):
    _, project = await _client_project(db_session, subject="Orphan child")
    quotation = await _quotation(db_session, project.id)
    quotation_id, project_id = quotation.id, project.id

    await projects_service.soft_delete_project(db_session, project_id)
    db_session.expire_all()

    with pytest.raises(ConflictError):
        await quotations_service.restore_quotation(db_session, quotation_id)

    # restoring the project cascade-restores its stamped children (D3)
    await projects_service.restore_project(db_session, project_id)
    db_session.expire_all()
    restored = await quotations_service.get_quotation(db_session, quotation_id)
    assert restored.id == quotation_id


async def test_restore_project_requires_live_client(db_session):
    client, project = await _client_project(db_session, subject="Orphan project")
    client_id, project_id = client.id, project.id

    await projects_service.soft_delete_project(db_session, project_id)
    await clients_service.soft_delete_client(db_session, client_id)
    db_session.expire_all()

    with pytest.raises(ConflictError):
        await projects_service.restore_project(db_session, project_id)

    await clients_service.restore_client(db_session, client_id)
    await projects_service.restore_project(db_session, project_id)
    restored = await projects_service.get_project(db_session, project_id)
    assert restored.id == project_id


# ----------------------------------------------------- audit + SSE events -----


async def test_delete_and_restore_write_audit_and_events(db_session):
    _, project = await _client_project(db_session, subject="Audited job")
    quotation = await _quotation(db_session, project.id)

    await quotations_service.soft_delete_quotation(db_session, quotation.id)
    await quotations_service.restore_quotation(db_session, quotation.id)

    from app.shared.audit_models import AuditLog

    actions = list(
        (
            await db_session.execute(
                select(AuditLog.action).where(
                    AuditLog.entity_id == str(quotation.id),
                    AuditLog.action.in_(["quotation.deleted", "quotation.restored"]),
                )
            )
        ).scalars()
    )
    assert "quotation.deleted" in actions
    assert "quotation.restored" in actions

    events = db_session.info.get("_pending_events", [])
    assert any(e["entity"] == "quotation" and e["action"] == "deleted" for e in events)
    assert any(e["entity"] == "quotation" and e["action"] == "restored" for e in events)


# --------------------------------------------------------- bin listing (D6) ---


async def test_bin_aggregates_counts_codes_and_deleted_by(db_session):
    actor = await users_service.create_user(
        db_session,
        email="bin.tester@example.com",
        password="BinPass2026!",
        full_name="Bin Tester",
    )
    _, project = await _client_project(db_session, subject="Binned job")
    quotation = await _quotation(db_session, project.id)
    bom = await _bom(db_session, project.id)

    await quotations_service.soft_delete_quotation(
        db_session, quotation.id, actor_id=actor.id
    )
    await bom_service.soft_delete_bom(db_session, bom.id, actor_id=actor.id)

    result = await _bin(db_session)
    assert result.counts["quotation"] >= 1
    assert result.counts["bom"] >= 1
    assert set(result.counts) == {s.entity for s in _SPECS}

    by_id = {i.id: i for i in result.items}
    q_item = by_id[quotation.id]
    assert q_item.entity == "quotation"
    assert q_item.code == quotation.quotation_no
    assert q_item.project_code == project.project_code
    assert q_item.title == "Binned job"  # project subject fallback
    assert q_item.deleted_by == "Bin Tester"
    assert q_item.restorable is True

    b_item = by_id[bom.id]
    assert b_item.code == f"{bom.bom_type}-v{bom.version}"
    assert b_item.deleted_by == "Bin Tester"

    # newest first
    stamps = [i.deleted_at for i in result.items]
    assert stamps == sorted(stamps, reverse=True)


async def test_bin_restorable_flags_follow_d4(db_session):
    actor = await users_service.create_user(
        db_session,
        email="bin.cascade@example.com",
        password="BinPass2026!",
        full_name="Cascade Tester",
    )
    _, project = await _client_project(db_session, subject="Flag job")
    quotation = await _quotation(db_session, project.id)
    quotation_id, project_id = quotation.id, project.id

    await projects_service.soft_delete_project(db_session, project_id, actor_id=actor.id)
    db_session.expire_all()

    result = await _bin(db_session, entity="quotation")
    item = next(i for i in result.items if i.id == quotation_id)
    assert item.restorable is False
    assert "Project is in the bin" in item.block_reason
    # cascade child has no own audit row -> attributed to the project's deleter
    assert item.deleted_by == "Cascade Tester"

    await projects_service.restore_project(db_session, project_id)
    db_session.expire_all()
    result = await _bin(db_session, entity="quotation")
    assert all(i.id != quotation_id for i in result.items)


async def test_bin_entity_filter_and_validation(db_session):
    _, project = await _client_project(db_session, subject="Filtered job")
    quotation = await _quotation(db_session, project.id)
    await quotations_service.soft_delete_quotation(db_session, quotation.id)

    result = await _bin(db_session, entity="quotation")
    assert {i.entity for i in result.items} == {"quotation"}
    assert any(i.id == quotation.id for i in result.items)

    with pytest.raises(UnprocessableError):
        await _bin(db_session, entity="nonsense")

    with pytest.raises(UnauthorizedError):
        await _bin(db_session, role=None)


async def test_bin_viewer_sees_every_readable_entity(db_session):
    _, project = await _client_project(db_session, subject="Viewer job")
    quotation = await _quotation(db_session, project.id)
    await quotations_service.soft_delete_quotation(db_session, quotation.id)

    result = await _bin(db_session, role=Role.FABRICATOR)
    assert set(result.counts) == {s.entity for s in _SPECS}
    assert any(i.id == quotation.id for i in result.items)


def test_bin_unauthenticated_api_is_401():
    from app.main import create_app

    with TestClient(create_app()) as client:
        res = client.get("/api/v1/bin")
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"


async def test_bin_offset_windows_are_disjoint_and_complete(db_session):
    """offset/limit slice the merged list — no row dropped or duplicated."""
    _, project = await _client_project(db_session, subject="Paged job")
    deleted: set[uuid.UUID] = set()
    for _ in range(3):
        quotation = await _quotation(db_session, project.id)
        await quotations_service.soft_delete_quotation(db_session, quotation.id)
        deleted.add(quotation.id)

    first = await _bin(db_session, entity="quotation", limit=2, offset=0)
    second = await _bin(db_session, entity="quotation", limit=2, offset=2)
    assert [len(first.items), len(second.items)] == [2, 1]
    assert {i.id for i in first.items} | {i.id for i in second.items} == deleted
    # counts stay global — the tab chip reads the same total at any window
    assert first.counts["quotation"] == second.counts["quotation"] == 3


async def test_bin_gate_rechecks_the_account_in_the_db():
    """require() on /bin: a deactivated user's still-valid token must fail.

    The bin previously authenticated only against the token, so an account an
    admin had just deactivated kept full access until the JWT expired.
    """
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    import httpx

    from app.core.security import create_access_token
    from app.main import create_app
    from app.modules.users.models import User, UserRole

    tag = uuid.uuid4().hex[:8]
    user = User(
        email=f"bin-gate-{tag}@metalpro.test",
        password_hash="x",
        full_name=f"Bin Gate {tag}",
        role=UserRole.ADMIN,
        is_active=True,
    )
    await engine.dispose()
    async with SessionLocal() as session:
        session.add(user)
        await session.commit()
    try:
        headers = {
            "Authorization": f"Bearer {create_access_token(user_id=user.id, role='admin')}"
        }
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_app()),
            base_url="http://testserver",
        ) as client:
            # a live admin passes the gate
            res = await client.get("/api/v1/bin", headers=headers)
            assert res.status_code == 200
            # deactivate: the SAME token must stop working immediately
            async with SessionLocal() as session:
                row = await session.get(User, user.id)
                row.is_active = False
                await session.commit()
            res = await client.get("/api/v1/bin", headers=headers)
            assert res.status_code == 401
            assert res.json()["error"]["code"] == "unauthorized"
    finally:
        async with SessionLocal() as session:
            await session.execute(delete(User).where(User.id == user.id))
            await session.commit()
        await engine.dispose()


def test_bin_specs_match_module_read_permissions():
    """D6: bin entities map exactly onto the modules' read permissions."""
    assert {s.entity for s in _SPECS} == {
        "client",
        "project",
        "quotation",
        "bom",
        "coc",
        "wac",
        "billing",
    }
    assert {s.permission for s in _SPECS} == {
        "client.read",
        "project.read",
        "quotation.read",
        "bom.read",
        "certificate.read",
        "billing.read",
    }
    # roles that can open every list page see every bin tab
    for role in (Role.ADMIN, Role.FABRICATOR, Role.SALES_ESTIMATOR, Role.ENGINEER):
        assert all(has_permission(role, s.permission) for s in _SPECS), role
    # finance follows the module boundary: no bom.read -> no BOM bin tab
    finance_tabs = {s.entity for s in _SPECS if has_permission(Role.FINANCE, s.permission)}
    assert finance_tabs == {"client", "project", "quotation", "coc", "wac", "billing"}


# ------------------------------------------------ integrity: sums & numbering --


async def test_dashboard_and_ledger_exclude_deleted_records(db_session):
    _, project = await _client_project(db_session, subject="Integrity job")
    billing = await _dp_billing(db_session, project.id)

    from app.modules.dashboard import service as dashboard_service

    before = await dashboard_service.get_summary(
        db_session, days=7, tz_offset_min=480, include_actor_names=True
    )
    ledger_before = await billing_service.ar_ledger(db_session)

    await billing_service.soft_delete_billing(db_session, billing.id)
    db_session.expire_all()

    after = await dashboard_service.get_summary(
        db_session, days=7, tz_offset_min=480, include_actor_names=True
    )
    ledger_after = await billing_service.ar_ledger(db_session)

    # our draft drops out of the daily creation buckets (exactly one entry)
    assert sum(before.daily_by_module.billings) - sum(after.daily_by_module.billings) == 1
    # drafts never fed the ledger; deleting one must not move a single cent
    assert ledger_before == ledger_after
    assert await billing_service.count_billings(db_session, project_id=project.id) == 0


async def test_restored_quotation_keeps_its_number(db_session):
    _, project = await _client_project(db_session, subject="Numbering job")
    first = await _quotation(db_session, project.id)
    await quotations_service.soft_delete_quotation(db_session, first.id)

    second = await _quotation(db_session, project.id)  # sequence advances meanwhile
    assert first.quotation_no != second.quotation_no

    await quotations_service.restore_quotation(db_session, first.id)
    restored = await quotations_service.get_quotation(db_session, first.id)
    assert restored.quotation_no == first.quotation_no  # D5: numbers never reused
    assert (
        await quotations_service.get_quotation(db_session, second.id)
    ).id == second.id


async def test_partial_unique_index_frees_code_while_deleted(db_session):
    client = await clients_service.create_client(db_session, ClientCreate(name="Index Co"))
    code = client.client_code
    await clients_service.soft_delete_client(db_session, client.id)

    # a live row may reuse the code of a binned client (partial index)
    twin = Client(id=uuid.uuid4(), client_code=code, name="Twin Corp")
    db_session.add(twin)
    await db_session.flush()

    # free the code again, then restore the original
    await db_session.execute(delete(Client).where(Client.id == twin.id))
    restored = await clients_service.restore_client(db_session, client.id)
    assert restored.client_code == code


# ----------------------------------------------------- shared guard units -----


async def test_fetch_for_restore_rejects_live_and_missing(db_session):
    _, project = await _client_project(db_session, subject="Guard job")

    with pytest.raises(ConflictError):  # live row is not in the bin
        await fetch_for_restore(db_session, Project, project.id, label="Project")
    with pytest.raises(NotFoundError):  # unknown id
        await fetch_for_restore(db_session, Project, uuid.uuid4(), label="Project")


async def test_ensure_parent_live_requires_live_parent(db_session):
    client, project = await _client_project(db_session, subject="Parent guard")
    client_id, project_id = client.id, project.id

    await projects_service.soft_delete_project(db_session, project_id)
    await clients_service.soft_delete_client(db_session, client_id)
    db_session.expire_all()

    with pytest.raises(ConflictError):
        await ensure_parent_live(db_session, Client, client_id, label="Client")
    # no parent id -> nothing to check
    await ensure_parent_live(db_session, Client, None, label="Client")
