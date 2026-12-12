"""warranty_acceptance module — Work Acceptance & Warranty Certificate
(sample format 2, point E).

A4 portrait, one page. NOTE: warranty_start_date / warranty_end_date are ADDED —
the sample format has no warranty period, which we flagged as a gap.
"""

import uuid
from datetime import date
from enum import StrEnum

from sqlalchemy import Date, ForeignKey, Index, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base
from app.shared.base import SoftDeleteMixin, TimestampMixin, UUIDPkMixin


class WacStatus(StrEnum):
    DRAFT = "draft"
    ISSUED = "issued"
    SIGNED = "signed"
    VOID = "void"


class WacCertificate(Base, UUIDPkMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "wac_certificates"
    __table_args__ = (
        # Bin scans: WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC.
        # Issued/signed rows are never soft-deleted (D2) — only drafts land here.
        Index(
            "idx_wac_certificates_deleted_at",
            "deleted_at",
            postgresql_where=text("deleted_at IS NOT NULL"),
        ),
    )

    wac_no: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False, index=True
    )
    # details table from the sample
    po_number: Mapped[str | None] = mapped_column(String(100))
    scope_of_supply: Mapped[str | None] = mapped_column(Text)
    customer_snapshot: Mapped[str | None] = mapped_column(String(300))
    network_no: Mapped[str | None] = mapped_column(String(100))
    location: Mapped[str | None] = mapped_column(String(500))
    completion_date: Mapped[date | None] = mapped_column(Date)
    # warranty period — ADDED (gap found in the sample)
    warranty_start_date: Mapped[date | None] = mapped_column(Date)
    warranty_end_date: Mapped[date | None] = mapped_column(Date)
    # lifecycle
    status: Mapped[str] = mapped_column(
        String(20), default=WacStatus.DRAFT, nullable=False, index=True
    )
    voided_at: Mapped[date | None] = mapped_column(Date)
    void_reason: Mapped[str | None] = mapped_column(Text)
    # two-sided sign-off
    certified_by_name: Mapped[str | None] = mapped_column(String(200))
    certified_by_position: Mapped[str | None] = mapped_column(String(200))
    accepted_by_name: Mapped[str | None] = mapped_column(String(200))
    accepted_by_position: Mapped[str | None] = mapped_column(String(200))
    accepted_by_org: Mapped[str | None] = mapped_column(String(300))
    accepted_at: Mapped[date | None] = mapped_column(Date)
    issued_at: Mapped[date | None] = mapped_column(Date)
