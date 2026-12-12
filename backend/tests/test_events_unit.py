"""Event bus semantics (docs/UPGRADE_PLAN.md, Phase 1).

No Redis and no network here: the bus is exercised through its own API so the
in-process fallback, slow-subscriber backpressure and shutdown path are pinned.
"""

import asyncio
import json

import pytest

from app.core.config import settings
from app.shared.events import EventBus, queue_event


class FakeSession:
    """Just enough of AsyncSession for queue_event (it only touches .info)."""

    def __init__(self) -> None:
        self.info: dict[str, object] = {}


class FailingRedis:
    async def publish(self, *args, **kwargs):
        raise ConnectionError("redis is down")


def test_publish_reaches_every_subscriber():
    bus = EventBus()
    a, b = bus.subscribe(), bus.subscribe()

    asyncio.run(bus.publish({"entity": "billing", "action": "issued"}))

    assert a.get_nowait() == {"entity": "billing", "action": "issued"}
    assert b.get_nowait() == {"entity": "billing", "action": "issued"}


def test_unsubscribe_stops_delivery():
    bus = EventBus()
    queue = bus.subscribe()
    bus.unsubscribe(queue)

    asyncio.run(bus.publish({"entity": "bom", "action": "released"}))

    assert queue.empty()


def test_slow_subscriber_drops_its_oldest_event_instead_of_growing():
    """A stalled browser tab must not turn into unbounded memory."""
    bus = EventBus()
    queue: asyncio.Queue = asyncio.Queue(maxsize=2)
    bus._subscribers.add(queue)
    queue.put_nowait({"n": 0})
    queue.put_nowait({"n": 1})

    asyncio.run(bus.publish({"n": 2}))

    assert queue.qsize() == 2
    assert queue.get_nowait() == {"n": 1}  # 0 was evicted
    assert queue.get_nowait() == {"n": 2}


def test_publish_falls_back_to_local_when_redis_fails(caplog):
    bus = EventBus()
    bus._redis = FailingRedis()
    queue = bus.subscribe()

    asyncio.run(bus.publish({"entity": "quotation", "action": "issued"}))

    assert queue.get_nowait()["action"] == "issued"
    assert "falling back to local dispatch" in caplog.text


def test_start_is_a_noop_without_a_redis_url(monkeypatch):
    monkeypatch.setattr(settings, "redis_url", "")
    bus = EventBus()
    asyncio.run(bus.start())
    assert bus._redis is None
    assert bus._listener_task is None


def test_start_falls_back_when_redis_is_unreachable(monkeypatch):
    """A dead Redis must never stop the API from booting."""
    monkeypatch.setattr(settings, "redis_url", "redis://127.0.0.1:1/0")

    import redis.asyncio as aioredis

    def boom(*args, **kwargs):
        raise ConnectionError("refused")

    monkeypatch.setattr(aioredis, "from_url", boom)

    bus = EventBus()
    asyncio.run(bus.start())
    assert bus._redis is None
    assert bus._listener_task is None


def test_stop_cancels_the_listener_and_closes_redis():
    bus = EventBus()

    async def scenario():
        bus._listener_task = asyncio.create_task(asyncio.sleep(3600))
        task = bus._listener_task
        await asyncio.sleep(0)  # let it start
        await bus.stop()
        assert task.cancelled()
        assert bus._listener_task is None

    asyncio.run(scenario())


def test_stop_is_idempotent_and_safe_when_never_started():
    bus = EventBus()
    asyncio.run(bus.stop())
    asyncio.run(bus.stop())


def test_queue_event_appends_a_serialisable_domain_event():
    session = FakeSession()
    queue_event(
        session,
        entity="billing",
        action="payment.recorded",
        entity_id="11111111-1111-1111-1111-111111111111",
        project_id="22222222-2222-2222-2222-222222222222",
    )

    pending = session.info["_pending_events"]
    assert isinstance(pending, list) and len(pending) == 1
    event = pending[0]
    assert event["entity"] == "billing"
    assert event["action"] == "payment.recorded"
    assert event["entity_id"] == "11111111-1111-1111-1111-111111111111"
    assert event["project_id"] == "22222222-2222-2222-2222-222222222222"
    assert event["ts"].endswith("+00:00")
    json.dumps(event)  # SSE payloads must always serialise


def test_queue_event_tolerates_missing_ids_and_accumulates():
    session = FakeSession()
    queue_event(session, entity="user", action="created")
    queue_event(session, entity="user", action="updated")

    pending = session.info["_pending_events"]
    assert [e["action"] for e in pending] == ["created", "updated"]
    assert pending[0]["entity_id"] is None
    assert pending[0]["project_id"] is None


@pytest.mark.parametrize("action", ["issued", "voided", "password_reset"])
def test_event_actions_are_plain_strings(action):
    session = FakeSession()
    queue_event(session, entity="x", action=action)
    assert session.info["_pending_events"][0]["action"] == action


class FakePubSub:
    """Yields the given frames once, then idles like a quiet channel."""

    def __init__(self, frames):
        self.frames = frames
        self.unsubscribed = False
        self.closed = False

    async def subscribe(self, channel):
        self.channel = channel

    async def listen(self):
        for frame in self.frames:
            yield frame
        await asyncio.sleep(3600)

    async def unsubscribe(self, channel):
        self.unsubscribed = True

    async def aclose(self):
        self.closed = True


class FakeRedis:
    def __init__(self, pubsub):
        self._pubsub = pubsub

    def pubsub(self):
        return self._pubsub


def test_redis_loop_dispatches_valid_frames_and_skips_noise():
    """Redis is an optimisation: malformed frames must be ignored, not fatal."""
    good = json.dumps({"entity": "billing", "action": "issued"})
    pubsub = FakePubSub(
        [
            {"type": "subscribe", "data": 1},  # not a message frame
            {"type": "message", "data": 12},  # not text
            {"type": "message", "data": "{not json"},  # unparseable
            {"type": "message", "data": good},
        ]
    )
    bus = EventBus()
    bus._redis = FakeRedis(pubsub)
    queue = bus.subscribe()

    async def scenario():
        task = asyncio.create_task(bus._redis_loop())
        await asyncio.sleep(0.05)
        bus._listener_task = task
        await bus.stop()

    asyncio.run(scenario())

    assert queue.qsize() == 1
    assert queue.get_nowait()["action"] == "issued"
    assert pubsub.unsubscribed is True
    assert pubsub.closed is True
