"""users module — staff accounts with RBAC roles (point 3)."""

from datetime import datetime
from enum import StrEnum

from sqlalchemy import Boolean, DateTime, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import TimestampMixin, UUIDPkMixin


class UserRole(StrEnum):
    ADMIN = "admin"
    SALES_ESTIMATOR = "sales_estimator"
    ENGINEER = "engineer"
    PROJECT_MANAGER = "project_manager"
    FINANCE = "finance"
    VIEWER = "viewer"


class User(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "users"

    email: Mapped[str] = mapped_column(String(254), unique=True, nullable=False, index=True)
    password_hash: Mapped[str] = mapped_column(String(255), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    role: Mapped[str] = mapped_column(
        String(30), default=UserRole.VIEWER, nullable=False, index=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    mfa_secret_enc: Mapped[str | None] = mapped_column(String(500))
    last_login: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
