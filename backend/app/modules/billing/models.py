"""billing module — unified billings + items + payments (point C, sample 3).

Summary lines on the printed form map to:
  1.0 total accomplishment to date -> sum(billing_items.todate_amount) at issue
  2.0 recoupment of DP             -> billings.downpayment_recoupment
  3.0 / 4.0 progress billing #N    -> prior billings in sequence
  5.0 total due this billing       -> billings.net_amount
"""

import uuid
from datetime import date
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import Date, ForeignKey, Index, Integer, Numeric, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.shared.base import SoftDeleteMixin, TimestampMixin, UUIDPkMixin


class BillingType(StrEnum):
    DOWNPAYMENT = "downpayment"
    PROGRESS = "progress"
    FINAL = "final"
    RETENTION_RELEASE = "retention_release"


class BillingStatus(StrEnum):
    DRAFT = "draft"
    ISSUED = "issued"
    APPROVED = "approved"
    VOID = "void"


class PaymentMethod(StrEnum):
    BANK_TRANSFER = "bank_transfer"
    CASH = "cash"
    CHECK = "check"
    EWALLET = "ewallet"


class Billing(Base, UUIDPkMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "billings"
    __table_args__ = (
        # At most ONE live (non-void) document per number. Voided rows keep
        # their number for the audit trail while a replacement may reuse the
        # single-instance formats (DP-2026-0001, FB-2026-0001, RR-2026-0001).
        # Soft-deleted drafts keep their number too (D5 — sequences never
        # reuse numbers, so restore never collides).
        Index(
            "uq_billings_no_live",
            "billing_no",
            unique=True,
            postgresql_where=text("status <> 'void'"),
        ),
        # Bin scans: WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC.
        Index(
            "idx_billings_deleted_at",
            "deleted_at",
            postgresql_where=text("deleted_at IS NOT NULL"),
        ),
    )

    billing_no: Mapped[str] = mapped_column(String(30), nullable=False)
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False, index=True
    )
    billing_type: Mapped[str] = mapped_column(String(20), nullable=False, index=True)
    sequence_no: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    billing_date: Mapped[date] = mapped_column(Date, nullable=False)
    period_start: Mapped[date | None] = mapped_column(Date)
    period_end: Mapped[date | None] = mapped_column(Date)
    percentage_accomplished: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    # --- DP / retention (sample 3 summary) ---
    downpayment_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    downpayment_recoupment: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    retention_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    # --- frozen money snapshots at issue ---
    subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    vat_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    withholding_tax: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    net_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    # --- workflow ---
    status: Mapped[str] = mapped_column(
        String(20), default=BillingStatus.DRAFT, nullable=False, index=True
    )
    prepared_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
    evaluated_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
    approved_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
    issued_at: Mapped[date | None] = mapped_column(Date)
    voided_at: Mapped[date | None] = mapped_column(Date)
    void_reason: Mapped[str | None] = mapped_column(Text)

    items: Mapped[list["BillingItem"]] = relationship(
        back_populates="billing", cascade="all, delete-orphan", order_by="BillingItem.line_no"
    )
    payments: Mapped[list["Payment"]] = relationship(
        back_populates="billing", cascade="all, delete-orphan"
    )


class BillingItem(Base, UUIDPkMixin, TimestampMixin):
    """Every numeric column is a FROZEN snapshot taken when the billing is issued."""

    __tablename__ = "billing_items"

    billing_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("billings.id"), nullable=False, index=True
    )
    line_no: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    # CONTRACT group
    contract_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("0"))
    unit: Mapped[str] = mapped_column(String(20), default="pcs")
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    contract_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    weight_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    # THIS PERIOD group
    period_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("0"))
    period_acc_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    period_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    period_weight_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    # PREVIOUS group
    prev_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("0"))
    prev_acc_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    prev_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    prev_weight_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    # TODATE group
    todate_qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("0"))
    todate_acc_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))
    todate_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    todate_weight_percent: Mapped[Decimal] = mapped_column(Numeric(6, 2), default=Decimal("0"))

    billing: Mapped["Billing"] = relationship(back_populates="items")


class Payment(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "payments"

    billing_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("billings.id"), nullable=False, index=True
    )
    payment_date: Mapped[date] = mapped_column(Date, nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    reference_no: Mapped[str | None] = mapped_column(String(100))
    method: Mapped[str] = mapped_column(String(20), default=PaymentMethod.BANK_TRANSFER)
    remarks: Mapped[str | None] = mapped_column(Text)
    received_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )

    billing: Mapped["Billing"] = relationship(back_populates="payments")
