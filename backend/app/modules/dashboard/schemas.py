"""dashboard schemas — server-side summary without list truncation."""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from app.schemas.base import BaseSchema, BaseSchemaORM


class ModuleCoverageItem(BaseSchema):
    label: str
    total: int
    done: int


class RecentProjectOut(BaseSchemaORM):
    id: UUID
    project_code: str
    subject: str
    status: str
    contract_amount: Decimal
    created_at: datetime


class DailyModuleCounts(BaseSchema):
    projects: list[int]
    quotations: list[int]
    boms: list[int]
    cocs: list[int]


class DashboardSummaryOut(BaseSchema):
    days: int
    date_keys: list[str]
    active_projects_count: int
    total_projects_count: int
    pending_actions_count: int
    contract_total: Decimal
    billed_total: Decimal
    collected_total: Decimal
    outstanding_total: Decimal
    unbilled_total: Decimal
    module_coverage: list[ModuleCoverageItem]
    quotations_total: int
    quotations_in_window: int
    certificates_total: int
    certificates_in_window: int
    flow_current: list[int]
    flow_previous: list[int]
    daily_total: list[int]
    daily_by_module: DailyModuleCounts
    recent_projects: list[RecentProjectOut]
