"""Application configuration — secrets from env, never the repo."""

from functools import lru_cache
from typing import Literal

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Values shipped in .env.example / committed defaults. Startup refuses them in
# production (see Settings._guard_production).
_PLACEHOLDER_SECRETS = {
    "dev-only-secret-change-me",
    "change-me-in-production",
    "changeme",
    "secret",
    "your-secret-here",
}


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    app_name: str = "metal-pro-suite"
    version: str = "0.1.0"
    env: str = "dev"
    debug: bool = False
    # Echo every SQL statement to the log. Off by default: it floods the console
    # on each request (Windows terminals render those writes slowly) and adds
    # per-query latency. Set DB_ECHO=true when debugging a query.
    db_echo: bool = False
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    allowed_origins: list[str] = ["http://localhost:5173"]
    # Host header allowlist. "*" is dev-only; production must name its hosts
    # (TrustedHostMiddleware rejects anything else with 400).
    allowed_hosts: list[str] = ["*"]
    # Trust cf-connecting-ip / x-real-ip only when a reverse proxy sets them.
    trust_proxy_headers: bool = False

    database_url: str = "postgresql+asyncpg://metalpro:metalpro@localhost:5432/metalpro_suite"
    redis_url: str = "redis://localhost:6379/0"

    jwt_secret: str = "dev-only-secret-change-me"
    jwt_algorithm: str = "HS256"
    access_token_ttl_min: int = 15
    refresh_token_ttl_days: int = 30

    # Object storage (R2/S3-compatible)
    storage_endpoint: str = ""
    storage_bucket: str = ""
    storage_access_key: str = ""
    storage_secret_key: str = ""
    # SigV4 region — "auto" for Cloudflare R2, the real region (e.g.
    # ap-southeast-1) for AWS S3-compatible endpoints such as Neon's.
    storage_region: str = "auto"
    storage_public_base_url: str = ""
    # Local-disk fallback used while no bucket is configured (dev/self-host):
    # objects live under this directory, served at /media/{storage_key}.
    storage_local_dir: str = "storage"
    # Absolute base for media URLs embedded in rendered PDFs (the HTML render
    # has no origin, so a relative /media/... path would not resolve).
    internal_base_url: str = "http://127.0.0.1:8000"
    upload_max_bytes: int = 20 * 1024 * 1024  # 20 MB per uploaded file

    # Auth throttling (per-process memory buckets; switch to Redis when running
    # more than one worker — Phase 2).
    rate_limit_enabled: bool = True
    login_ip_per_min: int = 20
    login_failures_per_account: int = 10  # per 15-minute window
    forgot_password_per_hour: int = 5
    reset_password_per_hour: int = 10

    # Outbound SMTP & SPA origin for emailed links
    frontend_base_url: str = "http://localhost:5173"
    # Playwright PDF pool: keep Chromium warm across renders on VMs/local hosts;
    # set PDF_KEEP_BROWSER_WARM=false on 512 MB containers (Render Free) to free RAM.
    pdf_keep_browser_warm: bool = True
    smtp_enabled: bool = False
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    smtp_username: str = ""
    smtp_password: str = ""
    # Owned domain (metalpro-industrial.com) — an unowned From domain fails
    # SPF/DKIM and lands in spam (plan Phase 5 / M7).
    smtp_from_email: str = "noreply@metalpro-industrial.com"
    smtp_from_name: str = "METAL-PRO Suite"

    # Phase 5 / D8: Resend HTTP API over port 443 — Render Free blocks SMTP
    # ports 25/465/587 entirely, so production mail cannot use smtplib.
    # Non-empty key switches dispatch_email to the API path; empty keeps the
    # SMTP path (self-hosted moves). Sender lives on a Resend-verified domain.
    resend_api_key: str = ""
    # "Display Name <addr>" or a bare address (e.g. noreply@metalpro-industrial.com).
    email_from: str = ""

    @property
    def is_production(self) -> bool:
        # Case-insensitive so the conventional ENVIRONMENT/ENV=Production
        # spelling cannot silently disable the guard below (M2).
        return self.env.strip().lower() in ("production", "prod")

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def _parse_origins(cls, v):
        if isinstance(v, str):
            import json

            try:
                raw = json.loads(v)
            except (ValueError, TypeError):
                raw = [o.strip() for o in v.split(",") if o.strip()]
        else:
            raw = v
        if isinstance(raw, list):
            return [
                str(item).strip().rstrip("/") or str(item).strip()
                for item in raw
                if str(item).strip()
            ]
        return raw

    @field_validator("allowed_hosts", mode="before")
    @classmethod
    def _parse_hosts(cls, v):
        items = cls._parse_origins(v)
        if not isinstance(items, list):
            return items
        cleaned: list[str] = []
        for raw in items:
            host = str(raw).strip()
            if "://" in host:
                from urllib.parse import urlparse

                host = urlparse(host).netloc or host
            # Keep portless hostname (e.g. strip accidental trailing slash/path)
            host = host.split("/", 1)[0].strip()
            if host:
                cleaned.append(host)
        return cleaned

    @field_validator("database_url", mode="after")
    @classmethod
    def _asyncpg_url(cls, v: str) -> str:
        """Normalize a managed-Postgres URL for the asyncpg driver.

        Managed Postgres (Neon) hands out `postgresql://…?sslmode=require&
        channel_binding=…`, but this app only ships asyncpg: without the
        driver suffix SQLAlchemy falls back to psycopg2 (ModuleNotFoundError)
        and the raw query params reach asyncpg.connect(), which takes `ssl=`
        and has no `channel_binding` — crashing the app and alembic at boot
        with TypeError. So: force the `+asyncpg` scheme, map `sslmode=X` to
        `ssl=X` (identical libpq semantics), and drop channel binding (no
        asyncpg equivalent). TLS itself is unchanged — asyncpg still encrypts
        exactly as sslmode=require asked.
        """
        if v.startswith("postgres://"):
            v = "postgresql+asyncpg://" + v[len("postgres://") :]
        elif v.startswith("postgresql://"):
            v = "postgresql+asyncpg://" + v[len("postgresql://") :]
        base, _, query = v.partition("?")
        if not query:
            return v
        params = [p for p in query.split("&") if p and not p.startswith("channel_binding=")]
        if any(p.startswith("sslmode=") for p in params):
            if any(p.startswith("ssl=") for p in params):
                # ssl= already carries the intent; sslmode= would be a duplicate
                # kwarg asyncpg rejects.
                params = [p for p in params if not p.startswith("sslmode=")]
            else:
                for i, param in enumerate(params):
                    if param.startswith("sslmode="):
                        params[i] = "ssl=" + param.partition("=")[2]
                        break
        return f"{base}?{'&'.join(params)}" if params else base

    @model_validator(mode="after")
    def _guard_production(self) -> "Settings":
        """Refuse to start in production with development defaults.

        A placeholder JWT secret or a localhost-only origin list turns a
        deployment mistake into a security incident; failing fast is cheaper.
        """
        if not self.is_production:
            return self

        problems: list[str] = []
        if self.jwt_secret.strip().lower() in _PLACEHOLDER_SECRETS or len(self.jwt_secret) < 32:
            problems.append(
                "JWT_SECRET must be a random value of at least 32 characters (openssl rand -hex 32)"
            )
        if self.debug:
            problems.append("DEBUG must be false")
        if self._is_dev_origin(self.allowed_origins):
            problems.append("ALLOWED_ORIGINS must list the real SPA origins, not localhost")
        if any(h in ("*", "localhost", "127.0.0.1") for h in self.allowed_hosts):
            problems.append("ALLOWED_HOSTS must name the public hosts (no '*' or localhost)")
        if "metalpro:metalpro@" in self.database_url:
            problems.append("DATABASE_URL must not use the bundled development credentials")
        if not self._requires_database_tls():
            problems.append(
                "DATABASE_URL must require TLS (append ?sslmode=require — plan D2 Neon)"
            )
        if not (
            self.storage_endpoint.strip()
            and self.storage_bucket.strip()
            and self.storage_access_key.strip()
            and self.storage_secret_key.strip()
        ):
            problems.append(
                "STORAGE_ENDPOINT/STORAGE_BUCKET/STORAGE_ACCESS_KEY/STORAGE_SECRET_KEY "
                "are required in production (plan D5 — no silent local-disk fallback, H9)"
            )
        if not self.internal_base_url.startswith("https://"):
            problems.append("INTERNAL_BASE_URL must be https:// in production")
        if not self.frontend_base_url.startswith("https://"):
            problems.append("FRONTEND_BASE_URL must be https:// in production")
        if self.smtp_enabled and not self.smtp_host.strip():
            problems.append("SMTP_HOST is required when SMTP_ENABLED is true")
        if self.resend_api_key.strip() and not (
            self.email_from.strip() or self.smtp_from_email.strip()
        ):
            problems.append("EMAIL_FROM is required when RESEND_API_KEY is set")
        if problems:
            raise ValueError(
                "Refusing to start with env=production:\n  - " + "\n  - ".join(problems)
            )
        return self

    @staticmethod
    def _is_dev_origin(origins: list[str]) -> bool:
        return any("localhost" in o or "127.0.0.1" in o or o.strip() == "*" for o in origins)

    def _requires_database_tls(self) -> bool:
        """True when the (already normalized) URL demands real TLS.

        The ``_asyncpg_url`` validator maps libpq ``sslmode=`` to asyncpg
        ``ssl=`` before this runs, so only the asyncpg spelling remains.
        ``require``/``verify-ca``/``verify-full`` encrypt; anything else —
        including a missing parameter — does not meet plan D2.
        """
        query = self.database_url.partition("?")[2]
        values = [
            p.partition("=")[2] for p in query.split("&") if p.startswith("ssl=")
        ]
        return any(v in ("require", "verify-ca", "verify-full") for v in values)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
