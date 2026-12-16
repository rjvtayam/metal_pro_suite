"""dashboard schemas — server-side summary without list truncation."""

from datetime import date, datetime
from decimal import Decimal
from typing import Literal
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
    wacs: list[int]
    billings: list[int]
    payments: list[int]


class CashflowBreakdownOut(BaseSchema):
    daily_billed: list[Decimal]
    daily_collected: list[Decimal]
    billing_by_type: dict[str, Decimal]
    payment_by_method: dict[str, Decimal]


class CommercialBreakdownOut(BaseSchema):
    quotation_by_status: dict[str, int]
    quotation_original_count: int
    quotation_variation_count: int
    quotation_original_total: Decimal
    quotation_variation_total: Decimal
    bom_by_status: dict[str, int]
    bom_estimating_count: int
    bom_fabrication_count: int


class RoleUserCountOut(BaseSchema):
    role: str
    total: int
    active: int
    actions_in_window: int


class ActorActivityItemOut(BaseSchema):
    actor_name: str
    role: str
    actions: int


class TeamAnalyticsOut(BaseSchema):
    total_users: int
    active_users: int
    active_in_window: int
    role_counts: list[RoleUserCountOut]
    top_actors: list[ActorActivityItemOut]


class TopClientItemOut(BaseSchema):
    client_id: UUID
    client_name: str
    projects_count: int
    contract_amount: Decimal
    collected_amount: Decimal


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
    open_ar_accounts_count: int
    issued_billings_count: int
    live_billings_count: int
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
    cashflow: CashflowBreakdownOut
    commercial_breakdown: CommercialBreakdownOut
    team_analytics: TeamAnalyticsOut
    top_clients: list[TopClientItemOut]


ComparisonGrain = Literal["week", "month", "year"]
ComparisonMode = Literal["ptd", "full"]


class ComparisonDeltaDecimal(BaseSchema):
    current: Decimal
    previous: Decimal
    delta: Decimal
    pct_change: Decimal | None = None


class ComparisonDeltaInt(BaseSchema):
    current: int
    previous: int
    delta: int
    pct_change: Decimal | None = None


class ComparisonKpiGridOut(BaseSchema):
    billed_net: ComparisonDeltaDecimal
    collected: ComparisonDeltaDecimal
    contracted_value: ComparisonDeltaDecimal
    collection_rate_cur: Decimal
    collection_rate_prev: Decimal
    projects_created: ComparisonDeltaInt
    quotations_count: ComparisonDeltaInt
    certificates_count: ComparisonDeltaInt
    documents_total: ComparisonDeltaInt


class ComparisonBucketPointOut(BaseSchema):
    label: str
    current_billed: Decimal
    previous_billed: Decimal
    current_collected: Decimal
    previous_collected: Decimal
    current_contracted: Decimal
    previous_contracted: Decimal
    current_docs: int
    previous_docs: int


class AnnualBenchmarkOut(BaseSchema):
    year: int
    billed_net: Decimal
    collected: Decimal
    contracted_value: Decimal
    projects_count: int
    documents_count: int


class DashboardComparisonOut(BaseSchema):
    grain: ComparisonGrain
    mode: ComparisonMode
    anchor_date: date
    current_start: date
    current_end: date
    previous_start: date
    previous_end: date
    current_label: str
    previous_label: str
    kpis: ComparisonKpiGridOut
    buckets: list[ComparisonBucketPointOut]
    annual_trend: list[AnnualBenchmarkOut]
