"""dashboard service — exact SQL aggregations across all records."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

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
    CashflowBreakdownOut,
    CertificateBreakdownOut,
    CommercialBreakdownOut,
    DailyModuleCounts,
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
            .where(Billing.status.in_(live_bill_statuses))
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
        name, rkey = user_lookup.get(actor_id, ("Staff", UserRole.VIEWER))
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
