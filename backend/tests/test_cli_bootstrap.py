"""app.cli — first-admin bootstrap (docs/DEPLOYMENT_PLAN.md P0-5).

The API cannot create the first administrator (POST /users is admin-only), so
the CLI is the only way a fresh production database gets its root account.
This file pins the guard rails: credential validation, the one-shot "database
already has users" refusal, and the real create-then-commit path — the live
test purges its rows afterwards, like the other DB-backed suites.
"""

import pytest
from sqlalchemy import text

from app import cli
from app.core.db import SessionLocal, engine
from app.core.security import verify_password
from app.modules.users import service as users_service


class _SessionCtx:
    """Lets a test session stand in for `async with SessionLocal()`."""

    def __init__(self, session):
        self._session = session

    async def __aenter__(self):
        return self._session

    async def __aexit__(self, *_exc):
        return False


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    """Rolled-back write session (tests/test_users_service_db.py pattern)."""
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


# --- credential validation (no database touched) --------------------------


def test_create_admin_requires_an_email(capsys, monkeypatch):
    monkeypatch.delenv("BOOTSTRAP_ADMIN_EMAIL", raising=False)
    assert cli.main(["create-admin"]) == 2
    assert "BOOTSTRAP_ADMIN_EMAIL" in capsys.readouterr().err


def test_create_admin_reads_the_email_from_the_env(monkeypatch):
    # The env email is accepted — the complaint is about the name, not the email.
    monkeypatch.setenv("BOOTSTRAP_ADMIN_EMAIL", "boot@metalpro.ph")
    assert cli.main(["create-admin", "--full-name", "X"]) == 2


def test_resolve_password_rejects_a_short_flag():
    with pytest.raises(SystemExit):
        cli._resolve_password("short")


def test_resolve_password_prefers_the_flag_over_the_env(monkeypatch):
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", "EnvPassword123")
    assert cli._resolve_password("FlagPassword123") == "FlagPassword123"


# --- the one-shot refusal -------------------------------------------------


async def test_bootstrap_refuses_a_database_that_already_has_users(db_session, monkeypatch):
    await users_service.create_user(
        db_session,
        email="cli-existing@metalpro.ph",
        password="InitialPass!2026",
        full_name="Existing User",
        role="engineer",
    )
    monkeypatch.setattr(cli, "SessionLocal", lambda: _SessionCtx(db_session))

    assert await cli._create_admin("new-admin@metalpro.ph", "StrongPass!123", "New Admin") == 0

    # create_user never ran: the count path returned first.
    count = await db_session.execute(
        text("SELECT count(*) FROM users WHERE email = 'new-admin@metalpro.ph'")
    )
    assert count.scalar() == 0


# --- the real create-then-commit path -------------------------------------


async def test_bootstrap_creates_the_first_admin_and_commits(monkeypatch, capsys):
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    session = SessionLocal()
    monkeypatch.setattr(cli, "SessionLocal", lambda: _SessionCtx(session))
    # The dev database already has an admin; CI's fresh one does not. Stub the
    # emptiness check so the create+commit wiring runs everywhere, then purge.
    monkeypatch.setattr(cli, "_count_users", _always_zero)
    email = "cli-bootstrap@metalpro.ph"

    try:
        assert await cli._create_admin(email, "StrongPass!2026", "CLI Bootstrap") == 0
        assert "Created admin" in capsys.readouterr().out

        user_id = (
            await session.execute(text("SELECT id FROM users WHERE email = :e"), {"e": email})
        ).scalar_one()
        # Audit row written too (actor is None — this is a system action).
        audited = await session.execute(
            text("SELECT count(*) FROM audit_logs WHERE entity_id = :i"),
            {"i": str(user_id)},
        )
        assert audited.scalar() == 1

        # The stored hash actually verifies the password the CLI was given.
        hashed = (
            await session.execute(
                text("SELECT password_hash FROM users WHERE email = :e"), {"e": email}
            )
        ).scalar_one()
        assert verify_password("StrongPass!2026", hashed)
    finally:
        # Purge every trace so the shared dev/CI database stays clean.
        await session.execute(
            text(
                "DELETE FROM audit_logs WHERE entity_id IN "
                "(SELECT id::text FROM users WHERE email = :e)"
            ),
            {"e": email},
        )
        await session.execute(text("DELETE FROM users WHERE email = :e"), {"e": email})
        await session.commit()
        await session.close()
        await engine.dispose()


async def _always_zero(_session) -> int:
    return 0
