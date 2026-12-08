"""quotations schemas — revisions (QT-2026-0001-R1/R2) + variation type.

Money fields are Decimal end to end; items are validated here and amounts are
recomputed in the service (never trusted from the client).
"""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field

from app.modules.quotations.models import QuotationStatus, QuotationType
from app.schemas.base import BaseSchema, BaseSchemaORM


class QuotationItemIn(BaseSchema):
    description: str = Field(min_length=1, max_length=2000)
    qty: Decimal = Field(default=Decimal("1"), gt=0)
    unit: str = Field(default="pcs", max_length=20)
    unit_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    weight_percent: Decimal | None = Field(default=None, ge=0, le=100)
    category: str | None = Field(default=None, max_length=60)
    line_no: int | None = Field(default=None, ge=1)


class QuotationCreate(BaseSchema):
    project_id: UUID
    type: QuotationType = QuotationType.ORIGINAL
    issue_date: date | None = None  # document date carried in by an Excel import
    valid_until: date | None = None
    po_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None
    # document header snapshot (Excel import passes these; manual create may omit)
    client_ref_no: str | None = Field(default=None, max_length=60)
    client_attention: str | None = Field(default=None, max_length=120)
    client_cc: str | None = Field(default=None, max_length=120)
    lead_time_text: str | None = Field(default=None, max_length=200)
    payment_terms: str | None = Field(default=None, max_length=200)
    validity_terms: str | None = Field(default=None, max_length=300)
    figure_caption: str | None = None
    items: list[QuotationItemIn] = Field(min_length=1, max_length=500)


class QuotationUpdate(BaseSchema):
    """Draft-only edit: replaces the whole line-item set."""

    valid_until: date | None = None
    po_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None
    items: list[QuotationItemIn] = Field(min_length=1, max_length=500)


class QuotationItemOut(BaseSchemaORM):
    id: UUID
    line_no: int
    description: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    amount: Decimal
    weight_percent: Decimal | None = None
    category: str | None = None


class QuotationOut(BaseSchemaORM):
    id: UUID
    quotation_no: str
    project_id: UUID
    revision_number: int
    parent_quotation_id: UUID | None = None
    is_approved_baseline: bool
    type: str
    status: str
    issue_date: date | None = None
    valid_until: date | None = None
    client_name_snapshot: str | None = None
    po_number: str | None = None
    subtotal: Decimal
    vat_amount: Decimal
    total_amount: Decimal
    notes: str | None = None
    # document header snapshot (Excel export renders these)
    client_ref_no: str | None = None
    client_attention: str | None = None
    client_cc: str | None = None
    lead_time_text: str | None = None
    payment_terms: str | None = None
    validity_terms: str | None = None
    figure_caption: str | None = None
    # True when the original working .xlsx is stored (Detailed export available)
    has_source_file: bool = False
    created_at: datetime
    items: list[QuotationItemOut] = Field(default_factory=list)


class QuotationListOut(BaseSchemaORM):
    """List rows without items (avoids shipping full line-item sets)."""

    id: UUID
    quotation_no: str
    project_id: UUID
    revision_number: int
    is_approved_baseline: bool
    type: str
    status: str
    issue_date: date | None = None
    valid_until: date | None = None
    client_name_snapshot: str | None = None
    subtotal: Decimal
    vat_amount: Decimal
    total_amount: Decimal
    created_at: datetime


class AcceptResult(BaseSchema):
    quotation_id: UUID
    quotation_no: str
    status: str
    project_contract_amount: Decimal
    project_status: str


class QuotationStatusUpdate(BaseSchema):
    status: QuotationStatus  # only reject/expiry transitions come through here
