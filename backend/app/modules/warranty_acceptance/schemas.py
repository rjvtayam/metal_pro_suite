"""wac schemas — Work Acceptance & Warranty Certificate (sample 2, spec §3.7).

Draft inputs are editable; issue snapshots the customer and sets the warranty
period (defaulted from the completion date — the sample has no warranty field,
which we flagged as a gap); sign records the customer's acceptance; void (with
reason) is the only post-issue mutation.
"""

from datetime import date, datetime
from uuid import UUID

from pydantic import Field, model_validator

from app.schemas.base import BaseSchema, BaseSchemaORM


class WacCreate(BaseSchema):
    project_id: UUID
    po_number: str | None = Field(default=None, max_length=100)
    scope_of_supply: str | None = None
    network_no: str | None = Field(default=None, max_length=100)
    location: str | None = Field(default=None, max_length=500)
    completion_date: date | None = None
    # warranty period — ADDED (missing from the sample)
    warranty_start_date: date | None = None
    warranty_end_date: date | None = None


class WacUpdate(BaseSchema):
    """Draft-only full replacement of the editable content."""

    po_number: str | None = Field(default=None, max_length=100)
    scope_of_supply: str | None = None
    network_no: str | None = Field(default=None, max_length=100)
    location: str | None = Field(default=None, max_length=500)
    completion_date: date | None = None
    warranty_start_date: date | None = None
    warranty_end_date: date | None = None


class WacIssue(BaseSchema):
    """issue: snapshot the customer, freeze dates + warranty period."""

    completion_date: date | None = None
    warranty_start_date: date | None = None
    warranty_end_date: date | None = None
    # Metal-Pro side (the sample's "Certified By" block) — defaults to the actor
    certified_by_name: str | None = Field(default=None, max_length=200)
    certified_by_position: str | None = Field(default=None, max_length=200)


class WacSign(BaseSchema):
    """sign: the customer's "Accepted By" block."""

    accepted_by_name: str = Field(min_length=1, max_length=200)
    accepted_by_position: str | None = Field(default=None, max_length=200)
    accepted_by_org: str | None = Field(default=None, max_length=300)


class VoidRequest(BaseSchema):
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _reason_not_blank(self):
        if not self.reason.strip():
            raise ValueError("Void reason cannot be blank")
        return self


class WacOut(BaseSchemaORM):
    id: UUID
    wac_no: str
    project_id: UUID
    po_number: str | None = None
    scope_of_supply: str | None = None
    customer_snapshot: str | None = None
    network_no: str | None = None
    location: str | None = None
    completion_date: date | None = None
    warranty_start_date: date | None = None
    warranty_end_date: date | None = None
    status: str
    voided_at: date | None = None
    void_reason: str | None = None
    certified_by_name: str | None = None
    certified_by_position: str | None = None
    accepted_by_name: str | None = None
    accepted_by_position: str | None = None
    accepted_by_org: str | None = None
    accepted_at: date | None = None
    issued_at: date | None = None
    created_at: datetime


class WacListOut(BaseSchemaORM):
    id: UUID
    wac_no: str
    project_id: UUID
    customer_snapshot: str | None = None
    status: str
    completion_date: date | None = None
    warranty_end_date: date | None = None
    created_at: datetime
