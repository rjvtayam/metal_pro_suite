"""projects schemas — the lifecycle anchor (Option 1)."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field

from app.modules.projects.models import ProjectStatus
from app.schemas.base import BaseSchema, BaseSchemaORM


class ProjectCreate(BaseSchema):
    client_id: UUID
    subject: str = Field(min_length=2, max_length=500)
    location: str | None = Field(default=None, max_length=500)
    network_no: str | None = Field(default=None, max_length=100)
    po_number: str | None = Field(default=None, max_length=100)
    notes: str | None = None


class ProjectStatusUpdate(BaseSchema):
    status: ProjectStatus


class ProjectOut(BaseSchemaORM):
    id: UUID
    project_code: str
    client_id: UUID
    subject: str
    location: str | None = None
    network_no: str | None = None
    po_number: str | None = None
    status: str
    contract_amount: Decimal
    currency: str
    started_at: datetime | None = None
    completion_date: date | None = None
    created_at: datetime
