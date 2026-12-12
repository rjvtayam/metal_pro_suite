"""coc module — Certificate of Completion (sample format 1, point E).

3-page A4 landscape document: cover (details + first scope row), scope page,
Annex A photo documentation. Issued/signed rows are immutable — void only.
"""

import uuid
from datetime import date
from enum import StrEnum

from sqlalchemy import Date, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.db import Base
from app.shared.base import SoftDeleteMixin, TimestampMixin, UUIDPkMixin


class CertificateStatus(StrEnum):
    DRAFT = "draft"
    ISSUED = "issued"
    SIGNED = "signed"
    VOID = "void"


class CocCertificate(Base, UUIDPkMixin, TimestampMixin, SoftDeleteMixin):
    __tablename__ = "coc_certificates"
    __table_args__ = (
        # Bin scans: WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC.
        # Issued/signed rows are never soft-deleted (D2) — only drafts land here.
        Index(
            "idx_coc_certificates_deleted_at",
            "deleted_at",
            postgresql_where=text("deleted_at IS NOT NULL"),
        ),
    )

    coc_no: Mapped[str] = mapped_column(String(20), unique=True, nullable=False)
    project_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("projects.id"), nullable=False, index=True
    )
    subject: Mapped[str] = mapped_column(String(500), nullable=False)
    po_number: Mapped[str | None] = mapped_column(String(100))
    issue_date: Mapped[date | None] = mapped_column(Date)
    completion_date: Mapped[date | None] = mapped_column(Date)
    # client snapshot at issue
    client_name_snapshot: Mapped[str | None] = mapped_column(String(300))
    client_address_snapshot: Mapped[str | None] = mapped_column(Text)
    certification_text: Mapped[str | None] = mapped_column(Text)
    # lifecycle — never hard-delete (point E)
    status: Mapped[str] = mapped_column(
        String(20), default=CertificateStatus.DRAFT, nullable=False, index=True
    )
    voided_at: Mapped[date | None] = mapped_column(Date)
    void_reason: Mapped[str | None] = mapped_column(Text)
    # sign-off metadata
    prepared_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id")
    )
    prepared_by_name: Mapped[str | None] = mapped_column(String(200))
    verified_by_name: Mapped[str | None] = mapped_column(String(200))
    verified_by_position: Mapped[str | None] = mapped_column(String(200))
    verified_at: Mapped[date | None] = mapped_column(Date)
    issued_at: Mapped[date | None] = mapped_column(Date)

    scope_rows: Mapped[list["CocScopeRow"]] = relationship(
        back_populates="coc", cascade="all, delete-orphan", order_by="CocScopeRow.line_no"
    )
    annex_photos: Mapped[list["CocAnnexPhoto"]] = relationship(
        back_populates="coc", cascade="all, delete-orphan",
        order_by="CocAnnexPhoto.section, CocAnnexPhoto.sort_order",
    )


class CocScopeRow(Base, UUIDPkMixin, TimestampMixin):
    """Work Description | Before photo | After photo | Remarks."""

    __tablename__ = "coc_scope_rows"

    coc_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("coc_certificates.id"), nullable=False, index=True
    )
    line_no: Mapped[int] = mapped_column(Integer, nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    before_photo_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("media.id")
    )
    after_photo_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("media.id")
    )
    remarks: Mapped[str | None] = mapped_column(Text)

    coc: Mapped["CocCertificate"] = relationship(back_populates="scope_rows")


class CocAnnexPhoto(Base, UUIDPkMixin, TimestampMixin):
    """Annex A — FACILITY / AREA PHOTOS (4) + INSTALLATION PHOTOS (8)."""

    __tablename__ = "coc_annex_photos"

    coc_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), ForeignKey("coc_certificates.id"), nullable=False, index=True
    )
    section: Mapped[str] = mapped_column(String(20), nullable=False)  # facility | installation
    media_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), ForeignKey("media.id"))
    sort_order: Mapped[int] = mapped_column(Integer, default=0)

    coc: Mapped["CocCertificate"] = relationship(back_populates="annex_photos")
