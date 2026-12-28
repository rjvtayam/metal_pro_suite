"""Resend HTTP API test-send (Phase 5 / D8).

The smtp_settings "test connection" button exercises smtplib, which cannot
work on Render Free (ports 25/465/587 are blocked) — this sibling flow
proves the API path instead, and reports a clear message when the key is
missing.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.modules.mail_settings.schemas import SendTestEmailOut
from app.modules.mail_settings.service import resolve_mail_config
from app.shared.mail import build_resend_test_message, dispatch_email


async def send_resend_test(session: AsyncSession, *, recipient: str) -> SendTestEmailOut:
    if not settings.resend_api_key.strip():
        return SendTestEmailOut(
            ok=False,
            message="RESEND_API_KEY is not configured — set it and EMAIL_FROM to test Resend.",
        )
    cfg = await resolve_mail_config(session)
    subject, text_body, html_body = build_resend_test_message(cfg, recipient=recipient)
    try:
        await dispatch_email(
            cfg,
            to_email=recipient,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
    except Exception as exc:
        return SendTestEmailOut(ok=False, message=f"Resend delivery failed: {exc}")
    return SendTestEmailOut(
        ok=True,
        message=f"Test email delivered to {recipient} via the Resend API.",
    )
