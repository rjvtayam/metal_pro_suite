"""clients service — creation allocates CLT numbers race-free via the shared
numbering service (never MAX(id)+1)."""

import uuid
from decimal import Decimal

from sqlalchemy import case, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.modules.clients.models import Client, ClientContact
from app.modules.clients.schemas import (
    ClientContactCreate,
    ClientContactOut,
    ClientCreate,
    ClientDetailOut,
    ClientOut,
    ClientStatsOut,
    ClientUpdate,
)
from app.modules.projects.models import Project
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, year_scope
from app.shared.soft_delete import fetch_for_restore, restore_record, soft_delete_record


def _search_clause(search: str):
    pat = f"%{search}%"
    return or_(
        Client.name.ilike(pat),
        Client.client_code.ilike(pat),
        Client.city.ilike(pat),
        Client.tin.ilike(pat),
    )


async def _project_stats_map(
    session: AsyncSession, client_ids: list[uuid.UUID]
) -> dict[uuid.UUID, tuple[int, Decimal]]:
    if not client_ids:
        return {}
    stmt = (
        select(
            Project.client_id,
            func.count(Project.id),
            func.coalesce(func.sum(Project.contract_amount), 0),
        )
        .where(Project.deleted_at.is_(None), Project.client_id.in_(client_ids))
        .group_by(Project.client_id)
    )
    rows = (await session.execute(stmt)).all()
    return {
        cid: (int(cnt or 0), Decimal(str(total or "0.00")))
        for cid, cnt, total in rows
    }


def _to_client_out(
    client: Client, stats_map: dict[uuid.UUID, tuple[int, Decimal]]
) -> ClientOut:
    cnt, total = stats_map.get(client.id, (0, Decimal("0.00")))
    return ClientOut.model_validate(client).model_copy(
        update={"projects_count": cnt, "contract_total": total}
    )


async def create_client(session: AsyncSession, payload: ClientCreate, *, actor_id=None) -> Client:
    code = await allocate_number(session, "client", year_scope())

    client = Client(
        client_code=code,
        name=payload.name,
        address_line1=payload.address_line1,
        address_line2=payload.address_line2,
        city=payload.city,
        region=payload.region,
        postal_code=payload.postal_code,
        tin=payload.tin,
        phone=payload.phone,
        email=str(payload.email) if payload.email else None,
    )
    session.add(client)
    await session.flush()

    for contact in payload.contacts:
        session.add(
            ClientContact(
                client_id=client.id,
                name=contact.name,
                position=contact.position,
                email=str(contact.email) if contact.email else None,
                phone=contact.phone,
                is_primary=contact.is_primary,
            )
        )

    await audit.record(
        session,
        actor_id=actor_id,
        action="client.created",
        entity="client",
        entity_id=client.id,
        diff={"client_code": code, "name": payload.name},
    )
    queue_event(session, entity="client", action="created", entity_id=client.id)
    await session.flush()
    return client


async def list_clients(
    session: AsyncSession,
    *,
    limit: int = 50,
    offset: int = 0,
    search: str | None = None,
    is_active: bool | None = None,
) -> list[Client]:
    stmt = select(Client).where(Client.deleted_at.is_(None)).order_by(Client.created_at.desc())
    if is_active is not None:
        stmt = stmt.where(Client.is_active.is_(is_active))
    if search:
        stmt = stmt.where(_search_clause(search))
    stmt = stmt.offset(max(offset, 0)).limit(min(limit, 500))
    return list((await session.execute(stmt)).scalars())


async def list_client_outs(
    session: AsyncSession,
    *,
    limit: int = 50,
    offset: int = 0,
    search: str | None = None,
    is_active: bool | None = None,
) -> list[ClientOut]:
    clients = await list_clients(
        session, limit=limit, offset=offset, search=search, is_active=is_active
    )
    stats_map = await _project_stats_map(session, [c.id for c in clients])
    return [_to_client_out(c, stats_map) for c in clients]


async def count_clients(
    session: AsyncSession,
    *,
    search: str | None = None,
    is_active: bool | None = None,
) -> int:
    stmt = select(func.count(Client.id)).where(Client.deleted_at.is_(None))
    if is_active is not None:
        stmt = stmt.where(Client.is_active.is_(is_active))
    if search:
        stmt = stmt.where(_search_clause(search))
    return int((await session.execute(stmt)).scalar_one())


async def get_client_stats(session: AsyncSession) -> ClientStatsOut:
    total, active = (
        await session.execute(
            select(
                func.count(Client.id),
                func.coalesce(func.sum(case((Client.is_active.is_(True), 1), else_=0)), 0),
            ).where(Client.deleted_at.is_(None))
        )
    ).one()
    with_projects, portfolio_raw = (
        await session.execute(
            select(
                func.count(func.distinct(Project.client_id)),
                func.coalesce(func.sum(Project.contract_amount), 0),
            )
            .join(Client, Client.id == Project.client_id)
            .where(Project.deleted_at.is_(None), Client.deleted_at.is_(None))
        )
    ).one()
    contacts_total = int(
        (
            await session.execute(
                select(func.count(ClientContact.id))
                .join(Client, Client.id == ClientContact.client_id)
                .where(Client.deleted_at.is_(None))
            )
        ).scalar_one()
    )
    total_i = int(total or 0)
    active_i = int(active or 0)
    return ClientStatsOut(
        total=total_i,
        active=active_i,
        archived=max(0, total_i - active_i),
        with_projects=int(with_projects or 0),
        portfolio_total=Decimal(str(portfolio_raw or "0.00")),
        contacts_total=contacts_total,
    )


async def get_client(session: AsyncSession, client_id: uuid.UUID) -> Client:
    client = await session.get(Client, client_id)
    if client is None or client.deleted_at is not None:
        raise NotFoundError(f"Client {client_id} not found")
    return client


async def get_client_detail(session: AsyncSession, client_id: uuid.UUID) -> ClientDetailOut:
    client = await get_client(session, client_id)
    contact_rows = list(
        (
            await session.execute(
                select(ClientContact)
                .where(ClientContact.client_id == client.id)
                .order_by(ClientContact.is_primary.desc(), ClientContact.created_at.asc())
            )
        ).scalars()
    )
    stats_map = await _project_stats_map(session, [client.id])
    cnt, total = stats_map.get(client.id, (0, Decimal("0.00")))
    return ClientDetailOut(
        id=client.id,
        client_code=client.client_code,
        name=client.name,
        address_line1=client.address_line1,
        address_line2=client.address_line2,
        city=client.city,
        region=client.region,
        postal_code=client.postal_code,
        tin=client.tin,
        phone=client.phone,
        email=client.email,
        is_active=client.is_active,
        projects_count=cnt,
        contract_total=total,
        created_at=client.created_at,
        contacts=[ClientContactOut.model_validate(c) for c in contact_rows],
    )


async def update_client(
    session: AsyncSession,
    client_id: uuid.UUID,
    payload: ClientUpdate,
    *,
    actor_id=None,
) -> ClientDetailOut:
    client = await get_client(session, client_id)
    data = payload.model_dump(exclude_unset=True)
    changed: dict[str, object] = {}
    for field, val in data.items():
        next_val = str(val) if field == "email" and val is not None else val
        if getattr(client, field) != next_val:
            setattr(client, field, next_val)
            changed[field] = next_val

    if changed:
        await audit.record(
            session,
            actor_id=actor_id,
            action="client.updated",
            entity="client",
            entity_id=client.id,
            diff={"client_code": client.client_code, **changed},
        )
        queue_event(session, entity="client", action="updated", entity_id=client.id)
        await session.flush()

    return await get_client_detail(session, client.id)


async def add_client_contact(
    session: AsyncSession,
    client_id: uuid.UUID,
    payload: ClientContactCreate,
    *,
    actor_id=None,
) -> ClientContact:
    client = await get_client(session, client_id)
    contact = ClientContact(
        client_id=client.id,
        name=payload.name,
        position=payload.position,
        email=str(payload.email) if payload.email else None,
        phone=payload.phone,
        is_primary=payload.is_primary,
    )
    session.add(contact)
    await session.flush()
    await audit.record(
        session,
        actor_id=actor_id,
        action="client.contact_added",
        entity="client",
        entity_id=client.id,
        diff={"client_code": client.client_code, "contact_name": contact.name},
    )
    queue_event(session, entity="client", action="updated", entity_id=client.id)
    await session.flush()
    return contact


async def soft_delete_client(session: AsyncSession, client_id: uuid.UUID, *, actor_id=None) -> None:
    """Move to the bin. D2: blocked while the client has live projects."""
    client = await get_client(session, client_id)
    live_projects = int(
        (
            await session.execute(
                select(func.count(Project.id)).where(
                    Project.client_id == client.id, Project.deleted_at.is_(None)
                )
            )
        ).scalar_one()
    )
    if live_projects:
        raise ConflictError(
            f"Client has {live_projects} live project(s) — move them to the bin first."
        )
    await soft_delete_record(
        session,
        obj=client,
        entity="client",
        actor_id=actor_id,
        diff={"client_code": client.client_code},
    )


async def restore_client(
    session: AsyncSession, client_id: uuid.UUID, *, actor_id=None
) -> Client:
    """Retrieve from the bin. Deleted projects keep their own stamps (D3)."""
    client = await fetch_for_restore(session, Client, client_id, label="Client")
    await restore_record(
        session,
        obj=client,
        entity="client",
        actor_id=actor_id,
        diff={"client_code": client.client_code},
    )
    return client
