"""Resend HTTP API transport (Phase 5 / D8): routing, errors, sender, endpoint.

Render Free blocks SMTP ports 25/465/587, so a set RESEND_API_KEY must switch
every dispatch to the HTTP API path; without a key the smtplib path is
untouched.
"""

import uuid

import httpx
import pytest

from app.core.config import settings
from app.core.db import engine
from app.core.security import create_access_token
from app.main import create_app
from app.shared import mail


def _cfg(**overrides) -> mail.MailConfig:
    base = dict(
        enabled=False,  # SMTP off: only the Resend path can succeed here
        host="",
        port=587,
        security="starttls",
        username="",
        password="",
        from_email="noreply@metalpro-industrial.com",
        from_name="METAL-PRO Suite",
        frontend_base_url="https://metalpro-industrial.com",
    )
    base.update(overrides)
    return mail.MailConfig(**base)


class _FakeResponse:
    def __init__(self, status_code: int = 200, text: str = '{"id":"re_123"}'):
        self.status_code = status_code
        self.text = text


class _FakeAsyncClient:
    """Stand-in for httpx.AsyncClient that records the POST."""

    calls: list[dict] = []
    response: _FakeResponse = _FakeResponse()

    def __init__(self, *args, **kwargs):
        pass

    async def __aenter__(self):
        return self

    async def __aexit__(self, *args):
        return False

    async def post(self, url, *, json=None, headers=None):
        type(self).calls.append({"url": url, "json": json, "headers": headers})
        return type(self).response


@pytest.fixture(autouse=True)
def _clean_fake():
    _FakeAsyncClient.calls = []
    _FakeAsyncClient.response = _FakeResponse()
    yield
    _FakeAsyncClient.calls = []
    _FakeAsyncClient.response = _FakeResponse()


async def test_dispatch_routes_to_resend_when_key_set(monkeypatch):
    monkeypatch.setattr(settings, "resend_api_key", "re_test_key_123")
    monkeypatch.setattr(settings, "email_from", "METAL-PRO <noreply@metalpro-industrial.com>")
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)

    await mail.dispatch_email(
        _cfg(),  # SMTP disabled + no host: the SMTP path would raise
        to_email="buyer@example.com",
        subject="Quotation Q-001",
        text_body="plain body",
        html_body="<p>rich body</p>",
    )

    assert len(_FakeAsyncClient.calls) == 1
    call = _FakeAsyncClient.calls[0]
    assert call["url"] == mail.RESEND_API_URL == "https://api.resend.com/emails"
    assert call["headers"]["Authorization"] == "Bearer re_test_key_123"
    assert call["json"]["from"] == "METAL-PRO <noreply@metalpro-industrial.com>"
    assert call["json"]["to"] == ["buyer@example.com"]
    assert call["json"]["subject"] == "Quotation Q-001"
    assert call["json"]["text"] == "plain body"
    assert call["json"]["html"] == "<p>rich body</p>"


async def test_resend_sender_formatting(monkeypatch):
    monkeypatch.setattr(settings, "email_from", "noreply@metalpro-industrial.com")
    # Bare address -> paired with the configured display name
    assert mail.resend_sender(_cfg()) == "METAL-PRO Suite <noreply@metalpro-industrial.com>"
    # Already-bracketed value passes through untouched
    monkeypatch.setattr(settings, "email_from", "Ops <ops@metalpro-industrial.com>")
    assert mail.resend_sender(_cfg()) == "Ops <ops@metalpro-industrial.com>"
    # EMAIL_FROM empty -> falls back to the SMTP sender; both empty -> clear error
    monkeypatch.setattr(settings, "email_from", "")
    assert mail.resend_sender(_cfg(from_email="fallback@example.com")).endswith(
        "<fallback@example.com>"
    )
    with pytest.raises(RuntimeError, match="No sender address"):
        mail.resend_sender(_cfg(from_email=""))


async def test_resend_api_error_raises_and_safe_wrapper_swallows(monkeypatch, caplog):
    monkeypatch.setattr(settings, "resend_api_key", "re_bad_key")
    monkeypatch.setattr(settings, "email_from", "noreply@metalpro-industrial.com")
    monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
    _FakeAsyncClient.response = _FakeResponse(
        status_code=400, text='{"name":"validation_error","message":"Invalid from"}'
    )

    with pytest.raises(RuntimeError, match="Resend API returned 400"):
        await mail.dispatch_email(
            _cfg(),
            to_email="buyer@example.com",
            subject="s",
            text_body="t",
            html_body="h",
        )

    # The background-safe wrapper must not raise (it logs and moves on)
    with caplog.at_level("ERROR", logger="app.shared.mail"):
        await mail.safe_dispatch_email(
            _cfg(),
            to_email="buyer@example.com",
            subject="s",
            text_body="t",
            html_body="h",
        )
    assert any("Email delivery failed" in r.message for r in caplog.records)


async def test_without_key_the_smtp_path_is_untouched(monkeypatch):
    monkeypatch.setattr(settings, "resend_api_key", "")
    smtp_calls: list[dict] = []

    def fake_sync(cfg, **kwargs):
        smtp_calls.append(kwargs)

    monkeypatch.setattr(mail, "_send_sync", fake_sync)

    # Disabled/blank SMTP config still raises exactly as before
    with pytest.raises(RuntimeError, match="SMTP delivery is not enabled"):
        await mail.dispatch_email(
            _cfg(), to_email="a@b.c", subject="s", text_body="t", html_body="h"
        )

    # Enabled config reaches the smtplib path, never the Resend API
    await mail.dispatch_email(
        _cfg(enabled=True, host="smtp.example.com"),
        to_email="a@b.c",
        subject="s",
        text_body="t",
        html_body="h",
    )
    assert len(smtp_calls) == 1
    assert _FakeAsyncClient.calls == []


async def test_resend_test_message_content(monkeypatch):
    monkeypatch.setattr(settings, "email_from", "noreply@metalpro-industrial.com")
    subject, text_body, html_body = mail.build_resend_test_message(
        _cfg(), recipient="qa@example.com"
    )
    assert "Resend" in subject
    assert "qa@example.com" in text_body
    assert "Resend HTTP API" in html_body
    # html.escape() turns the angle brackets into entities in the rich part
    assert "METAL-PRO Suite &lt;noreply@metalpro-industrial.com&gt;" in html_body


async def test_resend_test_endpoint(monkeypatch):
    """POST /admin/mail-settings/test-resend: clear message without a key, ok with one."""
    await engine.dispose()

    async def _reachable() -> bool:
        try:
            from sqlalchemy import text

            async with engine.connect() as conn:
                await conn.execute(text("SELECT 1"))
            return True
        except Exception:
            return False

    if not await _reachable():
        pytest.skip("PostgreSQL not reachable")

    transport = httpx.ASGITransport(app=create_app())
    try:
        async with httpx.AsyncClient(
            transport=transport, base_url="http://testserver"
        ) as client:
            tok = create_access_token(user_id=uuid.uuid4(), role="admin")
            headers = {"Authorization": f"Bearer {tok}"}
            body = {"recipient": "qa@example.com"}

            # No key configured -> actionable failure, no network I/O
            monkeypatch.setattr(settings, "resend_api_key", "")
            res = await client.post(
                "/api/v1/admin/mail-settings/test-resend", headers=headers, json=body
            )
            assert res.status_code == 200, res.text
            assert res.json()["ok"] is False
            assert "RESEND_API_KEY" in res.json()["message"]

            # Key configured + API answers 200 -> success message
            monkeypatch.setattr(settings, "resend_api_key", "re_endpoint_key")
            monkeypatch.setattr(settings, "email_from", "noreply@metalpro-industrial.com")
            monkeypatch.setattr(httpx, "AsyncClient", _FakeAsyncClient)
            res2 = await client.post(
                "/api/v1/admin/mail-settings/test-resend", headers=headers, json=body
            )
            assert res2.status_code == 200, res2.text
            assert res2.json()["ok"] is True
            assert "Resend API" in res2.json()["message"]
            assert len(_FakeAsyncClient.calls) == 1

            # API answers 4xx -> surfaced as ok=False (no 500 to the browser)
            _FakeAsyncClient.response = _FakeResponse(
                status_code=400, text='{"message":"Invalid from"}'
            )
            res3 = await client.post(
                "/api/v1/admin/mail-settings/test-resend", headers=headers, json=body
            )
            assert res3.status_code == 200, res3.text
            assert res3.json()["ok"] is False
            assert "Resend delivery failed" in res3.json()["message"]
    finally:
        # Return pooled connections before later tests GC their transports
        # (an unclosed proactor socket elsewhere fails the suite as an
        # unraisable ResourceWarning).
        await engine.dispose()


def test_mail_ready_accepts_resend_even_with_smtp_disabled(monkeypatch):
    monkeypatch.setattr(settings, "resend_api_key", "")
    assert mail.mail_ready(_cfg(enabled=False, host="")) is False
    assert mail.mail_ready(_cfg(enabled=True, host="smtp.example.com")) is True

    monkeypatch.setattr(settings, "resend_api_key", "re_test_key_123")
    assert mail.mail_ready(_cfg(enabled=False, host="")) is True
