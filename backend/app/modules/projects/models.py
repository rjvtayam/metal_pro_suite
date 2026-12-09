"""projects module — the lifecycle anchor (Option 1, point A)."""

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import DateTime, ForeignKey, Index, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import SoftDeleteMixin, TimestampMixin, UUIDPkMixin


class ProjectStatus(StrEnum):
    INQUIRY = "inquiry"
    QUOTING = "quoting"
    AWARDED = "awarded"
    IN_PROGRESS = "in_progress"
    COMPLETED = "completed"
    CANCELLED = "cancelled"


class Project(Base, UUIDPkMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "projects"
    __table_args__ = (
        Index(
            "uq_projects_code_live",
            "project_code",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    project_code: Mapped[str] = mapped_column(String(20), nullable=False)
    client_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("clients.id"), nullable=False, index=True
    )
    cover_media_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("media.id"), nullable=True
    )
    subject: Mapped[str] = mapped_column(String(500), nullable=False)
    location: Mapped[str | None] = mapped_column(String(500))
    network_no: Mapped[str | None] = mapped_column(String(100))  # from WAC sample
    po_number: Mapped[str | None] = mapped_column(String(100))  # from COC/WAC samples
    status: Mapped[str] = mapped_column(
        String(20), default=ProjectStatus.INQUIRY, nullable=False, index=True
    )
    contract_amount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0.00"), nullable=False
    )
    currency: Mapped[str] = mapped_column(String(3), default="PHP", nullable=False)
    notes: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    completion_date: Mapped[date | None] = mapped_column()
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"))
