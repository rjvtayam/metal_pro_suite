"""quotations module — revisions + variation types (point A/D)."""

import uuid
from datetime import date
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import (
    Boolean,
    Date,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.shared.base import SoftDeleteMixin, TimestampMixin, UUIDPkMixin


class QuotationType(StrEnum):
    ORIGINAL = "original"
    VARIATION = "variation"


class QuotationStatus(StrEnum):
    DRAFT = "draft"
    SENT = "sent"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    EXPIRED = "expired"
    SUPERSEDED = "superseded"


class Quotation(Base, UUIDPkMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "quotations"
    __table_args__ = (
        # Exactly ONE approved baseline per project among ORIGINAL quotations.
        # (A plain UNIQUE(project_id, is_approved_baseline) would also forbid
        # multiple non-baseline rows — only one `false` per project allowed.)
        # Variations never take the baseline flag; they bump contract_amount.
        Index(
            "uq_quot_baseline_original_per_project",
            "project_id",
            unique=True,
            postgresql_where=text(
                "is_approved_baseline AND type = 'original' AND deleted_at IS NULL"
            ),
        ),
    )

    # Full display number incl. revision suffix: QT-2026-0001-R1, QT-2026-0001-R2.
    # UNIQUE(document_number) is the numbering safety net (spec §1).
    quotation_no: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    project_id: Mapped[uuid.UUID] = mapped_column(  # NOT NULL — Option 1
        UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False, index=True
    )
    # --- revisions (3–5 per quote is normal) ---
    revision_number: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    parent_quotation_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("quotations.id")
    )
    is_approved_baseline: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    # --- change orders (point D) ---
    type: Mapped[str] = mapped_column(
        String(20), default=QuotationType.ORIGINAL, nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(20), default=QuotationStatus.DRAFT, nullable=False, index=True
    )
    # --- dates ---
    issue_date: Mapped[date | None] = mapped_column(Date)
    valid_until: Mapped[date | None] = mapped_column(Date)
    # --- client snapshot at issue (never re-derive from editable client rows) ---
    client_name_snapshot: Mapped[str | None] = mapped_column(String(300))
    client_address_snapshot: Mapped[str | None] = mapped_column(Text)
    client_tin_snapshot: Mapped[str | None] = mapped_column(String(30))
    po_number: Mapped[str | None] = mapped_column(String(100))
    # --- money snapshots (NUMERIC + Decimal, never float) ---
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    vat_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    # --- bookkeeping ---
    prepared_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
    notes: Mapped[str | None] = mapped_column(Text)
    # --- document header snapshot (Excel import; rendered by the export) ---
    # These mirror the printed header block of the house quotation workbook
    # (Ref No / Attention / CC / lead time / payment / validity / figure
    # caption) and are never re-derived from editable client rows.
    client_ref_no: Mapped[str | None] = mapped_column(String(60))
    client_attention: Mapped[str | None] = mapped_column(String(120))
    client_cc: Mapped[str | None] = mapped_column(String(120))
    lead_time_text: Mapped[str | None] = mapped_column(String(200))
    payment_terms: Mapped[str | None] = mapped_column(String(200))
    validity_terms: Mapped[str | None] = mapped_column(String(300))
    figure_caption: Mapped[str | None] = mapped_column(Text)

    items: Mapped[list["QuotationItem"]] = relationship(
        back_populates="quotation", cascade="all, delete-orphan", order_by="QuotationItem.line_no"
    )
    # Ephemeral request-scoped flag populated on detail fetch (not persisted).
    has_source_file: bool = False


class QuotationItem(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "quotation_items"

    quotation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("quotations.id"), nullable=False, index=True
    )
    line_no: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("1"))
    unit: Mapped[str] = mapped_column(String(20), default="pcs")
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    weight_percent: Mapped[Decimal | None] = mapped_column(Numeric(6, 2))  # AIA-style weighting
    category: Mapped[str | None] = mapped_column(String(60))  # laser | bend | weld | coat …

    quotation: Mapped["Quotation"] = relationship(back_populates="items")
