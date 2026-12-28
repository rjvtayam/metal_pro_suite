"""Production config guard (docs/UPGRADE_PLAN.md S6 / C5).

Startup must fail — not warn — when env=production is combined with the
development defaults shipped in .env.example.
"""

import pytest
from pydantic import ValidationError

from app.core.config import Settings

GOOD = {
    "env": "production",
    "jwt_secret": "4f9c1d2e7a5b8c3d6e0f1a2b3c4d5e6f",  # 32 hex chars
    "allowed_origins": ["https://suite.example.com"],
    "allowed_hosts": ["suite.example.com", "api.example.com"],
    "database_url": (
        "postgresql+asyncpg://metalpro_app:strong-pass@db:5432/metalpro_suite"
        "?sslmode=require"
    ),
    "internal_base_url": "https://api.example.com",
    "frontend_base_url": "https://app.example.com",
    # Plan D5: production always has real object storage (no local-disk mode).
    "storage_endpoint": "https://objectstorage.example.com",
    "storage_bucket": "uploads",
    "storage_access_key": "test-access-key",
    "storage_secret_key": "test-secret-key",
    "storage_region": "ap-southeast-1",
}


def _prod(**overrides) -> Settings:
    return Settings(_env_file=None, **{**GOOD, **overrides})


def test_good_production_config_boots():
    settings = _prod()
    assert settings.is_production
    assert settings.debug is False


def test_debug_defaults_to_false():
    assert Settings(_env_file=None).debug is False


@pytest.mark.parametrize(
    "overrides, fragment",
    [
        ({"jwt_secret": "dev-only-secret-change-me"}, "JWT_SECRET"),
        ({"jwt_secret": "change-me-in-production"}, "JWT_SECRET"),
        ({"jwt_secret": "short"}, "JWT_SECRET"),
        ({"debug": True}, "DEBUG"),
        ({"allowed_origins": ["http://localhost:5173"]}, "ALLOWED_ORIGINS"),
        ({"allowed_origins": ["*"]}, "ALLOWED_ORIGINS"),
        ({"allowed_hosts": ["*"]}, "ALLOWED_HOSTS"),
        ({"allowed_hosts": ["localhost"]}, "ALLOWED_HOSTS"),
        (
            {
                "database_url": "postgresql+asyncpg://metalpro:metalpro@localhost:5432/metalpro_suite"
            },
            "DATABASE_URL",
        ),
        # TLS is mandatory on the production database (plan D2).
        (
            {
                "database_url": (
                    "postgresql+asyncpg://metalpro_app:strong-pass@db:5432/metalpro_suite"
                )
            },
            "sslmode=require",
        ),
        (
            {
                "storage_bucket": "bucket",
                "storage_access_key": "",
                "storage_secret_key": "",
            },
            "STORAGE_ACCESS_KEY",
        ),
        # No storage at all = silent local-disk fallback = data loss on
        # redeploy (H9) — production must refuse to boot.
        (
            {
                "storage_endpoint": "",
                "storage_bucket": "",
                "storage_access_key": "",
                "storage_secret_key": "",
            },
            "STORAGE_ENDPOINT",
        ),
        ({"internal_base_url": "http://127.0.0.1:8000"}, "INTERNAL_BASE_URL"),
        ({"frontend_base_url": "http://localhost:5173"}, "FRONTEND_BASE_URL"),
    ],
)
def test_production_rejects_dev_defaults(overrides, fragment):
    with pytest.raises(ValidationError) as exc:
        _prod(**overrides)
    assert fragment in str(exc.value)


@pytest.mark.parametrize("spelling", ["production", "Production", " PROD ", "prod"])
def test_production_env_spelling_never_disables_the_guard(spelling):
    """ENV=Production / ENV=prod must still run the guard (M2 fail-open fix)."""
    assert _prod(env=spelling).is_production


def test_dev_keeps_permissive_defaults():
    """The guard must not make local development harder."""
    settings = Settings(_env_file=None)
    assert settings.jwt_secret  # placeholder allowed outside production
    assert settings.allowed_hosts == ["*"]


def test_list_settings_accept_json_and_csv():
    """Env files carry JSON arrays; compose/inline envs often use CSV."""
    settings = Settings(
        _env_file=None,
        allowed_hosts='["suite.example.com", "api.example.com"]',
        allowed_origins="https://a.example.com, https://b.example.com",
    )
    assert settings.allowed_hosts == ["suite.example.com", "api.example.com"]
    assert settings.allowed_origins == ["https://a.example.com", "https://b.example.com"]


def test_database_url_translates_libpq_ssl_params_for_asyncpg():
    """Managed Postgres URLs (bare scheme + ?sslmode=require&channel_binding=…)
    must not crash asyncpg.connect — SQLAlchemy forwards the query string as
    kwargs and resolves the driver from the scheme alone."""
    neon = (
        "postgres://user:pass@ep-xyz.ap-southeast-1.aws.neon.tech"
        "/metalpro_suite?channel_binding=require&sslmode=require"
    )
    translated = Settings(_env_file=None, database_url=neon).database_url
    assert translated.startswith("postgresql+asyncpg://")
    assert translated.endswith("?ssl=require")
    assert "channel_binding" not in translated
    assert "sslmode=" not in translated

    # postgresql:// (still no driver) normalizes the same way
    bare = Settings(
        _env_file=None,
        database_url="postgresql://u:p@h/db?sslmode=require",
    ).database_url
    assert bare == "postgresql+asyncpg://u:p@h/db?ssl=require"

    # an explicit ssl= already carries the intent -> duplicate sslmode= dropped
    both = Settings(
        _env_file=None,
        database_url="postgresql+asyncpg://u:p@h/db?sslmode=require&ssl=verify-full",
    )
    assert both.database_url == "postgresql+asyncpg://u:p@h/db?ssl=verify-full"

    # plain URLs pass through untouched; non-SSL modes translate too
    plain = Settings(_env_file=None, database_url="postgresql+asyncpg://u:p@h/db")
    assert plain.database_url == "postgresql+asyncpg://u:p@h/db"
    disabled = Settings(
        _env_file=None,
        database_url="postgresql+asyncpg://u:p@h/db?sslmode=disable",
    )
    assert disabled.database_url == "postgresql+asyncpg://u:p@h/db?ssl=disable"


def test_allowed_origins_and_hosts_normalize_trailing_slashes_and_schemes():
    s = Settings(
        _env_file=None,
        allowed_origins='["https://metalpro.vercel.app/"]',
        allowed_hosts='["https://metalpro-api.onrender.com/"]',
    )
    assert s.allowed_origins == ["https://metalpro.vercel.app"]
    assert s.allowed_hosts == ["metalpro-api.onrender.com"]


def test_resend_without_sender_rejected_in_production():
    with pytest.raises(ValidationError) as exc:
        _prod(resend_api_key="re_live_123", email_from="", smtp_from_email="")
    assert "EMAIL_FROM" in str(exc.value)
