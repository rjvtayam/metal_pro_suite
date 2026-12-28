"""Global Bin router — aggregated soft-deleted records across all modules.

Plan: docs/SOFT_DELETE_PLAN.md
- D6: the listing is filtered by each entity's read permission; move-to-bin
  and restore stay on the per-module routers (DELETE /{module}/{id} and
  POST /{module}/{id}/restore).
- D7 (pulled forward from Phase 7, 26 Dec 2026): DELETE /{entity}/{id}
  permanently removes a binned record — admin only, cascades down the D3
  tree, and writes one `{entity}.purged` audit row per removed record.
- One row per deleted record. `restorable` is computed server-side against
  D4 (parent must be live) so the UI can show the reason instead of a
  failing button.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import SessionDep
from app.core.exceptions import (
    ConflictError,
    PermissionDeniedError,
    UnauthorizedError,
    UnprocessableError,
)
from app.core.rbac import has_permission, require
from app.modules.billing.models import Billing, BillingItem, Payment
from app.modules.bom.models import Bom, BomItem
from app.modules.clients.models import Client, ClientContact
from app.modules.coc.models import CocAnnexPhoto, CocCertificate, CocScopeRow
from app.modules.projects.models import Project
from app.modules.quotations.models import Quotation, QuotationItem
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate
from app.schemas.base import BaseSchema
from app.shared import audit
from app.shared.audit_models import AuditLog
from app.shared.events import queue_event
from app.shared.soft_delete import fetch_for_restore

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


class PurgeOut(BaseSchema):
    """Rows removed per entity — the acting UI invalidates exactly these."""

    purged: dict[str, int]


@dataclass(frozen=True)
class _Spec:
    entity: str
    model: type[Any]
    permission: str
    code_col: Any | None  # column, or None when composed in Python
    title_col: Any | None
    status_col: Any | None
    parent: str | None  # None | "client" | "project"
    parent_id_col: Any | None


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

# Physical child rows that leave with their parent — they carry no
# `deleted_at` of their own (D3 stamps only entity rows).
_ITEM_TABLES: dict[str, tuple[tuple[type, str], ...]] = {
    "client": ((ClientContact, "client_id"),),
    "quotation": ((QuotationItem, "quotation_id"),),
    "bom": ((BomItem, "bom_id"),),
    "coc": ((CocScopeRow, "coc_id"), (CocAnnexPhoto, "coc_id")),
    "billing": ((BillingItem, "billing_id"), (Payment, "billing_id")),
}

# Entity delete order — reverse of the FK edges: every child table before
# the parent it points at (quotation/bom/... -> project -> client), so the
# purge never trips a constraint mid-transaction.
_PURGE_ORDER = ("quotation", "bom", "coc", "wac", "billing", "project", "client")


async def _binned_under(
    session: AsyncSession, model: Any, fk: Any, parent_id: UUID
) -> list[UUID]:
    """Ids of the binned children hanging off `parent_id`."""
    rows = (
        await session.execute(
            select(model.id).where(fk == parent_id, model.deleted_at.is_not(None))
        )
    ).scalars()
    return list(rows)


async def _live_under(session: AsyncSession, model: Any, fk: Any, parent_id: UUID) -> int:
    """Count of LIVE children — a binned parent must never have any (D3/D4)."""
    return int(
        (
            await session.execute(
                select(func.count(model.id)).where(
                    fk == parent_id, model.deleted_at.is_(None)
                )
            )
        ).scalar_one()
    )


async def _collect_purge_set(
    session: AsyncSession, spec: _Spec, root: Any
) -> dict[str, list[UUID]]:
    """Every binned row that must leave with `root`, keyed by entity.

    D3 (cascade stamp) + D4 (a parent must be live before a child can be
    restored) keep a binned parent's children in the bin too, so the live
    guards below should never fire — they are the tripwire that turns an
    invariant breach into a clean 409 instead of an orphaned row or an FK
    error. Quotation revisions self-reference via `parent_quotation_id`, so
    binned revisions of a purged quotation join the set transitively.
    """
    ids: dict[str, list[UUID]] = {spec.entity: [root.id]}
    project_roots: list[UUID] = []

    if spec.entity == "client":
        live = await _live_under(session, Project, Project.client_id, root.id)
        if live:
            raise ConflictError(f"{live} live project(s) still reference this client.")
        project_roots = await _binned_under(session, Project, Project.client_id, root.id)
        if project_roots:
            ids["project"] = project_roots
    elif spec.entity == "project":
        project_roots = [root.id]

    if project_roots:
        for child in (s for s in _SPECS if s.parent == "project"):
            child_ids: list[UUID] = []
            for pid in project_roots:
                live = await _live_under(session, child.model, child.parent_id_col, pid)
                if live:
                    raise ConflictError(
                        f"{live} live {child.entity}(s) still reference a binned project."
                    )
                child_ids.extend(
                    await _binned_under(session, child.model, child.parent_id_col, pid)
                )
            if child_ids:
                ids[child.entity] = child_ids

    if "quotation" in ids:
        quote_ids = ids["quotation"]
        while True:
            refs = (
                await session.execute(
                    select(Quotation.id, Quotation.deleted_at).where(
                        Quotation.parent_quotation_id.in_(quote_ids),
                        ~Quotation.id.in_(quote_ids),
                    )
                )
            ).all()
            if not refs:
                break
            live_revs = [qid for qid, deleted_at in refs if deleted_at is None]
            if live_revs:
                raise ConflictError(
                    f"{len(live_revs)} live quotation revision(s) still reference this record."
                )
            quote_ids = [*quote_ids, *(qid for qid, _ in refs)]
        ids["quotation"] = quote_ids

    return ids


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
        rows: list[Any] = list(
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
                proj_live_rows = (
                    await session.execute(
                        select(Project.id, Project.deleted_at).where(Project.id.in_(pids))
                    )
                ).all()
                for pid, pdeleted in proj_live_rows:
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


@router.delete("/{entity}/{id}", response_model=PurgeOut)
async def purge_bin_item(
    session: SessionDep,
    entity: str,
    id: UUID,
    actor: object = Depends(require("*")),  # D7: admin only
):
    """Permanently delete a binned record (D7 — admin only).

    Removes the record together with everything the D3 cascade put in the
    bin with it, writes one `{entity}.purged` audit row per removed record
    and queues the SSE `purged` events. The record must already be binned,
    mirroring restore: 404 unknown · 409 still live · 422 unknown entity.
    """
    if entity not in _SPEC_BY_ENTITY:
        raise UnprocessableError(
            f"Unknown bin entity '{entity}' — expected one of: "
            f"{', '.join(_SPEC_BY_ENTITY)}."
        )
    spec = _SPEC_BY_ENTITY[entity]
    root = await fetch_for_restore(session, spec.model, id, label=entity.title())

    ids = await _collect_purge_set(session, spec, root)

    # Children first (physical rows, then entity rows) — see _PURGE_ORDER.
    for name in _PURGE_ORDER:
        row_ids = ids.get(name)
        if not row_ids:
            continue
        for table, fk_col in _ITEM_TABLES.get(name, ()):
            await session.execute(delete(table).where(getattr(table, fk_col).in_(row_ids)))
        model = _SPEC_BY_ENTITY[name].model
        await session.execute(delete(model).where(model.id.in_(row_ids)))

    actor_id = actor["id"] if isinstance(actor, dict) else None
    counts = {name: len(row_ids) for name, row_ids in ids.items()}
    root_project_id = getattr(root, "project_id", None)
    for name, row_ids in ids.items():
        for row_id in row_ids:
            await audit.record(
                session,
                actor_id=actor_id,
                action=f"{name}.purged",
                entity=name,
                entity_id=row_id,
                diff={"purged": counts} if name == entity else {"cascade": True},
            )
            queue_event(
                session,
                entity=name,
                action="purged",
                entity_id=row_id,
                project_id=root_project_id,
            )
    await session.flush()
    return PurgeOut(purged=counts)
