"""BOM integration tests against PostgreSQL — rolled back after each test.

Covers spec §3.5: per (project, type) versioning, HALF_UP amounts,
single released BOM per pair (auto-supersede), draft-only edits.
"""

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, NotFoundError
from app.modules.bom import service as bom_service
from app.modules.bom.models import Bom, BomItem, BomStatus, BomType
from app.modules.bom.schemas import BomCreate, BomItemIn
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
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
    # Pool connections are bound to the previous test's event loop; drop them
    # so this test only checks out fresh connections on the current loop.
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")
    session = SessionLocal()
    transaction = await session.begin()
    try:
        yield session
    finally:
        await transaction.rollback()  # nothing persists between tests
        await session.close()
        await engine.dispose()


async def _project(session: AsyncSession, subject: str = "Canopy replacement"):
    client = await clients_service.create_client(session, ClientCreate(name="ACME Steel"))
    return await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject=subject)
    )


def _payload(project_id, bom_type=BomType.ESTIMATING, items=None) -> BomCreate:
    if items is None:
        items = [
            BomItemIn(
                description="Steel plate",
                qty=Decimal("3"),
                unit_price=Decimal("10.00"),
            )
        ]
    return BomCreate(project_id=project_id, bom_type=bom_type, items=items)


async def test_create_bom_version_one_and_decimal_amounts(db_session):
    project = await _project(db_session)
    bom = await bom_service.create_bom(
        db_session,
        BomCreate(
            project_id=project.id,
            notes="first pass",
            items=[
                BomItemIn(
                    description="Steel plate",
                    qty=Decimal("3"),
                    unit_price=Decimal("10.00"),
                    item_code="PLT-01",
                    phase="cutting",
                ),
                BomItemIn(
                    description="Weld rod",
                    qty=Decimal("2.5"),
                    unit_price=Decimal("3.33"),
                ),
            ],
        ),
    )

    assert bom.version == 1
    assert bom.status == BomStatus.DRAFT
    assert bom.created_by is None

    loaded = await bom_service.get_bom(db_session, bom.id)
    assert [i.line_no for i in loaded.items] == [1, 2]
    amounts = [i.amount for i in loaded.items]
    # 3 x 10.00 = 30.00; 2.5 x 3.33 = 8.325 -> HALF_UP -> 8.33
    assert amounts == [Decimal("30.00"), Decimal("8.33")]
    assert all(isinstance(a, Decimal) for a in amounts)
    assert loaded.items[0].item_code == "PLT-01"
    assert loaded.items[0].phase == "cutting"


async def test_version_increments_per_project_and_type(db_session):
    project = await _project(db_session)
    first = await bom_service.create_bom(db_session, _payload(project.id))
    second = await bom_service.create_bom(db_session, _payload(project.id))
    fabrication = await bom_service.create_bom(
        db_session, _payload(project.id, bom_type=BomType.FABRICATION)
    )

    assert first.version == 1
    assert second.version == 2  # same (project, type) keeps counting
    assert fabrication.version == 1  # other type restarts its own series


async def test_releasing_supersedes_previous_released(db_session):
    project = await _project(db_session)
    first = await bom_service.create_bom(db_session, _payload(project.id))
    await bom_service.transition_status(db_session, first.id, BomStatus.RELEASED)

    second = await bom_service.create_bom(db_session, _payload(project.id))
    await bom_service.transition_status(db_session, second.id, BomStatus.RELEASED)

    assert first.status == BomStatus.SUPERSEDED  # auto-superseded by the new release
    assert second.status == BomStatus.RELEASED

    released = list(
        (
            await db_session.execute(
                select(Bom).where(
                    Bom.project_id == project.id,
                    Bom.bom_type == BomType.ESTIMATING,
                    Bom.status == BomStatus.RELEASED,
                )
            )
        ).scalars()
    )
    assert len(released) == 1
    assert released[0].id == second.id


async def test_edit_rejected_unless_draft(db_session):
    project = await _project(db_session)
    draft = await bom_service.create_bom(db_session, _payload(project.id))
    released = await bom_service.create_bom(db_session, _payload(project.id))
    await bom_service.transition_status(db_session, released.id, BomStatus.RELEASED)

    with pytest.raises(ConflictError):
        await bom_service.update_bom_items(
            db_session, released.id, [BomItemIn(description="sneaky edit")]
        )

    edited = await bom_service.update_bom_items(
        db_session,
        draft.id,
        [
            BomItemIn(
                description="Revised line",
                qty=Decimal("4"),
                unit_price=Decimal("2.50"),
            )
        ],
    )
    assert len(edited.items) == 1
    assert edited.items[0].line_no == 1
    assert edited.items[0].amount == Decimal("10.00")  # 4 x 2.50 recomputed

    rows = list(
        (await db_session.execute(select(BomItem).where(BomItem.bom_id == draft.id))).scalars()
    )
    assert len(rows) == 1  # old rows replaced, not stacked
    assert rows[0].description == "Revised line"
    assert rows[0].amount == Decimal("10.00")


async def test_illegal_transition_rejected(db_session):
    project = await _project(db_session)
    bom = await bom_service.create_bom(db_session, _payload(project.id))
    await bom_service.transition_status(db_session, bom.id, BomStatus.RELEASED)

    with pytest.raises(ConflictError):  # released -> draft is backwards
        await bom_service.transition_status(db_session, bom.id, BomStatus.DRAFT)

    await bom_service.transition_status(db_session, bom.id, BomStatus.SUPERSEDED)
    with pytest.raises(ConflictError):  # superseded is terminal
        await bom_service.transition_status(db_session, bom.id, BomStatus.RELEASED)


async def test_create_bom_requires_live_project(db_session):
    with pytest.raises(NotFoundError):
        await bom_service.create_bom(
            db_session,
            BomCreate(
                project_id=uuid.uuid4(),
                items=[BomItemIn(description="Orphan scope")],
            ),
        )


async def test_list_boms_filters_and_loads_items(db_session):
    project = await _project(db_session)
    other = await _project(db_session, subject="Second job")
    first = await bom_service.create_bom(db_session, _payload(project.id))
    second = await bom_service.create_bom(
        db_session, _payload(project.id, bom_type=BomType.FABRICATION)
    )
    third = await bom_service.create_bom(db_session, _payload(other.id))

    scoped = await bom_service.list_boms(db_session, project_id=project.id)
    assert len(scoped) == 2
    assert all(b.project_id == project.id for b in scoped)
    assert all(len(b.items) == 1 for b in scoped)  # selectinload, no lazy load

    # status filter — scoped to this project: nothing here was released
    released = await bom_service.list_boms(
        db_session, project_id=project.id, status="released"
    )
    assert released == []

    # limit never drops rows (the shared table may hold live data from other
    # sessions — assert on the rows this test created, not a global count)
    capped = await bom_service.list_boms(db_session, limit=1000)
    by_id = {b.id: b for b in capped}
    for created in (first, second, third):
        assert created.id in by_id
        assert len(by_id[created.id].items) == 1  # items loaded for every row
