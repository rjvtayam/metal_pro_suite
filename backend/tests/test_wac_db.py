"""WAC integration tests (spec §3.7, sample format 2).

Covers: WAC-{year}-{NNNN} numbering, project defaults, the draft→issued→signed
lifecycle, customer snapshot at issue, warranty-period defaulting (the field the
sample was missing), draft-only editing, immutability, void-only and 404.
"""

import re
import uuid
from datetime import date

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.warranty_acceptance import service as wac_service
from app.modules.warranty_acceptance.models import WacStatus
from app.modules.warranty_acceptance.schemas import WacCreate, WacIssue, WacSign, WacUpdate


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
    client = await clients_service.create_client(session, ClientCreate(name="WAC Corp"))
    project = await projects_service.create_project(
        session,
        ProjectCreate(
            client_id=client.id,
            subject="Generator shelter",
            location="Mandaue Plant",
            network_no="NW-77",
            po_number="PO-5550",
        ),
    )
    return project


# ------------------------------------------------------------------ warranty ---


def test_add_years_clamps_leap_day():
    assert wac_service._add_years(date(2026, 6, 30), 1) == date(2027, 6, 30)
    # 29 Feb clamps to 28 Feb on a non-leap target year
    assert wac_service._add_years(date(2024, 2, 29), 1) == date(2025, 2, 28)


# ---------------------------------------------------------------- numbering ---


async def test_wac_numbering_and_project_defaults(db_session):
    project = await _project(db_session)
    year = project.project_code.split("-")[1]

    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    # the counter is persistent across runs — assert the format, not a value
    assert re.fullmatch(rf"WAC-{year}-\d{{4}}", wac.wac_no)
    assert wac.status == WacStatus.DRAFT
    # details inherited from the project when not supplied
    assert wac.po_number == "PO-5550"
    assert wac.network_no == "NW-77"
    assert wac.location == "Mandaue Plant"


async def test_wac_numbering_is_sequential_per_year(db_session):
    project = await _project(db_session)
    year = project.project_code.split("-")[1]

    first = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    second = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    n1 = int(first.wac_no.rsplit("-", 1)[-1])
    assert first.wac_no == f"WAC-{year}-{n1:04d}"
    # gapless +1 even when the shared counter already advanced past 0001
    assert second.wac_no == f"WAC-{year}-{n1 + 1:04d}"


# ----------------------------------------------------------------- lifecycle ---


async def test_wac_draft_is_editable(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))

    updated = await wac_service.update_wac(
        db_session,
        wac.id,
        WacUpdate(scope_of_supply="100 kVA generator + ATS", location="Mandaue Plant"),
    )
    assert updated.scope_of_supply == "100 kVA generator + ATS"


async def test_issue_snapshots_customer_and_defaults_warranty(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))

    issued = await wac_service.issue_wac(
        db_session,
        wac.id,
        WacIssue(completion_date=date(2026, 6, 30)),
    )
    assert issued.status == WacStatus.ISSUED
    assert issued.customer_snapshot == "WAC Corp"
    # warranty_start defaults to the completion date; end = start + 1 year
    assert issued.completion_date == date(2026, 6, 30)
    assert issued.warranty_start_date == date(2026, 6, 30)
    assert issued.warranty_end_date == date(2027, 6, 30)
    assert issued.issued_at is not None


async def test_issue_honours_explicit_warranty_dates(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))

    issued = await wac_service.issue_wac(
        db_session,
        wac.id,
        WacIssue(
            completion_date=date(2026, 6, 30),
            warranty_start_date=date(2026, 7, 15),
            warranty_end_date=date(2028, 7, 15),
        ),
    )
    assert issued.warranty_start_date == date(2026, 7, 15)
    assert issued.warranty_end_date == date(2028, 7, 15)


async def test_issued_wac_is_immutable(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    await wac_service.issue_wac(db_session, wac.id, WacIssue(completion_date=date(2026, 6, 30)))

    with pytest.raises(ImmutableDocumentError):
        await wac_service.update_wac(db_session, wac.id, WacUpdate(location="late edit"))
    with pytest.raises(ConflictError):
        await wac_service.issue_wac(db_session, wac.id, WacIssue())


async def test_sign_flow(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))

    # cannot sign a draft
    with pytest.raises(ConflictError):
        await wac_service.sign_wac(db_session, wac.id, WacSign(accepted_by_name="Client Rep"))

    await wac_service.issue_wac(db_session, wac.id, WacIssue(completion_date=date(2026, 6, 30)))
    signed = await wac_service.sign_wac(
        db_session,
        wac.id,
        WacSign(
            accepted_by_name="Client Rep",
            accepted_by_position="Facilities Manager",
            accepted_by_org="WAC Corp",
        ),
    )
    assert signed.status == WacStatus.SIGNED
    assert signed.accepted_by_name == "Client Rep"
    assert signed.accepted_by_position == "Facilities Manager"
    assert signed.accepted_by_org == "WAC Corp"
    assert signed.accepted_at is not None


async def test_void_is_the_only_post_issue_mutation(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    await wac_service.issue_wac(db_session, wac.id, WacIssue(completion_date=date(2026, 6, 30)))

    voided = await wac_service.void_wac(db_session, wac.id, "wrong project")
    assert voided.status == WacStatus.VOID
    assert voided.void_reason == "wrong project"
    assert voided.voided_at is not None

    with pytest.raises(ConflictError):
        await wac_service.void_wac(db_session, wac.id, "again")
    with pytest.raises(ImmutableDocumentError):
        await wac_service.update_wac(db_session, wac.id, WacUpdate(location="nope"))


# ------------------------------------------------------------------- list/404 ---


async def test_list_filters_by_project_and_status(db_session):
    project = await _project(db_session)
    wac = await wac_service.create_wac(db_session, WacCreate(project_id=project.id))
    await wac_service.issue_wac(db_session, wac.id, WacIssue(completion_date=date(2026, 6, 30)))

    by_project = await wac_service.list_wacs(db_session, project_id=project.id)
    assert [w.id for w in by_project] == [wac.id]

    drafts = await wac_service.list_wacs(db_session, status_filter=WacStatus.DRAFT)
    assert wac.id not in [w.id for w in drafts]
    issued = await wac_service.list_wacs(db_session, status_filter=WacStatus.ISSUED)
    assert wac.id in [w.id for w in issued]


async def test_get_missing_wac_404(db_session):
    with pytest.raises(NotFoundError):
        await wac_service.get_wac(db_session, uuid.uuid4())
