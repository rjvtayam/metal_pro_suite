"""Integration tests for self-service profile/password updates and notifications."""

import uuid
from datetime import date, timedelta
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, PermissionDeniedError
from app.core.security import hash_password, verify_password
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.notifications import service as notif_service
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import service as quotation_service
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.modules.users import service as users_service
from app.modules.users.models import User, UserRole
from app.modules.warranty_acceptance import service as wac_service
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


async def test_profile_update_and_change_password(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].lower()
    user = User(
        email=f"staff-{tag}@metalpro.test",
        password_hash=hash_password("InitialPass123!"),
        full_name="Original Staff",
        role=UserRole.ENGINEER,
        is_active=True,
    )
    db_session.add(user)
    await db_session.flush()

    updated = await users_service.update_profile(
        db_session, user.id, full_name="  Updated Engineer  "
    )
    assert updated.full_name == "Updated Engineer"

    with pytest.raises(PermissionDeniedError):
        await users_service.change_password(
            db_session,
            user.id,
            current_password="WrongPassword123!",
            new_password="NewPassword456!",
        )

    with pytest.raises(ConflictError):
        await users_service.change_password(
            db_session,
            user.id,
            current_password="InitialPass123!",
            new_password="InitialPass123!",
        )

    await users_service.change_password(
        db_session,
        user.id,
        current_password="InitialPass123!",
        new_password="NewPassword456!",
    )
    assert verify_password("NewPassword456!", user.password_hash)


async def test_notifications_rbac_reads_and_expiring_wac(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].upper()
    admin_actor = User(
        email=f"adm-{tag}@metalpro.test",
        password_hash="x",
        full_name="Admin Actor",
        role=UserRole.ADMIN,
        is_active=True,
    )
    viewer = User(
        email=f"vwr-{tag}@metalpro.test",
        password_hash="x",
        full_name="Fabricator Staff",
        role=UserRole.FABRICATOR,
        is_active=True,
    )
    db_session.add_all([admin_actor, viewer])
    await db_session.flush()

    await users_service.create_user(
        db_session,
        email=f"newuser-{tag}@metalpro.test",
        password="StrongPassword9!",
        full_name="New Staff",
        role=UserRole.ENGINEER,
        actor_id=admin_actor.id,
    )

    client = await clients_service.create_client(
        db_session, ClientCreate(name=f"Notif Client {tag}"), actor_id=admin_actor.id
    )
    project = await projects_service.create_project(
        db_session, ProjectCreate(client_id=client.id, subject=f"Notif Project {tag}"),
        actor_id=admin_actor.id,
    )
    quote = await quotation_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    line_no=1,
                    description="Steel cladding",
                    qty=Decimal("1"),
                    unit="lot",
                    unit_price=Decimal("500.00"),
                )
            ],
        ),
        actor_id=admin_actor.id,
    )
    await quotation_service.issue_quotation(db_session, quote.id, actor_id=admin_actor.id)

    wac = await wac_service.create_wac(
        db_session, WacCreate(project_id=project.id), actor_id=admin_actor.id
    )
    today = date.today()
    await wac_service.update_wac(
        db_session,
        wac.id,
        WacUpdate(
            completion_date=today - timedelta(days=300),
            warranty_start_date=today - timedelta(days=300),
            warranty_end_date=today + timedelta(days=10),
        ),
        actor_id=admin_actor.id,
    )
    await wac_service.issue_wac(db_session, wac.id, WacIssue(), actor_id=admin_actor.id)
    await wac_service.sign_wac(
        db_session, wac.id, WacSign(accepted_by_name="Client Rep"), actor_id=admin_actor.id
    )

    # Admin sees admin-only notifications; viewer does not.
    admin_list = await notif_service.list_notifications(
        db_session, user_id=admin_actor.id, role=UserRole.ADMIN, limit=50
    )
    viewer_list = await notif_service.list_notifications(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, limit=50
    )
    assert any(it.category == "admin" for it in admin_list.items)
    assert all(it.category != "admin" for it in viewer_list.items)

    # Viewer sees unread team events + expiring WAC warning and can mark individual / all read.
    expiring_item = next(
        (it for it in viewer_list.items if it.key.startswith(f"wac-expiring:{wac.id}:")),
        None,
    )
    assert expiring_item is not None
    assert expiring_item.target_path == f"/projects/{project.id}/warranty"
    assert not expiring_item.is_read

    quote_item = next(
        (it for it in viewer_list.items if it.target_path == f"/projects/{project.id}/quotation"),
        None,
    )
    assert quote_item is not None

    before_unread = viewer_list.unread_count
    assert before_unread >= 2

    after_single = await notif_service.mark_read(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, notification_key=expiring_item.key
    )
    assert after_single == before_unread - 1

    after_all = await notif_service.mark_all_read(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR
    )
    assert after_all == 0


async def test_notifications_check_all_batch_read_and_per_user_delete(db_session: AsyncSession):
    from sqlalchemy import func, select

    from app.shared.audit_models import AuditLog

    tag = uuid.uuid4().hex[:6].upper()
    admin_actor = User(
        email=f"adm-del-{tag}@metalpro.test",
        password_hash="x",
        full_name="Admin Actor",
        role=UserRole.ADMIN,
        is_active=True,
    )
    viewer = User(
        email=f"vwr-del-{tag}@metalpro.test",
        password_hash="x",
        full_name="Fabricator Staff",
        role=UserRole.FABRICATOR,
        is_active=True,
    )
    db_session.add_all([admin_actor, viewer])
    await db_session.flush()

    client = await clients_service.create_client(
        db_session, ClientCreate(name=f"Del Client {tag}"), actor_id=admin_actor.id
    )
    project = await projects_service.create_project(
        db_session,
        ProjectCreate(client_id=client.id, subject=f"Del Project {tag}"),
        actor_id=admin_actor.id,
    )
    wac = await wac_service.create_wac(
        db_session, WacCreate(project_id=project.id), actor_id=admin_actor.id
    )
    today = date.today()
    await wac_service.update_wac(
        db_session,
        wac.id,
        WacUpdate(
            completion_date=today - timedelta(days=300),
            warranty_start_date=today - timedelta(days=300),
            warranty_end_date=today + timedelta(days=10),
        ),
        actor_id=admin_actor.id,
    )
    await wac_service.issue_wac(db_session, wac.id, WacIssue(), actor_id=admin_actor.id)
    await wac_service.sign_wac(
        db_session, wac.id, WacSign(accepted_by_name="Client Rep"), actor_id=admin_actor.id
    )

    audit_total_before = (
        await db_session.execute(select(func.count(AuditLog.id)))
    ).scalar_one()

    viewer_initial = await notif_service.list_notifications(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, limit=50
    )
    target_keys = [it.key for it in viewer_initial.items[:2]]
    assert len(target_keys) == 2

    # 1. Batch mark-read only affects selected keys.
    ack_read = await notif_service.mark_many_read(
        db_session,
        user_id=viewer.id,
        role=UserRole.FABRICATOR,
        notification_keys=[target_keys[0]],
    )
    assert ack_read.unread_count == viewer_initial.unread_count - 1

    # 2. Clear read-only deletes only target_keys[0] for viewer.
    ack_read_clear = await notif_service.dismiss_all(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, read_only=True
    )
    assert ack_read_clear.total_count == viewer_initial.total_count - 1

    # 3. Deleting the second key clears it from the viewer feed only;
    #    AuditLog rows and the admin feed stay untouched.
    ack_single_del = await notif_service.dismiss_notifications(
        db_session,
        user_id=viewer.id,
        role=UserRole.FABRICATOR,
        notification_keys=[target_keys[1]],
    )
    assert ack_single_del.total_count == viewer_initial.total_count - 2

    admin_feed = await notif_service.list_notifications(
        db_session, user_id=admin_actor.id, role=UserRole.ADMIN, limit=50
    )
    assert {it.key for it in admin_feed.items} >= set(target_keys)

    audit_total_after = (
        await db_session.execute(select(func.count(AuditLog.id)))
    ).scalar_one()
    assert audit_total_after == audit_total_before

    # 4. Clear all empties viewer feed cleanly, while future audit events still appear.
    ack_clear = await notif_service.dismiss_all(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, read_only=False
    )
    assert ack_clear.total_count == 0
    assert ack_clear.unread_count == 0
    assert ack_clear.urgent_count == 0

    from datetime import UTC, datetime

    future_log = AuditLog(
        actor_id=admin_actor.id,
        action="project.created",
        entity="project",
        entity_id=str(project.id),
        diff={"project_code": f"PRJ-FUTURE-{tag}"},
        created_at=datetime.now(tz=UTC) + timedelta(seconds=5),
    )
    db_session.add(future_log)
    await db_session.flush()

    viewer_after_future = await notif_service.list_notifications(
        db_session, user_id=viewer.id, role=UserRole.FABRICATOR, limit=50
    )
    assert any(it.key == f"audit:{future_log.id}" for it in viewer_after_future.items)
