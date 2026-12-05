"""clients service — creation allocates CLT numbers race-free via the shared
numbering service (never MAX(id)+1)."""

import uuid
from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import NotFoundError
from app.modules.clients.models import Client, ClientContact
from app.modules.clients.schemas import ClientCreate
from app.shared import audit
from app.shared.numbering import allocate_number, year_scope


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
    await session.flush()
    return client


async def list_clients(
    session: AsyncSession, *, limit: int = 50, search: str | None = None
) -> list[Client]:
    stmt = select(Client).where(Client.deleted_at.is_(None)).order_by(Client.created_at.desc())
    if search:
        stmt = stmt.where(Client.name.ilike(f"%{search}%"))
    stmt = stmt.limit(min(limit, 100))
    return list((await session.execute(stmt)).scalars())


async def get_client(session: AsyncSession, client_id: uuid.UUID) -> Client:
    client = await session.get(Client, client_id)
    if client is None or client.deleted_at is not None:
        raise NotFoundError(f"Client {client_id} not found")
    return client


async def soft_delete_client(session: AsyncSession, client_id: uuid.UUID, *, actor_id=None) -> None:
    client = await get_client(session, client_id)
    client.deleted_at = datetime.now(tz=UTC)
    await audit.record(
        session,
        actor_id=actor_id,
        action="client.deleted",
        entity="client",
        entity_id=client.id,
    )
    await session.flush()
