"""Integration tests for SMTP settings, encrypted credentials, email editing, and mail flows."""

import smtplib
import uuid
from email.message import EmailMessage

import httpx
import pytest
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, PermissionDeniedError
from app.core.security import create_access_token
from app.main import create_app
from app.modules.mail_settings import service as mail_settings_service
from app.modules.mail_settings.models import SmtpSettings
from app.modules.mail_settings.schemas import SmtpSettingsUpdate
from app.modules.users import service as users_service
from app.modules.users.models import UserRole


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


async def test_smtp_settings_encryption_and_email_editing(db_session: AsyncSession):
    tag = uuid.uuid4().hex[:6].lower()

    # Save SMTP config with secret password -> encrypted in DB, masked in API out
    saved = await mail_settings_service.upsert_settings(
        db_session,
        SmtpSettingsUpdate(
            enabled=True,
            host="smtp.gmail.com",
            port=587,
            security="starttls",
            username="ops@metalpro.test",
            password="super-secret-app-password",
            from_email="noreply@metalpro.ph",
            from_name="METAL-PRO Ops",
            frontend_base_url="https://app.metalpro.ph/",
        ),
    )
    assert saved.has_password is True
    assert saved.source == "database"
    assert saved.frontend_base_url == "https://app.metalpro.ph"

    row = await db_session.get(SmtpSettings, 1)
    assert row is not None and row.password_enc is not None
    assert "super-secret-app-password" not in row.password_enc

    # Updating other fields with password=None retains stored encrypted password
    retained = await mail_settings_service.upsert_settings(
        db_session,
        SmtpSettingsUpdate(
            enabled=True,
            host="smtp.office365.com",
            port=587,
            security="starttls",
            username="ops@metalpro.test",
            password=None,
            from_email="noreply@metalpro.ph",
            from_name="METAL-PRO Ops",
            frontend_base_url="https://app.metalpro.ph",
        ),
    )
    assert retained.has_password is True
    eff = await mail_settings_service.resolve_mail_config(db_session)
    assert eff.password == "super-secret-app-password"

    # Email update RBAC & uniqueness check (admin allowed, fabricator denied)
    adm = await users_service.create_user(
        db_session,
        email=f"adm-{tag}@metalpro.test",
        password="StrongPass123!",
        full_name="Admin User",
        role=UserRole.ADMIN,
    )
    fab = await users_service.create_user(
        db_session,
        email=f"fab-{tag}@metalpro.test",
        password="StrongPass123!",
        full_name="Fabricator User",
        role=UserRole.FABRICATOR,
    )

    adm_updated = await users_service.update_profile(
        db_session, adm.id, full_name="Admin Real", email=f"real-{tag}@example.com"
    )
    assert adm_updated.email == f"real-{tag}@example.com"

    with pytest.raises(PermissionDeniedError):
        await users_service.update_profile(
            db_session, fab.id, full_name="Fabricator User", email=f"other-{tag}@example.com"
        )

    with pytest.raises(ConflictError):
        await users_service.update_user(
            db_session, fab.id, email=f"real-{tag}@example.com", actor_id=adm.id
        )


async def test_smtp_delivery_forgot_welcome_change_and_test_email(monkeypatch):
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")

    sent: list[EmailMessage] = []

    class FakeSMTP:
        def __init__(self, host, port, timeout=15):
            self.host = host
            self.port = port

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def ehlo(self):
            return None

        def starttls(self, context=None):
            return None

        def login(self, user, password):
            assert user == "mailer@metalpro.ph"
            assert password == "smtp-app-secret"

        def send_message(self, msg: EmailMessage):
            sent.append(msg)

    monkeypatch.setattr(smtplib, "SMTP", FakeSMTP)

    tag = uuid.uuid4().hex[:6].lower()
    created_ids: list[uuid.UUID] = []

    async with SessionLocal() as setup_sess, setup_sess.begin():
        adm = await users_service.create_user(
            setup_sess,
            email=f"adm-mail-{tag}@metalpro.test",
            password="AdminPass123!",
            full_name="Admin Mailer",
            role=UserRole.ADMIN,
        )
        created_ids.append(adm.id)
        prev_row = await setup_sess.get(SmtpSettings, 1)
        had_prev = prev_row is not None
        prev_snapshot = (
            {
                "enabled": prev_row.enabled,
                "host": prev_row.host,
                "port": prev_row.port,
                "security": prev_row.security,
                "username": prev_row.username,
                "password_enc": prev_row.password_enc,
                "from_email": prev_row.from_email,
                "from_name": prev_row.from_name,
                "frontend_base_url": prev_row.frontend_base_url,
            }
            if prev_row is not None
            else None
        )
        await mail_settings_service.upsert_settings(
            setup_sess,
            SmtpSettingsUpdate(
                enabled=True,
                host="smtp.metalpro.ph",
                port=587,
                security="starttls",
                username="mailer@metalpro.ph",
                password="smtp-app-secret",
                from_email="noreply@metalpro.ph",
                from_name="METAL-PRO Suite",
                frontend_base_url="https://portal.metalpro.ph",
            ),
            actor_id=adm.id,
        )

    transport = httpx.ASGITransport(app=create_app())
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            admin_tok = create_access_token(user_id=adm.id, role="admin")
            headers = {"Authorization": f"Bearer {admin_tok}"}

            # 1. Admin tests live SMTP settings
            test_res = await client.post(
                "/api/v1/admin/mail-settings/test",
                headers=headers,
                json={"recipient": f"check-{tag}@example.com"},
            )
            assert test_res.status_code == 200, test_res.text
            assert test_res.json()["ok"] is True
            assert len(sent) == 1
            assert sent[-1]["To"] == f"check-{tag}@example.com"

            # 2. Admin creates user with send_welcome_email=True
            new_email = f"fabricator-{tag}@example.com"
            cu_res = await client.post(
                "/api/v1/users",
                headers=headers,
                json={
                    "email": new_email,
                    "password": "TempPass123!",
                    "full_name": "Real Inbox Fabricator",
                    "role": "fabricator",
                    "send_welcome_email": True,
                },
            )
            assert cu_res.status_code == 201, cu_res.text
            new_uid = uuid.UUID(cu_res.json()["id"])
            created_ids.append(new_uid)
            assert any(
                m["To"] == new_email
                and "reset_token=" in m.get_body(preferencelist=("plain",)).get_content()
                for m in sent
            )

            # 3. Unknown email on forgot-password returns uniform 200 and sends NO email
            before_cnt = len(sent)
            unk = await client.post(
                "/api/v1/auth/forgot-password",
                json={"email": f"nobody-{tag}@example.com"},
            )
            assert unk.status_code == 200
            assert len(sent) == before_cnt

            # 4. Known email on forgot-password dispatches reset link email
            fp = await client.post(
                "/api/v1/auth/forgot-password",
                json={"email": new_email},
            )
            assert fp.status_code == 200
            assert len(sent) == before_cnt + 1
            reset_body = sent[-1].get_body(preferencelist=("plain",)).get_content()
            assert "https://portal.metalpro.ph/login?reset_token=" in reset_body

            # 5. User changes password -> security confirmation alert sent
            fab_tok = create_access_token(user_id=new_uid, role="fabricator")
            cp = await client.post(
                "/api/v1/auth/change-password",
                headers={"Authorization": f"Bearer {fab_tok}"},
                json={"current_password": "TempPass123!", "new_password": "RealNewPass456!"},
            )
            assert cp.status_code == 200
            assert sent[-1]["To"] == new_email
            assert "Password Updated" in sent[-1]["Subject"]
    finally:
        async with SessionLocal() as clean_sess, clean_sess.begin():
            for uid in created_ids:
                await clean_sess.execute(
                    text("DELETE FROM audit_logs WHERE entity_id = :eid"),
                    {"eid": str(uid)},
                )
                await clean_sess.execute(
                    text("DELETE FROM users WHERE id = :uid"),
                    {"uid": uid},
                )
            await clean_sess.execute(
                text("DELETE FROM audit_logs WHERE entity = 'mail_settings'"),
            )
            if not had_prev:
                await clean_sess.execute(text("DELETE FROM smtp_settings WHERE id = 1"))
            elif prev_snapshot is not None:
                row = await clean_sess.get(SmtpSettings, 1)
                if row is not None:
                    for k, v in prev_snapshot.items():
                        setattr(row, k, v)
        await engine.dispose()
