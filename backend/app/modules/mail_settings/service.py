"""Mail settings service: encrypted credentials, env fallback, and live test email."""

import base64
import hashlib
import smtplib
import ssl
from typing import Literal, cast
from uuid import UUID

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import ConflictError
from app.modules.mail_settings.models import SmtpSettings
from app.modules.mail_settings.schemas import (
    SendTestEmailOut,
    SmtpSecurity,
    SmtpSettingsOut,
    SmtpSettingsUpdate,
)
from app.modules.users.models import User
from app.shared import audit
from app.shared.mail import MailConfig, build_test_message, dispatch_email


def _fernet() -> Fernet:
    digest = hashlib.sha256(settings.jwt_secret.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_secret(plain: str) -> str:
    return _fernet().encrypt(plain.encode("utf-8")).decode("ascii")


def decrypt_secret(token: str | None) -> str:
    if not token:
        return ""
    try:
        return _fernet().decrypt(token.encode("ascii")).decode("utf-8")
    except InvalidToken:
        return ""


def _clean_security(raw: str) -> SmtpSecurity:
    if raw in ("starttls", "ssl", "none"):
        return cast(Literal["starttls", "ssl", "none"], raw)
    return "starttls"


async def resolve_mail_config(session: AsyncSession) -> MailConfig:
    row = await session.get(SmtpSettings, 1)
    if row is not None:
        return MailConfig(
            enabled=row.enabled,
            host=row.host.strip(),
            port=row.port,
            security=_clean_security(row.security),
            username=row.username.strip(),
            password=decrypt_secret(row.password_enc),
            from_email=row.from_email.strip(),
            from_name=row.from_name.strip() or "METAL-PRO Suite",
            frontend_base_url=(
                row.frontend_base_url.strip().rstrip("/") or settings.frontend_base_url
            ),
        )
    return MailConfig(
        enabled=settings.smtp_enabled,
        host=settings.smtp_host.strip(),
        port=settings.smtp_port,
        security=_clean_security(settings.smtp_security),
        username=settings.smtp_username.strip(),
        password=settings.smtp_password,
        from_email=settings.smtp_from_email.strip(),
        from_name=settings.smtp_from_name.strip() or "METAL-PRO Suite",
        frontend_base_url=settings.frontend_base_url.strip().rstrip("/"),
    )


async def get_settings_out(session: AsyncSession) -> SmtpSettingsOut:
    row = await session.get(SmtpSettings, 1)
    cfg = await resolve_mail_config(session)
    return SmtpSettingsOut(
        enabled=cfg.enabled,
        host=cfg.host,
        port=cfg.port,
        security=cfg.security,
        username=cfg.username,
        has_password=bool(cfg.password),
        from_email=cfg.from_email,
        from_name=cfg.from_name,
        frontend_base_url=cfg.frontend_base_url,
        source="database" if row is not None else "env",
        updated_at=row.updated_at if row is not None else None,
        resend_configured=bool(settings.resend_api_key.strip()),
        email_from=(settings.email_from or cfg.from_email).strip(),
    )


async def upsert_settings(
    session: AsyncSession,
    payload: SmtpSettingsUpdate,
    *,
    actor_id: UUID | None = None,
) -> SmtpSettingsOut:
    host = payload.host.strip()
    if payload.enabled and not host:
        raise ConflictError("SMTP host is required when enabling outbound email.")

    row = await session.get(SmtpSettings, 1)
    if row is None:
        row = SmtpSettings(id=1)
        session.add(row)

    row.enabled = payload.enabled
    row.host = host
    row.port = payload.port
    row.security = payload.security
    row.username = payload.username.strip()
    row.from_email = str(payload.from_email).strip().lower()
    row.from_name = payload.from_name.strip()
    row.frontend_base_url = payload.frontend_base_url.strip().rstrip("/")
    resolved_actor: UUID | None = None
    if actor_id is not None and await session.get(User, actor_id) is not None:
        resolved_actor = actor_id
    row.updated_by = resolved_actor

    if "password" in payload.model_fields_set and payload.password is not None:
        if payload.password == "":
            row.password_enc = None
        else:
            row.password_enc = encrypt_secret(payload.password)

    await session.flush()
    await audit.record(
        session,
        actor_id=resolved_actor,
        action="mail_settings.updated",
        entity="mail_settings",
        entity_id="1",
        diff={
            "enabled": row.enabled,
            "host": row.host,
            "port": row.port,
            "security": row.security,
            "from_email": row.from_email,
        },
    )
    await session.flush()
    await session.refresh(row)
    return await get_settings_out(session)


async def send_test_email(session: AsyncSession, *, recipient: str) -> SendTestEmailOut:
    if settings.resend_api_key.strip():
        from app.modules.mail_settings.resend import send_resend_test

        return await send_resend_test(session, recipient=recipient)

    cfg = await resolve_mail_config(session)
    if not cfg.enabled or not cfg.host:
        return SendTestEmailOut(
            ok=False,
            message="Enable SMTP delivery and specify an SMTP host before sending a test email.",
        )

    subject, text_body, html_body = build_test_message(cfg, recipient=recipient)
    try:
        await dispatch_email(
            cfg,
            to_email=recipient,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
        return SendTestEmailOut(
            ok=True,
            message=f"Test email delivered to {recipient} via {cfg.host}:{cfg.port}.",
        )
    except (smtplib.SMTPException, OSError, ssl.SSLError, RuntimeError) as exc:
        return SendTestEmailOut(ok=False, message=f"SMTP connection failed: {exc}")
