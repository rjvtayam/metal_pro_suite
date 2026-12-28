"""projects service — creation at first inquiry, status lifecycle, contract amount.

Projects are the anchor: every other module depends on them, never the reverse.
Cross-module reads go through summary functions here or a dedicated aggregator.
"""

import uuid
from datetime import UTC, date, datetime
from decimal import Decimal
from typing import Any, cast

from sqlalchemy import case, func, or_, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError, UnprocessableError
from app.modules.billing.models import Billing, BillingStatus, Payment
from app.modules.bom.models import Bom, BomStatus
from app.modules.clients.models import Client
from app.modules.clients.schemas import ClientOut
from app.modules.clients.service import get_client
from app.modules.coc.models import CertificateStatus, CocCertificate
from app.modules.projects.models import Project, ProjectStatus
from app.modules.projects.schemas import (
    ProjectCreate,
    ProjectOut,
    ProjectOverviewOut,
    ProjectStatsOut,
    ProjectUpdate,
)
from app.modules.quotations.models import Quotation
from app.modules.warranty_acceptance.models import WacCertificate, WacStatus
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, year_scope
from app.shared.soft_delete import (
    ensure_parent_live,
    fetch_for_restore,
    restore_record,
    soft_delete_record,
)
from app.shared.storage_models import Media, MediaKind

# Allowed lifecycle transitions (Option 1)
TRANSITIONS: dict[str, set[str]] = {
    ProjectStatus.INQUIRY: {ProjectStatus.QUOTING, ProjectStatus.CANCELLED},
    ProjectStatus.QUOTING: {ProjectStatus.AWARDED, ProjectStatus.CANCELLED},
    ProjectStatus.AWARDED: {ProjectStatus.IN_PROGRESS, ProjectStatus.CANCELLED},
    ProjectStatus.IN_PROGRESS: {ProjectStatus.COMPLETED, ProjectStatus.CANCELLED},
    ProjectStatus.COMPLETED: set(),
    ProjectStatus.CANCELLED: set(),
}

_STATUS_ORDER = [
    ProjectStatus.INQUIRY,
    ProjectStatus.QUOTING,
    ProjectStatus.AWARDED,
    ProjectStatus.IN_PROGRESS,
    ProjectStatus.COMPLETED,
    ProjectStatus.CANCELLED,
]


def _search_clause(search: str):
    pat = f"%{search}%"
    return or_(
        Project.project_code.ilike(pat),
        Project.subject.ilike(pat),
        Project.location.ilike(pat),
        Project.po_number.ilike(pat),
        Project.network_no.ilike(pat),
        Client.name.ilike(pat),
    )


async def _validate_cover_media(session: AsyncSession, media_id: uuid.UUID | None) -> None:
    """Cover photo must reference an uploaded image (404 unknown, 422 non-image)."""
    if media_id is None:
        return
    media = await session.get(Media, media_id)
    if media is None:
        raise NotFoundError(f"Media not found: {media_id}")
    if media.kind != MediaKind.IMAGE:
        raise UnprocessableError(
            "Project photo must be an image file (JPG, PNG, WEBP, or GIF)."
        )


async def create_project(
    session: AsyncSession, payload: ProjectCreate, *, actor_id=None
) -> Project:
    await get_client(session, payload.client_id)  # 404 if client missing/deleted
    await _validate_cover_media(session, payload.cover_media_id)
    code = await allocate_number(session, "project", year_scope())

    project = Project(
        project_code=code,
        client_id=payload.client_id,
        subject=payload.subject,
        location=payload.location,
        network_no=payload.network_no,
        po_number=payload.po_number,
        notes=payload.notes,
        cover_media_id=payload.cover_media_id,
        status=ProjectStatus.INQUIRY,
        created_by=actor_id,
    )
    session.add(project)
    await audit.record(
        session,
        actor_id=actor_id,
        action="project.created",
        entity="project",
        entity_id=project.id,
        diff={"project_code": code, "subject": payload.subject},
    )
    queue_event(
        session,
        entity="project",
        action="created",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project


async def list_projects(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    search: str | None = None,
    client_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[Project]:
    stmt = (
        select(Project)
        .join(Client, Client.id == Project.client_id)
        .where(Project.deleted_at.is_(None))
    )
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    if client_id is not None:
        stmt = stmt.where(Project.client_id == client_id)
    if search:
        stmt = stmt.where(_search_clause(search))
    stmt = stmt.order_by(Project.created_at.desc()).offset(max(offset, 0)).limit(min(limit, 500))
    return list((await session.execute(stmt)).scalars())


async def list_project_outs(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    search: str | None = None,
    client_id: uuid.UUID | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[ProjectOut]:
    stmt = (
        select(Project, Client.name)
        .join(Client, Client.id == Project.client_id)
        .where(Project.deleted_at.is_(None))
    )
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    if client_id is not None:
        stmt = stmt.where(Project.client_id == client_id)
    if search:
        stmt = stmt.where(_search_clause(search))
    stmt = stmt.order_by(Project.created_at.desc()).offset(max(offset, 0)).limit(min(limit, 500))
    rows = (await session.execute(stmt)).all()
    return [
        ProjectOut.model_validate(p).model_copy(update={"client_name": cname})
        for p, cname in rows
    ]


async def count_projects(
    session: AsyncSession,
    *,
    status_filter: str | None = None,
    search: str | None = None,
    client_id: uuid.UUID | None = None,
) -> int:
    stmt = (
        select(func.count(Project.id))
        .join(Client, Client.id == Project.client_id)
        .where(Project.deleted_at.is_(None))
    )
    if status_filter:
        stmt = stmt.where(Project.status == status_filter)
    if client_id is not None:
        stmt = stmt.where(Project.client_id == client_id)
    if search:
        stmt = stmt.where(_search_clause(search))
    return int((await session.execute(stmt)).scalar_one())


async def get_project_stats(session: AsyncSession) -> ProjectStatsOut:
    rows = (
        await session.execute(
            select(
                Project.status,
                func.count(Project.id),
                func.coalesce(func.sum(Project.contract_amount), 0),
            )
            .where(Project.deleted_at.is_(None))
            .group_by(Project.status)
        )
    ).all()

    by_status = {str(st): 0 for st in ProjectStatus}
    total = 0
    portfolio_total = Decimal("0.00")
    for st, cnt, amt in rows:
        cnt_i = int(cnt or 0)
        by_status[str(st)] = cnt_i
        total += cnt_i
        portfolio_total += Decimal(str(amt or "0.00"))

    active = by_status.get(ProjectStatus.AWARDED, 0) + by_status.get(ProjectStatus.IN_PROGRESS, 0)
    completed = by_status.get(ProjectStatus.COMPLETED, 0)
    return ProjectStatsOut(
        total=total,
        active=active,
        completed=completed,
        portfolio_total=portfolio_total,
        by_status=by_status,
    )


async def get_project(session: AsyncSession, project_id: uuid.UUID) -> Project:
    project = await session.get(Project, project_id)
    if project is None or project.deleted_at is not None:
        raise NotFoundError(f"Project {project_id} not found")
    return project


async def to_project_out(session: AsyncSession, project: Project) -> ProjectOut:
    client = await session.get(Client, project.client_id)
    client_name = client.name if client else ""
    return ProjectOut.model_validate(project).model_copy(update={"client_name": client_name})


async def update_project(
    session: AsyncSession,
    project_id: uuid.UUID,
    payload: ProjectUpdate,
    *,
    actor_id=None,
) -> Project:
    project = await get_project(session, project_id)
    data = payload.model_dump(exclude_unset=True)
    if "cover_media_id" in data:
        await _validate_cover_media(session, data["cover_media_id"])
    changed: dict[str, object] = {}
    for field, val in data.items():
        if getattr(project, field) != val:
            setattr(project, field, val)
            changed[field] = val

    if changed:
        # UUID values are stringified so the JSONB diff always serializes
        diff: dict[str, Any] = {"project_code": project.project_code}
        diff.update(
            {k: str(v) if isinstance(v, uuid.UUID) else v for k, v in changed.items()}
        )
        await audit.record(
            session,
            actor_id=actor_id,
            action="project.updated",
            entity="project",
            entity_id=project.id,
            diff=diff,
        )
        queue_event(
            session,
            entity="project",
            action="updated",
            entity_id=project.id,
            project_id=project.id,
        )
        await session.flush()

    return project


async def transition_status(
    session: AsyncSession, project_id: uuid.UUID, new_status: str, *, actor_id=None
) -> Project:
    project = await get_project(session, project_id)
    allowed = TRANSITIONS.get(project.status, set())
    if new_status not in allowed:
        raise ConflictError(
            f"Cannot transition project from '{project.status}' to '{new_status}'"
        )
    old = project.status
    project.status = new_status
    if new_status == ProjectStatus.IN_PROGRESS and project.started_at is None:
        project.started_at = datetime.now(tz=UTC)
    if new_status == ProjectStatus.COMPLETED and project.completion_date is None:
        project.completion_date = date.today()

    await audit.record(
        session,
        actor_id=actor_id,
        action="project.status_changed",
        entity="project",
        entity_id=project.id,
        diff={"from": old, "to": new_status},
    )
    queue_event(
        session,
        entity="project",
        action="status_changed",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project


async def set_contract_amount(
    session: AsyncSession, project_id: uuid.UUID, amount: Decimal, *, actor_id=None
) -> Project:
    """Called when a variation quotation is accepted (point D)."""
    project = await get_project(session, project_id)
    old = str(project.contract_amount)
    project.contract_amount = amount
    await audit.record(
        session,
        actor_id=actor_id,
        action="project.contract_amount_changed",
        entity="project",
        entity_id=project.id,
        diff={"from": old, "to": str(amount)},
    )
    queue_event(
        session,
        entity="project",
        action="contract_amount_changed",
        entity_id=project.id,
        project_id=project.id,
    )
    await session.flush()
    return project


async def get_project_overview(
    session: AsyncSession, project_id: uuid.UUID
) -> ProjectOverviewOut:
    project = await get_project(session, project_id)
    client = await session.get(Client, project.client_id)
    if client is None:
        raise NotFoundError(f"Client {project.client_id} not found")

    project_out = ProjectOut.model_validate(project).model_copy(
        update={"client_name": client.name}
    )
    client_out = ClientOut.model_validate(client)

    allowed_set = TRANSITIONS.get(project.status, set())
    allowed_transitions = [str(st) for st in _STATUS_ORDER if st in allowed_set]

    # Exact financial sums matching billing_service.ar_ledger rules.
    billed_raw = (
        await session.execute(
            select(func.coalesce(func.sum(Billing.net_amount), 0)).where(
                Billing.project_id == project.id,
                Billing.status.in_([BillingStatus.ISSUED, BillingStatus.APPROVED]),
            )
        )
    ).scalar_one()
    collected_raw = (
        await session.execute(
            select(func.coalesce(func.sum(Payment.amount), 0))
            .join(Billing, Billing.id == Payment.billing_id)
            .where(
                Billing.project_id == project.id,
                Billing.status != BillingStatus.VOID,
                Billing.deleted_at.is_(None),
            )
        )
    ).scalar_one()

    billed_amount = Decimal(str(billed_raw or "0.00")).quantize(Decimal("0.01"))
    collected_amount = Decimal(str(collected_raw or "0.00")).quantize(Decimal("0.01"))
    outstanding_amount = max(Decimal("0.00"), billed_amount - collected_amount)
    unbilled_amount = max(Decimal("0.00"), project.contract_amount - billed_amount)

    quotations_count = int(
        (
            await session.execute(
                select(func.count(Quotation.id)).where(
                    Quotation.project_id == project.id,
                    Quotation.deleted_at.is_(None),
                )
            )
        ).scalar_one()
    )
    latest_quotation_status = (
        await session.execute(
            select(Quotation.status)
            .where(Quotation.project_id == project.id, Quotation.deleted_at.is_(None))
            .order_by(Quotation.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()

    boms_count, released_boms_count = (
        await session.execute(
            select(
                func.count(Bom.id),
                func.coalesce(func.sum(case((Bom.status == BomStatus.RELEASED, 1), else_=0)), 0),
            ).where(Bom.project_id == project.id, Bom.deleted_at.is_(None))
        )
    ).one()

    cocs_count, signed_cocs_count = (
        await session.execute(
            select(
                func.count(CocCertificate.id),
                func.coalesce(
                    func.sum(case((CocCertificate.status == CertificateStatus.SIGNED, 1), else_=0)),
                    0,
                ),
            ).where(
                CocCertificate.project_id == project.id,
                CocCertificate.deleted_at.is_(None),
            )
        )
    ).one()

    wacs_count, signed_wacs_count = (
        await session.execute(
            select(
                func.count(WacCertificate.id),
                func.coalesce(
                    func.sum(case((WacCertificate.status == WacStatus.SIGNED, 1), else_=0)),
                    0,
                ),
            ).where(
                WacCertificate.project_id == project.id,
                WacCertificate.deleted_at.is_(None),
            )
        )
    ).one()

    billings_count, approved_billings_count = (
        await session.execute(
            select(
                func.count(Billing.id),
                func.coalesce(
                    func.sum(case((Billing.status == BillingStatus.APPROVED, 1), else_=0)),
                    0,
                ),
            ).where(
                Billing.project_id == project.id,
                Billing.status != BillingStatus.VOID,
                Billing.deleted_at.is_(None),
            )
        )
    ).one()

    return ProjectOverviewOut(
        project=project_out,
        client=client_out,
        allowed_transitions=allowed_transitions,
        billed_amount=billed_amount,
        collected_amount=collected_amount,
        outstanding_amount=outstanding_amount,
        unbilled_amount=unbilled_amount,
        quotations_count=quotations_count,
        latest_quotation_status=str(latest_quotation_status) if latest_quotation_status else None,
        boms_count=int(boms_count or 0),
        released_boms_count=int(released_boms_count or 0),
        cocs_count=int(cocs_count or 0),
        signed_cocs_count=int(signed_cocs_count or 0),
        wacs_count=int(wacs_count or 0),
        signed_wacs_count=int(signed_wacs_count or 0),
        billings_count=int(billings_count or 0),
        approved_billings_count=int(approved_billings_count or 0),
    )


# --- soft delete / retrieve (bin) -------------------------------------------
# D3: children are stamped with ONE shared timestamp so restore brings back
# exactly this tree; a child deleted independently keeps its own stamp.

_PROJECT_CHILD_MODELS = (Quotation, Bom, CocCertificate, WacCertificate, Billing)


async def soft_delete_project(
    session: AsyncSession, project_id: uuid.UUID, *, actor_id=None
) -> None:
    """Move to the bin. D2: blocked while the project carries issued money or
    issued/signed certificates — those stay on the void flow."""
    project = await get_project(session, project_id)

    live_billings = int(
        (
            await session.execute(
                select(func.count(Billing.id)).where(
                    Billing.project_id == project.id,
                    Billing.status.in_([BillingStatus.ISSUED, BillingStatus.APPROVED]),
                )
            )
        ).scalar_one()
    )
    if live_billings:
        raise ConflictError(
            "Project has issued/approved billings — void them before moving "
            "the project to the bin."
        )

    locked_certs = 0
    for model, statuses in (
        (CocCertificate, [CertificateStatus.ISSUED, CertificateStatus.SIGNED]),
        (WacCertificate, [WacStatus.ISSUED, WacStatus.SIGNED]),
    ):
        locked_certs += int(
            (
                await session.execute(
                    select(func.count(model.id)).where(
                        model.project_id == project.id, model.status.in_(statuses)
                    )
                )
            ).scalar_one()
        )
    if locked_certs:
        raise ConflictError(
            "Project has issued/signed certificates — void them before moving "
            "the project to the bin."
        )

    stamp = await soft_delete_record(
        session,
        obj=project,
        entity="project",
        actor_id=actor_id,
        diff={"project_code": project.project_code},
    )

    cascade = 0
    child_model: Any
    for child_model in _PROJECT_CHILD_MODELS:
        result = await session.execute(
            update(child_model)
            .where(child_model.project_id == project.id, child_model.deleted_at.is_(None))
            .values(deleted_at=stamp)
        )
        cascade += int(cast(CursorResult[Any], result).rowcount or 0)
    if cascade:
        await audit.record(
            session,
            actor_id=actor_id,
            action="project.cascade_deleted",
            entity="project",
            entity_id=project.id,
            diff={"project_code": project.project_code, "children": cascade},
        )
    await session.flush()


async def restore_project(
    session: AsyncSession, project_id: uuid.UUID, *, actor_id=None
) -> Project:
    """Retrieve from the bin. D4: the client must be live first; children
    stamped with this project's cascade stamp come back with it (D3)."""
    project = await fetch_for_restore(session, Project, project_id, label="Project")
    await ensure_parent_live(
        session, Client, project.client_id, label="Client"
    )

    stamp = project.deleted_at
    await restore_record(
        session,
        obj=project,
        entity="project",
        actor_id=actor_id,
        diff={"project_code": project.project_code},
    )

    restored = 0
    child_model: Any
    for child_model in _PROJECT_CHILD_MODELS:
        result = await session.execute(
            update(child_model)
            .where(child_model.project_id == project.id, child_model.deleted_at == stamp)
            .values(deleted_at=None)
        )
        restored += int(cast(CursorResult[Any], result).rowcount or 0)
    if restored:
        await audit.record(
            session,
            actor_id=actor_id,
            action="project.cascade_restored",
            entity="project",
            entity_id=project.id,
            diff={"project_code": project.project_code, "children": restored},
        )
    await session.flush()
    return project
