"""users module — staff accounts with RBAC roles (point 3)."""

import uuid
from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, ForeignKey, String
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import TimestampMixin, UUIDPkMixin


class UserRole(StrEnum):
    ADMIN = "admin"
    SALES_ESTIMATOR = "sales_estimator"
    ENGINEER = "engineer"
    PROJECT_MANAGER = "project_manager"
    FINANCE = "finance"
    FABRICATOR = "fabricator"


class User(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(
        String(30), default=UserRole.FABRICATOR, nullable=False, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    avatar_media_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("media.id", ondelete="SET NULL"), nullable=True
    )
    service_ended_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    service_end_reason: Mapped[str | None] = mapped_column(String(300), nullable=True)
    ended_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    mfa_secret_enc: Mapped[str | None] = mapped_column(String(500))
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class AuthSession(Base, UUIDPkMixin, TimestampMixin):
    """Server-side record of one issued refresh-token session (Tier 3A).

    The refresh JWT alone used to be self-sufficient: logout revoked nothing
    and a stolen refresh token stayed valid for its full 30 days. Each token
    is now bound to a row here (stored as a SHA-256 hash, never raw): refresh
    rotates the hash in place — so a replayed old token finds no row — and
    logout sets `revoked_at`, killing the session immediately.
    """

    __tablename__ = "auth_sessions"

    user_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    refresh_token_hash: Mapped[str] = mapped_column(
        String(64), unique=True, nullable=False, index=True
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
