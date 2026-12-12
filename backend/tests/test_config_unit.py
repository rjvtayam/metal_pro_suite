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
    "database_url": "postgresql+asyncpg://metalpro_app:strong-pass@db:5432/metalpro_suite",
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
        ({"storage_bucket": "bucket"}, "STORAGE_ACCESS_KEY"),
    ],
)
def test_production_rejects_dev_defaults(overrides, fragment):
    with pytest.raises(ValidationError) as exc:
        _prod(**overrides)
    assert fragment in str(exc.value)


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
