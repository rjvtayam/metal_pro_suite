# Security — implemented controls and open work

Companion to [`UPGRADE_PLAN.md`](UPGRADE_PLAN.md). This page is the honest state
of the suite's security posture; tick items as Phase 2 lands. The controls below
are enforced by the suite that CI runs (`.github/workflows/ci.yml`).

## Enforced today (verified in code and tests)

| Control | Where | Test |
|---|---|---|
| Argon2id password hashing, short-lived access JWT (15 min) | `core/security.py`, `modules/users/service.py` | `test_ratelimit_unit.py`, existing auth tests |
| RBAC: one role→permission map, enforced server-side; the UI mirror is compared to it in CI | `core/rbac.py` | `test_rbac.py`, `test_rbac_parity_unit.py` |
| Auth throttling: per-IP request budget on login; per-account failure budget (10 / 15 min) cleared on success; forgot-password per IP **and** email; reset-password per IP | `core/ratelimit.py`, `modules/users/router.py` | `test_ratelimit_unit.py` |
| 429 responses use the error envelope and send `Retry-After` | `core/exceptions.py` | `test_ratelimit_unit.py` |
| Production startup refuses: placeholder/short `JWT_SECRET`, `DEBUG=true`, `*` or localhost origins, `*` or localhost `ALLOWED_HOSTS`, bundled DB credentials, bucket without keys | `core/config.py` (`_guard_production`) | `test_config_unit.py` |
| Security headers on every response (nosniff, `X-Frame-Options: DENY`, CSP `default-src 'none'; frame-ancestors 'none'`), narrower policy for `/media`, HSTS over TLS | `middleware/security_headers.py` | `test_app.py` |
| SPA edge headers on Vercel (`frontend/vercel.json`): `script-src 'self'` (the build has no inline scripts), `object-src 'none'`, `frame-ancestors 'none'`, nosniff, DENY, Referrer-Policy, Permissions-Policy, HSTS + SPA fallback rewrite | `frontend/vercel.json` | — (edge config; `connect-src`/`img-src` stay wide until the API origin is fixed in Phase 5, then tighten) |
| Refresh tokens bound to `auth_sessions` rows (SHA-256): rotation with `jti` nonce, replayed pre-rotation tokens rejected, `POST /auth/logout` revokes server-side and is idempotent | `modules/users/{models,service,router}.py`, `core/security.py` | `test_auth_session_api_db.py`, `test_users_service_db.py` |
| Host header allowlist | `main.py` + `ALLOWED_HOSTS` | `test_app.py` |
| Client IP taken from the socket unless `TRUST_PROXY_HEADERS=true` | `core/deps.py` | — |
| Uploads: magic-byte sniffing, Pillow verification, random server keys, HMAC-signed expiring URLs, size cap in middleware and service | `modules/media/`, `middleware/upload_guard.py` | `test_media_db.py` |
| Money mutations serialized: `record_payment` / `void_billing` lock the billing row | `modules/billing/service.py` | `test_billing_lock_unit.py` |
| Audit trail on every mutation, SSE events only after commit | `shared/audit.py`, `core/db.py` | `test_integration_db.py` |

## Open — Phase 2 (before external users)

1. **Tokens in `localStorage`** (S1). Move to `HttpOnly; Secure; SameSite=Strict`
   cookies + double-submit CSRF. Refresh cookie scoped to
   `/api/v1/auth/refresh`. EventSource works without an `Authorization` header,
   so this also fixes SSE reconnects.
2. **Lockout does not survive a restart** (S2 remainder). Throttling is per
   process; add `failed_login_count` / `locked_until` columns with exponential
   backoff and move the buckets to Redis when running more than one worker.
3. **No MFA** (S3) despite `users.mfa_secret_enc`. TOTP enroll/verify/recovery
   codes, enforceable per role (admin, finance).
4. **Reset token in the URL** (S5). Exchange for a POST body, stop logging it
   (the non-prod log line in `users/service.py` is the training-wheels case only).
5. **No idempotency keys** (S7) on money POSTs — `IdempotencyKey` is still a stub.
6. **CORS** still allows `*` methods/headers (C2); tighten to the verbs the SPA
   actually uses.
7. **Excel/zip hardening** (C3) and optional upload AV scan (C4).

## Reporting

Security issues: contact the maintainer privately. Do not open a public issue
with reproduction details for an unpatched vulnerability.
