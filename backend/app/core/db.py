"""Async SQLAlchemy engine/session.

NUMERIC columns come back as Decimal — the app never converts money to float.
PgBouncer transaction pooling (staging/prod) disables asyncpg statement caches;
Alembic migrates over a direct connection.
"""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    """Declarative base for all module models."""


engine = create_async_engine(
    settings.database_url,
    echo=settings.db_echo,
    pool_pre_ping=True,
    connect_args={"statement_cache_size": 0, "prepared_statement_cache_size": 0}
    if settings.database_url.startswith("postgresql")
    else {},
)

SessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_session() -> AsyncIterator[AsyncSession]:
    """Yield a session that COMMITS on success and ROLLS BACK on error.

    Without the explicit commit, flushes are discarded when the session closes
    at request end (documents would silently vanish after responding).
    Committed domain events are published to the EventBus right after commit.
    """
    from app.shared.events import event_bus

    async with SessionLocal() as session:
        try:
            yield session
        except Exception:
            session.info.pop("_pending_events", None)
            await session.rollback()
            raise
        else:
            pending = session.info.pop("_pending_events", [])
            await session.commit()
            for evt in pending:
                await event_bus.publish(evt)


SessionDep = Annotated[AsyncSession, Depends(get_session)]


async def dispose_engine() -> None:
    await engine.dispose()
