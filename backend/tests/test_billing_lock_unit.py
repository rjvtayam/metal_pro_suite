"""record_payment locks the billing row before reading outstanding (D1).

The check "payment <= outstanding" is read-then-write. Without a row lock two
concurrent requests can both read the same outstanding total and both insert,
double-recording money. These tests pin the lock without needing two live
connections: the query builder must emit FOR UPDATE, and the service must ask
for the locking variant.
"""

import uuid
from datetime import date
from decimal import Decimal

import pytest
from sqlalchemy.dialects import postgresql

from app.core.exceptions import NotFoundError
from app.modules.billing import service as billing_service
from app.modules.billing.schemas import PaymentCreate


async def test_record_payment_takes_a_row_lock(monkeypatch):
    seen: dict[str, object] = {}

    async def fake_get_billing(session, billing_id, *, for_update=False):
        seen["for_update"] = for_update
        raise NotFoundError("stop before touching the database")

    monkeypatch.setattr(billing_service, "get_billing", fake_get_billing)

    with pytest.raises(NotFoundError):
        await billing_service.record_payment(
            None,  # never dereferenced: the lock lookup raises first
            uuid.uuid4(),
            PaymentCreate(payment_date=date(2026, 6, 30), amount=Decimal("1.00")),
        )
    assert seen["for_update"] is True


def test_locking_query_compiles_to_for_update():
    stmt = billing_service._billing_query(uuid.uuid4(), for_update=True)
    sql = str(stmt.compile(dialect=postgresql.dialect()))
    assert "FOR UPDATE" in sql.upper()


def test_plain_query_does_not_lock_reads():
    stmt = billing_service._billing_query(uuid.uuid4(), for_update=False)
    sql = str(stmt.compile(dialect=postgresql.dialect()))
    assert "FOR UPDATE" not in sql.upper()


async def test_void_billing_also_locks(monkeypatch):
    """Voiding checks "has payments" — it must serialize against new payments."""
    seen: dict[str, object] = {}

    async def fake_get_billing(session, billing_id, *, for_update=False):
        seen["for_update"] = for_update
        raise NotFoundError("stop before touching the database")

    monkeypatch.setattr(billing_service, "get_billing", fake_get_billing)

    with pytest.raises(NotFoundError):
        await billing_service.void_billing(None, uuid.uuid4(), "duplicate invoice")
    assert seen["for_update"] is True
