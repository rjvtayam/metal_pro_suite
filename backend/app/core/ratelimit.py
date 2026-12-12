"""Auth throttling — sliding-window counters for sensitive endpoints.

Buckets live in process memory: one store shared by every request in the
worker. That is sufficient for the single-worker deployment the suite ships
with; when the API runs several workers or containers, back the store with
Redis so the budget is global (Phase 2 in docs/UPGRADE_PLAN.md).

Two shapes are needed:

* ``hit(key, limit, seconds)`` — a plain request budget (login per IP,
  forgot-password per IP/email). Every attempt counts.
* ``check`` + ``record`` — failure budgets (login per account): check before
  verifying the password, record only when the credentials are wrong, and
  ``clear`` on success so a legitimate user is never punished.
"""

import time
from collections import deque
from threading import Lock

from app.core.config import settings
from app.core.exceptions import RateLimitedError

# Forget expired buckets once the store grows past this size so a long-running
# process cannot leak memory through one-off keys (spoofed emails, new IPs).
_SWEEP_EVERY = 1024


class RateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = {}
        self._lock = Lock()
        self._ops = 0

    # -- internals ---------------------------------------------------------
    def _prune(self, bucket: deque[float], cutoff: float) -> None:
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()

    def _sweep(self, now: float, max_seconds: int) -> None:
        cutoff = now - max_seconds
        for key in [k for k, b in self._buckets.items() if not b or b[-1] <= cutoff]:
            self._buckets.pop(key, None)

    def _raise_if_full(self, bucket: deque[float], limit: int, seconds: int, now: float) -> None:
        if len(bucket) >= limit:
            retry_after = max(1, int(seconds - (now - bucket[0])) + 1)
            raise RateLimitedError(
                f"Too many attempts. Try again in {retry_after}s.", retry_after=retry_after
            )

    # -- public API --------------------------------------------------------
    def check(self, key: str, limit: int, seconds: int, *, now: float | None = None) -> None:
        """Raise 429 when ``key`` already reached ``limit`` inside the window."""
        if not settings.rate_limit_enabled or limit <= 0:
            return
        moment = time.monotonic() if now is None else now
        with self._lock:
            bucket = self._buckets.setdefault(key, deque())
            self._prune(bucket, moment - seconds)
            self._raise_if_full(bucket, limit, seconds, moment)

    def record(self, key: str, *, now: float | None = None) -> None:
        """Count one attempt (a failed login, a reset link request, …)."""
        if not settings.rate_limit_enabled:
            return
        moment = time.monotonic() if now is None else now
        with self._lock:
            self._buckets.setdefault(key, deque()).append(moment)
            self._ops += 1
            if self._ops % _SWEEP_EVERY == 0:
                self._sweep(moment, 3600)

    def hit(self, key: str, limit: int, seconds: int, *, now: float | None = None) -> None:
        """Check then record — a per-request budget."""
        self.check(key, limit, seconds, now=now)
        self.record(key, now=now)

    def clear(self, key: str) -> None:
        with self._lock:
            self._buckets.pop(key, None)

    def reset(self) -> None:
        """Drop every bucket (tests, and ops runbooks after a lockout storm)."""
        with self._lock:
            self._buckets.clear()
            self._ops = 0


limiter = RateLimiter()


# -- keys ------------------------------------------------------------------
# Every key is namespaced by purpose so a login budget cannot be burned by
# hitting forgot-password, and vice versa.


def login_ip_key(ip: str) -> str:
    return f"login:ip:{ip}"


def login_account_key(email: str) -> str:
    return f"login:account:{email.strip().lower()}"


def forgot_ip_key(ip: str) -> str:
    return f"forgot:ip:{ip}"


def forgot_account_key(email: str) -> str:
    return f"forgot:account:{email.strip().lower()}"


def reset_ip_key(ip: str) -> str:
    return f"reset:ip:{ip}"


# -- route helpers ---------------------------------------------------------


def throttle_login_attempt(ip: str) -> None:
    """Request budget per IP; failing logins also burn the account budget."""
    limiter.hit(login_ip_key(ip), settings.login_ip_per_min, 60)


def throttle_login_account(email: str) -> None:
    limiter.check(
        login_account_key(email),
        settings.login_failures_per_account,
        15 * 60,
    )


def record_login_failure(email: str) -> None:
    """Only failures burn the account budget; the IP budget counts requests."""
    limiter.record(login_account_key(email))


def clear_login_failures(email: str) -> None:
    limiter.clear(login_account_key(email))


def throttle_forgot_password(ip: str, email: str) -> None:
    """Reset-link requests are capped per IP and per email (silent 429)."""
    limiter.hit(forgot_ip_key(ip), settings.forgot_password_per_hour, 3600)
    limiter.hit(forgot_account_key(email), settings.forgot_password_per_hour, 3600)


def throttle_reset_password(ip: str) -> None:
    """Token guessing on /auth/reset-password is throttled per IP."""
    limiter.hit(reset_ip_key(ip), settings.reset_password_per_hour, 3600)
