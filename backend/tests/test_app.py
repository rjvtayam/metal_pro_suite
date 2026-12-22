"""Error-envelope + app smoke tests (no database required)."""

from fastapi.testclient import TestClient

from app.main import create_app


def test_healthz():
    with TestClient(create_app()) as client:
        res = client.get("/healthz")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"
        assert "x-request-id" in res.headers


def test_readyz_never_500s_and_reports_failing_checks():
    """Readiness answers 200 (deps reachable) or 503 (checks listed).

    Shape-only on purpose: CI and dev machines may have no database, and a
    probe endpoint must degrade to a clear 503 — never an exception.
    """
    with TestClient(create_app()) as client:
        res = client.get("/readyz")
        assert res.status_code in (200, 503)
        body = res.json()
        if res.status_code == 200:
            assert body == {"status": "ok"}
        else:
            assert body["status"] == "unavailable"
            assert set(body["checks"]) <= {"database", "storage"}


def test_unknown_route_uses_error_envelope():
    with TestClient(create_app()) as client:
        res = client.get("/api/v1/nope")
        assert res.status_code == 404
        body = res.json()
        assert "error" in body
        assert set(body["error"]) <= {"code", "message", "details", "request_id"}


def test_validation_error_uses_error_envelope():
    with TestClient(create_app()) as client:
        res = client.post("/api/v1/clients", json={"unexpected": True})
        # RBAC rejects first (401: no session) or validation (422) runs first;
        # both must still use the envelope.
        body = res.json()
        assert res.status_code in (401, 422)
        assert "error" in body
        assert body["error"]["code"] in ("unauthorized", "validation_error")


def test_missing_session_is_401_not_403():
    """No/invalid token -> 401 (re-login); valid token without permission -> 403."""
    with TestClient(create_app()) as client:
        res = client.get("/api/v1/auth/me")
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"

        # garbage bearer token must also be 401, not a crash
        res = client.get("/api/v1/auth/me", headers={"Authorization": "Bearer not.a.token"})
        assert res.status_code == 401


def test_openapi_disabled_shape_in_dev():
    with TestClient(create_app()) as client:
        res = client.get("/api/v1/openapi.json")
        assert res.status_code == 200
        assert "paths" in res.json()


def test_security_headers_on_api_responses():
    with TestClient(create_app()) as client:
        res = client.get("/healthz")
        assert res.headers["x-content-type-options"] == "nosniff"
        assert res.headers["x-frame-options"] == "DENY"
        assert res.headers["referrer-policy"] == "strict-origin-when-cross-origin"
        csp = res.headers["content-security-policy"]
        assert "frame-ancestors 'none'" in csp
        assert "default-src 'none'" in csp


def test_security_headers_on_error_responses():
    """404s are stamped too — headers must not depend on a successful handler."""
    with TestClient(create_app()) as client:
        res = client.get("/api/v1/definitely-not-a-route")
        assert res.status_code == 404
        assert res.headers["x-content-type-options"] == "nosniff"
        assert "x-request-id" in res.headers


def test_media_responses_may_be_framed_by_the_app_only():
    with TestClient(create_app()) as client:
        res = client.get("/media/does-not-exist.png")
        csp = res.headers["content-security-policy"]
        assert "frame-ancestors 'self'" in csp
        assert "x-frame-options" not in res.headers


def test_api_docs_are_not_blanked_by_the_api_csp():
    """Swagger UI needs its CDN bundle; prod disables the docs instead."""
    with TestClient(create_app()) as client:
        res = client.get("/docs")
        assert res.status_code == 200
        assert "content-security-policy" not in res.headers
