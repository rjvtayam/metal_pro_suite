"""billing schemas — unified progress/final billing (spec §3.6, sample 3).

Client input is limited to the THIS PERIOD columns and header fields;
CONTRACT / PREVIOUS / TODATE columns and every money snapshot are computed
server-side and frozen at issue.
"""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field

from app.modules.billing.models import BillingType, PaymentMethod
from app.schemas.base import BaseSchema, BaseSchemaORM


class BillingItemIn(BaseSchema):
    """THIS PERIOD input for one contract line (draft only)."""

    line_no: int = Field(ge=1)
    period_qty: Decimal = Field(default=Decimal("0"), ge=0)
    period_acc_percent: Decimal = Field(default=Decimal("0"), ge=0, le=100)
    period_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    period_weight_percent: Decimal = Field(default=Decimal("0"), ge=0, le=100)


class BillingCreate(BaseSchema):
    project_id: UUID
    billing_type: BillingType
    billing_date: date
    period_start: date | None = None
    period_end: date | None = None
    percentage_accomplished: Decimal | None = Field(default=None, ge=0, le=100)
    # downpayment billing only — seeds the single "Downpayment" line
    downpayment_amount: Decimal | None = Field(default=None, ge=0)
    # retention_release only — seeds the single "Retention release" line
    retention_release_amount: Decimal | None = Field(default=None, ge=0)
    # progress/final: omitted -> contract lines copied from the approved
    # baseline quotation; provide explicit lines to override
    items: list[BillingItemIn] | None = None


class BillingItemsUpdate(BaseSchema):
    """PUT body: full THIS PERIOD replacement for the given contract lines."""

    items: list[BillingItemIn] = Field(min_length=1, max_length=500)


class BillingHeaderUpdate(BaseSchema):
    """Draft-only header edits."""

    billing_date: date | None = None
    period_start: date | None = None
    period_end: date | None = None
    percentage_accomplished: Decimal | None = Field(default=None, ge=0, le=100)
    downpayment_recoupment: Decimal | None = Field(default=None, ge=0)
    retention_amount: Decimal | None = Field(default=None, ge=0)
    withholding_tax: Decimal | None = Field(default=None, ge=0)


class BillingItemOut(BaseSchemaORM):
    id: UUID
    line_no: int
    description: str
    contract_qty: Decimal
    unit: str
    unit_price: Decimal
    contract_amount: Decimal
    weight_percent: Decimal
    period_qty: Decimal
    period_acc_percent: Decimal
    period_amount: Decimal
    period_weight_percent: Decimal
    prev_qty: Decimal
    prev_acc_percent: Decimal
    prev_amount: Decimal
    prev_weight_percent: Decimal
    todate_qty: Decimal
    todate_acc_percent: Decimal
    todate_amount: Decimal
    todate_weight_percent: Decimal


class PaymentOut(BaseSchemaORM):
    id: UUID
    payment_date: date
    amount: Decimal
    reference_no: str | None = None
    method: str
    remarks: str | None = None


class BillingOut(BaseSchemaORM):
    id: UUID
    billing_no: str
    project_id: UUID
    billing_type: str
    sequence_no: int
    billing_date: date
    period_start: date | None = None
    period_end: date | None = None
    percentage_accomplished: Decimal
    downpayment_amount: Decimal
    downpayment_recoupment: Decimal
    retention_amount: Decimal
    subtotal: Decimal
    vat_amount: Decimal
    withholding_tax: Decimal
    net_amount: Decimal
    status: str
    issued_at: date | None = None
    voided_at: date | None = None
    void_reason: str | None = None
    created_at: datetime
    items: list[BillingItemOut] = Field(default_factory=list)
    payments: list[PaymentOut] = Field(default_factory=list)


class PaymentCreate(BaseSchema):
    payment_date: date
    amount: Decimal = Field(gt=0)
    reference_no: str | None = Field(default=None, max_length=100)
    method: PaymentMethod = PaymentMethod.BANK_TRANSFER
    remarks: str | None = None


class VoidRequest(BaseSchema):
    reason: str = Field(min_length=3, max_length=500)


class LedgerRow(BaseSchema):
    project_id: UUID
    project_code: str
    client_name: str = ""
    project_status: str = ""
    subject: str
    contract_amount: Decimal
    billed_amount: Decimal
    collected_amount: Decimal
    outstanding_amount: Decimal
