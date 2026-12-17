"""Integration tests for profile avatars and Account End-of-Service lifecycle."""

import io
import uuid
from datetime import UTC, datetime

import httpx
import pytest
from PIL import Image
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, PermissionDeniedError, UnsupportedMediaError
from app.core.security import create_access_token, hash_password
from app.main import create_app
from app.modules.media import service as media_service
from app.modules.users import service as users_service
from app.modules.users.models import User, UserRole


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


def _make_png_bytes() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (12, 12), (179, 20, 27)).save(buf, format="PNG")
    return buf.getvalue()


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


async def test_avatar_upload_create_preserve_and_clear(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].lower()
    png = _make_png_bytes()

    # Viewer role uploads own avatar without needing media.upload RBAC permission
    viewer = await users_service.create_user(
        db_session,
        email=f"viewer-{tag}@metalpro.test",
        password="Password123!",
        full_name="Viewer Staff",
        role=UserRole.FABRICATOR,
    )
    updated_viewer = await users_service.upload_my_avatar(
        db_session, viewer.id, filename="avatar.png", data=png
    )
    assert updated_viewer.avatar_media_id is not None
    cur_dto = await users_service.to_current_user(db_session, updated_viewer)
    assert cur_dto.avatar_url and cur_dto.avatar_url.startswith("/media/")

    with pytest.raises(UnsupportedMediaError):
        await users_service.upload_my_avatar(
            db_session, viewer.id, filename="doc.pdf", data=b"%PDF-1.4\n%..."
        )

    cleared = await users_service.clear_my_avatar(db_session, viewer.id)
    assert cleared.avatar_media_id is None

    # Admin uploads avatar media then creates user with avatar_media_id
    admin_media = await media_service.upload_media(
        db_session, filename="staff-face.png", data=png, actor_id=viewer.id
    )
    created = await users_service.create_user(
        db_session,
        email=f"eng-{tag}@metalpro.test",
        password="Password123!",
        full_name="Engineer Photo",
        role=UserRole.ENGINEER,
        avatar_media_id=admin_media.id,
        actor_id=viewer.id,
    )
    assert created.avatar_media_id == admin_media.id

    # Changing role without passing avatar_media_id preserves existing avatar
    role_updated = await users_service.update_user(
        db_session,
        created.id,
        role=UserRole.PROJECT_MANAGER,
        avatar_provided=False,
        actor_id=viewer.id,
    )
    assert role_updated.avatar_media_id == admin_media.id

    # Explicit null clears avatar
    cleared_admin = await users_service.update_user(
        db_session,
        created.id,
        avatar_media_id=None,
        avatar_provided=True,
        actor_id=viewer.id,
    )
    assert cleared_admin.avatar_media_id is None


async def test_end_service_non_deletion_and_reinstate(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].lower()
    admin_a = User(
        email=f"adm-a-{tag}@metalpro.test",
        password_hash=hash_password("AdminPass123!"),
        full_name="Admin One",
        role=UserRole.ADMIN,
        is_active=True,
    )
    staff = User(
        email=f"staff-{tag}@metalpro.test",
        password_hash=hash_password("StaffPass123!"),
        full_name="Technician One",
        role=UserRole.ENGINEER,
        is_active=True,
    )
    db_session.add_all([admin_a, staff])
    await db_session.flush()

    # Cannot self-end via admin endpoint
    with pytest.raises(ConflictError):
        await users_service.end_service(
            db_session, admin_a.id, reason="Self lock check", actor_id=admin_a.id
        )

    # Admin ends staff member's service cleanly (non-deletion)
    ended_at = datetime(2026, 12, 14, 11, 0, tzinfo=UTC)
    ended = await users_service.end_service(
        db_session,
        staff.id,
        reason="End of fixed-term contract",
        effective_at=ended_at,
        actor_id=admin_a.id,
    )
    assert ended.id == staff.id
    assert ended.is_active is False
    assert ended.service_ended_at == ended_at
    assert ended.service_end_reason == "End of fixed-term contract"
    assert ended.ended_by == admin_a.id

    # Login, refresh, reset link all blocked cleanly with explicit ended message
    with pytest.raises(PermissionDeniedError, match="service has ended"):
        await users_service.authenticate(
            db_session, email=staff.email, password="StaffPass123!"
        )
    with pytest.raises(ConflictError):
        await users_service.create_admin_reset_token(db_session, staff.id, actor_id=admin_a.id)

    # Self-service end-service verifies password and works for non-sole-admin
    await users_service.reinstate_user(db_session, staff.id, actor_id=admin_a.id)
    assert staff.is_active is True
    assert staff.service_ended_at is None
    assert staff.service_end_reason is None

    access, _, authed = await users_service.authenticate(
        db_session, email=staff.email, password="StaffPass123!"
    )
    assert access and authed.id == staff.id

    with pytest.raises(PermissionDeniedError):
        await users_service.end_own_service(
            db_session, staff.id, password="WrongPassword!", reason="Resignation"
        )
    await users_service.end_own_service(
        db_session, staff.id, password="StaffPass123!", reason="Voluntary resignation"
    )
    assert staff.is_active is False
    assert staff.ended_by == staff.id


async def test_avatar_and_end_service_http_contract():
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    png = _make_png_bytes()
    tag = uuid.uuid4().hex[:6].lower()
    created_id: uuid.UUID | None = None
    admin_id: uuid.UUID | None = None
    uploaded_media_id: str | None = None

    # Create a real DB user + admin in an autonomous session so HTTP endpoints see them cleanly.
    async with SessionLocal() as setup_sess, setup_sess.begin():
        u = await users_service.create_user(
            setup_sess,
            email=f"http-{tag}@metalpro.test",
            password="HttpPass123!",
            full_name="HTTP Avatar Staff",
            role=UserRole.FABRICATOR,
        )
        adm = await users_service.create_user(
            setup_sess,
            email=f"http-adm-{tag}@metalpro.test",
            password="HttpPass123!",
            full_name="HTTP Admin Staff",
            role=UserRole.ADMIN,
        )
        created_id = u.id
        admin_id = adm.id

    transport = httpx.ASGITransport(app=create_app())
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            viewer_tok = create_access_token(user_id=created_id, role="fabricator")
            admin_tok = create_access_token(user_id=admin_id, role="admin")

            # Viewer uploads own avatar via self-service endpoint
            res = await client.post(
                "/api/v1/auth/me/avatar",
                headers={"Authorization": f"Bearer {viewer_tok}"},
                files={"file": ("me.png", png, "image/png")},
            )
            assert res.status_code == 200, res.text
            assert res.json()["avatar_url"].startswith("/media/")
            uploaded_media_id = res.json()["avatar_media_id"]

            # Admin ends service for that user -> existing JWT immediately rejected with 401
            end_res = await client.post(
                f"/api/v1/users/{created_id}/end-service",
                headers={"Authorization": f"Bearer {admin_tok}"},
                json={"reason": "Contract completed"},
            )
            assert end_res.status_code == 200, end_res.text
            assert end_res.json()["is_active"] is False
            assert end_res.json()["service_end_reason"] == "Contract completed"
            assert end_res.json()["ended_by_name"] == "HTTP Admin Staff"

            # Ended account cannot receive welcome onboarding email
            ended_welcome = await client.post(
                f"/api/v1/users/{created_id}/resend-welcome",
                headers={"Authorization": f"Bearer {admin_tok}"},
            )
            assert ended_welcome.status_code == 409

            revoked_hit = await client.get(
                "/api/v1/dashboard/summary?days=7",
                headers={"Authorization": f"Bearer {viewer_tok}"},
            )
            assert revoked_hit.status_code == 401

            # Reinstate allows access again
            reinstate_res = await client.post(
                f"/api/v1/users/{created_id}/reinstate",
                headers={"Authorization": f"Bearer {admin_tok}"},
            )
            assert reinstate_res.status_code == 200, reinstate_res.text
            assert reinstate_res.json()["is_active"] is True
            assert reinstate_res.json()["service_ended_at"] is None
            assert reinstate_res.json()["ended_by_name"] is None

            # Non-admin cannot invoke resend-welcome (403)
            denied_welcome = await client.post(
                f"/api/v1/users/{created_id}/resend-welcome",
                headers={"Authorization": f"Bearer {viewer_tok}"},
            )
            assert denied_welcome.status_code == 403
    finally:
        async with SessionLocal() as clean_sess, clean_sess.begin():
            for eid in (created_id, admin_id):
                if eid is not None:
                    await clean_sess.execute(
                        text("DELETE FROM audit_logs WHERE entity_id = :eid"),
                        {"eid": str(eid)},
                    )
                    await clean_sess.execute(
                        text("DELETE FROM users WHERE id = :uid"),
                        {"uid": eid},
                    )
            if uploaded_media_id is not None:
                await clean_sess.execute(
                    text("DELETE FROM media WHERE id = :mid"),
                    {"mid": uuid.UUID(uploaded_media_id)},
                )
        await engine.dispose()
