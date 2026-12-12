"""Auth throttling (docs/UPGRADE_PLAN.md S2).

The limiter is deterministic when given an explicit clock, so the window math
is tested without sleeping; the HTTP test proves the routes are wired and that
429 responses still use the error envelope + Retry-After.
"""

import pytest
from fastapi.testclient import TestClient

from app.core import ratelimit
from app.core.config import settings
from app.core.exceptions import PermissionDeniedError, RateLimitedError, UnauthorizedError
from app.core.ratelimit import RateLimiter
from app.main import create_app

PAYLOAD = {"email": "tech@metalpro.ph", "password": "wrong-password"}


@pytest.fixture(autouse=True)
def _fresh_limiter():
    ratelimit.limiter.reset()
    yield
    ratelimit.limiter.reset()


def test_allows_up_to_limit_then_blocks():
    lim = RateLimiter()
    for i in range(3):
        lim.hit("k", 3, 60, now=100.0 + i)
    with pytest.raises(RateLimitedError) as exc:
        lim.hit("k", 3, 60, now=103.0)
    assert exc.value.retry_after == 58  # oldest hit at t=100 expires at t=160


def test_window_slides_forward():
    lim = RateLimiter()
    lim.hit("k", 2, 60, now=0.0)
    lim.hit("k", 2, 60, now=10.0)
    with pytest.raises(RateLimitedError):
        lim.hit("k", 2, 60, now=20.0)
    lim.hit("k", 2, 60, now=61.0)  # first hit aged out


def test_failure_budget_only_counts_recorded_attempts():
    lim = RateLimiter()
    for _ in range(5):
        lim.check("account", 2, 900, now=0.0)  # checks alone never consume
    lim.record("account", now=0.0)
    lim.record("account", now=1.0)
    with pytest.raises(RateLimitedError):
        lim.check("account", 2, 900, now=2.0)


def test_clear_reopens_the_budget():
    lim = RateLimiter()
    lim.record("account", now=0.0)
    lim.clear("account")
    lim.check("account", 1, 900, now=1.0)  # would raise if the hit survived


def test_disabled_limiter_is_a_noop(monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", False)
    lim = RateLimiter()
    for _ in range(50):
        lim.hit("k", 1, 60, now=0.0)


def test_login_route_locks_an_account_after_repeated_failures(monkeypatch):
    async def always_wrong(*args, **kwargs):
        raise PermissionDeniedError("Invalid email or password.")

    monkeypatch.setattr("app.modules.users.service.authenticate", always_wrong)

    with TestClient(create_app()) as client:
        for _ in range(settings.login_failures_per_account):
            res = client.post("/api/v1/auth/login", json=PAYLOAD)
            assert res.status_code == 403, res.text

        blocked = client.post("/api/v1/auth/login", json=PAYLOAD)
        assert blocked.status_code == 429
        assert blocked.headers["Retry-After"].isdigit()
        body = blocked.json()["error"]
        assert body["code"] == "rate_limited"
        assert "request_id" in body


def test_login_ip_budget_is_per_address(monkeypatch):
    async def always_wrong(*args, **kwargs):
        raise PermissionDeniedError("Invalid email or password.")

    monkeypatch.setattr("app.modules.users.service.authenticate", always_wrong)

    with TestClient(create_app()) as client:
        for _ in range(settings.login_ip_per_min):
            # different accounts, so the per-account budget never trips
            client.post("/api/v1/auth/login", json={**PAYLOAD, "email": f"u{_}@example.com"})
        res = client.post("/api/v1/auth/login", json={**PAYLOAD, "email": "last@example.com"})
        assert res.status_code == 429


def test_reset_password_is_throttled(monkeypatch):
    async def bad_token(*args, **kwargs):
        raise UnauthorizedError("Invalid or expired password reset token.")

    monkeypatch.setattr("app.modules.users.service.reset_password_with_token", bad_token)

    body = {"token": "not-a-real-token-000", "new_password": "Sup3r-secret-pass"}
    with TestClient(create_app()) as client:
        codes = [
            client.post("/api/v1/auth/reset-password", json=body).status_code
            for _ in range(settings.reset_password_per_hour + 1)
        ]
    assert codes[-1] == 429
    assert all(c == 401 for c in codes[:-1])
