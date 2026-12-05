"""COC integration tests (spec §3.7, sample format 1).

Covers: COC-{year}-{NNNN} numbering, project defaults, the draft→issued→signed
lifecycle, client snapshot at issue, draft-only editing, immutability, void-only
(never delete) and 404.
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
from app.modules.coc import service as coc_service
from app.modules.coc.models import CertificateStatus
from app.modules.coc.schemas import CocCreate, CocIssue, CocScopeRowIn, CocSign, CocUpdate
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate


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
    client = await clients_service.create_client(
        session,
        ClientCreate(
            name="COC Corp",
            address_line1="12 Foundry Rd",
            city="Cebu",
            region="CEBU",
            postal_code="6000",
        ),
    )
    project = await projects_service.create_project(
        session,
        ProjectCreate(
            client_id=client.id,
            subject="Steel canopy fabrication",
            po_number="PO-9001",
        ),
    )
    return project


def _coc(project_id, *, rows=1) -> CocCreate:
    return CocCreate(
        project_id=project_id,
        scope_rows=[
            CocScopeRowIn(line_no=i, description=f"Completed scope {i}") for i in range(1, rows + 1)
        ],
    )


# ---------------------------------------------------------------- numbering ---


async def test_coc_numbering_and_project_defaults(db_session):
    project = await _project(db_session)
    year = project.project_code.split("-")[1]

    coc = await coc_service.create_coc(db_session, _coc(project.id))
    # the counter is persistent across runs — assert the format, not a value
    assert re.fullmatch(rf"COC-{year}-\d{{4}}", coc.coc_no)
    assert coc.status == CertificateStatus.DRAFT
    # subject + PO inherited from the project when not supplied
    assert coc.subject == "Steel canopy fabrication"
    assert coc.po_number == "PO-9001"
    # scope rows present, numbered
    assert [r.line_no for r in coc.scope_rows] == [1]


async def test_coc_numbering_is_sequential_per_year(db_session):
    project = await _project(db_session)
    year = project.project_code.split("-")[1]

    first = await coc_service.create_coc(db_session, _coc(project.id))
    second = await coc_service.create_coc(db_session, _coc(project.id))
    n1 = int(first.coc_no.rsplit("-", 1)[-1])
    assert first.coc_no == f"COC-{year}-{n1:04d}"
    # gapless +1 even when the shared counter already advanced past 0001
    assert second.coc_no == f"COC-{year}-{n1 + 1:04d}"


# ----------------------------------------------------------------- lifecycle ---


async def test_coc_draft_is_editable(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))

    updated = await coc_service.update_coc(
        db_session,
        coc.id,
        CocUpdate(
            subject="Revised subject",
            certification_text="We certify the works are complete.",
            scope_rows=[CocScopeRowIn(line_no=1, description="Reworded scope")],
        ),
    )
    assert updated.subject == "Revised subject"
    assert updated.certification_text == "We certify the works are complete."
    assert [r.description for r in updated.scope_rows] == ["Reworded scope"]


async def test_issue_without_scope_rows_is_blocked(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, CocCreate(project_id=project.id))
    with pytest.raises(ConflictError, match="no scope rows"):
        await coc_service.issue_coc(db_session, coc.id, CocIssue())


async def test_issue_snapshots_client_and_freezes(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))

    issued = await coc_service.issue_coc(
        db_session,
        coc.id,
        CocIssue(issue_date=date(2026, 6, 15), completion_date=date(2026, 6, 10)),
    )
    assert issued.status == CertificateStatus.ISSUED
    assert issued.client_name_snapshot == "COC Corp"
    assert issued.client_address_snapshot == "12 Foundry Rd, Cebu, CEBU, 6000"
    assert issued.issue_date == date(2026, 6, 15)
    assert issued.completion_date == date(2026, 6, 10)
    assert issued.issued_at is not None


async def test_issued_coc_is_immutable(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))
    await coc_service.issue_coc(db_session, coc.id, CocIssue())

    with pytest.raises(ImmutableDocumentError):
        await coc_service.update_coc(
            db_session,
            coc.id,
            CocUpdate(scope_rows=[CocScopeRowIn(line_no=1, description="late edit")]),
        )
    # issuing twice is refused too
    with pytest.raises(ConflictError):
        await coc_service.issue_coc(db_session, coc.id, CocIssue())


async def test_sign_flow(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))

    # cannot sign a draft
    with pytest.raises(ConflictError):
        await coc_service.sign_coc(db_session, coc.id, CocSign(verified_by_name="Eng A"))

    await coc_service.issue_coc(db_session, coc.id, CocIssue())
    signed = await coc_service.sign_coc(
        db_session,
        coc.id,
        CocSign(verified_by_name="Eng A", verified_by_position="Project Engineer"),
    )
    assert signed.status == CertificateStatus.SIGNED
    assert signed.verified_by_name == "Eng A"
    assert signed.verified_by_position == "Project Engineer"
    assert signed.verified_at is not None


async def test_void_is_the_only_post_issue_mutation(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))
    await coc_service.issue_coc(db_session, coc.id, CocIssue())

    voided = await coc_service.void_coc(db_session, coc.id, "wrong client")
    assert voided.status == CertificateStatus.VOID
    assert voided.void_reason == "wrong client"
    assert voided.voided_at is not None

    # a voided certificate is read-only and cannot be re-voided
    with pytest.raises(ConflictError):
        await coc_service.void_coc(db_session, coc.id, "again")
    with pytest.raises(ImmutableDocumentError):
        await coc_service.update_coc(
            db_session,
            coc.id,
            CocUpdate(scope_rows=[CocScopeRowIn(line_no=1, description="nope")]),
        )


# ------------------------------------------------------------------- list/404 ---


async def test_list_filters_by_project_and_status(db_session):
    project = await _project(db_session)
    coc = await coc_service.create_coc(db_session, _coc(project.id))
    await coc_service.issue_coc(db_session, coc.id, CocIssue())

    by_project = await coc_service.list_cocs(db_session, project_id=project.id)
    assert [c.id for c in by_project] == [coc.id]

    drafts = await coc_service.list_cocs(db_session, status_filter=CertificateStatus.DRAFT)
    assert coc.id not in [c.id for c in drafts]
    issued = await coc_service.list_cocs(db_session, status_filter=CertificateStatus.ISSUED)
    assert coc.id in [c.id for c in issued]


async def test_get_missing_coc_404(db_session):
    with pytest.raises(NotFoundError):
        await coc_service.get_coc(db_session, uuid.uuid4())
