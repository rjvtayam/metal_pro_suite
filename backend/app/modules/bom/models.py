"""bom module — header + items (point B): multiple BOMs per project."""

import uuid
from decimal import Decimal
from enum import StrEnum

from sqlalchemy import ForeignKey, Integer, Numeric, String, Text, UniqueConstraint
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.shared.base import TimestampMixin, UUIDPkMixin


class BomType(StrEnum):
    ESTIMATING = "estimating"
    FABRICATION = "fabrication"


class BomStatus(StrEnum):
    DRAFT = "draft"
    RELEASED = "released"
    SUPERSEDED = "superseded"


class Bom(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "boms"
    __table_args__ = (
        # version = max(version)+1 per (project, type) is race-prone without
        # this — the UNIQUE backstop turns a lost race into a clean 409.
        UniqueConstraint("project_id", "bom_type", "version", name="uq_bom_version"),
    )

    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False, index=True
    )
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    bom_type: Mapped[str] = mapped_column(String(20), default=BomType.ESTIMATING, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20), default=BomStatus.DRAFT, nullable=False, index=True
    )
    notes: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[uuid.UUID | None] = mapped_column(UUID(as_uuid=True), ForeignKey("users.id"))

    items: Mapped[list["BomItem"]] = relationship(
        back_populates="bom", cascade="all, delete-orphan", order_by="BomItem.line_no"
    )


class BomItem(Base, UUIDPkMixin, TimestampMixin):
    __tablename__ = "bom_items"

    bom_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("boms.id"), nullable=False, index=True
    )
    line_no: Mapped[int] = mapped_column(Integer, nullable=False)
    item_code: Mapped[str | None] = mapped_column(String(60))
    description: Mapped[str] = mapped_column(Text, nullable=False)
    qty: Mapped[Decimal] = mapped_column(Numeric(14, 3), default=Decimal("1"))
    unit: Mapped[str] = mapped_column(String(20), default="pcs")
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), default=Decimal("0.00"))
    phase: Mapped[str | None] = mapped_column(String(60))  # cutting | forming | welding | coating

    bom: Mapped["Bom"] = relationship(back_populates="items")
