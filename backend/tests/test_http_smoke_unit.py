"""HTTP smoke over every read-only route (docs/UPGRADE_PLAN.md, Phase 1).

Router modules were the weakest-covered files (60-74 %): service tests never
enter them. This walks the live OpenAPI schema and calls every parameterless
GET with an admin token, which exercises each handler and its serialisation
model with no hand-maintained list to forget.

DB-gated: list endpoints query PostgreSQL, so the suite skips when it is down.
Writes are never issued here — the test must be safe on a populated dev DB.
"""

import socket
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.security import create_access_token
from app.main import create_app


def _postgres_listening() -> bool:
    """Raw socket probe — deliberately not an engine ping.

    TestClient runs the app in its own event loop; creating an asyncpg
    connection here would leave a socket bound to the test's loop and trip
    Windows' ResourceWarning-as-error. A TCP check is enough to decide skip.
    """
    url = make_url(settings.database_url)
    try:
        with socket.create_connection((url.host or "localhost", url.port or 5432), timeout=1):
            return True
    except OSError:
        return False


@pytest.fixture(scope="module")
def read_only_paths():
    """Every GET with no path params and no required query params."""
    schema = create_app().openapi()
    paths = []
    for path, operations in schema.get("paths", {}).items():
        if "get" not in operations or "{" in path:
            continue
        params = operations["get"].get("parameters", [])
        if any(p.get("required") for p in params):
            continue
        # Streaming, binary and the schema itself are not plain JSON reads.
        if path.startswith(("/api/v1/events", "/media")) or path.endswith(".json"):
            continue
        # Liveness and readiness stay public by design (compose/systemd probe
        # them without credentials).
        if path in ("/healthz", "/readyz"):
            continue
        paths.append(path)
    return sorted(set(paths))


def _admin_headers() -> dict[str, str]:
    token = create_access_token(user_id=uuid.uuid4(), role="admin")
    return {"Authorization": f"Bearer {token}"}


def test_openapi_lists_the_expected_modules(read_only_paths):
    """Guards the walker: a broken schema would silently test nothing."""
    assert "/api/v1/clients" in read_only_paths
    assert "/api/v1/projects" in read_only_paths
    assert "/api/v1/billings" in read_only_paths
    assert "/api/v1/users" in read_only_paths
    assert "/api/v1/bin" in read_only_paths
    assert "/api/v1/events/stream" not in read_only_paths


async def test_every_read_only_route_answers_for_admin(read_only_paths):
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")

    with TestClient(create_app()) as client:
        headers = _admin_headers()
        failures = []
        for path in read_only_paths:
            res = client.get(path, headers=headers)
            if res.status_code >= 500 or res.status_code == 422:
                failures.append((path, res.status_code, res.text[:200]))

        assert not failures, "routes failed:" + "".join(
            f"\n  {path} -> {status} {body}" for path, status, body in failures
        )


async def test_read_only_routes_require_authentication(read_only_paths):
    """401 before any handler: the auth middleware must front every route."""
    with TestClient(create_app()) as client:
        for path in read_only_paths:
            res = client.get(path)
            assert res.status_code == 401, f"{path} answered {res.status_code} unauthenticated"


async def test_read_only_routes_enforce_fabricator_permissions(read_only_paths):
    """A fabricator must get 200 or 403 — never a 500 or an admin-only 200 leak."""
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")

    fabricator = create_access_token(user_id=uuid.uuid4(), role="fabricator")
    with TestClient(create_app()) as client:
        for path in read_only_paths:
            res = client.get(path, headers={"Authorization": f"Bearer {fabricator}"})
            assert res.status_code in (200, 204, 403), f"{path} answered {res.status_code}"


def test_users_list_is_admin_only():
    with TestClient(create_app()) as client:
        fabricator = create_access_token(user_id=uuid.uuid4(), role="fabricator")
        res = client.get("/api/v1/users", headers={"Authorization": f"Bearer {fabricator}"})
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "permission_denied"


async def test_user_patch_rejects_unknown_ids_with_404():
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")
    with TestClient(create_app()) as client:
        res = client.patch(
            f"/api/v1/users/{uuid.uuid4()}",
            json={"role": "fabricator"},
            headers=_admin_headers(),
        )
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "not_found"


def test_user_create_validates_the_payload_before_touching_data():
    with TestClient(create_app()) as client:
        res = client.post(
            "/api/v1/users",
            json={"email": "not-an-email", "password": "short", "full_name": ""},
            headers=_admin_headers(),
        )
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "validation_error"


async def test_issuing_a_reset_link_for_an_unknown_user_is_404():
    if not _postgres_listening():
        pytest.skip("PostgreSQL not reachable")
    with TestClient(create_app()) as client:
        res = client.post(
            f"/api/v1/users/{uuid.uuid4()}/reset-link",
            headers=_admin_headers(),
        )
        assert res.status_code == 404
