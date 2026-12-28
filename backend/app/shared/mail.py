"""SMTP email delivery and branded HTML/plaintext message builders.

Two transports behind one dispatch: the Resend HTTP API (port 443) when
``RESEND_API_KEY`` is set — required on Render Free, which blocks SMTP ports
25/465/587 — and smtplib otherwise (self-hosted moves, plan D8).
"""

import asyncio
import html
import logging
import smtplib
import ssl
from dataclasses import dataclass
from datetime import UTC, datetime
from email.message import EmailMessage
from email.utils import formataddr
from typing import Literal

import httpx

from app.core.config import settings

logger = logging.getLogger(__name__)

RESEND_API_URL = "https://api.resend.com/emails"


@dataclass(frozen=True)
class MailConfig:
    enabled: bool
    host: str
    port: int
    security: Literal["starttls", "ssl", "none"]
    username: str
    password: str
    from_email: str
    from_name: str
    frontend_base_url: str


def _wrap_html(*, heading: str, preheader: str, body_html: str) -> str:
    safe_heading = html.escape(heading)
    safe_preheader = html.escape(preheader)
    card_style = (
        "max-width:580px;background:#ffffff;border-radius:16px;overflow:hidden;"
        "border:1px solid #e4e4e7;box-shadow:0 8px 24px rgba(15,23,42,0.06);"
    )
    eyebrow_style = (
        "font-size:11px;font-weight:700;letter-spacing:0.18em;"
        "text-transform:uppercase;color:#fda4af;"
    )
    footer_style = (
        "background:#fafafa;padding:16px 28px;border-top:1px solid #e4e4e7;"
        "font-size:11px;color:#71717a;"
    )
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{safe_heading}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6;font-family:Segoe UI,Arial,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">{safe_preheader}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
         style="padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0"
               style="{card_style}">
          <tr>
            <td style="background:#141519;padding:22px 28px;border-bottom:3px solid #b3141b;">
              <div style="{eyebrow_style}">METAL-PRO SUITE</div>
              <div style="margin-top:6px;font-size:20px;font-weight:800;color:#ffffff;">
                {safe_heading}
              </div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;font-size:14px;line-height:1.65;color:#27272a;">
              {body_html}
            </td>
          </tr>
          <tr>
            <td style="{footer_style}">
              Automated notification from METAL-PRO Industrial Products &amp; Services.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>"""


def _action_button(url: str, label: str) -> str:
    safe_url = html.escape(url, quote=True)
    safe_label = html.escape(label)
    btn_style = (
        "display:inline-block;background:#b3141b;color:#ffffff;text-decoration:none;"
        "font-weight:700;font-size:13px;padding:12px 22px;border-radius:8px;"
    )
    return (
        f'<div style="margin:22px 0;">'
        f'<a href="{safe_url}" style="{btn_style}">{safe_label}</a></div>'
    )


def _code_box(content: str) -> str:
    style = (
        "display:block;margin-top:4px;padding:8px 10px;background:#f4f4f5;"
        "border-radius:6px;word-break:break-all;font-size:11px;font-family:monospace;"
    )
    return f'<code style="{style}">{content}</code>'


def build_password_reset_message(
    cfg: MailConfig,
    *,
    full_name: str,
    reset_url: str,
    token: str,
    ip: str | None = None,
) -> tuple[str, str, str]:
    safe_name = html.escape(full_name or "Team Member")
    safe_url = html.escape(reset_url)
    safe_tok = html.escape(token)
    safe_ip = html.escape(ip or "unknown")
    subject = "METAL-PRO Suite — Password Reset Request"
    text_body = (
        f"Hello {full_name or 'Team Member'},\n\n"
        f"A single-use password reset link was requested for your METAL-PRO Suite account.\n"
        f"Open this link within 15 minutes to choose a new password:\n{reset_url}\n\n"
        f"Or paste this reset token manually on the Sign-In page:\n{token}\n\n"
        f"Request source IP: {ip or 'unknown'}\n"
        f"If you did not request this, you can safely ignore this email.\n"
    )
    body_html = (
        f"<p>Hello <strong>{safe_name}</strong>,</p>"
        f"<p>A single-use password reset link was requested for your METAL-PRO Suite account. "
        f"Click the button below within <strong>15 minutes</strong> to set a new password:</p>"
        f"{_action_button(reset_url, 'Reset My Password')}"
        f'<p style="font-size:12px;color:#52525b;">Or copy and paste this URL:<br />'
        f'<span style="word-break:break-all;font-family:monospace;color:#18181b;">'
        f"{safe_url}</span></p>"
        f'<p style="font-size:12px;color:#52525b;">Manual reset token:<br />'
        f"{_code_box(safe_tok)}</p>"
        f'<p style="margin-top:16px;font-size:12px;color:#71717a;">Source IP: {safe_ip}. '
        f"If you did not request this, your password remains unchanged.</p>"
    )
    return (
        subject,
        text_body,
        _wrap_html(
            heading="Password Reset Request",
            preheader="Reset your METAL-PRO Suite password (expires in 15 minutes).",
            body_html=body_html,
        ),
    )


def build_password_changed_message(
    *,
    full_name: str,
    changed_via: str,
    ip: str | None = None,
) -> tuple[str, str, str]:
    stamp = datetime.now(tz=UTC).strftime("%Y-%m-%d %H:%M UTC")
    safe_name = html.escape(full_name or "Team Member")
    safe_via = html.escape(changed_via)
    safe_ip = html.escape(ip or "unknown")
    subject = "METAL-PRO Suite — Password Updated Confirmation"
    text_body = (
        f"Hello {full_name or 'Team Member'},\n\n"
        f"Your METAL-PRO Suite account password was updated via {changed_via} at {stamp}.\n"
        f"Source IP: {ip or 'unknown'}\n\n"
        f"If you did not make this change, contact your system administrator immediately.\n"
    )
    alert_box = (
        "padding:12px 14px;background:#fef2f2;border:1px solid #fecaca;"
        "border-radius:8px;font-size:12px;color:#7f1d1d;"
    )
    body_html = (
        f"<p>Hello <strong>{safe_name}</strong>,</p>"
        f"<p>Your METAL-PRO Suite password was updated via <strong>{safe_via}</strong> "
        f"on <strong>{html.escape(stamp)}</strong>.</p>"
        f'<div style="{alert_box}">'
        f"Source IP: <strong>{safe_ip}</strong>. "
        f"If you did not authorize this change, notify your Administrator right away.</div>"
    )
    return (
        subject,
        text_body,
        _wrap_html(
            heading="Security Alert: Password Updated",
            preheader="Your METAL-PRO Suite password was changed.",
            body_html=body_html,
        ),
    )


def build_welcome_onboarding_message(
    cfg: MailConfig,
    *,
    full_name: str,
    to_email: str,
    role_label: str,
    setup_url: str,
    token: str,
) -> tuple[str, str, str]:
    safe_name = html.escape(full_name)
    safe_email = html.escape(to_email)
    safe_role = html.escape(role_label)
    safe_login = html.escape(f"{cfg.frontend_base_url.rstrip('/')}/login")
    safe_tok = html.escape(token)
    subject = "Welcome to METAL-PRO Suite — Set Up Your Staff Account"
    text_body = (
        f"Hello {full_name},\n\n"
        f"An administrator has created your METAL-PRO Suite staff account.\n"
        f"Work email: {to_email}\n"
        f"Assigned role: {role_label}\n\n"
        f"Click this single-use link within 15 minutes to set your own private password:\n"
        f"{setup_url}\n\n"
        f"Or use this setup token at {cfg.frontend_base_url.rstrip('/')}/login:\n{token}\n"
    )
    table_style = (
        "margin:14px 0;background:#fafafa;border:1px solid #e4e4e7;"
        "border-radius:8px;padding:12px 14px;font-size:13px;"
    )
    body_html = (
        f"<p>Hello <strong>{safe_name}</strong>,</p>"
        f"<p>Your staff account for <strong>METAL-PRO Suite</strong> is ready.</p>"
        f'<table role="presentation" width="100%" cellspacing="0" cellpadding="0" '
        f'style="{table_style}">'
        f'<tr><td style="padding:4px 0;color:#52525b;">Work Email:</td>'
        f'<td style="padding:4px 0;font-weight:700;font-family:monospace;">{safe_email}</td></tr>'
        f'<tr><td style="padding:4px 0;color:#52525b;">Assigned Role:</td>'
        f'<td style="padding:4px 0;font-weight:700;">{safe_role}</td></tr>'
        f"</table>"
        f"<p>For your security, choose your own private password using the single-use link below "
        f"(valid for <strong>15 minutes</strong>):</p>"
        f"{_action_button(setup_url, 'Set My Password & Sign In')}"
        f'<p style="font-size:12px;color:#52525b;">Workspace URL: '
        f'<a href="{safe_login}" style="color:#b3141b;">{safe_login}</a></p>'
        f'<p style="font-size:12px;color:#52525b;">Setup token fallback:<br />'
        f"{_code_box(safe_tok)}</p>"
    )
    return (
        subject,
        text_body,
        _wrap_html(
            heading="Welcome to METAL-PRO Suite",
            preheader=f"Your {role_label} account has been created.",
            body_html=body_html,
        ),
    )


def build_test_message(cfg: MailConfig, *, recipient: str) -> tuple[str, str, str]:
    stamp = datetime.now(tz=UTC).strftime("%Y-%m-%d %H:%M UTC")
    subject = "METAL-PRO Suite — SMTP Connection Test Passed"
    text_body = (
        f"This is a test email from METAL-PRO Suite sent to {recipient} at {stamp}.\n"
        f"SMTP Host: {cfg.host}:{cfg.port} ({cfg.security})\n"
        f"Sender: {cfg.from_name} <{cfg.from_email}>\n"
    )
    host_info = f"{html.escape(cfg.host)}:{cfg.port} ({html.escape(cfg.security)})"
    sender_info = f"{html.escape(cfg.from_name)} &lt;{html.escape(cfg.from_email)}&gt;"
    body_html = (
        f"<p>Your outbound SMTP integration is working correctly.</p>"
        f'<ul style="font-size:13px;color:#3f3f46;">'
        f"<li><strong>Recipient:</strong> {html.escape(recipient)}</li>"
        f"<li><strong>SMTP Host:</strong> {host_info}</li>"
        f"<li><strong>Sender:</strong> {sender_info}</li>"
        f"<li><strong>Timestamp:</strong> {html.escape(stamp)}</li>"
        f"</ul>"
    )
    return (
        subject,
        text_body,
        _wrap_html(
            heading="SMTP Test Successful",
            preheader="Your METAL-PRO Suite email configuration is ready.",
            body_html=body_html,
        ),
    )


def mail_ready(cfg: MailConfig) -> bool:
    """True when outbound email can be dispatched via either Resend API or SMTP."""
    return bool(settings.resend_api_key.strip()) or (cfg.enabled and bool(cfg.host.strip()))


def resend_sender(cfg: MailConfig) -> str:
    """From-header for the Resend path: EMAIL_FROM wins, else the SMTP sender."""
    raw = (settings.email_from or cfg.from_email).strip()
    if not raw:
        raise RuntimeError("No sender address: set EMAIL_FROM (or SMTP from_email).")
    if "<" in raw:  # already "Name <addr>" — hand it to Resend verbatim
        return raw
    return formataddr((cfg.from_name, raw))


def build_resend_test_message(cfg: MailConfig, *, recipient: str) -> tuple[str, str, str]:
    """Test mail for the Resend API path (the SMTP button cannot work on Render)."""
    stamp = datetime.now(tz=UTC).strftime("%Y-%m-%d %H:%M UTC")
    sender = resend_sender(cfg)
    subject = "METAL-PRO Suite — Resend API Test"
    text_body = (
        f"This is a test email from METAL-PRO Suite sent to {recipient} at {stamp}.\n"
        "Transport: Resend HTTP API (port 443)\n"
        f"Sender: {sender}\n"
    )
    body_html = (
        "<p>Resend HTTP API delivery is working correctly.</p>"
        '<ul style="font-size:13px;color:#3f3f46;">'
        f"<li><strong>Recipient:</strong> {html.escape(recipient)}</li>"
        f"<li><strong>Sender:</strong> {html.escape(sender)}</li>"
        "<li><strong>Transport:</strong> Resend HTTP API (port 443)</li>"
        f"<li><strong>Timestamp:</strong> {html.escape(stamp)}</li>"
        "</ul>"
    )
    return (
        subject,
        text_body,
        _wrap_html(
            heading="Resend API Test",
            preheader="Outbound email via the Resend HTTP API is working.",
            body_html=body_html,
        ),
    )


async def _send_resend(
    cfg: MailConfig,
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    payload = {
        "from": resend_sender(cfg),
        "to": [to_email],
        "subject": subject,
        "text": text_body,
        "html": html_body,
    }
    async with httpx.AsyncClient(timeout=20) as client:
        resp = await client.post(
            RESEND_API_URL,
            json=payload,
            headers={"Authorization": f"Bearer {settings.resend_api_key.strip()}"},
        )
    if resp.status_code >= 400:
        raise RuntimeError(f"Resend API returned {resp.status_code}: {resp.text[:300]}")


def _send_sync(
    cfg: MailConfig,
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((cfg.from_name, cfg.from_email))
    msg["To"] = to_email
    msg.set_content(text_body)
    msg.add_alternative(html_body, subtype="html")

    if cfg.security == "ssl":
        ctx = ssl.create_default_context()
        with smtplib.SMTP_SSL(cfg.host, cfg.port, timeout=15, context=ctx) as server:
            if cfg.username:
                server.login(cfg.username, cfg.password)
            server.send_message(msg)
        return

    with smtplib.SMTP(cfg.host, cfg.port, timeout=15) as server:
        server.ehlo()
        if cfg.security == "starttls":
            ctx = ssl.create_default_context()
            server.starttls(context=ctx)
            server.ehlo()
        if cfg.username:
            server.login(cfg.username, cfg.password)
        server.send_message(msg)


async def dispatch_email(
    cfg: MailConfig,
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    # Phase 5 / D8: RESEND_API_KEY set -> HTTP API over port 443 (Render Free
    # blocks SMTP ports); otherwise the smtplib path below (self-hosted).
    if settings.resend_api_key.strip():
        await _send_resend(
            cfg,
            to_email=to_email,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
        return
    if not cfg.enabled or not cfg.host.strip():
        raise RuntimeError("SMTP delivery is not enabled or SMTP host is blank.")
    await asyncio.to_thread(
        _send_sync,
        cfg,
        to_email=to_email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )


async def safe_dispatch_email(
    cfg: MailConfig,
    *,
    to_email: str,
    subject: str,
    text_body: str,
    html_body: str,
) -> None:
    """Background-safe wrapper: logs errors cleanly instead of crashing task runners."""
    try:
        await dispatch_email(
            cfg,
            to_email=to_email,
            subject=subject,
            text_body=text_body,
            html_body=html_body,
        )
    except Exception:
        logger.exception("Email delivery failed for recipient %s (%s)", to_email, subject)
