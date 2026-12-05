"""Quotation lifecycle integration tests (spec §3.4 + review points A/D).

Covers: numbering with -R suffixes, issue snapshots, baseline acceptance,
revision chains, variation contract bumping, status guards.
"""

import re
import uuid
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, NotFoundError
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.projects import service as projects_service
from app.modules.projects.models import ProjectStatus
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotations_service
from app.modules.quotations.models import QuotationStatus, QuotationType
from app.modules.quotations.schemas import (
    QuotationCreate,
    QuotationItemIn,
    QuotationUpdate,
)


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


async def _project(session: AsyncSession):
    client = await clients_service.create_client(session, ClientCreate(name="Quota Corp"))
    return await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject="Roof replacement")
    )


def _payload(project_id) -> QuotationCreate:
    return QuotationCreate(
        project_id=project_id,
        items=[
            QuotationItemIn(
                description="Fabricate truss", qty=Decimal("10"), unit_price=Decimal("1234.50")
            )
        ],
    )


async def test_create_allocates_r1_and_computes_totals(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))

    assert re.fullmatch(r"QT-\d{4}-\d{4}-R1", q.quotation_no)
    assert q.revision_number == 1
    assert q.status == QuotationStatus.DRAFT
    # 10 × 1234.50 = 12345.00 subtotal, 12% = 1481.40
    assert q.subtotal == Decimal("12345.00")
    assert q.vat_amount == Decimal("1481.40")
    assert q.total_amount == Decimal("13826.40")
    # first quotation pushes inquiry -> quoting (Option 1 lifecycle)
    project_after = await projects_service.get_project(db_session, project.id)
    assert project_after.status == ProjectStatus.QUOTING


async def test_issue_snapshots_client_and_freezes_money(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    issued = await quotations_service.issue_quotation(db_session, q.id)

    assert issued.status == QuotationStatus.SENT
    assert issued.issue_date is not None
    assert issued.client_name_snapshot == "Quota Corp"
    assert issued.client_tin_snapshot is None
    assert issued.total_amount == Decimal("13826.40")


async def test_issue_requires_draft_and_lines(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    await quotations_service.issue_quotation(db_session, q.id)
    with pytest.raises(ConflictError):
        await quotations_service.issue_quotation(db_session, q.id)  # already sent


async def test_accept_original_sets_baseline_and_contract(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    await quotations_service.issue_quotation(db_session, q.id)
    result = await quotations_service.accept_quotation(db_session, q.id)

    assert result.status == QuotationStatus.ACCEPTED
    assert result.project_contract_amount == Decimal("13826.40")
    assert result.project_status == ProjectStatus.AWARDED

    accepted = await quotations_service.get_quotation(db_session, q.id)
    assert accepted.is_approved_baseline is True


async def test_accept_requires_sent_status(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    with pytest.raises(ConflictError):
        await quotations_service.accept_quotation(db_session, q.id)  # still draft


async def test_revision_chain_keeps_base_number(db_session):
    project = await _project(db_session)
    r1 = await quotations_service.create_quotation(db_session, _payload(project.id))
    await quotations_service.issue_quotation(db_session, r1.id)

    r2 = await quotations_service.revise_quotation(db_session, r1.id)
    base = r1.quotation_no.rsplit("-R", 1)[0]
    assert r2.quotation_no == f"{base}-R2"
    assert r2.revision_number == 2
    assert r2.parent_quotation_id == r1.id
    assert r2.status == QuotationStatus.DRAFT
    assert len(r2.items) == len(r1.items)
    assert r2.total_amount == r1.total_amount

    r3 = await quotations_service.revise_quotation(db_session, r2.id)
    assert r3.quotation_no == f"{base}-R3"


async def test_accepting_revision_supersedes_old_baseline(db_session):
    project = await _project(db_session)
    r1 = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[QuotationItemIn(description="Base scope", qty=1, unit_price=Decimal("1000.00"))],
        ),
    )
    await quotations_service.issue_quotation(db_session, r1.id)
    await quotations_service.accept_quotation(db_session, r1.id)

    r2 = await quotations_service.revise_quotation(db_session, r1.id)
    # bump the price on R2 (draft edit)
    await quotations_service.update_quotation(
        db_session,
        r2.id,
        QuotationUpdate(
            items=[QuotationItemIn(description="Base scope", qty=1, unit_price=Decimal("1500.00"))]
        ),
    )
    await quotations_service.issue_quotation(db_session, r2.id)
    result = await quotations_service.accept_quotation(db_session, r2.id)

    assert result.project_contract_amount == Decimal("1680.00")  # 1500 + 12%

    old = await quotations_service.get_quotation(db_session, r1.id)
    new = await quotations_service.get_quotation(db_session, r2.id)
    assert old.is_approved_baseline is False
    assert old.status == QuotationStatus.SUPERSEDED
    assert new.is_approved_baseline is True


async def test_variation_requires_baseline_then_bumps_contract(db_session):
    project = await _project(db_session)
    # no baseline yet -> variation refused
    with pytest.raises(ConflictError):
        await quotations_service.create_quotation(
            db_session,
            QuotationCreate(
                project_id=project.id,
                type=QuotationType.VARIATION,
                items=[
                    QuotationItemIn(
                        description="Add handrail", qty=1, unit_price=Decimal("500")
                    )
                ],
            ),
        )

    # establish the baseline first
    original = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[QuotationItemIn(description="Main works", qty=1, unit_price=Decimal("1000.00"))],
        ),
    )
    await quotations_service.issue_quotation(db_session, original.id)
    await quotations_service.accept_quotation(db_session, original.id)

    variation = await quotations_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            type=QuotationType.VARIATION,
            items=[
                QuotationItemIn(
                    description="Add handrail", qty=1, unit_price=Decimal("500.00")
                )
            ],
        ),
    )
    await quotations_service.issue_quotation(db_session, variation.id)
    result = await quotations_service.accept_quotation(db_session, variation.id)

    # 1120 (original) + 560 (variation 500 + 12%) = 1680
    assert result.project_contract_amount == Decimal("1680.00")
    # variation never becomes the baseline
    accepted_variation = await quotations_service.get_quotation(db_session, variation.id)
    assert accepted_variation.is_approved_baseline is False
    original_after = await quotations_service.get_quotation(db_session, original.id)
    assert original_after.is_approved_baseline is True


async def test_update_only_allowed_on_draft(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    await quotations_service.issue_quotation(db_session, q.id)
    with pytest.raises(ConflictError):
        await quotations_service.update_quotation(
            db_session,
            q.id,
            QuotationUpdate(
                items=[
                    QuotationItemIn(
                        description="sneaky edit", qty=1, unit_price=Decimal("1.00")
                    )
                ]
            ),
        )


async def test_reject_sent_quotation(db_session):
    project = await _project(db_session)
    q = await quotations_service.create_quotation(db_session, _payload(project.id))
    await quotations_service.issue_quotation(db_session, q.id)
    rejected = await quotations_service.reject_quotation(db_session, q.id)
    assert rejected.status == QuotationStatus.REJECTED
    with pytest.raises(ConflictError):
        await quotations_service.accept_quotation(db_session, q.id)


async def test_get_missing_quotation_404(db_session):
    with pytest.raises(NotFoundError):
        await quotations_service.get_quotation(db_session, uuid.uuid4())
