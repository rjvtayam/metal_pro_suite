"""Permanent delete from the Bin — D7 (docs/SOFT_DELETE_PLAN.md).

Two layers, mirroring the soft-delete suite:

- HTTP round-trip: create a full tree over the API, bin it, then
  `DELETE /api/v1/bin/{entity}/{id}` as admin. Asserts the exact purge
  counts, that every removed row answers 404 on restore (a merely-binned
  row answers 200), that the audit trail keeps one `{entity}.purged` row
  per removed record, and the 403/404/409/422 edges.
- DB unit tests: the invariant guards (a live child under a binned parent,
  a live revision referencing a purged quotation) and the revision
  fixpoint — states the API itself can never produce (D2/D3/D4 keep the
  tree consistent), so they are built directly and rolled back.

DB-gated: skips when PostgreSQL is down (same rule as the soft-delete
HTTP tests).
"""

import socket
import uuid
from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, text
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, NotFoundError
from app.core.security import create_access_token
from app.main import create_app
from app.modules.billing.models import Billing, BillingItem, Payment
from app.modules.bom.models import Bom, BomItem
from app.modules.clients import service as clients_service
from app.modules.clients.models import Client
from app.modules.clients.schemas import ClientCreate
from app.modules.coc.models import CocAnnexPhoto, CocCertificate, CocScopeRow
from app.modules.projects import service as projects_service
from app.modules.projects.models import Project
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations.models import Quotation, QuotationItem
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate
from app.shared.audit_models import AuditLog
from app.shared.bin_router import _SPEC_BY_ENTITY, _collect_purge_set
from app.shared.soft_delete import fetch_for_restore


def _postgres_listening() -> bool:
    """Raw socket probe — deliberately not an engine ping (see smoke tests)."""
    url = make_url(settings.database_url)
    try:
        with socket.create_connection((url.host or "localhost", url.port or 5432), timeout=1):
            return True
    except OSError:
        return False


def _headers(actor_id: uuid.UUID, role: str = "admin") -> dict[str, str]:
    token = create_access_token(user_id=actor_id, role=role)
    return {"Authorization": f"Bearer {token}"}


def _child_fk(table, parent) -> object:
    """`quotation_items.quotation_id` style FK column for a child table."""
    suffix = parent.__tablename__.rstrip("s") + "_id"
    for column in table.__table__.columns:
        if column.name == suffix:
            return column
    for column in table.__table__.columns:  # irregular plurals (payments)
        if column.name.endswith("_id") and column.name != "id":
            return column
    raise AssertionError(f"no FK column on {table.__tablename__}")


async def _purge(ids: dict[str, list[uuid.UUID]]) -> None:
    """Remove every row this test created — children first (no FK cascades)."""
    await engine.dispose()
    async with SessionLocal() as session, session.begin():
        for table, parent, key in (
            (QuotationItem, Quotation, "quotation"),
            (BomItem, Bom, "bom"),
            (CocScopeRow, CocCertificate, "coc"),
            (CocAnnexPhoto, CocCertificate, "coc"),
            (BillingItem, Billing, "billing"),
            (Payment, Billing, "billing"),
        ):
            fk = _child_fk(table, parent)
            for entity_id in ids.get(key, []):
                await session.execute(delete(table).where(fk == entity_id))
        for table, key in (
            (Quotation, "quotation"),
            (Bom, "bom"),
            (CocCertificate, "coc"),
            (WacCertificate, "wac"),
            (Billing, "billing"),
            (Project, "project"),
            (Client, "client"),
        ):
            for entity_id in ids.get(key, []):
                await session.execute(delete(table).where(table.id == entity_id))
        all_ids = [str(i) for values in ids.values() for i in values]
        if all_ids:
            await session.execute(delete(AuditLog).where(AuditLog.entity_id.in_(all_ids)))
        for user_id in ids.get("user", []):
            await session.execute(delete(User).where(User.id == user_id))
    await engine.dispose()


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    """Rolled-back session for the guard unit tests (no cleanup needed)."""
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")
    session = SessionLocal()
    transaction = await session.begin()
    try:
        yield session
    finally:
        await transaction.rollback()
        await session.close()
        await engine.dispose()


# ------------------------------------------------------------------ HTTP ---


async def test_purge_forever_over_http():
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")

    ids: dict[str, list[uuid.UUID]] = {
        "user": [],
        "client": [],
        "project": [],
        "quotation": [],
        "bom": [],
        "coc": [],
        "wac": [],
        "billing": [],
    }

    def _track(key: str, raw_id: str) -> str:
        ids[key].append(uuid.UUID(raw_id))
        return raw_id

    try:
        with TestClient(create_app()) as client:
            # Admin actor — a real user row, because require("*") re-validates
            # the account against the database on every call.
            res = client.post(
                "/api/v1/users",
                json={
                    "email": f"bin.purge.{uuid.uuid4().hex[:8]}@metalpro.ph",
                    "password": "StrongPassword123!",
                    "full_name": "Bin Purge Admin",
                    "role": "admin",
                },
                headers=_headers(uuid.uuid4()),
            )
            assert res.status_code == 201, res.text
            ids["user"].append(uuid.UUID(res.json()["id"]))
            headers = _headers(ids["user"][0])

            # Fabricator actor — must never purge (D7: admin only).
            res = client.post(
                "/api/v1/users",
                json={
                    "email": f"bin.purge.viewer.{uuid.uuid4().hex[:8]}@metalpro.ph",
                    "password": "StrongPassword123!",
                    "full_name": "Bin Purge Viewer",
                    "role": "fabricator",
                },
                headers=_headers(uuid.uuid4()),
            )
            assert res.status_code == 201, res.text
            ids["user"].append(uuid.UUID(res.json()["id"]))
            viewer_headers = _headers(ids["user"][-1], role="fabricator")

            # --- a full tree: client > project > 5 modules --------------
            res = client.post(
                "/api/v1/clients", json={"name": "Purge Probe"}, headers=headers
            )
            assert res.status_code == 201, res.text
            client_id = _track("client", res.json()["id"])

            res = client.post(
                "/api/v1/projects",
                json={"client_id": client_id, "subject": "Purge probe job"},
                headers=headers,
            )
            assert res.status_code == 201, res.text
            project_id = _track("project", res.json()["id"])

            modules = [
                (
                    "quotation",
                    "/api/v1/quotations",
                    {
                        "project_id": project_id,
                        "items": [
                            {
                                "description": "Purge line",
                                "qty": "1",
                                "unit": "lot",
                                "unit_price": "1000.00",
                            }
                        ],
                    },
                ),
                (
                    "bom",
                    "/api/v1/boms",
                    {
                        "project_id": project_id,
                        "items": [
                            {
                                "description": "Purge part",
                                "qty": "1",
                                "unit": "pcs",
                                "unit_price": "50.00",
                            }
                        ],
                    },
                ),
                ("coc", "/api/v1/certificates/coc", {"project_id": project_id}),
                ("wac", "/api/v1/certificates/wac", {"project_id": project_id}),
                (
                    "billing",
                    "/api/v1/billings",
                    {
                        "project_id": project_id,
                        "billing_type": "downpayment",
                        "billing_date": "2026-12-26",
                        "downpayment_amount": "1000.00",
                    },
                ),
            ]
            for key, path, payload in modules:
                res = client.post(path, json=payload, headers=headers)
                assert res.status_code == 201, f"{key} create -> {res.text}"
                _track(key, res.json()["id"])

            # --- error edges while everything is still live --------------
            res = client.delete(f"/api/v1/bin/client/{client_id}", headers=headers)
            assert res.status_code == 409, res.text  # not in the bin yet
            assert "not in the bin" in res.text

            res = client.delete(f"/api/v1/bin/wac/{ids['wac'][0]}", headers=headers)
            assert res.status_code == 409, res.text  # live leaf, same guard

            res = client.delete(f"/api/v1/bin/wac/{uuid.uuid4()}", headers=headers)
            assert res.status_code == 404, res.text  # never existed

            res = client.delete(f"/api/v1/bin/foobar/{uuid.uuid4()}", headers=headers)
            assert res.status_code == 422, res.text  # unknown entity
            assert "error" in res.json()

            # --- D3: bin the project, then the client -------------------
            res = client.delete(f"/api/v1/projects/{project_id}", headers=headers)
            assert res.status_code == 204, res.text
            res = client.delete(f"/api/v1/clients/{client_id}", headers=headers)
            assert res.status_code == 204, res.text

            # Fabricator still cannot purge a binned row (D7 is admin-only).
            res = client.delete(f"/api/v1/bin/client/{client_id}", headers=viewer_headers)
            assert res.status_code == 403, res.text

            # --- THE PURGE: whole tree in one call ----------------------
            res = client.delete(f"/api/v1/bin/client/{client_id}", headers=headers)
            assert res.status_code == 200, res.text
            assert res.json()["purged"] == {
                "quotation": 1,
                "bom": 1,
                "coc": 1,
                "wac": 1,
                "billing": 1,
                "project": 1,
                "client": 1,
            }

            # Every removed row answers 404 on restore — a merely-binned
            # row answers 200, so 404 proves the row is physically gone.
            probes = [
                ("client", "/api/v1/clients"),
                ("project", "/api/v1/projects"),
                ("quotation", "/api/v1/quotations"),
                ("bom", "/api/v1/boms"),
                ("coc", "/api/v1/certificates/coc"),
                ("wac", "/api/v1/certificates/wac"),
                ("billing", "/api/v1/billings"),
            ]
            for key, path in probes:
                res = client.post(f"{path}/{ids[key][0]}/restore", headers=headers)
                assert res.status_code == 404, f"{key} survived the purge: {res.text}"

            # A second purge of the same id is a clean 404.
            res = client.delete(f"/api/v1/bin/client/{client_id}", headers=headers)
            assert res.status_code == 404, res.text

            # Audit keeps one `{entity}.purged` row per removed record.
            res = client.get("/api/v1/audit-logs?action=client.purged", headers=headers)
            assert res.status_code == 200, res.text
            rows = [r for r in res.json() if r["entity_id"] == str(client_id)]
            assert rows, "client.purged audit row missing"
            assert rows[0]["diff"]["purged"]["client"] == 1  # the counts snapshot

            res = client.get("/api/v1/audit-logs?action=quotation.purged", headers=headers)
            assert res.status_code == 200, res.text
            rows = [r for r in res.json() if r["entity_id"] == str(ids["quotation"][0])]
            assert rows, "cascade child has no quotation.purged audit row"
            assert rows[0]["diff"]["cascade"] is True

            # --- a D4-blocked child (parent in bin) is still purgeable ---
            res = client.post(
                "/api/v1/clients", json={"name": "Purge Probe 2"}, headers=headers
            )
            assert res.status_code == 201, res.text
            client2_id = _track("client", res.json()["id"])
            res = client.post(
                "/api/v1/projects",
                json={"client_id": client2_id, "subject": "Purge probe job 2"},
                headers=headers,
            )
            assert res.status_code == 201, res.text
            project2_id = _track("project", res.json()["id"])
            wac_ids = []
            for _ in range(2):
                res = client.post(
                    "/api/v1/certificates/wac",
                    json={"project_id": project2_id},
                    headers=headers,
                )
                assert res.status_code == 201, res.text
                wac_ids.append(_track("wac", res.json()["id"]))

            res = client.delete(f"/api/v1/projects/{project2_id}", headers=headers)
            assert res.status_code == 204, res.text  # D3 stamps both WACs

            # wac_ids[0] is D4-blocked for restore — purge still works.
            res = client.delete(f"/api/v1/bin/wac/{wac_ids[0]}", headers=headers)
            assert res.status_code == 200, res.text
            assert res.json()["purged"] == {"wac": 1}

            # The project restores cleanly with the survivor; the purged
            # WAC stays gone.
            res = client.post(f"/api/v1/projects/{project2_id}/restore", headers=headers)
            assert res.status_code == 200, res.text
            res = client.get(f"/api/v1/certificates/wac/{wac_ids[1]}", headers=headers)
            assert res.status_code == 200, res.text
            res = client.post(
                f"/api/v1/certificates/wac/{wac_ids[0]}/restore", headers=headers
            )
            assert res.status_code == 404, res.text

            # Live leaf -> 409 (the same not-in-the-bin guard, WAC flavor).
            res = client.delete(f"/api/v1/bin/wac/{wac_ids[1]}", headers=headers)
            assert res.status_code == 409, res.text
    finally:
        await _purge(ids)


# --------------------------------------------------------------- guards ---


async def _client_project(session: AsyncSession):
    client = await clients_service.create_client(session, ClientCreate(name="Purge Guard"))
    project = await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject="Purge guard job")
    )
    return client, project


def _stamp(obj) -> None:
    obj.deleted_at = datetime.now(tz=UTC)


async def test_live_project_under_binned_client_is_a_409_tripwire(db_session):
    """D2 keeps live projects off binned clients — the guard must fire anyway."""
    client, _project = await _client_project(db_session)
    _stamp(client)
    await db_session.flush()

    with pytest.raises(ConflictError, match="live project"):
        await _collect_purge_set(db_session, _SPEC_BY_ENTITY["client"], client)


async def test_live_child_under_binned_project_is_a_409_tripwire(db_session):
    """D4 keeps children of a binned project binned — the guard proves it."""
    client, project = await _client_project(db_session)
    quotation = Quotation(
        quotation_no=f"QT-G-{uuid.uuid4().hex[:8]}"[:20], project_id=project.id
    )
    db_session.add(quotation)
    _stamp(project)
    await db_session.flush()

    with pytest.raises(ConflictError, match="live quotation"):
        await _collect_purge_set(db_session, _SPEC_BY_ENTITY["project"], project)


async def test_binned_revision_joins_the_purge_set(db_session):
    """A purged quotation takes its binned revisions (self-FK) with it."""
    _client, project = await _client_project(db_session)
    original = Quotation(
        quotation_no=f"QT-R-{uuid.uuid4().hex[:8]}"[:20], project_id=project.id
    )
    db_session.add(original)
    await db_session.flush()
    revision = Quotation(
        quotation_no=f"QT-R2-{uuid.uuid4().hex[:8]}"[:20],
        project_id=project.id,
        parent_quotation_id=original.id,
    )
    db_session.add(revision)
    _stamp(original)
    _stamp(revision)
    await db_session.flush()

    ids = await _collect_purge_set(db_session, _SPEC_BY_ENTITY["quotation"], original)
    assert set(ids["quotation"]) == {original.id, revision.id}


async def test_live_revision_blocks_the_purge(db_session):
    """A live revision still pointing at the record makes purging a 409."""
    _client, project = await _client_project(db_session)
    original = Quotation(
        quotation_no=f"QT-L-{uuid.uuid4().hex[:8]}"[:20], project_id=project.id
    )
    db_session.add(original)
    await db_session.flush()
    revision = Quotation(
        quotation_no=f"QT-L2-{uuid.uuid4().hex[:8]}"[:20],
        project_id=project.id,
        parent_quotation_id=original.id,
    )
    db_session.add(revision)
    _stamp(original)  # original binned, revision still live
    await db_session.flush()

    with pytest.raises(ConflictError, match="live quotation revision"):
        await _collect_purge_set(db_session, _SPEC_BY_ENTITY["quotation"], original)


async def test_fetch_for_restore_rejects_live_and_missing(db_session):
    """The endpoint's first gate: 404 missing, 409 live (mirror of restore)."""
    client, _project = await _client_project(db_session)
    await db_session.flush()

    with pytest.raises(ConflictError, match="not in the bin"):
        await fetch_for_restore(db_session, Client, client.id, label="Client")

    with pytest.raises(NotFoundError, match="not found"):
        await fetch_for_restore(db_session, Client, uuid.uuid4(), label="Client")
