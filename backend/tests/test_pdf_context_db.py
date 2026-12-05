"""PDF context integration tests — build_pdf_context for all three samples.

Each builder must produce the exact keys templates/{coc,wac,billing}.html`
expect, with live values in draft state and frozen snapshots once issued
(point E). Rendering itself is covered by test_pdf_templates.py.
"""

from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.modules.billing import service as billing_service
from app.modules.billing.models import BillingType
from app.modules.billing.schemas import BillingCreate, BillingItemIn
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.coc import service as coc_service
from app.modules.coc.schemas import CocCreate, CocIssue, CocScopeRowIn, CocSign
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotations_service
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.modules.warranty_acceptance import service as wac_service
from app.modules.warranty_acceptance.schemas import WacCreate, WacIssue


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


async def _project(session: AsyncSession, **overrides):
    client = await clients_service.create_client(
        session,
        ClientCreate(
            name="PDF Corp",
            address_line1="8 Foundry Rd",
            city="Cebu",
            region="CEBU",
            postal_code="6000",
        ),
    )
    return await projects_service.create_project(
        session,
        ProjectCreate(client_id=client.id, subject="Canopy works", **overrides),
    )


# ---------------------------------------------------------------------- COC ---


async def test_coc_context_draft_uses_live_client(db_session):
    project = await _project(db_session, po_number="PO-7001")
    coc = await coc_service.create_coc(
        db_session,
        CocCreate(
            project_id=project.id,
            scope_rows=[CocScopeRowIn(description="Fabricate canopy")],
        ),
    )
    ctx = await coc_service.build_pdf_context(db_session, coc.id)

    assert ctx["coc_no"] == coc.coc_no
    assert ctx["subject"] == "Canopy works"  # inherited from project
    assert ctx["po_number"] == "PO-7001"
    assert ctx["client_name"] == "PDF Corp"  # live fallback (not snapshot)
    assert ctx["client_address"] == "8 Foundry Rd, Cebu, CEBU, 6000"
    assert len(ctx["scope_rows"]) == 1
    assert ctx["scope_rows"][0]["description"] == "Fabricate canopy"
    assert ctx["scope_rows"][0]["before_photo"] is None  # dashed placeholder
    # template-required keys all present
    for key in ("issue_date", "completion_date", "certification_text",
                "facility_photos", "installation_photos", "prepared_by_name",
                "prepared_by_position", "verified_by_name",
                "verified_by_position"):
        assert key in ctx


async def test_coc_context_issue_snapshots_and_sign(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(
        db_session,
        CocCreate(
            project_id=project.id,
            scope_rows=[CocScopeRowIn(description="Install walkway")],
        ),
    )
    issued = await coc_service.issue_coc(
        db_session,
        coc.id,
        CocIssue(issue_date=date(2026, 6, 15), completion_date=date(2026, 6, 10)),
    )
    await coc_service.sign_coc(
        db_session,
        issued.id,
        CocSign(verified_by_name="Jane Reyes", verified_by_position="QA Lead"),
    )
    ctx = await coc_service.build_pdf_context(db_session, issued.id)

    assert ctx["issue_date"] == "June 15, 2026"
    assert ctx["completion_date"] == "June 10, 2026"
    assert ctx["client_name"] == "PDF Corp"  # snapshot == live here
    assert ctx["verified_by_name"] == "Jane Reyes"
    assert ctx["verified_by_position"] == "QA Lead"


# ---------------------------------------------------------------------- WAC ---


async def test_wac_context_warranty_period_and_fallbacks(db_session):
    project = await _project(db_session, location="Mandaue Plant")
    wac = await wac_service.create_wac(
        db_session, WacCreate(project_id=project.id, po_number="PO-5550")
    )
    # draft: no dates yet -> em-dash placeholder
    ctx = await wac_service.build_pdf_context(db_session, wac.id)
    assert ctx["wac_no"] == wac.wac_no
    assert ctx["customer_name"] == "PDF Corp"  # live fallback
    assert ctx["project_subject"] == "Canopy works"
    assert ctx["warranty_period"] == "—"

    issued = await wac_service.issue_wac(
        db_session,
        wac.id,
        WacIssue(completion_date=date(2026, 6, 28)),
    )
    ctx = await wac_service.build_pdf_context(db_session, issued.id)
    # warranty defaults: completion → completion + 1 year (spec addition)
    assert ctx["completion_date"] == "June 28, 2026"
    assert ctx["warranty_period"] == "June 28, 2026 – June 28, 2027"
    assert ctx["location"] == "Mandaue Plant"
    assert ctx["po_number"] == "PO-5550"


# ------------------------------------------------------------------ billing ---


async def _awarded_project(session: AsyncSession):
    """Client + project + accepted baseline (1 line: 10 × 1,000.00)."""
    project = await _project(session)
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


async def test_billing_context_matrix_and_summary(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.PROGRESS,
            billing_date=date(2026, 6, 30),
            percentage_accomplished=Decimal("40"),
            items=[
                BillingItemIn(
                    line_no=1,
                    period_qty=Decimal("4"),
                    period_acc_percent=Decimal("40"),
                    period_amount=Decimal("4000.00"),
                )
            ],
        ),
    )
    ctx = await billing_service.build_pdf_context(db_session, billing.id)

    assert ctx["billing_no"] == billing.billing_no
    assert ctx["title"] == "PROGRESS BILLING"
    assert ctx["client_name"] == "PDF Corp"
    assert ctx["project_subject"] == "Canopy works"
    assert len(ctx["rows"]) == 1
    row = ctx["rows"][0]
    # CONTRACT columns from the baseline
    assert row["c_qty"] == "10"
    assert row["c_unit"] == "pcs"
    assert row["c_price"] == "1,000.00"
    assert row["c_amount"] == "10,000.00"
    # THIS PERIOD columns from the input
    assert row["p_qty"] == "4"
    assert row["p_acc"] == "40"
    assert row["p_amount"] == "4,000.00"
    # PREVIOUS empty on the first billing
    assert row["v_amount"] == "0.00"
    # TODATE = previous + period
    assert row["t_amount"] == "4,000.00"
    # summary: no prior billings -> only 1.0 + 2.0 + 5.0 rows
    summary = ctx["summary"]
    assert summary["accomplishment"] == "4,000.00"
    assert summary["recoupment"] == "0.00"
    assert summary["prior"] == []
    assert summary["due"] == "4,000.00"
    assert ctx["pad_rows"] == 7  # 8 printable rows - 1 used


async def test_billing_context_prior_rows_after_issue(db_session):
    project = await _awarded_project(db_session)

    def _progress(pct, amount, billing_date):
        return BillingCreate(
            project_id=project.id,
            billing_type=BillingType.PROGRESS,
            billing_date=billing_date,
            percentage_accomplished=Decimal(pct),
            items=[
                BillingItemIn(
                    line_no=1,
                    period_qty=Decimal("4"),
                    period_acc_percent=Decimal(pct),
                    period_amount=Decimal(amount),
                )
            ],
        )

    first = await billing_service.create_billing(
        db_session, _progress("40", "4000.00", date(2026, 6, 30))
    )
    await billing_service.issue_billing(db_session, first.id)

    second = await billing_service.create_billing(
        db_session, _progress("70", "3000.00", date(2026, 7, 31))
    )
    issued = await billing_service.issue_billing(db_session, second.id)
    ctx = await billing_service.build_pdf_context(db_session, issued.id)

    # frozen totals after issue (point E)
    assert ctx["summary"]["accomplishment"] == "7,000.00"
    assert ctx["summary"]["due"] == "3,000.00"  # 7,000 - 4,000 previous
    # prior billings rendered as numbered summary rows
    assert len(ctx["summary"]["prior"]) == 1
    assert ctx["summary"]["prior"][0]["no"] == "3.0"
    assert ctx["summary"]["prior"][0]["amount"] == "4,000.00"
    # PREVIOUS columns line-matched from the first billing
    row = ctx["rows"][0]
    assert row["v_amount"] == "4,000.00"
    assert row["t_amount"] == "7,000.00"


async def test_billing_context_signoff_names(db_session):
    project = await _awarded_project(db_session)
    billing = await billing_service.create_billing(
        db_session,
        BillingCreate(
            project_id=project.id,
            billing_type=BillingType.PROGRESS,
            billing_date=date(2026, 6, 30),
            percentage_accomplished=Decimal("10"),
            items=[
                BillingItemIn(
                    line_no=1,
                    period_qty=Decimal("1"),
                    period_acc_percent=Decimal("10"),
                    period_amount=Decimal("1000.00"),
                )
            ],
        ),
    )
    ctx = await billing_service.build_pdf_context(db_session, billing.id)
    # no actors passed in tests -> empty strings, but keys exist for templates
    assert ctx["prepared_by"]["name"] == ""
    assert ctx["prepared_by"]["company"].startswith("METAL-PRO")
    assert ctx["evaluated_by"]["name"] == ""
    assert ctx["approved_by"]["name"] == ""
