"""projects schemas — the lifecycle anchor (Option 1)."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field

from app.modules.clients.schemas import ClientOut
from app.modules.projects.models import ProjectStatus
from app.schemas.base import BaseSchema, BaseSchemaORM


class ProjectCreate(BaseSchema):
    client_id: UUID
    subject: str = Field(min_length=2, max_length=500)
    location: str | None = Field(default=None, max_length=500)
    network_no: str | None = Field(default=None, max_length=100)
    po_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None
    cover_media_id: UUID | None = None  # display picture (uploaded image)


class ProjectUpdate(BaseSchema):
    subject: str | None = Field(default=None, min_length=2, max_length=500)
    location: str | None = Field(default=None, max_length=500)
    network_no: str | None = Field(default=None, max_length=100)
    po_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None
    cover_media_id: UUID | None = None  # null clears the display picture


class ProjectStatusUpdate(BaseSchema):
    status: ProjectStatus


class ProjectOut(BaseSchemaORM):
    id: UUID
    project_code: str
    client_id: UUID
    client_name: str = ""
    subject: str
    location: str | None = None
    network_no: str | None = None
    po_number: str | None = None
    notes: str | None = None
    cover_media_id: UUID | None = None
    status: str
    contract_amount: Decimal
    currency: str
    started_at: datetime | None = None
    completion_date: date | None = None
    created_at: datetime


class ProjectStatsOut(BaseSchema):
    total: int
    active: int
    completed: int
    portfolio_total: Decimal
    by_status: dict[str, int]


class ProjectOverviewOut(BaseSchema):
    project: ProjectOut
    client: ClientOut
    allowed_transitions: list[str]
    billed_amount: Decimal
    collected_amount: Decimal
    outstanding_amount: Decimal
    unbilled_amount: Decimal
    quotations_count: int
    latest_quotation_status: str | None = None
    boms_count: int
    released_boms_count: int
    cocs_count: int
    signed_cocs_count: int
    wacs_count: int
    signed_wacs_count: int
    billings_count: int
    approved_billings_count: int
