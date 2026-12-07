"""Real-time domain event bus and Server-Sent Events (SSE) stream.

Events are queued onto `session.info["_pending_events"]` inside service
functions and published in `app.core.db.get_session()` *after* the database
transaction commits, guaranteeing subscribers never refetch uncommitted data.

When Redis is reachable at `settings.redis_url`, events are fanned out across
workers via Redis Pub/Sub; if Redis is unavailable (local dev / unit tests),
the bus seamlessly operates in-process.
"""

from __future__ import annotations

import asyncio
import json
import logging
from contextlib import suppress
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Request
from fastapi.responses import StreamingResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import UnauthorizedError

logger = logging.getLogger(__name__)

_CHANNEL = "metalpro:events"


class EventBus:
    """Broadcasts committed domain change events to connected SSE clients."""

    def __init__(self) -> None:
        self._subscribers: set[asyncio.Queue[dict[str, Any]]] = set()
        self._redis = None
        self._listener_task: asyncio.Task[None] | None = None

    async def start(self) -> None:
        """Optionally connect to Redis Pub/Sub for multi-worker fan-out."""
        if not settings.redis_url or self._listener_task is not None:
            return
        try:
            import redis.asyncio as aioredis

            client = aioredis.from_url(
                settings.redis_url,
                decode_responses=True,
                socket_connect_timeout=1.0,
            )
            await client.ping()
            self._redis = client
            self._listener_task = asyncio.create_task(self._redis_loop())
            logger.info("EventBus connected to Redis Pub/Sub (%s)", _CHANNEL)
        except Exception:
            # Graceful fallback to in-process fan-out when Redis is not running.
            self._redis = None
            logger.debug("Redis unavailable; EventBus running in-process only.")

    async def stop(self) -> None:
        if self._listener_task is not None:
            self._listener_task.cancel()
            with suppress(asyncio.CancelledError):
                await self._listener_task
            self._listener_task = None
        if self._redis is not None:
            with suppress(Exception):
                await self._redis.aclose()
            self._redis = None

    async def _redis_loop(self) -> None:
        if self._redis is None:
            return
        pubsub = self._redis.pubsub()
        await pubsub.subscribe(_CHANNEL)
        try:
            async for message in pubsub.listen():
                if message.get("type") != "message":
                    continue
                raw = message.get("data")
                if not isinstance(raw, str):
                    continue
                try:
                    event = json.loads(raw)
                except ValueError:
                    continue
                self._dispatch_local(event)
        finally:
            with suppress(Exception):
                await pubsub.unsubscribe(_CHANNEL)
                await pubsub.aclose()

    def _dispatch_local(self, event: dict[str, Any]) -> None:
        stale: list[asyncio.Queue[dict[str, Any]]] = []
        for queue in list(self._subscribers):
            if queue.full():
                # Drop oldest unread event to keep slow clients from growing unbounded.
                with suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            try:
                queue.put_nowait(event)
            except asyncio.QueueFull:
                stale.append(queue)
        for q in stale:
            self._subscribers.discard(q)

    async def publish(self, event: dict[str, Any]) -> None:
        if self._redis is not None:
            try:
                await self._redis.publish(_CHANNEL, json.dumps(event))
                return
            except Exception:
                logger.warning("Redis publish failed; falling back to local dispatch.")
        self._dispatch_local(event)

    def subscribe(self) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=128)
        self._subscribers.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue[dict[str, Any]]) -> None:
        self._subscribers.discard(queue)


event_bus = EventBus()


def queue_event(
    session: AsyncSession,
    *,
    entity: str,
    action: str,
    entity_id: Any = None,
    project_id: Any = None,
) -> None:
    """Attach a domain event to the session to be published upon commit."""
    pending: list[dict[str, Any]] = session.info.setdefault("_pending_events", [])
    pending.append(
        {
            "entity": entity,
            "action": action,
            "entity_id": str(entity_id) if entity_id else None,
            "project_id": str(project_id) if project_id else None,
            "ts": datetime.now(tz=UTC).isoformat(),
        }
    )


router = APIRouter()


@router.get("/stream")
async def stream_events(request: Request):
    """Authenticated Server-Sent Events stream of committed domain changes."""
    user = getattr(request.state, "user", None)
    if user is None:
        raise UnauthorizedError("Authentication required.")

    queue = event_bus.subscribe()

    async def _generator():
        try:
            yield f"event: connected\ndata: {json.dumps({'status': 'live'})}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    evt = await asyncio.wait_for(queue.get(), timeout=25.0)
                    yield f"event: domain_change\ndata: {json.dumps(evt)}\n\n"
                except TimeoutError:
                    yield ": keepalive\n\n"
        finally:
            event_bus.unsubscribe(queue)

    return StreamingResponse(
        _generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
