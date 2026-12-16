"""dashboard service — exact SQL aggregations across all records."""

import calendar
from collections.abc import Callable
from datetime import UTC, date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.billing import service as billing_service
from app.modules.billing.models import Billing, BillingStatus, BillingType, Payment, PaymentMethod
from app.modules.bom.models import Bom, BomStatus, BomType
from app.modules.clients.models import Client
from app.modules.coc.models import CertificateStatus, CocCertificate
from app.modules.dashboard.schemas import (
    ActionQueueItem,
    ActivityFeedItem,
    ActorActivityItemOut,
    AnnualBenchmarkOut,
    CashflowBreakdownOut,
    CertificateBreakdownOut,
    CommercialBreakdownOut,
    ComparisonBucketPointOut,
    ComparisonDeltaDecimal,
    ComparisonDeltaInt,
    ComparisonGrain,
    ComparisonKpiGridOut,
    ComparisonMode,
    DailyModuleCounts,
    DashboardComparisonOut,
    DashboardSummaryOut,
    ExpiringWarrantyItem,
    ModuleCoverageItem,
    ReceivableItem,
    RecentProjectOut,
    RoleUserCountOut,
    TeamAnalyticsOut,
    TopClientItemOut,
)
from app.modules.projects.models import Project, ProjectStatus
from app.modules.quotations.models import Quotation, QuotationStatus, QuotationType
from app.modules.users.models import User, UserRole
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


def _q2(val: Decimal | int | float | str) -> Decimal:
    return Decimal(str(val or 0)).quantize(Decimal("0.01"))


async def get_summary(
    session: AsyncSession,
    *,
    days: int = 14,
    tz_offset_min: int = 0,
    include_actor_names: bool = False,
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

    all_open_ar = [r for r in ledger if r.outstanding_amount > 0]
    open_ar_accounts_count = len(all_open_ar)
    open_ar = sorted(
        all_open_ar,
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
        Bom.deleted_at.is_(None),
    )
    coc_total, coc_done = await _count_pair(
        session,
        CocCertificate,
        CocCertificate.status == CertificateStatus.SIGNED,
        CocCertificate.deleted_at.is_(None),
    )
    wac_total, wac_done = await _count_pair(
        session,
        WacCertificate,
        WacCertificate.status == WacStatus.SIGNED,
        WacCertificate.deleted_at.is_(None),
    )
    bill_total, bill_done = await _count_pair(
        session,
        Billing,
        Billing.status == BillingStatus.APPROVED,
        Billing.deleted_at.is_(None),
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
    bill_by_status = await _status_counts(session, Billing, Billing.deleted_at.is_(None))
    issued_billings = bill_by_status.get(BillingStatus.ISSUED, 0)
    live_billings = issued_billings + bill_by_status.get(BillingStatus.APPROVED, 0)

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
    coc_by_status = await _status_counts(
        session, CocCertificate, CocCertificate.deleted_at.is_(None)
    )
    wac_by_status = await _status_counts(
        session, WacCertificate, WacCertificate.deleted_at.is_(None)
    )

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

    # 7. Daily time-series buckets (full YYYY-MM-DD keys across ALL modules + payments).
    proj_days = await _created_dates(
        session, Project, since_utc, tz_delta, Project.deleted_at.is_(None)
    )
    quot_days = await _created_dates(
        session, Quotation, since_utc, tz_delta, Quotation.deleted_at.is_(None)
    )
    bom_days = await _created_dates(
        session, Bom, since_utc, tz_delta, Bom.deleted_at.is_(None)
    )
    coc_days = await _created_dates(
        session, CocCertificate, since_utc, tz_delta, CocCertificate.deleted_at.is_(None)
    )
    wac_days = await _created_dates(
        session, WacCertificate, since_utc, tz_delta, WacCertificate.deleted_at.is_(None)
    )
    bill_days = await _created_dates(
        session, Billing, since_utc, tz_delta, Billing.deleted_at.is_(None)
    )
    pay_days = await _created_dates(session, Payment, since_utc, tz_delta)

    def _bucket(dates_list: list[str], target: list[str]) -> list[int]:
        counts: dict[str, int] = {}
        for d in dates_list:
            counts[d] = counts.get(d, 0) + 1
        return [counts.get(k, 0) for k in target]

    all_flow_dates = (
        proj_days + quot_days + bom_days + coc_days + wac_days + bill_days + pay_days
    )
    daily_cur = _bucket(all_flow_dates, cur_dates)
    daily_prev = _bucket(all_flow_dates, prev_dates)

    def _cum(vals: list[int]) -> list[int]:
        run = 0
        out = []
        for v in vals:
            run += v
            out.append(run)
        return out

    # 8. Cashflow time-series & billing/payment mix (exact Decimal).
    window_start_date = local_today - timedelta(days=days - 1)
    live_bill_statuses = [BillingStatus.ISSUED, BillingStatus.APPROVED]

    daily_billed_map: dict[str, Decimal] = {}
    billed_date_rows = (
        await session.execute(
            select(Billing.billing_date, func.coalesce(func.sum(Billing.net_amount), 0))
            .where(
                Billing.status.in_(live_bill_statuses),
                Billing.deleted_at.is_(None),
                Billing.billing_date >= window_start_date,
                Billing.billing_date <= local_today,
            )
            .group_by(Billing.billing_date)
        )
    ).all()
    for bdate, amt in billed_date_rows:
        daily_billed_map[bdate.isoformat()] = _q2(amt)

    daily_collected_map: dict[str, Decimal] = {}
    collected_date_rows = (
        await session.execute(
            select(Payment.payment_date, func.coalesce(func.sum(Payment.amount), 0))
            .join(Billing, Billing.id == Payment.billing_id)
            .where(
                Billing.status != BillingStatus.VOID,
                Billing.deleted_at.is_(None),
                Payment.payment_date >= window_start_date,
                Payment.payment_date <= local_today,
            )
            .group_by(Payment.payment_date)
        )
    ).all()
    for pdate, amt in collected_date_rows:
        daily_collected_map[pdate.isoformat()] = _q2(amt)

    bill_type_rows = (
        await session.execute(
            select(Billing.billing_type, func.coalesce(func.sum(Billing.net_amount), 0))
            .where(Billing.status.in_(live_bill_statuses), Billing.deleted_at.is_(None))
            .group_by(Billing.billing_type)
        )
    ).all()
    bill_type_raw = {str(bt): _q2(amt) for bt, amt in bill_type_rows}
    billing_by_type = {str(bt): bill_type_raw.get(str(bt), Decimal("0.00")) for bt in BillingType}

    pay_method_rows = (
        await session.execute(
            select(Payment.method, func.coalesce(func.sum(Payment.amount), 0))
            .join(Billing, Billing.id == Payment.billing_id)
            .where(
                Billing.status != BillingStatus.VOID,
                Billing.deleted_at.is_(None),
            )
            .group_by(Payment.method)
        )
    ).all()
    pay_method_raw = {str(pm): _q2(amt) for pm, amt in pay_method_rows}
    payment_by_method = {
        str(pm): pay_method_raw.get(str(pm), Decimal("0.00")) for pm in PaymentMethod
    }

    cashflow = CashflowBreakdownOut(
        daily_billed=[daily_billed_map.get(k, Decimal("0.00")) for k in cur_dates],
        daily_collected=[daily_collected_map.get(k, Decimal("0.00")) for k in cur_dates],
        billing_by_type=billing_by_type,
        payment_by_method=payment_by_method,
    )

    # 9. Commercial & engineering breakdown (Quotations + BOMs).
    quot_status_raw = await _status_counts(session, Quotation, Quotation.deleted_at.is_(None))
    quotation_by_status = {str(st): quot_status_raw.get(str(st), 0) for st in QuotationStatus}

    quot_type_rows = (
        await session.execute(
            select(
                Quotation.type,
                func.count(Quotation.id),
                func.coalesce(func.sum(Quotation.total_amount), 0),
            )
            .where(Quotation.deleted_at.is_(None))
            .group_by(Quotation.type)
        )
    ).all()
    quot_type_counts = {str(qt): int(cnt or 0) for qt, cnt, _ in quot_type_rows}
    quot_type_totals = {str(qt): _q2(amt) for qt, _, amt in quot_type_rows}

    bom_status_raw = await _status_counts(session, Bom, Bom.deleted_at.is_(None))
    bom_by_status = {str(st): bom_status_raw.get(str(st), 0) for st in BomStatus}

    bom_type_rows = (
        await session.execute(
            select(Bom.bom_type, func.count(Bom.id))
            .where(Bom.deleted_at.is_(None))
            .group_by(Bom.bom_type)
        )
    ).all()
    bom_type_counts = {str(bt): int(cnt or 0) for bt, cnt in bom_type_rows}

    commercial_breakdown = CommercialBreakdownOut(
        quotation_by_status=quotation_by_status,
        quotation_original_count=quot_type_counts.get(QuotationType.ORIGINAL, 0),
        quotation_variation_count=quot_type_counts.get(QuotationType.VARIATION, 0),
        quotation_original_total=quot_type_totals.get(QuotationType.ORIGINAL, Decimal("0.00")),
        quotation_variation_total=quot_type_totals.get(QuotationType.VARIATION, Decimal("0.00")),
        bom_by_status=bom_by_status,
        bom_estimating_count=bom_type_counts.get(BomType.ESTIMATING, 0),
        bom_fabrication_count=bom_type_counts.get(BomType.FABRICATION, 0),
    )

    # 10. Team / RBAC role counts + window activity telemetry.
    user_rows = (
        await session.execute(
            select(User.id, User.full_name, User.role, User.is_active, User.last_login)
        )
    ).all()
    window_start_utc = (
        datetime.combine(window_start_date, datetime.min.time(), tzinfo=UTC) - tz_delta
    )

    role_total_map: dict[str, int] = {}
    role_active_map: dict[str, int] = {}
    user_lookup: dict[object, tuple[str, str]] = {}
    active_in_window = 0

    for uid, full_name, urole, is_active, last_login in user_rows:
        rkey = str(urole)
        role_total_map[rkey] = role_total_map.get(rkey, 0) + 1
        if is_active:
            role_active_map[rkey] = role_active_map.get(rkey, 0) + 1
        user_lookup[uid] = (full_name, rkey)
        if last_login is not None:
            ll = last_login if last_login.tzinfo is not None else last_login.replace(tzinfo=UTC)
            if ll >= window_start_utc:
                active_in_window += 1

    actor_action_rows = (
        await session.execute(
            select(AuditLog.actor_id, func.count(AuditLog.id))
            .where(
                AuditLog.created_at >= window_start_utc,
                AuditLog.action != "user.login",
                AuditLog.actor_id.is_not(None),
            )
            .group_by(AuditLog.actor_id)
        )
    ).all()

    actions_by_role: dict[str, int] = {}
    actor_counts: list[ActorActivityItemOut] = []
    for actor_id, cnt in actor_action_rows:
        n = int(cnt or 0)
        name, rkey = user_lookup.get(actor_id, ("Staff", UserRole.FABRICATOR))
        actions_by_role[rkey] = actions_by_role.get(rkey, 0) + n
        if include_actor_names:
            actor_counts.append(ActorActivityItemOut(actor_name=name, role=rkey, actions=n))

    if include_actor_names:
        actor_counts.sort(key=lambda a: a.actions, reverse=True)
        top_actors = actor_counts[:6]
    else:
        # Non-admin users receive role-level aggregates without other staff names.
        top_actors = sorted(
            [
                ActorActivityItemOut(
                    actor_name=rkey.replace("_", " ").title(),
                    role=rkey,
                    actions=cnt,
                )
                for rkey, cnt in actions_by_role.items()
                if cnt > 0
            ],
            key=lambda a: a.actions,
            reverse=True,
        )[:6]

    role_counts = [
        RoleUserCountOut(
            role=str(r),
            total=role_total_map.get(str(r), 0),
            active=role_active_map.get(str(r), 0),
            actions_in_window=actions_by_role.get(str(r), 0),
        )
        for r in UserRole
    ]
    team_analytics = TeamAnalyticsOut(
        total_users=len(user_rows),
        active_users=sum(role_active_map.values()),
        active_in_window=active_in_window,
        role_counts=role_counts,
        top_actors=top_actors,
    )

    # 11. Top clients by portfolio contract & collection (reuses exact ledger).
    proj_client_rows = (
        await session.execute(
            select(Project.id, Project.client_id).where(Project.deleted_at.is_(None))
        )
    ).all()
    client_by_proj = {pid: cid for pid, cid in proj_client_rows}
    client_buckets: dict[object, dict] = {}
    for row in ledger:
        cid = client_by_proj.get(row.project_id)
        if cid is None:
            continue
        bucket = client_buckets.get(cid)
        if bucket is None:
            bucket = {
                "client_id": cid,
                "client_name": row.client_name,
                "projects_count": 0,
                "contract_amount": Decimal("0.00"),
                "collected_amount": Decimal("0.00"),
            }
            client_buckets[cid] = bucket
        bucket["projects_count"] += 1
        bucket["contract_amount"] += row.contract_amount
        bucket["collected_amount"] += row.collected_amount

    top_clients = [
        TopClientItemOut(
            client_id=b["client_id"],
            client_name=b["client_name"],
            projects_count=b["projects_count"],
            contract_amount=_q2(b["contract_amount"]),
            collected_amount=_q2(b["collected_amount"]),
        )
        for b in sorted(
            client_buckets.values(),
            key=lambda item: (item["contract_amount"], item["collected_amount"]),
            reverse=True,
        )[:5]
    ]

    return DashboardSummaryOut(
        days=days,
        date_keys=cur_dates,
        active_projects_count=active_projects,
        total_projects_count=proj_total,
        pending_actions_count=draft_quotations + issued_billings,
        open_ar_accounts_count=open_ar_accounts_count,
        issued_billings_count=issued_billings,
        live_billings_count=live_billings,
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
            wacs=_bucket(wac_days, cur_dates),
            billings=_bucket(bill_days, cur_dates),
            payments=_bucket(pay_days, cur_dates),
        ),
        pipeline_counts=pipeline_counts,
        action_queue=action_queue,
        top_receivables=top_receivables,
        certificate_breakdown=certificate_breakdown,
        recent_activity=recent_activity,
        recent_projects=recent_projects,
        cashflow=cashflow,
        commercial_breakdown=commercial_breakdown,
        team_analytics=team_analytics,
        top_clients=top_clients,
    )


_WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
_MONTH_WEEK_LABELS = ["W1 (1–7)", "W2 (8–14)", "W3 (15–21)", "W4 (22–28)", "W5 (29+)"]
_MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]


def _month_end(year: int, month: int) -> int:
    return calendar.monthrange(year, month)[1]


def _shift_month(d: date, months: int) -> date:
    zero_idx = d.year * 12 + (d.month - 1) + months
    year, rem = divmod(zero_idx, 12)
    month = rem + 1
    return date(year, month, min(d.day, _month_end(year, month)))


def _shift_year(d: date, years: int) -> date:
    target_year = d.year + years
    return date(target_year, d.month, min(d.day, _month_end(target_year, d.month)))


def _fmt_range(start: date, end: date) -> str:
    if start == end:
        return start.strftime("%b %d, %Y")
    if start.year == end.year and start.month == end.month:
        return f"{start.strftime('%b %d')}–{end.day}, {end.year}"
    if start.year == end.year:
        return f"{start.strftime('%b %d')} – {end.strftime('%b %d, %Y')}"
    return f"{start.strftime('%b %d, %Y')} – {end.strftime('%b %d, %Y')}"


def _period_spec(
    grain: ComparisonGrain,
    mode: ComparisonMode,
    anchor: date,
) -> tuple[
    date,
    date,
    date,
    date,
    str,
    str,
    list[str],
    Callable[[date], int],
]:
    if grain == "week":
        cur_start = anchor - timedelta(days=anchor.weekday())
        cur_end = anchor if mode == "ptd" else cur_start + timedelta(days=6)
        prev_start = cur_start - timedelta(days=7)
        prev_end = anchor - timedelta(days=7) if mode == "ptd" else cur_start - timedelta(days=1)
        return (
            cur_start,
            cur_end,
            prev_start,
            prev_end,
            _fmt_range(cur_start, cur_end),
            _fmt_range(prev_start, prev_end),
            _WEEKDAY_LABELS,
            lambda d: d.weekday(),
        )

    if grain == "month":
        cur_start = anchor.replace(day=1)
        cur_end = (
            anchor
            if mode == "ptd"
            else date(anchor.year, anchor.month, _month_end(anchor.year, anchor.month))
        )
        prev_start = _shift_month(cur_start, -1)
        prev_end = (
            _shift_month(anchor, -1)
            if mode == "ptd"
            else date(
                prev_start.year, prev_start.month, _month_end(prev_start.year, prev_start.month)
            )
        )
        return (
            cur_start,
            cur_end,
            prev_start,
            prev_end,
            _fmt_range(cur_start, cur_end),
            _fmt_range(prev_start, prev_end),
            _MONTH_WEEK_LABELS,
            lambda d: min(4, (d.day - 1) // 7),
        )

    cur_start = date(anchor.year, 1, 1)
    cur_end = anchor if mode == "ptd" else date(anchor.year, 12, 31)
    prev_start = date(anchor.year - 1, 1, 1)
    prev_end = _shift_year(anchor, -1) if mode == "ptd" else date(anchor.year - 1, 12, 31)
    return (
        cur_start,
        cur_end,
        prev_start,
        prev_end,
        _fmt_range(cur_start, cur_end),
        _fmt_range(prev_start, prev_end),
        _MONTH_NAMES,
        lambda d: d.month - 1,
    )


def _pct_change(cur: Decimal, prev: Decimal) -> Decimal | None:
    if prev == 0:
        return Decimal("0.0") if cur == 0 else None
    return ((cur - prev) / prev * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def _delta_decimal(cur: Decimal, prev: Decimal) -> ComparisonDeltaDecimal:
    cur_q = _q2(cur)
    prev_q = _q2(prev)
    return ComparisonDeltaDecimal(
        current=cur_q,
        previous=prev_q,
        delta=_q2(cur_q - prev_q),
        pct_change=_pct_change(cur_q, prev_q),
    )


def _delta_int(cur: int, prev: int) -> ComparisonDeltaInt:
    return ComparisonDeltaInt(
        current=cur,
        previous=prev,
        delta=cur - prev,
        pct_change=_pct_change(Decimal(cur), Decimal(prev)),
    )


def _collection_rate(collected: Decimal, billed: Decimal) -> Decimal:
    if billed <= 0:
        return Decimal("0.0")
    return (collected / billed * Decimal("100")).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)


def _to_local_date(dt: datetime, tz_delta: timedelta) -> date:
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=UTC)
    return (dt + tz_delta).date()


async def get_comparison(
    session: AsyncSession,
    *,
    grain: ComparisonGrain = "month",
    mode: ComparisonMode = "ptd",
    tz_offset_min: int = 0,
    anchor_date: date | None = None,
) -> DashboardComparisonOut:
    """Server-side Weekly (WoW), Monthly (MoM), and Yearly (YoY) comparison analytics."""
    tz_delta = timedelta(minutes=tz_offset_min)
    anchor = anchor_date or (datetime.now(tz=UTC) + tz_delta).date()

    (
        cur_start,
        cur_end,
        prev_start,
        prev_end,
        cur_label,
        prev_label,
        bucket_labels,
        bucket_index,
    ) = _period_spec(grain, mode, anchor)

    n_buckets = len(bucket_labels)
    cur_billed_b = [Decimal("0.00")] * n_buckets
    prev_billed_b = [Decimal("0.00")] * n_buckets
    cur_collected_b = [Decimal("0.00")] * n_buckets
    prev_collected_b = [Decimal("0.00")] * n_buckets
    cur_contracted_b = [Decimal("0.00")] * n_buckets
    prev_contracted_b = [Decimal("0.00")] * n_buckets
    cur_docs_b = [0] * n_buckets
    prev_docs_b = [0] * n_buckets

    def _accumulate_money(
        d: date,
        amt: Decimal,
        cur_arr: list[Decimal],
        prev_arr: list[Decimal],
    ) -> None:
        idx = bucket_index(d)
        if cur_start <= d <= cur_end:
            cur_arr[idx] += amt
        elif prev_start <= d <= prev_end:
            prev_arr[idx] += amt

    def _accumulate_count(d: date) -> tuple[int, int]:
        idx = bucket_index(d)
        if cur_start <= d <= cur_end:
            cur_docs_b[idx] += 1
            return 1, 0
        if prev_start <= d <= prev_end:
            prev_docs_b[idx] += 1
            return 0, 1
        return 0, 0

    live_bill_statuses = [BillingStatus.ISSUED, BillingStatus.APPROVED]

    # 1. All-year billing rollups (covers both period buckets and annual benchmark cleanly).
    bill_rows = (
        await session.execute(
            select(Billing.billing_date, Billing.net_amount, Billing.created_at).where(
                Billing.status.in_(live_bill_statuses),
                Billing.deleted_at.is_(None),
            )
        )
    ).all()

    annual_map: dict[int, dict] = {}

    def _annual_bucket(y: int) -> dict:
        row = annual_map.get(y)
        if row is None:
            row = {
                "billed": Decimal("0.00"),
                "collected": Decimal("0.00"),
                "contracted": Decimal("0.00"),
                "projects": 0,
                "docs": 0,
            }
            annual_map[y] = row
        return row

    cur_billed = Decimal("0.00")
    prev_billed = Decimal("0.00")
    for bdate, net_amt, _ in bill_rows:
        amt = _q2(net_amt)
        _annual_bucket(bdate.year)["billed"] += amt
        _accumulate_money(bdate, amt, cur_billed_b, prev_billed_b)
        if cur_start <= bdate <= cur_end:
            cur_billed += amt
        elif prev_start <= bdate <= prev_end:
            prev_billed += amt

    # All non-deleted billings for document throughput (matches get_summary's bill_days).
    all_bill_ts = (
        await session.execute(select(Billing.created_at).where(Billing.deleted_at.is_(None)))
    ).scalars().all()
    for dt in all_bill_ts:
        ld = _to_local_date(dt, tz_delta)
        _annual_bucket(ld.year)["docs"] += 1
        _accumulate_count(ld)

    # 2. Payments collected (joined to non-void, live Billing).
    pay_rows = (
        await session.execute(
            select(Payment.payment_date, Payment.amount, Payment.created_at)
            .join(Billing, Billing.id == Payment.billing_id)
            .where(Billing.status != BillingStatus.VOID, Billing.deleted_at.is_(None))
        )
    ).all()
    cur_collected = Decimal("0.00")
    prev_collected = Decimal("0.00")
    for pdate, pamt, p_created in pay_rows:
        amt = _q2(pamt)
        _annual_bucket(pdate.year)["collected"] += amt
        _accumulate_money(pdate, amt, cur_collected_b, prev_collected_b)
        if cur_start <= pdate <= cur_end:
            cur_collected += amt
        elif prev_start <= pdate <= prev_end:
            prev_collected += amt
        ld = _to_local_date(p_created, tz_delta)
        _annual_bucket(ld.year)["docs"] += 1
        _accumulate_count(ld)

    # 3. Quotations (accepted contract value + total quotes created).
    quot_rows = (
        await session.execute(
            select(Quotation.created_at, Quotation.status, Quotation.total_amount).where(
                Quotation.deleted_at.is_(None)
            )
        )
    ).all()
    cur_contracted = Decimal("0.00")
    prev_contracted = Decimal("0.00")
    cur_quotes = 0
    prev_quotes = 0
    for q_created, q_status, q_total in quot_rows:
        ld = _to_local_date(q_created, tz_delta)
        _annual_bucket(ld.year)["docs"] += 1
        c_inc, p_inc = _accumulate_count(ld)
        cur_quotes += c_inc
        prev_quotes += p_inc
        if q_status == QuotationStatus.ACCEPTED:
            amt = _q2(q_total)
            _annual_bucket(ld.year)["contracted"] += amt
            _accumulate_money(ld, amt, cur_contracted_b, prev_contracted_b)
            if cur_start <= ld <= cur_end:
                cur_contracted += amt
            elif prev_start <= ld <= prev_end:
                prev_contracted += amt

    # 4. Projects created.
    proj_ts = (
        await session.execute(select(Project.created_at).where(Project.deleted_at.is_(None)))
    ).scalars().all()
    cur_projects = 0
    prev_projects = 0
    for dt in proj_ts:
        ld = _to_local_date(dt, tz_delta)
        ab = _annual_bucket(ld.year)
        ab["projects"] += 1
        ab["docs"] += 1
        c_inc, p_inc = _accumulate_count(ld)
        cur_projects += c_inc
        prev_projects += p_inc

    # 5. BOM, COC, and WAC document throughput.
    bom_ts = (
        await session.execute(select(Bom.created_at).where(Bom.deleted_at.is_(None)))
    ).scalars().all()
    for dt in bom_ts:
        ld = _to_local_date(dt, tz_delta)
        _annual_bucket(ld.year)["docs"] += 1
        _accumulate_count(ld)

    coc_ts = (
        await session.execute(
            select(CocCertificate.created_at).where(CocCertificate.deleted_at.is_(None))
        )
    ).scalars().all()
    wac_ts = (
        await session.execute(
            select(WacCertificate.created_at).where(WacCertificate.deleted_at.is_(None))
        )
    ).scalars().all()
    cur_certs = 0
    prev_certs = 0
    for dt in [*coc_ts, *wac_ts]:
        ld = _to_local_date(dt, tz_delta)
        _annual_bucket(ld.year)["docs"] += 1
        c_inc, p_inc = _accumulate_count(ld)
        cur_certs += c_inc
        prev_certs += p_inc

    cur_docs_total = sum(cur_docs_b)
    prev_docs_total = sum(prev_docs_b)

    buckets = [
        ComparisonBucketPointOut(
            label=bucket_labels[i],
            current_billed=_q2(cur_billed_b[i]),
            previous_billed=_q2(prev_billed_b[i]),
            current_collected=_q2(cur_collected_b[i]),
            previous_collected=_q2(prev_collected_b[i]),
            current_contracted=_q2(cur_contracted_b[i]),
            previous_contracted=_q2(prev_contracted_b[i]),
            current_docs=cur_docs_b[i],
            previous_docs=prev_docs_b[i],
        )
        for i in range(n_buckets)
    ]

    # Ensure current and previous year appear in annual benchmark even when empty.
    _annual_bucket(anchor.year)
    _annual_bucket(anchor.year - 1)
    annual_trend = [
        AnnualBenchmarkOut(
            year=yr,
            billed_net=_q2(data["billed"]),
            collected=_q2(data["collected"]),
            contracted_value=_q2(data["contracted"]),
            projects_count=data["projects"],
            documents_count=data["docs"],
        )
        for yr, data in sorted(annual_map.items())
    ]

    return DashboardComparisonOut(
        grain=grain,
        mode=mode,
        anchor_date=anchor,
        current_start=cur_start,
        current_end=cur_end,
        previous_start=prev_start,
        previous_end=prev_end,
        current_label=cur_label,
        previous_label=prev_label,
        kpis=ComparisonKpiGridOut(
            billed_net=_delta_decimal(cur_billed, prev_billed),
            collected=_delta_decimal(cur_collected, prev_collected),
            contracted_value=_delta_decimal(cur_contracted, prev_contracted),
            collection_rate_cur=_collection_rate(cur_collected, cur_billed),
            collection_rate_prev=_collection_rate(prev_collected, prev_billed),
            projects_created=_delta_int(cur_projects, prev_projects),
            quotations_count=_delta_int(cur_quotes, prev_quotes),
            certificates_count=_delta_int(cur_certs, prev_certs),
            documents_total=_delta_int(cur_docs_total, prev_docs_total),
        ),
        buckets=buckets,
        annual_trend=annual_trend,
    )
