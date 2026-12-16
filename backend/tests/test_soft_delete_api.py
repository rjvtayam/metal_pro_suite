"""HTTP round-trip for the bin lifecycle (docs/SOFT_DELETE_PLAN.md §6).

The service tests never serialize a response — which is exactly how the
restore MissingGreenlet slipped through: `QuotationOut.items` was still an
uninitialized collection when FastAPI validated the body, so the endpoint
answered 500 while every unit test stayed green. These tests drive one
record per module **through the API** (create -> DELETE -> POST restore) so
the real response models are validated end to end, then purge every row they
created so the dev DB is left untouched.

DB-gated: skips when PostgreSQL is down (same rule as the HTTP smoke tests).
"""

import socket
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.security import create_access_token
from app.main import create_app
from app.modules.billing.models import Billing, BillingItem, Payment
from app.modules.bom.models import Bom, BomItem
from app.modules.clients.models import Client
from app.modules.coc.models import CocAnnexPhoto, CocCertificate, CocScopeRow
from app.modules.projects.models import Project
from app.modules.quotations.models import Quotation, QuotationItem
from app.modules.users.models import User
from app.modules.warranty_acceptance.models import WacCertificate
from app.shared.audit_models import AuditLog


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
    # irregular plurals (e.g. payments -> billing_id)
    for column in table.__table__.columns:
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


async def test_every_module_survives_delete_and_restore_over_http():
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
            # Bootstrap a REAL user row over HTTP: every write FKs created_by
            # to users.id, and the test loop must never touch the DB itself
            # (asyncpg pools are per-event-loop — see the smoke tests).
            res = client.post(
                "/api/v1/users",
                json={
                    "email": f"bin.api.{uuid.uuid4().hex[:8]}@metalpro.ph",
                    "password": "StrongPassword123!",
                    "full_name": "Bin API Actor",
                    "role": "admin",
                },
                headers=_headers(uuid.uuid4()),
            )
            assert res.status_code == 201, res.text
            ids["user"].append(uuid.UUID(res.json()["id"]))
            headers = _headers(ids["user"][0])

            # a second, read-only actor: every DELETE must answer 403 for it
            res = client.post(
                "/api/v1/users",
                json={
                    "email": f"bin.fabricator.{uuid.uuid4().hex[:8]}@metalpro.ph",
                    "password": "StrongPassword123!",
                    "full_name": "Bin Fabricator Actor",
                    "role": "fabricator",
                },
                headers=_headers(uuid.uuid4()),
            )
            assert res.status_code == 201, res.text
            ids["user"].append(uuid.UUID(res.json()["id"]))
            viewer_headers = _headers(ids["user"][-1], role="fabricator")

            res = client.post(
                "/api/v1/clients", json={"name": "Bin API Round Trip"}, headers=headers
            )
            assert res.status_code == 201, res.text
            client_id = _track("client", res.json()["id"])

            res = client.post(
                "/api/v1/projects",
                json={"client_id": client_id, "subject": "Bin API job"},
                headers=headers,
            )
            assert res.status_code == 201, res.text
            project_id = _track("project", res.json()["id"])

            # (key, path, create payload, list fields that must serialize)
            modules = [
                (
                    "quotation",
                    "/api/v1/quotations",
                    {
                        "project_id": project_id,
                        "items": [
                            {
                                "description": "Round trip line",
                                "qty": "1",
                                "unit": "lot",
                                "unit_price": "1000.00",
                            }
                        ],
                    },
                    ("items",),
                ),
                (
                    "bom",
                    "/api/v1/boms",
                    {
                        "project_id": project_id,
                        "items": [
                            {
                                "description": "Round trip part",
                                "qty": "1",
                                "unit": "pcs",
                                "unit_price": "50.00",
                            }
                        ],
                    },
                    ("items",),
                ),
                (
                    "coc",
                    "/api/v1/certificates/coc",
                    {"project_id": project_id},
                    ("scope_rows", "annex_photos"),
                ),
                (
                    "wac",
                    "/api/v1/certificates/wac",
                    {"project_id": project_id},
                    (),
                ),
                (
                    "billing",
                    "/api/v1/billings",
                    {
                        "project_id": project_id,
                        "billing_type": "downpayment",
                        "billing_date": "2026-12-14",
                        "downpayment_amount": "1000.00",
                    },
                    ("items", "payments"),
                ),
            ]

            for key, path, payload, list_fields in modules:
                res = client.post(path, json=payload, headers=headers)
                assert res.status_code == 201, f"{key} create -> {res.status_code} {res.text}"
                entity_id = _track(key, res.json()["id"])

                # Phase 6 script: the viewer role may read but never delete.
                res = client.delete(f"{path}/{entity_id}", headers=viewer_headers)
                assert res.status_code == 403, (
                    f"{key} viewer delete -> {res.status_code} {res.text}"
                )

                res = client.delete(f"{path}/{entity_id}", headers=headers)
                assert res.status_code == 204, f"{key} delete -> {res.status_code} {res.text}"

                # The regression: response_model validation over the ORM row.
                res = client.post(f"{path}/{entity_id}/restore", headers=headers)
                assert res.status_code == 200, f"{key} restore -> {res.status_code} {res.text}"
                body = res.json()
                assert body["id"] == entity_id
                for field in list_fields:
                    assert isinstance(body.get(field), list), (
                        f"{key}.{field} not serialized: {body.get(field)!r}"
                    )

            # D2 over HTTP: a client with a live project answers 409, not 500.
            res = client.delete(f"/api/v1/clients/{client_id}", headers=headers)
            assert res.status_code == 409, res.text
            assert "error" in res.json()

            # Project delete cascades (D3), client goes and comes back, then
            # restoring the project re-clears the children it stamped.
            res = client.delete(f"/api/v1/projects/{project_id}", headers=headers)
            assert res.status_code == 204, res.text
            res = client.delete(f"/api/v1/clients/{client_id}", headers=headers)
            assert res.status_code == 204, res.text

            res = client.post(f"/api/v1/clients/{client_id}/restore", headers=headers)
            assert res.status_code == 200, res.text
            res = client.post(f"/api/v1/projects/{project_id}/restore", headers=headers)
            assert res.status_code == 200, res.text

            # Cascade restore (D3): every child is live and readable again.
            for key, path, _payload, _fields in modules:
                entity_id = str(ids[key][0])
                res = client.get(f"{path}/{entity_id}", headers=headers)
                assert res.status_code == 200, f"{key} after cascade -> {res.text}"
    finally:
        await _purge(ids)
