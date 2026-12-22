"""users service — account lifecycle (docs/UPGRADE_PLAN.md, Phase 1).

Auth itself is covered in test_ratelimit_unit.py / test_revisions.py. This file
pins the account-management paths: duplicate emails, self-deactivation, audit
diffs, refresh rotation and reset-token issuance.
"""

from uuid import uuid4

import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    UnauthorizedError,
)
from app.core.security import decode_access_token
from app.modules.users import service as users_service
from app.modules.users.models import User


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


async def _user(session: AsyncSession, email: str, role: str = "engineer") -> User:
    return await users_service.create_user(
        session,
        email=email,
        password="InitialPass!2026",
        full_name="Test Person",
        role=role,
    )


async def test_create_user_normalizes_email_and_hashes_the_password(db_session):
    user = await users_service.create_user(
        db_session,
        email="  Mixed.Case@MetalPro.PH ",
        password="InitialPass!2026",
        full_name="Mixed Case",
        role="fabricator",
    )

    assert user.email == "mixed.case@metalpro.ph"
    assert user.password_hash != "InitialPass!2026"
    assert user.is_active is True


async def test_duplicate_email_is_a_conflict(db_session):
    await _user(db_session, "dupe@metalpro.ph")

    with pytest.raises(ConflictError, match="already registered"):
        await _user(db_session, "DUPE@metalpro.ph")


async def test_update_user_records_from_to_diffs(db_session):
    user = await _user(db_session, "promote@metalpro.ph", role="fabricator")

    updated = await users_service.update_user(
        db_session, user.id, role="engineer", full_name="Renamed Person"
    )

    assert updated.role == "engineer"
    assert updated.full_name == "Renamed Person"

    from sqlalchemy import select

    from app.shared.audit_models import AuditLog

    row = (
        await db_session.execute(
            select(AuditLog)
            .where(
                AuditLog.entity == "user",
                AuditLog.entity_id == str(user.id),
                AuditLog.action == "user.updated",
            )
            .order_by(AuditLog.created_at.desc())
        )
    ).scalars().first()
    assert row is not None
    assert row.diff["role"] == {"from": "fabricator", "to": "engineer"}
    assert row.diff["full_name"] == {"from": "Test Person", "to": "Renamed Person"}


async def test_update_user_noop_writes_no_audit_row(db_session):
    user = await _user(db_session, "steady@metalpro.ph", role="fabricator")

    from sqlalchemy import func, select

    from app.shared.audit_models import AuditLog

    before = (
        await db_session.execute(
            select(func.count())
            .select_from(AuditLog)
            .where(
                AuditLog.entity == "user",
                AuditLog.entity_id == str(user.id),
                AuditLog.action == "user.updated",
            )
        )
    ).scalar_one()

    await users_service.update_user(db_session, user.id, role="fabricator", full_name="Test Person")

    after = (
        await db_session.execute(
            select(func.count())
            .select_from(AuditLog)
            .where(
                AuditLog.entity == "user",
                AuditLog.entity_id == str(user.id),
                AuditLog.action == "user.updated",
            )
        )
    ).scalar_one()
    assert after == before


async def test_update_user_guards(db_session):
    user = await _user(db_session, "guard@metalpro.ph")

    with pytest.raises(NotFoundError):
        await users_service.update_user(db_session, uuid4(), role="fabricator")

    with pytest.raises(ConflictError, match="cannot deactivate your own account"):
        await users_service.update_user(db_session, user.id, is_active=False, actor_id=user.id)

    # another admin may deactivate them
    deactivated = await users_service.update_user(
        db_session,
        user.id,
        is_active=False,
        actor_id=uuid4(),
    )
    assert deactivated.is_active is False


async def test_list_users_can_exclude_inactive(db_session):
    active = await _user(db_session, "active@metalpro.ph")
    inactive = await _user(db_session, "inactive@metalpro.ph")
    await users_service.update_user(
        db_session, inactive.id, is_active=False, actor_id=uuid4()
    )

    everyone = await users_service.list_users(db_session, include_inactive=True)
    live = await users_service.list_users(db_session, include_inactive=False)

    everyone_ids = {u.id for u in everyone}
    live_ids = {u.id for u in live}
    assert active.id in everyone_ids and active.id in live_ids
    assert inactive.id in everyone_ids and inactive.id not in live_ids


async def test_refresh_session_rotates_tokens_and_rejects_bad_input(db_session):
    user = await _user(db_session, "refresh@metalpro.ph")
    # Real login: only authenticate() binds the token to an auth_sessions row.
    _, refresh, resolved = await users_service.authenticate(
        db_session, email="refresh@metalpro.ph", password="InitialPass!2026"
    )
    assert resolved.id == user.id

    access, next_refresh, resolved2 = await users_service.refresh_session(
        db_session, refresh_token=refresh
    )
    assert resolved2.id == user.id
    assert decode_access_token(access) is not None
    assert next_refresh != refresh

    # Rotation: the old token's hash was rewritten, so a replay finds no row.
    with pytest.raises(UnauthorizedError, match="Invalid or expired refresh token"):
        await users_service.refresh_session(db_session, refresh_token=refresh)

    with pytest.raises(UnauthorizedError, match="Invalid or expired refresh token"):
        await users_service.refresh_session(db_session, refresh_token="garbage")

    await users_service.update_user(
        db_session, user.id, is_active=False, actor_id=uuid4()
    )
    with pytest.raises(UnauthorizedError, match="not found or inactive"):
        await users_service.refresh_session(
            db_session, refresh_token=next_refresh
        )


async def test_logout_revokes_the_session_and_is_idempotent(db_session):
    await _user(db_session, "logout@metalpro.ph")
    _, refresh, _ = await users_service.authenticate(
        db_session, email="logout@metalpro.ph", password="InitialPass!2026"
    )

    await users_service.revoke_session(db_session, refresh_token=refresh)

    # the revoked session can no longer mint tokens
    with pytest.raises(UnauthorizedError, match="Invalid or expired refresh token"):
        await users_service.refresh_session(db_session, refresh_token=refresh)

    # revoking again — and revoking an unknown token — are no-ops
    await users_service.revoke_session(db_session, refresh_token=refresh)
    await users_service.revoke_session(db_session, refresh_token="unknown-token")

    from sqlalchemy import select

    from app.core.security import hash_refresh_token
    from app.modules.users.models import AuthSession

    row = (
        await db_session.execute(
            select(AuthSession).where(
                AuthSession.refresh_token_hash == hash_refresh_token(refresh)
            )
        )
    ).scalar_one_or_none()
    assert row is not None
    assert row.revoked_at is not None


async def test_get_current_user_rejects_inactive_accounts(db_session):
    user = await _user(db_session, "current@metalpro.ph")
    assert (await users_service.get_current_user(db_session, user.id)).id == user.id

    await users_service.update_user(
        db_session, user.id, is_active=False, actor_id=uuid4()
    )
    with pytest.raises(PermissionDeniedError):
        await users_service.get_current_user(db_session, user.id)


async def test_admin_reset_link_guards(db_session):
    user = await _user(db_session, "resetlink@metalpro.ph")

    token = await users_service.create_admin_reset_token(db_session, user.id)
    assert token

    with pytest.raises(NotFoundError):
        await users_service.create_admin_reset_token(db_session, uuid4())

    await users_service.update_user(
        db_session, user.id, is_active=False, actor_id=uuid4()
    )
    with pytest.raises(ConflictError, match="inactive user"):
        await users_service.create_admin_reset_token(db_session, user.id)


async def test_reset_password_rejects_tokens_for_other_passwords(db_session):
    user = await _user(db_session, "fingerprint@metalpro.ph")
    token = await users_service.create_admin_reset_token(db_session, user.id)

    # Password changed after the link was issued -> fingerprint no longer matches.
    user.password_hash = users_service.hash_password("OtherPass!2026")
    await db_session.flush()

    with pytest.raises(UnauthorizedError, match="Invalid or expired password reset token"):
        await users_service.reset_password_with_token(
            db_session, token=token, new_password="ThirdPass!2026"
        )
