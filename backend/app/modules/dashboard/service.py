"""dashboard service — exact SQL aggregations across all records."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.billing import service as billing_service
from app.modules.billing.models import Billing, BillingStatus
from app.modules.bom.models import Bom, BomStatus
from app.modules.clients.models import Client
from app.modules.coc.models import CertificateStatus, CocCertificate
from app.modules.dashboard.schemas import (
    ActionQueueItem,
    ActivityFeedItem,
    CertificateBreakdownOut,
    DailyModuleCounts,
    DashboardSummaryOut,
    ExpiringWarrantyItem,
    ModuleCoverageItem,
    ReceivableItem,
    RecentProjectOut,
)
from app.modules.projects.models import Project, ProjectStatus
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus
from app.shared.audit_models import AuditLog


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


async def _status_counts(session: AsyncSession, model, *filters) -> dict[str, int]:
    stmt = select(model.status, func.count(model.id)).group_by(model.status)
    for f in filters:
        stmt = stmt.where(f)
    rows = (await session.execute(stmt)).all()
    return {str(st): int(cnt or 0) for st, cnt in rows}


def _activity_label(action: str, entity: str, diff: dict | None) -> str:
    if isinstance(diff, dict):
        for key in (
            "billing_no",
            "quotation_no",
            "coc_no",
            "wac_no",
            "project_code",
            "client_code",
            "to",
        ):
            if diff.get(key):
                return str(diff[key])
        if diff.get("amount"):
            return f"PHP {diff['amount']}"
        if diff.get("email"):
            return str(diff["email"])
        if diff.get("version") is not None:
            return f"v{diff['version']}"
    return entity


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

    # 1. Financial portfolio + top open receivables from full AR ledger (exact Decimal).
    ledger = await billing_service.ar_ledger(session)
    contract_total = sum((r.contract_amount for r in ledger), Decimal("0.00"))
    billed_total = sum((r.billed_amount for r in ledger), Decimal("0.00"))
    collected_total = sum((r.collected_amount for r in ledger), Decimal("0.00"))
    outstanding_total = sum((r.outstanding_amount for r in ledger), Decimal("0.00"))
    unbilled_total = max(Decimal("0.00"), contract_total - billed_total)

    open_ar = sorted(
        (r for r in ledger if r.outstanding_amount > 0),
        key=lambda r: r.outstanding_amount,
        reverse=True,
    )[:4]
    top_receivables = [
        ReceivableItem(
            project_id=r.project_id,
            project_code=r.project_code,
            subject=r.subject,
            contract_amount=r.contract_amount,
            billed_amount=r.billed_amount,
            collected_amount=r.collected_amount,
            outstanding_amount=r.outstanding_amount,
        )
        for r in open_ar
    ]

    # 2. Project pipeline counts + recent 5 projects with client name.
    raw_pipeline = await _status_counts(session, Project, Project.deleted_at.is_(None))
    pipeline_counts = {str(st): raw_pipeline.get(str(st), 0) for st in ProjectStatus}
    active_projects = pipeline_counts.get(ProjectStatus.AWARDED, 0) + pipeline_counts.get(
        ProjectStatus.IN_PROGRESS, 0
    )

    recent_rows = (
        await session.execute(
            select(Project, Client.name)
            .join(Client, Client.id == Project.client_id)
            .where(Project.deleted_at.is_(None))
            .order_by(Project.created_at.desc())
            .limit(5)
        )
    ).all()
    recent_projects = [
        RecentProjectOut(
            id=p.id,
            project_code=p.project_code,
            client_name=client_name,
            subject=p.subject,
            status=p.status,
            contract_amount=p.contract_amount,
            created_at=p.created_at,
        )
        for p, client_name in recent_rows
    ]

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

    # 4. Needs-action queue (ordered by operational urgency).
    queue_items: list[tuple[int, ActionQueueItem]] = []

    bill_q = (
        await session.execute(
            select(Billing, Project.project_code, Project.subject)
            .join(Project, Project.id == Billing.project_id)
            .where(Billing.status == BillingStatus.ISSUED, Project.deleted_at.is_(None))
            .order_by(Billing.created_at.desc())
            .limit(4)
        )
    ).all()
    for b, pcode, psubj in bill_q:
        queue_items.append(
            (
                1,
                ActionQueueItem(
                    kind="billing",
                    doc_no=b.billing_no,
                    project_id=b.project_id,
                    project_code=pcode,
                    subject=psubj,
                    status=b.status,
                    amount=b.net_amount,
                    created_at=b.created_at,
                ),
            )
        )

    quot_q = (
        await session.execute(
            select(Quotation, Project.project_code, Project.subject)
            .join(Project, Project.id == Quotation.project_id)
            .where(
                Quotation.deleted_at.is_(None),
                Quotation.status.in_([QuotationStatus.DRAFT, QuotationStatus.SENT]),
                Project.deleted_at.is_(None),
            )
            .order_by(Quotation.created_at.desc())
            .limit(4)
        )
    ).all()
    for q, pcode, psubj in quot_q:
        prio = 2 if q.status == QuotationStatus.SENT else 5
        queue_items.append(
            (
                prio,
                ActionQueueItem(
                    kind="quotation",
                    doc_no=q.quotation_no,
                    project_id=q.project_id,
                    project_code=pcode,
                    subject=psubj,
                    status=q.status,
                    amount=q.total_amount,
                    created_at=q.created_at,
                ),
            )
        )

    coc_q = (
        await session.execute(
            select(CocCertificate, Project.project_code, Project.subject)
            .join(Project, Project.id == CocCertificate.project_id)
            .where(CocCertificate.status == CertificateStatus.ISSUED, Project.deleted_at.is_(None))
            .order_by(CocCertificate.created_at.desc())
            .limit(3)
        )
    ).all()
    for c, pcode, psubj in coc_q:
        queue_items.append(
            (
                3,
                ActionQueueItem(
                    kind="coc",
                    doc_no=c.coc_no,
                    project_id=c.project_id,
                    project_code=pcode,
                    subject=psubj,
                    status=c.status,
                    amount=None,
                    created_at=c.created_at,
                ),
            )
        )

    wac_q = (
        await session.execute(
            select(WacCertificate, Project.project_code, Project.subject)
            .join(Project, Project.id == WacCertificate.project_id)
            .where(WacCertificate.status == WacStatus.ISSUED, Project.deleted_at.is_(None))
            .order_by(WacCertificate.created_at.desc())
            .limit(3)
        )
    ).all()
    for w, pcode, psubj in wac_q:
        queue_items.append(
            (
                4,
                ActionQueueItem(
                    kind="wac",
                    doc_no=w.wac_no,
                    project_id=w.project_id,
                    project_code=pcode,
                    subject=psubj,
                    status=w.status,
                    amount=None,
                    created_at=w.created_at,
                ),
            )
        )

    queue_items.sort(key=lambda pair: (pair[0], -pair[1].created_at.timestamp()))
    action_queue = [item for _, item in queue_items[:8]]

    # 5. Certificates & Warranty watch.
    coc_by_status = await _status_counts(session, CocCertificate)
    wac_by_status = await _status_counts(session, WacCertificate)

    active_warranties = int(
        (
            await session.execute(
                select(func.count(WacCertificate.id)).where(
                    WacCertificate.status == WacStatus.SIGNED,
                    or_(
                        WacCertificate.warranty_end_date.is_(None),
                        WacCertificate.warranty_end_date >= local_today,
                    ),
                )
            )
        ).scalar_one()
    )

    expiring_cutoff = local_today + timedelta(days=30)
    expiring_rows = (
        await session.execute(
            select(WacCertificate, Project.project_code, Project.subject)
            .join(Project, Project.id == WacCertificate.project_id)
            .where(
                WacCertificate.status == WacStatus.SIGNED,
                WacCertificate.warranty_end_date.is_not(None),
                WacCertificate.warranty_end_date >= local_today,
                WacCertificate.warranty_end_date <= expiring_cutoff,
                Project.deleted_at.is_(None),
            )
            .order_by(WacCertificate.warranty_end_date.asc())
            .limit(3)
        )
    ).all()
    expiring_warranties = [
        ExpiringWarrantyItem(
            id=w.id,
            wac_no=w.wac_no,
            project_id=w.project_id,
            project_code=pcode,
            subject=psubj,
            warranty_end_date=w.warranty_end_date,
        )
        for w, pcode, psubj in expiring_rows
        if w.warranty_end_date is not None
    ]

    certificate_breakdown = CertificateBreakdownOut(
        coc_draft=coc_by_status.get(CertificateStatus.DRAFT, 0),
        coc_issued=coc_by_status.get(CertificateStatus.ISSUED, 0),
        coc_signed=coc_by_status.get(CertificateStatus.SIGNED, 0),
        wac_draft=wac_by_status.get(WacStatus.DRAFT, 0),
        wac_issued=wac_by_status.get(WacStatus.ISSUED, 0),
        wac_signed=wac_by_status.get(WacStatus.SIGNED, 0),
        active_warranties=active_warranties,
        expiring_warranties=expiring_warranties,
    )

    # 6. Sanitized live activity feed (excludes login noise and raw IP/diff).
    audit_rows = (
        await session.execute(
            select(AuditLog, User.full_name)
            .outerjoin(User, User.id == AuditLog.actor_id)
            .where(AuditLog.action != "user.login")
            .order_by(AuditLog.created_at.desc())
            .limit(6)
        )
    ).all()
    recent_activity = [
        ActivityFeedItem(
            id=log.id,
            actor_name=actor_name,
            action=log.action,
            entity=log.entity,
            entity_id=log.entity_id,
            label=_activity_label(log.action, log.entity, log.diff),
            created_at=log.created_at,
        )
        for log, actor_name in audit_rows
    ]

    # 7. Daily time-series buckets (full YYYY-MM-DD keys).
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
        pipeline_counts=pipeline_counts,
        action_queue=action_queue,
        top_receivables=top_receivables,
        certificate_breakdown=certificate_breakdown,
        recent_activity=recent_activity,
        recent_projects=recent_projects,
    )
