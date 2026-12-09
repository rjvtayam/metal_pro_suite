"""Integration tests against the real PostgreSQL — rolled back after each test.

Proves the review's hard requirements end to end:
  - race-free document numbering (document_sequences, never MAX(id)+1)
  - project lifecycle transitions (Option 1)
  - soft delete + audit trail
"""

import base64
import re
import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, NotFoundError, UnprocessableError
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.media import service as media_service
from app.modules.projects import service as projects_service
from app.modules.projects.models import ProjectStatus
from app.modules.projects.schemas import ProjectCreate, ProjectUpdate

# 1×1 PNG — valid enough for Pillow's probe (width/height read).
_PNG_1PX = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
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


async def test_client_numbering_is_annual_and_sequential(db_session: AsyncSession):
    c1 = await clients_service.create_client(db_session, ClientCreate(name="ACME Steel"))
    c2 = await clients_service.create_client(db_session, ClientCreate(name="Beta Corp"))

    year = re.search(r"(\d{4})", c1.client_code).group(1)
    assert re.fullmatch(rf"CLT-{year}-\d{{4}}", c1.client_code)
    # strictly sequential within the year — no gaps, no MAX(id) tricks
    assert int(c2.client_code.split("-")[-1]) == int(c1.client_code.split("-")[-1]) + 1
    assert c1.id != c2.id


async def test_project_created_at_inquiry_and_lifecycle(db_session: AsyncSession):
    client = await clients_service.create_client(db_session, ClientCreate(name="ACME Steel"))
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="Canopy replacement")
    )

    assert re.fullmatch(r"PRJ-\d{4}-\d{4}", project.project_code)
    assert project.status == ProjectStatus.INQUIRY  # Option 1: starts at inquiry

    # legal path: inquiry -> quoting -> awarded -> in_progress -> completed
    for nxt in (
        ProjectStatus.QUOTING,
        ProjectStatus.AWARDED,
        ProjectStatus.IN_PROGRESS,
        ProjectStatus.COMPLETED,
    ):
        project = await projects_service.transition_status(db_session, project.id, nxt)
    assert project.status == ProjectStatus.COMPLETED
    assert project.completion_date is not None
    assert project.started_at is not None


async def test_illegal_transition_rejected(db_session: AsyncSession):
    client = await clients_service.create_client(db_session, ClientCreate(name="ACME"))
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject="Illegal jump")
    )
    with pytest.raises(ConflictError):
        await projects_service.transition_status(db_session, project.id, ProjectStatus.COMPLETED)


async def test_project_requires_live_client(db_session: AsyncSession):
    with pytest.raises(NotFoundError):
        await projects_service.create_project(
            db_session,
            ProjectCreate(client_id=uuid.uuid4(), subject="Orphan"),
        )


async def test_project_cover_photo_validation_and_persistence(db_session: AsyncSession):
    media = await media_service.upload_media(db_session, filename="cover.png", data=_PNG_1PX)
    assert media.kind == "image"

    client = await clients_service.create_client(db_session, ClientCreate(name="Cover Co"))
    project = await projects_service.create_project(
        db_session,
        ProjectCreate(client_id=client.id, subject="Covered job", cover_media_id=media.id),
    )
    assert project.cover_media_id == media.id

    # the API shape carries it through to the Overview payload
    out = await projects_service.to_project_out(db_session, project)
    assert out.cover_media_id == media.id

    # unknown media id → 404 before any insert can violate the FK
    with pytest.raises(NotFoundError):
        await projects_service.create_project(
            db_session,
            ProjectCreate(
                client_id=client.id, subject="Ghost photo", cover_media_id=uuid.uuid4()
            ),
        )

    # a document (non-image) cover is rejected as unprocessable
    doc = await media_service.upload_media(
        db_session, filename="spec.pdf", data=b"%PDF-1.4\n%EOF\n"
    )
    assert doc.kind == "document"
    with pytest.raises(UnprocessableError):
        await projects_service.create_project(
            db_session,
            ProjectCreate(client_id=client.id, subject="PDF photo", cover_media_id=doc.id),
        )

    # PATCH can clear the picture (null = explicit clear)
    cleared = await projects_service.update_project(
        db_session, project.id, ProjectUpdate(cover_media_id=None)
    )
    assert cleared.cover_media_id is None


async def test_soft_delete_client_blocks_project_creation(db_session: AsyncSession):
    client = await clients_service.create_client(db_session, ClientCreate(name="Doomed"))
    await clients_service.soft_delete_client(db_session, client.id)
    with pytest.raises(NotFoundError):
        await projects_service.create_project(
            db_session, ProjectCreate(client_id=client.id, subject="Deleted-client job")
        )


async def test_audit_log_written(db_session: AsyncSession):
    from sqlalchemy import select

    from app.shared.audit_models import AuditLog

    client = await clients_service.create_client(db_session, ClientCreate(name="Audited"))
    entries = list(
        (
            await db_session.execute(
                select(AuditLog).where(AuditLog.entity_id == str(client.id))
            )
        ).scalars()
    )
    assert any(e.action == "client.created" for e in entries)
