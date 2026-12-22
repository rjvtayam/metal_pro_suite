"""Auth session lifecycle over HTTP (Tier 3A).

The service layer is covered in test_users_service_db.py; this pins the
wiring the frontend depends on: POST /auth/logout accepts the refresh token
in the body, kills the bound session, and stays idempotent — while
/auth/refresh refuses the same token afterwards.
"""

import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import text

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.security import create_refresh_token, hash_refresh_token
from app.main import create_app
from app.modules.users import service as users_service
from app.modules.users.models import AuthSession, User, UserRole


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def bound_session():
    """A committed user plus one live, session-bound refresh token.

    Yields (refresh_token, email); tears both down afterwards so the local
    database does not accumulate rows across runs.
    """
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    email = f"session-api-{uuid.uuid4().hex[:12]}@metalpro.test"
    async with SessionLocal() as seed:
        user = await users_service.create_user(
            seed,
            email=email,
            password="SessionPass123!",
            full_name="Session API Test",
            role=UserRole.ADMIN,
        )
        refresh = create_refresh_token(user_id=user.id, role=user.role)
        seed.add(
            AuthSession(
                user_id=user.id,
                refresh_token_hash=hash_refresh_token(refresh),
                expires_at=datetime.now(tz=UTC) + timedelta(days=30),
            )
        )
        await seed.commit()
        user_id = user.id

    try:
        yield refresh, email
    finally:
        async with SessionLocal() as cleanup:
            user = await cleanup.get(User, user_id)
            if user is not None:
                await cleanup.delete(user)  # auth_sessions cascade with the FK
            await cleanup.commit()
        await engine.dispose()


async def test_logout_revokes_session_then_refresh_is_refused(bound_session):
    refresh, _ = bound_session
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as client:
        # The bound token is live: refresh succeeds and rotates.
        ok = await client.post("/api/v1/auth/refresh", json={"refresh_token": refresh})
        assert ok.status_code == 200, ok.text
        rotated = ok.json()["refresh_token"]
        assert rotated != refresh

        # Logout is issued with the *current* token (rotation replaced the old one).
        out = await client.post("/api/v1/auth/logout", json={"refresh_token": rotated})
        assert out.status_code == 200, out.text
        assert out.json() == {"ok": True}

        # The revoked session can no longer mint tokens.
        refused = await client.post(
            "/api/v1/auth/logout", json={"refresh_token": rotated}
        )
        assert refused.status_code == 200  # idempotent
        after = await client.post(
            "/api/v1/auth/refresh", json={"refresh_token": rotated}
        )
        assert after.status_code == 401, after.text


async def test_logout_with_unknown_token_is_a_noop(bound_session):
    _, _ = bound_session
    transport = httpx.ASGITransport(app=create_app())
    async with httpx.AsyncClient(
        transport=transport, base_url="http://testserver"
    ) as client:
        res = await client.post(
            "/api/v1/auth/logout", json={"refresh_token": "not-a-real-token"}
        )
        assert res.status_code == 200, res.text
        assert res.json() == {"ok": True}


def test_settings_expose_refresh_ttl_for_session_expiry():
    # auth_sessions.expires_at is derived from this — keep them in step.
    assert settings.refresh_token_ttl_days > 0
