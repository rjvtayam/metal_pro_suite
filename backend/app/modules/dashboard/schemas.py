"""dashboard schemas — server-side summary without list truncation."""

from datetime import date, datetime
from decimal import Decimal
from uuid import UUID

from app.schemas.base import BaseSchema


class ModuleCoverageItem(BaseSchema):
    label: str
    total: int
    done: int


class RecentProjectOut(BaseSchema):
    id: UUID
    project_code: str
    client_name: str
    subject: str
    status: str
    contract_amount: Decimal
    created_at: datetime


class DailyModuleCounts(BaseSchema):
    projects: list[int]
    quotations: list[int]
    boms: list[int]
    cocs: list[int]


class ActionQueueItem(BaseSchema):
    kind: str  # quotation | billing | coc | wac
    doc_no: str
    project_id: UUID
    project_code: str
    subject: str
    status: str
    amount: Decimal | None = None
    created_at: datetime


class ReceivableItem(BaseSchema):
    project_id: UUID
    project_code: str
    subject: str
    contract_amount: Decimal
    billed_amount: Decimal
    collected_amount: Decimal
    outstanding_amount: Decimal


class ExpiringWarrantyItem(BaseSchema):
    id: UUID
    wac_no: str
    project_id: UUID
    project_code: str
    subject: str
    warranty_end_date: date


class CertificateBreakdownOut(BaseSchema):
    coc_draft: int
    coc_issued: int
    coc_signed: int
    wac_draft: int
    wac_issued: int
    wac_signed: int
    active_warranties: int
    expiring_warranties: list[ExpiringWarrantyItem]


class ActivityFeedItem(BaseSchema):
    id: UUID
    actor_name: str | None = None
    action: str
    entity: str
    entity_id: str | None = None
    label: str
    created_at: datetime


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
    pipeline_counts: dict[str, int]
    action_queue: list[ActionQueueItem]
    top_receivables: list[ReceivableItem]
    certificate_breakdown: CertificateBreakdownOut
    recent_activity: list[ActivityFeedItem]
    recent_projects: list[RecentProjectOut]
