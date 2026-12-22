"""Global Bin router — aggregated soft-deleted records across all modules.

Plan: docs/SOFT_DELETE_PLAN.md
- D6: the listing is filtered by each entity's read permission; move-to-bin
  and restore stay on the per-module routers (DELETE /{module}/{id} and
  POST /{module}/{id}/restore).
- One row per deleted record. `restorable` is computed server-side against
  D4 (parent must be live) so the UI can show the reason instead of a
  failing button.
"""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionDep
from app.core.exceptions import PermissionDeniedError, UnauthorizedError, UnprocessableError
from app.core.rbac import has_permission, require
from app.modules.billing.models import Billing
from app.modules.bom.models import Bom
from app.modules.clients.models import Client
from app.modules.coc.models import CocCertificate
from app.modules.projects.models import Project
from app.modules.quotations.models import Quotation
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate
from app.schemas.base import BaseSchema
from app.shared.audit_models import AuditLog

router = APIRouter()


class BinItemOut(BaseSchema):
    entity: str
    id: UUID
    code: str
    title: str | None = None
    status: str | None = None
    project_code: str | None = None
    deleted_at: datetime
    deleted_by: str | None = None
    restorable: bool = True
    block_reason: str | None = None


class BinOut(BaseSchema):
    items: list[BinItemOut]
    counts: dict[str, int]


@dataclass(frozen=True)
class _Spec:
    entity: str
    model: type
    permission: str
    code_col: object | None  # column, or None when composed in Python
    title_col: object | None
    status_col: object | None
    parent: str | None  # None | "client" | "project"
    parent_id_col: object | None


_SPECS: tuple[_Spec, ...] = (
    _Spec(
        entity="client",
        model=Client,
        permission="client.read",
        code_col=Client.client_code,
        title_col=Client.name,
        status_col=None,
        parent=None,
        parent_id_col=None,
    ),
    _Spec(
        entity="project",
        model=Project,
        permission="project.read",
        code_col=Project.project_code,
        title_col=Project.subject,
        status_col=Project.status,
        parent="client",
        parent_id_col=Project.client_id,
    ),
    _Spec(
        entity="quotation",
        model=Quotation,
        permission="quotation.read",
        code_col=Quotation.quotation_no,
        title_col=None,  # falls back to the project subject
        status_col=Quotation.status,
        parent="project",
        parent_id_col=Quotation.project_id,
    ),
    _Spec(
        entity="bom",
        model=Bom,
        permission="bom.read",
        code_col=None,  # composed: "{bom_type}-v{version}"
        title_col=None,  # falls back to the project subject
        status_col=Bom.status,
        parent="project",
        parent_id_col=Bom.project_id,
    ),
    _Spec(
        entity="coc",
        model=CocCertificate,
        permission="certificate.read",
        code_col=CocCertificate.coc_no,
        title_col=CocCertificate.subject,
        status_col=CocCertificate.status,
        parent="project",
        parent_id_col=CocCertificate.project_id,
    ),
    _Spec(
        entity="wac",
        model=WacCertificate,
        permission="certificate.read",
        code_col=WacCertificate.wac_no,
        title_col=None,  # falls back to the project subject
        status_col=WacCertificate.status,
        parent="project",
        parent_id_col=WacCertificate.project_id,
    ),
    _Spec(
        entity="billing",
        model=Billing,
        permission="billing.read",
        code_col=Billing.billing_no,
        title_col=None,  # falls back to the project subject
        status_col=Billing.status,
        parent="project",
        parent_id_col=Billing.project_id,
    ),
)

_SPEC_BY_ENTITY = {s.entity: s for s in _SPECS}


async def _actor_names(session: AsyncSession, actor_ids: set[UUID]) -> dict[UUID, str]:
    if not actor_ids:
        return {}
    rows = (
        await session.execute(select(User.id, User.full_name).where(User.id.in_(actor_ids)))
    ).all()
    return {uid: name for uid, name in rows}


async def _direct_delete_actors(
    session: AsyncSession, spec: _Spec, ids: list[UUID]
) -> dict[UUID, UUID | None]:
    """Latest `{entity}.deleted` audit actor per record (direct deletes)."""
    if not ids:
        return {}
    rows = (
        await session.execute(
            select(AuditLog.entity_id, AuditLog.actor_id)
            .where(
                AuditLog.action == f"{spec.entity}.deleted",
                AuditLog.entity_id.in_([str(i) for i in ids]),
            )
            .order_by(AuditLog.created_at.desc())
        )
    ).all()
    out: dict[UUID, UUID | None] = {}
    for entity_id_str, actor_id in rows:
        try:
            key = UUID(str(entity_id_str))
        except (ValueError, TypeError):
            continue
        if key not in out:  # newest first — first occurrence wins
            out[key] = actor_id
    return out


async def _project_delete_actors(
    session: AsyncSession, project_ids: set[UUID]
) -> dict[UUID, UUID | None]:
    """Actors of `project.deleted` audits — cascade fallback for children."""
    if not project_ids:
        return {}
    rows = (
        await session.execute(
            select(AuditLog.entity_id, AuditLog.actor_id)
            .where(
                AuditLog.action == "project.deleted",
                AuditLog.entity_id.in_([str(i) for i in project_ids]),
            )
            .order_by(AuditLog.created_at.desc())
        )
    ).all()
    out: dict[UUID, UUID | None] = {}
    for entity_id_str, actor_id in rows:
        try:
            key = UUID(str(entity_id_str))
        except (ValueError, TypeError):
            continue
        if key not in out:
            out[key] = actor_id
    return out


@router.get("", response_model=BinOut)
async def list_bin(
    request: Request,
    session: SessionDep,
    entity: str | None = Query(default=None, max_length=32),
    limit: int = Query(default=500, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("dashboard.read")),
):
    """Merged bin listing (D6: filtered by per-entity read permission).

    `require` re-validates the account against the database on every call — a
    deactivated or service-ended user is rejected even while their token is
    still valid (audit: the bin previously skipped it). The per-entity read
    filter below then narrows rows to what the role may see. `offset`/`limit`
    window the merged, date-ordered list; `counts` stay global so tabs and
    chips remain exact at any window (zero truncation).
    """
    role = getattr(request.state, "role", None)
    if role is None:
        raise UnauthorizedError("Authentication required.")

    if entity is not None and entity not in _SPEC_BY_ENTITY:
        raise UnprocessableError(
            f"Unknown bin entity '{entity}' — expected one of: "
            f"{', '.join(_SPEC_BY_ENTITY)}."
        )

    active = [s for s in _SPECS if has_permission(role, s.permission)]
    if entity is not None:
        if not any(s.entity == entity for s in active):
            raise PermissionDeniedError(
                f"Missing permission: {_SPEC_BY_ENTITY[entity].permission}"
            )
        active = [s for s in active if s.entity == entity]

    counts: dict[str, int] = {}
    items: list[BinItemOut] = []
    # shared context across entities
    project_ctx: dict[UUID, tuple[str, str]] = {}  # project id -> (code, subject)
    direct_actor: dict[tuple[str, UUID], UUID | None] = {}
    row_project: dict[tuple[str, UUID], UUID] = {}  # child row -> project id
    parent_live: dict[UUID, bool] = {}

    for spec in active:
        model = spec.model
        counts[spec.entity] = int(
            (
                await session.execute(
                    select(func.count(model.id)).where(model.deleted_at.is_not(None))
                )
            ).scalar_one()
        )
        rows = list(
            (
                await session.execute(
                    select(model)
                    .where(model.deleted_at.is_not(None))
                    # id breaks deleted_at ties so two windows can never
                    # overlap or skip a row (paging must be deterministic)
                    .order_by(model.deleted_at.desc(), model.id.desc())
                    # the merged window needs each entity's top offset+limit
                    .limit(limit + offset)
                )
            ).scalars()
        )
        if not rows:
            continue

        by_map = await _direct_delete_actors(session, spec, [r.id for r in rows])
        for r in rows:
            direct_actor[(spec.entity, r.id)] = by_map.get(r.id)

        # project context (code + subject) for this entity's rows
        if spec.entity == "project":
            for r in rows:
                project_ctx[r.id] = (r.project_code, r.subject or "")
        elif spec.parent == "project":
            pids = {r.project_id for r in rows} - project_ctx.keys()
            if pids:
                prows = (
                    await session.execute(
                        select(Project.id, Project.project_code, Project.subject).where(
                            Project.id.in_(pids)
                        )
                    )
                ).all()
                for pid, pcode, psubj in prows:
                    project_ctx[pid] = (pcode, psubj or "")

        # parent liveness for the D4 restore rule
        if spec.parent == "client":
            cids = {r.client_id for r in rows} - parent_live.keys()
            if cids:
                crows = (
                    await session.execute(
                        select(Client.id, Client.deleted_at).where(Client.id.in_(cids))
                    )
                ).all()
                for cid, cdeleted in crows:
                    parent_live[cid] = cdeleted is None
        elif spec.parent == "project":
            pids = {r.project_id for r in rows} - parent_live.keys()
            if pids:
                prows = (
                    await session.execute(
                        select(Project.id, Project.deleted_at).where(Project.id.in_(pids))
                    )
                ).all()
                for pid, pdeleted in prows:
                    parent_live[pid] = pdeleted is None

        for r in rows:
            if spec.code_col is not None:
                code = str(getattr(r, spec.code_col.key))
            else:  # BOM has no document number
                code = f"{r.bom_type}-v{r.version}"
            title = str(getattr(r, spec.title_col.key)) if spec.title_col is not None else None
            project_code = None
            if spec.entity == "project":
                project_code = r.project_code
            elif spec.parent == "project":
                row_project[(spec.entity, r.id)] = r.project_id
                if r.project_id in project_ctx:
                    project_code = project_ctx[r.project_id][0]
                    if title is None:
                        title = project_ctx[r.project_id][1] or None

            restorable = True
            block_reason = None
            if spec.parent == "client" and not parent_live.get(r.client_id, True):
                restorable = False
                block_reason = "Client is in the bin — restore it first."
            elif spec.parent == "project" and not parent_live.get(r.project_id, True):
                restorable = False
                block_reason = "Project is in the bin — restore it first."

            items.append(
                BinItemOut(
                    entity=spec.entity,
                    id=r.id,
                    code=code,
                    title=title,
                    status=str(getattr(r, spec.status_col.key)) if spec.status_col else None,
                    project_code=project_code,
                    deleted_at=r.deleted_at,
                    restorable=restorable,
                    block_reason=block_reason,
                )
            )

    # --- deleted_by resolution -------------------------------------------
    # Direct deletes carry their own audit row; cascade-stamped children have
    # none, so fall back to the actor of the parent project's delete.
    actor_map: dict[tuple[str, UUID], UUID | None] = dict(direct_actor)
    missing = [
        key
        for key, actor in actor_map.items()
        if actor is None and key[0] != "project"
    ]
    if missing:
        orphan_pids = {row_project[k] for k in missing if k in row_project}
        proj_actors = await _project_delete_actors(session, orphan_pids)
        for key in missing:
            pid = row_project.get(key)
            if pid is not None:
                actor_map[key] = proj_actors.get(pid)

    actor_ids = {a for a in actor_map.values() if a is not None}
    names = await _actor_names(session, actor_ids)
    for it in items:
        actor = actor_map.get((it.entity, it.id))
        if actor is not None:
            it.deleted_by = names.get(actor)

    items.sort(key=lambda i: (i.deleted_at, i.id), reverse=True)
    return BinOut(items=items[offset : offset + limit], counts=counts)
