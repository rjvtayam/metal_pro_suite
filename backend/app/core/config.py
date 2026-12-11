"""Application configuration — secrets from env, never the repo."""

from functools import lru_cache

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore", case_sensitive=False
    )

    app_name: str = "metal-pro-suite"
    version: str = "0.1.0"
    env: str = "dev"
    debug: bool = True
    # Echo every SQL statement to the log. Off by default: it floods the console
    # on each request (Windows terminals render those writes slowly) and adds
    # per-query latency. Set DB_ECHO=true when debugging a query.
    db_echo: bool = False
    log_level: str = "INFO"
    api_prefix: str = "/api/v1"
    allowed_origins: list[str] = ["http://localhost:5173"]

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
    storage_public_base_url: str = ""
    # Local-disk fallback used while no bucket is configured (dev/self-host):
    # objects live under this directory, served at /media/{storage_key}.
    storage_local_dir: str = "storage"
    # Absolute base for media URLs embedded in rendered PDFs (the HTML render
    # has no origin, so a relative /media/... path would not resolve).
    internal_base_url: str = "http://127.0.0.1:8000"
    upload_max_bytes: int = 20 * 1024 * 1024  # 20 MB per uploaded file

    @property
    def is_production(self) -> bool:
        return self.env == "production"

    @field_validator("allowed_origins", mode="before")
    @classmethod
    def _parse_origins(cls, v):
        if isinstance(v, str):
            import json

            try:
                return json.loads(v)
            except (ValueError, TypeError):
                return [o.strip() for o in v.split(",") if o.strip()]
        return v


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
