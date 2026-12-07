"""dashboard service — exact SQL aggregations across all records."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import case, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.billing import service as billing_service
from app.modules.billing.models import Billing, BillingStatus
from app.modules.bom.models import Bom, BomStatus
from app.modules.coc.models import CertificateStatus, CocCertificate
from app.modules.dashboard.schemas import (
    DailyModuleCounts,
    DashboardSummaryOut,
    ModuleCoverageItem,
    RecentProjectOut,
)
from app.modules.projects.models import Project, ProjectStatus
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus


async def _count_pair(session: AsyncSession, model, done_expr, *filters) -> tuple[int, int]:
    stmt = select(
        func.count(model.id),
        func.coalesce(func.sum(case((done_expr, 1), else_=0)), 0),
    )
    for f in filters:
        stmt = stmt.where(f)
    total, done = (await session.execute(stmt)).one()
    return int(total or 0), int(done or 0)


async def _created_dates(
    session: AsyncSession, model, since_utc: datetime, tz_delta: timedelta, *filters
) -> list[str]:
    stmt = select(model.created_at).where(model.created_at >= since_utc)
    for f in filters:
        stmt = stmt.where(f)
    rows = (await session.execute(stmt)).scalars().all()
    out: list[str] = []
    for dt in rows:
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=UTC)
        out.append((dt + tz_delta).date().isoformat())
    return out


async def get_summary(
    session: AsyncSession, *, days: int = 14, tz_offset_min: int = 0
) -> DashboardSummaryOut:
    tz_delta = timedelta(minutes=tz_offset_min)
    local_today = (datetime.now(tz=UTC) + tz_delta).date()
    cur_dates = [(local_today - timedelta(days=days - 1 - i)).isoformat() for i in range(days)]
    prev_dates = [
        (local_today - timedelta(days=2 * days - 1 - i)).isoformat() for i in range(days)
    ]
    cur_set = set(cur_dates)

    # Start of the preceding window in UTC (with 1-day cushion to be timezone-safe).
    since_local = datetime.combine(
        local_today - timedelta(days=2 * days), datetime.min.time(), tzinfo=UTC
    )
    since_utc = since_local - tz_delta

    # 1. Financial portfolio from full AR ledger (exact Decimal).
    ledger = await billing_service.ar_ledger(session)
    contract_total = sum((r.contract_amount for r in ledger), Decimal("0.00"))
    billed_total = sum((r.billed_amount for r in ledger), Decimal("0.00"))
    collected_total = sum((r.collected_amount for r in ledger), Decimal("0.00"))
    outstanding_total = sum((r.outstanding_amount for r in ledger), Decimal("0.00"))
    unbilled_total = max(Decimal("0.00"), contract_total - billed_total)

    # 2. Active & total projects + recent 5.
    active_projects = int(
        (
            await session.execute(
                select(func.count(Project.id)).where(
                    Project.deleted_at.is_(None),
                    Project.status.in_([ProjectStatus.AWARDED, ProjectStatus.IN_PROGRESS]),
                )
            )
        ).scalar_one()
    )
    recent_rows = list(
        (
            await session.execute(
                select(Project)
                .where(Project.deleted_at.is_(None))
                .order_by(Project.created_at.desc())
                .limit(5)
            )
        ).scalars()
    )

    # 3. Module coverage across ALL rows (no 50/100 truncation).
    proj_total, proj_done = await _count_pair(
        session,
        Project,
        Project.status.in_(
            [
                ProjectStatus.QUOTING,
                ProjectStatus.AWARDED,
                ProjectStatus.IN_PROGRESS,
                ProjectStatus.COMPLETED,
            ]
        ),
        Project.deleted_at.is_(None),
    )
    quot_total, quot_done = await _count_pair(
        session,
        Quotation,
        Quotation.status == QuotationStatus.ACCEPTED,
        Quotation.deleted_at.is_(None),
    )
    bom_total, bom_done = await _count_pair(
        session,
        Bom,
        Bom.status == BomStatus.RELEASED,
    )
    coc_total, coc_done = await _count_pair(
        session,
        CocCertificate,
        CocCertificate.status == CertificateStatus.SIGNED,
    )
    wac_total, wac_done = await _count_pair(
        session,
        WacCertificate,
        WacCertificate.status == WacStatus.SIGNED,
    )
    bill_total, bill_done = await _count_pair(
        session,
        Billing,
        Billing.status == BillingStatus.APPROVED,
    )

    draft_quotations = int(
        (
            await session.execute(
                select(func.count(Quotation.id)).where(
                    Quotation.deleted_at.is_(None),
                    Quotation.status == QuotationStatus.DRAFT,
                )
            )
        ).scalar_one()
    )
    issued_billings = int(
        (
            await session.execute(
                select(func.count(Billing.id)).where(Billing.status == BillingStatus.ISSUED)
            )
        ).scalar_one()
    )

    # 4. Daily time-series buckets (full YYYY-MM-DD keys).
    proj_days = await _created_dates(
        session, Project, since_utc, tz_delta, Project.deleted_at.is_(None)
    )
    quot_days = await _created_dates(
        session, Quotation, since_utc, tz_delta, Quotation.deleted_at.is_(None)
    )
    bom_days = await _created_dates(session, Bom, since_utc, tz_delta)
    coc_days = await _created_dates(session, CocCertificate, since_utc, tz_delta)
    wac_days = await _created_dates(session, WacCertificate, since_utc, tz_delta)

    def _bucket(dates_list: list[str], target: list[str]) -> list[int]:
        counts: dict[str, int] = {}
        for d in dates_list:
            counts[d] = counts.get(d, 0) + 1
        return [counts.get(k, 0) for k in target]

    all_flow_dates = proj_days + quot_days + bom_days + coc_days
    daily_cur = _bucket(all_flow_dates, cur_dates)
    daily_prev = _bucket(all_flow_dates, prev_dates)

    def _cum(vals: list[int]) -> list[int]:
        run = 0
        out = []
        for v in vals:
            run += v
            out.append(run)
        return out

    return DashboardSummaryOut(
        days=days,
        date_keys=cur_dates,
        active_projects_count=active_projects,
        total_projects_count=proj_total,
        pending_actions_count=draft_quotations + issued_billings,
        contract_total=contract_total,
        billed_total=billed_total,
        collected_total=collected_total,
        outstanding_total=outstanding_total,
        unbilled_total=unbilled_total,
        module_coverage=[
            ModuleCoverageItem(label="Projects", total=proj_total, done=proj_done),
            ModuleCoverageItem(label="Quotations", total=quot_total, done=quot_done),
            ModuleCoverageItem(label="BOM", total=bom_total, done=bom_done),
            ModuleCoverageItem(label="COC", total=coc_total, done=coc_done),
            ModuleCoverageItem(label="Warranty", total=wac_total, done=wac_done),
            ModuleCoverageItem(label="Billing", total=bill_total, done=bill_done),
        ],
        quotations_total=quot_total,
        quotations_in_window=sum(1 for d in quot_days if d in cur_set),
        certificates_total=coc_total + wac_total,
        certificates_in_window=sum(1 for d in (coc_days + wac_days) if d in cur_set),
        flow_current=_cum(daily_cur),
        flow_previous=_cum(daily_prev),
        daily_total=daily_cur,
        daily_by_module=DailyModuleCounts(
            projects=_bucket(proj_days, cur_dates),
            quotations=_bucket(quot_days, cur_dates),
            boms=_bucket(bom_days, cur_dates),
            cocs=_bucket(coc_days, cur_dates),
        ),
        recent_projects=[RecentProjectOut.model_validate(p) for p in recent_rows],
    )
