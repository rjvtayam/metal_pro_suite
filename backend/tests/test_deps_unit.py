"""core.deps — proxy-aware client IP (docs/DEPLOYMENT_PLAN.md P0-4).

Audit rows and login throttling both key on the client IP, so it must be the
real peer unless a trusted reverse proxy says otherwise. The production Caddy
config overwrites X-Real-IP / X-Forwarded-For (deploy/Caddyfile), which is
what makes the first XFF hop safe to trust. cf-connecting-ip is never
trusted: there is no Cloudflare in this stack, Caddy deletes the header at
the proxy, and honouring a client-sent value would forge audit IPs and
per-IP rate-limit keys (audit C3/M1).
"""

from fastapi import Request

from app.core import deps


def _request(headers: dict[str, str], client: tuple[str, int] | None = ("10.0.0.9", 4242)):
    scope = {
        "type": "http",
        "method": "GET",
        "path": "/",
        "raw_path": b"/",
        "query_string": b"",
        "scheme": "http",
        "server": ("testserver", 80),
        "client": client,
        "headers": [(k.lower().encode(), v.encode()) for k, v in headers.items()],
    }
    return Request(scope)


def test_socket_peer_wins_when_proxy_headers_are_not_trusted(monkeypatch):
    monkeypatch.setattr(deps.settings, "trust_proxy_headers", False)
    req = _request({"X-Forwarded-For": "203.0.113.7", "X-Real-IP": "203.0.113.8"})
    assert deps.get_client_ip(req) == "10.0.0.9"


def test_cf_connecting_ip_is_never_trusted(monkeypatch):
    """cf-connecting-ip must lose to the proxy header, or be ignored.

    Caddy deletes this header (deploy/Caddyfile header_up -cf-connecting-ip)
    and deps.py refuses to read it, so a client-sent value can never become
    the audit-log IP or the per-IP throttle key (audit C3/M1).
    """
    monkeypatch.setattr(deps.settings, "trust_proxy_headers", True)
    # cf present next to a proxy-set header -> the proxy header wins
    req = _request(
        {"Cf-Connecting-Ip": "198.51.100.2", "X-Real-IP": "198.51.100.3"},
    )
    assert deps.get_client_ip(req) == "198.51.100.3"
    # cf alone -> ignored entirely, the socket peer wins
    req = _request({"Cf-Connecting-Ip": "198.51.100.2"})
    assert deps.get_client_ip(req) == "10.0.0.9"


def test_x_real_ip_is_used_when_trusted(monkeypatch):
    monkeypatch.setattr(deps.settings, "trust_proxy_headers", True)
    req = _request({"X-Real-IP": "198.51.100.4"})
    assert deps.get_client_ip(req) == "198.51.100.4"


def test_x_forwarded_for_falls_back_to_the_first_hop(monkeypatch):
    monkeypatch.setattr(deps.settings, "trust_proxy_headers", True)
    # "client, internal-proxy" — Caddy overwrites this header, so hop 1 is
    # the peer it actually saw (deploy/Caddyfile header_up).
    req = _request({"X-Forwarded-For": "192.0.2.55, 10.1.2.3"})
    assert deps.get_client_ip(req) == "192.0.2.55"


def test_peer_is_used_when_no_proxy_header_is_present(monkeypatch):
    monkeypatch.setattr(deps.settings, "trust_proxy_headers", True)
    assert deps.get_client_ip(_request({})) == "10.0.0.9"


def test_unknown_is_reported_without_a_client():
    assert deps.get_client_ip(_request({}, client=None)) == "unknown"
