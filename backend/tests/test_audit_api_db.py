"""Tests for Audit Trail search, filters, target resolution, actors, and CSV export."""

import csv
import io
import socket
import uuid
from datetime import UTC, datetime, timedelta

import httpx
import pytest
from sqlalchemy import delete
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.security import create_access_token
from app.main import create_app
from app.modules.users.models import User, UserRole
from app.shared import audit_router
from app.shared.audit_models import AuditLog


def _postgres_listening() -> bool:
    url = make_url(settings.database_url)
    try:
        with socket.create_connection((url.host or "localhost", url.port or 5432), timeout=1):
            return True
    except OSError:
        return False


def _headers(actor_id: uuid.UUID, role: str = "admin") -> dict[str, str]:
    token = create_access_token(user_id=actor_id, role=role)
    return {"Authorization": f"Bearer {token}"}


def test_csv_safe_neutralizes_spreadsheet_formulas():
    assert audit_router._csv_safe("=SUM(A1:A2)") == "'=SUM(A1:A2)"
    assert audit_router._csv_safe("+123") == "'+123"
    assert audit_router._csv_safe("-123") == "'-123"
    assert audit_router._csv_safe("@cmd") == "'@cmd"
    assert audit_router._csv_safe("Normal Text") == "Normal Text"


def test_summarize_diff_plain_formats_sizes_and_transitions():
    summary = audit_router._summarize_diff_plain(
        {"mime": "image/png", "size_bytes": 2048, "status": {"from": "draft", "to": "issued"}}
    )
    assert "Mime: image/png" in summary
    assert "File Size: 2.0 KB" in summary
    assert "Status: draft -> issued" in summary


async def test_audit_trail_filters_actors_and_csv_export():
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")

    tag = uuid.uuid4().hex[:8].lower()
    actor = User(
        email=f"audit-actor-{tag}@metalpro.test",
        password_hash="x",
        full_name=f"Audit Lead {tag}",
        role=UserRole.ADMIN,
        is_active=True,
    )
    now = datetime.now(tz=UTC)
    created_logs: list[uuid.UUID] = []

    await engine.dispose()
    async with SessionLocal() as session:
        session.add(actor)
        await session.flush()

        log_client = AuditLog(
            actor_id=actor.id,
            action="client.created",
            entity="client",
            entity_id=str(uuid.uuid4()),
            diff={"name": f"=CmdClient-{tag}", "client_code": f"CLT-{tag}"},
            ip="10.0.0.5",
            created_at=now,
        )
        log_payment = AuditLog(
            actor_id=actor.id,
            action="payment.recorded",
            entity="payment",
            entity_id=str(uuid.uuid4()),
            diff={"amount": "5500.00"},
            created_at=now - timedelta(days=2),
        )
        log_mail = AuditLog(
            actor_id=actor.id,
            action="mail_settings.updated",
            entity="mail_settings",
            entity_id="default",
            diff={"smtp_host": "smtp.gmail.com"},
            created_at=now,
        )
        session.add_all([log_client, log_payment, log_mail])
        await session.commit()
        created_logs = [log_client.id, log_payment.id, log_mail.id]

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_app()),
            base_url="http://testserver",
        ) as client:
            # Non-admin denied across list, actors, and export.
            staff_hdrs = _headers(uuid.uuid4(), role="engineer")
            assert (
                await client.get("/api/v1/audit-logs/actors", headers=staff_hdrs)
            ).status_code == 403
            assert (
                await client.get("/api/v1/audit-logs/export", headers=staff_hdrs)
            ).status_code == 403

            adm_hdrs = _headers(actor.id, role="admin")

            # Actors endpoint includes our admin actor.
            actors_res = await client.get("/api/v1/audit-logs/actors", headers=adm_hdrs)
            assert actors_res.status_code == 200
            assert any(a["id"] == str(actor.id) for a in actors_res.json())

            # Search `q` across diff text + entity filters (`payment`, `mail_settings`).
            q_res = await client.get(
                f"/api/v1/audit-logs?q=CLT-{tag}&actor_id={actor.id}", headers=adm_hdrs
            )
            assert q_res.status_code == 200
            rows = q_res.json()
            assert len(rows) == 1
            assert rows[0]["action"] == "client.created"
            assert rows[0]["target_path"] == "/clients"

            pay_res = await client.get(
                f"/api/v1/audit-logs?entity=payment&actor_id={actor.id}", headers=adm_hdrs
            )
            assert pay_res.status_code == 200
            assert len(pay_res.json()) == 1

            mail_res = await client.get(
                f"/api/v1/audit-logs?entity=mail_settings&actor_id={actor.id}", headers=adm_hdrs
            )
            assert mail_res.status_code == 200
            assert mail_res.json()[0]["target_path"] == "/settings"

            # Date window excludes the 2-day-old payment when filtering today only.
            today_iso = now.date().isoformat()
            date_res = await client.get(
                f"/api/v1/audit-logs?actor_id={actor.id}&date_from={today_iso}&date_to={today_iso}",
                headers=adm_hdrs,
            )
            assert date_res.status_code == 200
            assert {r["entity"] for r in date_res.json()} == {"client", "mail_settings"}

            # CSV export returns human headers & formula-neutralized cells.
            exp_res = await client.get(
                f"/api/v1/audit-logs/export?actor_id={actor.id}", headers=adm_hdrs
            )
            assert exp_res.status_code == 200
            assert exp_res.headers["content-type"].startswith("text/csv")
            csv_text = exp_res.text
            assert "Reference ID" in csv_text
            assert "'Name: '=CmdClient" not in csv_text  # prefix applied cleanly at cell start
            assert f"CLT-{tag}" in csv_text
    finally:
        await engine.dispose()
        async with SessionLocal() as session:
            await session.execute(delete(AuditLog).where(AuditLog.id.in_(created_logs)))
            await session.execute(delete(User).where(User.id == actor.id))
            await session.commit()
        await engine.dispose()


async def test_csv_export_streams_every_row_with_no_cap():
    """The compliance export must include every matching row.

    It used to slice at 5,000 rows (`_EXPORT_LIMIT`) — silently dropping the
    rest of the trail (audit H). The endpoint now streams through a
    server-side cursor with no cap, so >5,000 rows must all arrive.
    """
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")

    total = 5001
    tag = uuid.uuid4().hex[:8].lower()
    actor = User(
        email=f"audit-bulk-{tag}@metalpro.test",
        password_hash="x",
        full_name=f"Bulk Auditor {tag}",
        role=UserRole.ADMIN,
        is_active=True,
    )
    await engine.dispose()
    async with SessionLocal() as session:
        session.add(actor)
        await session.flush()
        now = datetime.now(tz=UTC)
        session.add_all(
            [
                AuditLog(
                    actor_id=actor.id,
                    action="client.updated",
                    entity="client",
                    entity_id=str(uuid.uuid4()),
                    diff={"name": f"Row {i}"},
                    created_at=now - timedelta(seconds=i),
                )
                for i in range(total)
            ]
        )
        await session.commit()

    try:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=create_app()),
            base_url="http://testserver",
        ) as client:
            res = await client.get(
                f"/api/v1/audit-logs/export?actor_id={actor.id}",
                headers=_headers(actor.id, role="admin"),
            )
        assert res.status_code == 200
        assert res.headers["content-type"].startswith("text/csv")
        parsed = list(csv.reader(io.StringIO(res.text)))
        assert len(parsed) - 1 == total  # header + every row, not a 5,000 slice
    finally:
        async with SessionLocal() as session:
            await session.execute(delete(AuditLog).where(AuditLog.actor_id == actor.id))
            await session.execute(delete(User).where(User.id == actor.id))
            await session.commit()
        await engine.dispose()
