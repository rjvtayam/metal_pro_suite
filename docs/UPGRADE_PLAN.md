# METAL PRO SUITE — Engineering Audit & Upgrade Plan

> Audit date: 12 Dec 2026 · Baseline commit: `7919d51` (working tree had an
> uncommitted Bin UI slice) · Auditor: senior engineering review
>
> Scope: architecture, foundation, feature completeness, security, data
> integrity, operability and delivery. Every finding below was verified in the
> code, not inferred — file/line anchors are given so each item is actionable.

---

## 0. Verified baseline (what the audit ran)

| Check | Command | Result |
|---|---|---|
| Backend tests | `pytest -q` | 194 at audit → 222 after Phase 0 → **271 passed** after Phase 1 |
| Backend coverage | `pytest --cov=app` | 88 % at audit → **92 %** (4 999 statements) after Phase 1 |
| Frontend typecheck | `tsc -b` | 3 errors at audit — **clean since Phase 0** |
| Frontend lint | `oxlint` | 2 warnings at audit — **clean since Phase 0** |
| Frontend build | `vite build` | OK, ~320 ms |
| Frontend tests | `npm test` | *(none at audit)* → **81 tests in 7 files** (Vitest + Testing Library + MSW) |
| Backend deps | `pip list --outdated` | FastAPI/uvicorn/SQLAlchemy/pytest pinned below current |
| NPM audit | `npm audit --omit=dev` | 0 vulnerabilities (prod) |

**Bottom line: this is not a prototype.** The domain model, numbering,
immutability, RBAC, audit trail and decimal money handling are genuinely solid —
better than most first-cut internal systems. The gaps are in *security hardening
around the edges*, *operational readiness* (no deploy story, no lockout that
survives a restart, no MFA enforcement), *delivery safety* (no CI, no frontend
tests) and *a few real data-integrity races*. Those are fixable; the foundation
does not need to be replaced.

---

## 0.b Phase 0 landed (12 Dec 2026)

Executed on top of `7919d51`. Backend suite: **222 passed** (was 194 — 28 new
tests). Frontend `tsc -b`, `oxlint` and `vite build` are clean.

| Item | Change | Where |
|---|---|---|
| S6 / C5 | Production startup guard: refuses placeholder `JWT_SECRET` (<32 chars), `DEBUG=true`, localhost/`*` origins, `*`/localhost hosts, bundled DB credentials, half-configured storage. `debug` now defaults to `False`. | `core/config.py` |
| S2 | Sliding-window throttling on `/auth/login` (IP request budget + per-account failure budget that counts only failures and clears on success), `/auth/forgot-password` (per IP and per email) and `/auth/reset-password`. 429s carry `Retry-After` in the standard envelope. | `core/ratelimit.py`, `core/exceptions.py`, `modules/users/router.py` |
| S4 | `SecurityHeadersMiddleware` (nosniff, `X-Frame-Options: DENY` / CSP `frame-ancestors 'none'`, Referrer-Policy, Permissions-Policy, COOP, HSTS over TLS) + `TrustedHostMiddleware` driven by `ALLOWED_HOSTS`. | `middleware/security_headers.py`, `main.py` |
| C1 | `cf-connecting-ip` / `x-real-ip` honoured only with `TRUST_PROXY_HEADERS=true`. | `core/deps.py` |
| D1 | `record_payment` and `void_billing` lock the billing row (`SELECT … FOR UPDATE`) before the outstanding / has-payments read. | `modules/billing/service.py` |
| O1 | `.pre-commit-config.yaml` + `CONTRIBUTING.md` with the exact gate commands. | repo root |
| F1 | BOM tab now bins drafts (ConfirmDialog, `['bin']` invalidation, selection cleared); the 3 `tsc` errors and both dead imports are gone. | `project-workspace/tabs/BomTab.tsx`, `clients/ClientDrawer.tsx` |

Known limit of this slice: **the login lockout lives in process memory** — a
restart or a second worker forgets it. Redis-backed storage plus
`failed_login_count` / `locked_until` columns are Phase 2 work.

---

## 0.c Phase 1 landed (12 Dec 2026)

Executed on top of Phase 0. Backend suite: **271 passed** (222 → 271), coverage
**92 %**. Frontend gained its first automated tests (**81 tests, 7 files**).
`ruff check app tests`, `tsc -b`, `oxlint`, `vitest run` and `vite build` are
all green, and the same commands run in CI.

| Item | Change | Where |
|---|---|---|
| O1 | GitHub Actions pipeline: backend job (Python 3.12, Postgres 16 service, `alembic upgrade head`, `alembic check`, `ruff check`, `pytest --cov-fail-under=90`) and frontend job (Node 24, `npm ci`, `oxlint`, `tsc -b && vite build`, `vitest run`). pip/npm caches. | `.github/workflows/ci.yml` |
| O2 | Vitest + Testing Library + jsdom + MSW. Suites pin the money math against the server's Decimal rules (`money.test.ts`, 18), display formatting, the UI RBAC mirror, the orval transport (`mutator.test.ts`, 17 — 401→refresh→replay, single-flight, error envelope), the hand-rolled client (`api.test.ts`, 18 — refresh rotation, downloads) and `ConfirmDialog` (11). | `frontend/vitest.config.ts`, `frontend/src/**/*.test.{ts,tsx}` |
| O2 | **Real bug found by the new tests:** `ConfirmDialog`'s documented "focus Cancel" never worked — `Button` swallowed the ref. `Button` now forwards `ref` (React 19 plain prop) and the dialog focuses Cancel. | `shared/ui/form-controls.tsx`, `ConfirmDialog.tsx` |
| O2 | Guard against UI/API permission drift: a backend test parses `frontend/src/features/auth/permissions.ts` and compares it to `ROLE_PERMISSIONS` verbatim. | `tests/test_rbac_parity_unit.py` |
| O2 | Event bus semantics (fan-out, backpressure eviction, Redis failure fallback, malformed frames, shutdown) and the warm PDF browser pool (reuse, relaunch, one retry, safe shutdown) are covered with fakes — no Redis and no browser process needed. | `tests/test_events_unit.py`, `tests/test_pdf_pool_unit.py` |
| O2 | Account lifecycle (`users/service.py`, 99 %): duplicate email, self-deactivation guard, audit `{from,to}` diffs, refresh rotation, inactive accounts, reset-token fingerprint. | `tests/test_users_service_db.py` |
| O2 | OpenAPI-walker smoke: every parameterless `GET` is called with an admin token and must answer < 500; unauthenticated must be 401; a viewer gets 200/403 only. Catches router/serialisation breakage without a hand-maintained path list. | `tests/test_http_smoke_unit.py` |
| O1 | Test harness fix: pytest-asyncio 0.26 leaves an unclosed `ProactorEventLoop` placeholder after each async test. On Windows its self-pipe socketpair was collected mid-suite and, under `filterwarnings = ["error"]`, failed an unrelated test. The suite now closes the placeholder after each item. | `tests/conftest.py` |

Remaining from this phase: **branch protection is a GitHub setting** (require
the two CI jobs + 1 review on `main`) — it cannot be expressed in the repo.
`ruff format` stays unenforced until the repo-wide reformat lands as its own
commit.

Verification of the gate: the backend command was re-run against an **empty
schema created by `alembic upgrade head`** (20 tables, no seed rows) with
`REDIS_URL=""` — 271 passed, 92.18 %. The migration chain also renders offline
(`alembic upgrade head --sql`, 8 revisions, single head) and `alembic check`
reports no model drift.

---

## 1. What is already strong (keep it, don't rewrite)

1. **Decimal-only money** — `NUMERIC(14,2)` columns + `Decimal` everywhere,
   `_q()` HALF_UP rounding helpers, floats only at the xlsx write boundary
   (`excel_export._num`). No float leakage found.
2. **Race-free document numbering** — `shared/numbering.py` locks
   `document_sequences` `FOR UPDATE` inside the caller's transaction; unique
   index is the backstop. Not `MAX(id)+1`.
3. **Immutability of issued documents** — drafts editable, issued/approved
   frozen, `void` is the only exit; enforced in services *and* backed by
   live-only partial unique indexes (`uq_billings_no_live`, etc.).
4. **Soft delete + cascade-restore** — single shared timestamp stamped on a
   project's children, restore matches the exact stamp so independently deleted
   children stay binned. Well tested (`test_soft_delete_db.py`, 662 lines).
5. **Audit + domain events** — every mutation writes an audit row with a JSONB
   diff and queues an SSE event *after commit* (`core/db.get_session`).
6. **Media pipeline** — magic-byte sniffing + Pillow verification, random
   server-side keys, HMAC-signed expiring URLs, `nosniff`, size guards in
   middleware *and* service.
7. **Consistent error envelope** — `{error:{code,message,details,request_id}}`
   with `X-Request-ID` end-to-end, 401-vs-403 semantics correct.
8. **RBAC** — single role→permission map on the server, mirrored in the UI so
   users don't hit buttons that 403.

---

## 2. Findings by severity

`✅` marks items closed in Phase 0.

### P0 — Security (fix before any external exposure)

| # | Finding | Evidence | Why it matters |
|---|---|---|---|
| S1 | **JWT + refresh token in `localStorage`** | `shared/lib/api.ts`, `features/auth/auth.ts` | Any XSS (a dependency, an uploaded SVG, a future `dangerouslySetInnerHTML`) exfiltrates a 15-min access **and** a 30-day refresh token. Move to `HttpOnly; Secure; SameSite` cookies + CSRF token. *Tier 3A mitigation: refresh tokens are now bound to `auth_sessions` rows (SHA-256 hash), rotate with a `jti` nonce, and are revoked by `POST /auth/logout` — a stolen refresh token dies at logout or at the next rotation instead of living out its 30 days. The localStorage transport itself remains Phase 2.* |
| S2 ✅ | **No rate limiting / lockout anywhere** | only a comment in `users/service.py:4` | `/auth/login`, `/auth/forgot-password`, `/auth/reset-password` are unthrottled. Password spraying and reset-token brute force are unrestricted. *Phase 0 added per-IP request budgets and a per-account failure budget; persistence (DB counters + Redis store) and exponential backoff remain Phase 2.* |
| S3 | **No MFA enforcement despite `mfa_secret_enc` column** | `users/models.py:32` | Column exists, no flow. Admin/finance roles should be able to require TOTP; document upload/approve paths are high-value. |
| S4 ✅ | **No security headers / trusted-host / HTTPS enforcement** | absent in `main.py` | Missing `CSP`, `HSTS`, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`. *Phase 0 added a headers middleware + trusted hosts; HSTS is emitted over TLS.* |
| S5 | **Reset token delivered in a URL and logged** | `users/service.py:187-192` logs the token in non-prod; UI puts `?reset_token=` in the address bar | URL tokens leak via history, referrer, screenshots, access logs. Use a POST body / one-time link exchange, never log the token, shorten TTL (already 15 min — good). |
| S6 ✅ | **Default `jwt_secret` / DB password in config** | `core/config.py:29`, `.env.example` | Startup must **fail** in production if `jwt_secret` is the default or short. *Phase 0: `Settings._guard_production` refuses to boot.* |
| S7 | **No idempotency despite the dependency stub** | `core/deps.py:24` `IdempotencyKey` unused | Double-submit on `POST /billings`, `/payments`, `/issue` can double-record money. Wire the header to a dedupe store for the money-affecting POSTs. |

### P1 — Data integrity (silent wrong numbers)

| # | Finding | Evidence | Fix |
|---|---|---|---|
| D1 ✅ | **`record_payment` TOCTOU** — reads paid total, then inserts, without a row lock | `billing/service.py:575-614` | Two concurrent payments could both pass the "exceeds outstanding" check. *Phase 0 locks the billing row `FOR UPDATE` in `record_payment` and `void_billing`; a true two-session concurrency test is Phase 3.* |
| D2 | **Billing `net` can be issued while lines are stale** — `_prior_progress_billings` compares `(billing_date, created_at)` Python-side | `billing/service.py:109-128` | Ordering is computed in Python after loading all rows; a concurrent issue can reorder. Lock the project's live billings for the issue transaction. Add a test that issues two PB drafts in parallel. |
| D3 | **`allocate_number` "first row" race swallows all exceptions** | `shared/numbering.py:75-87` | `except Exception` turns *any* DB error into `SequenceError` contention, masking real failures. Catch only unique-violation, then retry the lock once. |
| D4 | **Accept-baseline concurrency** — two accepts can interleave the "flip old baselines" loop | `quotations/service.py:322-392` | The partial unique index catches the duplicate *if both try to set the flag*, but the contract-amount bump on variations is read-modify-write. Lock the project row. |
| D5 | **`audit.diff` sometimes stores raw values, not `{from,to}`** | e.g. `quotations/service.py:270` `diff={"lines": n}`, `coc/service.py:175` | Fine for activity feeds, weak for forensics. Standardize update diffs to `{field:{from,to}}`. |
| D6 | **Issued PDFs are re-rendered on every download, never persisted/hashed** | `coc|wac|billing/router.py` PDF endpoints | A "signed" certificate has no stored artifact or hash, so you cannot prove the PDF a client holds matches the record. Store the rendered PDF on issue/sign + SHA-256 in `audit_logs`, serve the frozen bytes afterward. |

### P1 — Security/config (medium)

| # | Finding | Evidence | Fix |
|---|---|---|---|
| C1 ✅ | **`get_client_ip` trusts `cf-connecting-ip`/`x-real-ip` unconditionally** | `core/deps.py:15-21` | Clients could spoof their IP into the audit log (and dodge throttling). *Phase 0 gates the headers behind `TRUST_PROXY_HEADERS`.* |
| C2 | **CORS `allow_credentials=True` + `allow_methods/headers=["*"]`** | `main.py:63-70` | Legal with an explicit origin list, but combine with the cookie migration carefully (explicit methods/headers, no `*`). |
| C3 | **Excel import trusts `openpyxl` on arbitrary zips** | `excel_import.py:278` | Size is capped but decompression bombs / huge `max_row` are not. Cap `ws.max_row`/`max_column` and use `read_only=True`; reject workbooks with extreme dimensions. |
| C4 | **Uploads keep the original name + no AV scan** | `media/service.py` | Fine for internal use; if clients/contractors ever upload, add a malware scan hook and strip EXIF (GPS) from site photos. |
| C5 ✅ | **`debug: bool = True` default** | `core/config.py:17` | Flipped to `False`; production also refuses `DEBUG=true` explicitly. |

### P2 — Delivery & operability (the real "foundation" gap)

| # | Finding | Impact | Fix |
|---|---|---|---|
| O1 ✅ | **No CI pipeline** (no `.github/`, no pre-commit) | A red `tsc` was sitting in the working tree; nothing stopped it reaching `main` | *Phase 0 added `.pre-commit-config.yaml` and `CONTRIBUTING.md`. Phase 1 added `.github/workflows/ci.yml` (backend suite + coverage floor, frontend lint/types/tests/build); branch protection still to enable.* |
| O2 ✅ | **No frontend tests at all** | 6 k+ lines of UI logic (workspace tabs, money formatting, upload) with zero automated safety net | *Phase 1 installed Vitest + Testing Library + MSW and 81 tests over the money math, formatting, permission gate, HTTP transport and `ConfirmDialog`. Editors themselves are still uncovered.* |
| O3 | **No deployment story** | README stops at `uvicorn --reload`; no Dockerfile, compose, migrations-on-deploy, health/readiness split | Add `Dockerfile` (multi-stage, non-root), `docker-compose.yml` (api + postgres + redis + caddy), `/readyz` that pings DB, documented `alembic upgrade head` release step, and a backup/restore runbook. |
| O4 | **Config lacks structured logging, metrics, traces** | Hard to debug prod incidents beyond a request id | JSON logs via `structlog`, `/metrics` (prometheus-fastapi-instrumentator), optional OpenTelemetry. |
| O5 | **No pagination contract on some list UIs** | COC list, project pickers hard-cap `limit=100/500`; no "load more" | Cursor or page-size + `X-Total-Count` everywhere; the audit page already does it — copy the pattern. |
| O6 | **Next.js n/a, but bundle weight** | Landing mascot assets are 0.5–1.6 MB each, inlined into the main chunk | Move hero art to `<img loading="lazy">` + modern formats (webp/avif); route-split the landing page. The 484 kB `index` chunk is acceptable but improvable. |
| O7 | **No `.nvmrc`/`pyenv`/lockfile for Python** | `pip install -e .` floats on `==x.*` ranges | Add `uv` or `pip-tools` compiled `requirements.txt` (hashes), pin Node via `.nvmrc` + `engines`. |

### P3 — Feature completeness / UX

| # | Gap | Notes |
|---|---|---|
| F1 | **Bin UI not finished** | Backend + tests are done ([`docs/SOFT_DELETE_PLAN.md`](SOFT_DELETE_PLAN.md) Phases 1-3). *Phase 0 wired the BOM tab (draft → bin) and cleared the typecheck; remaining work is the BinPage itself plus the header badge.* |
| F2 | **AR aging missing** | Ledger has billed/collected/outstanding but no 0-30/31-60/61-90/90+ buckets; add `due_date` on billing + aging report. |
| F3 | **No client portal / e-sign** | Certificates are printed and signed by hand. A read-only signed-link portal (magic link → certificate PDF) is the natural next value step. |
| F4 | **Global search missing** | No cross-entity search; users jump between modules. |
| F5 | **Notifications bell inert** | Plan already notes it; keep deferred but track it. |
| F6 | **Accessibility** | `ConfirmDialog` lacks focus trap + `aria-describedby`; drawer/`DataTable` keyboard nav partial. Run axe in CI. |
| F7 | **No error boundary** | A thrown render crashes to a blank screen; add `<ErrorBoundary>` + route-level `errorElement`. |
| F8 | **Timezone** | Dashboard takes `tz_offset_min` — good — but billing `issued_at` uses `date.today()` server-side (UTC host ≠ PHT). Standardize on `Asia/Manila` for document dates. |

---

## 3. Upgrade plan (phased, each phase is independently shippable)

Sizing assumes one full-stack engineer; adjust to team size. Every phase ends
green (`pytest`, `tsc`, `oxlint`, `build`, new tests) and is deployable.

### Phase 0 — Stabilize (1–2 days) ▸ unblocks everything — ✅ **landed**
- Fix the 3 `tsc` errors + 2 dead imports (finish or stash the Bin slice).
- Flip `debug` default to `False`; add a `Settings` validator that **fails startup** in `env=production` when `jwt_secret` is the default/short, CORS origins are `localhost`, or storage is unconfigured.
- Add `.pre-commit-config.yaml` and `CONTRIBUTING.md` with the exact gate commands.
- **Gate:** `pytest`, `tsc -b`, `oxlint`, `vite build` all green — **met**.

### Phase 1 — CI + test safety net (3–5 days) ▸ "solid foundation" — ✅ **landed**
- **GitHub Actions** `ci.yml`: backend job (`alembic upgrade head`, `alembic check`, `ruff check`, `pytest --cov --cov-fail-under=90`, Postgres 16 service) and frontend job (`npm ci`, `oxlint`, `tsc -b && vite build`, `vitest run`). pip/npm caches. *(Planned floor was 85 %; the suite reached 92 %, so the gate is 90 %.)*
- **Vitest + Testing Library + MSW**: `money.ts`, `formatters.ts`, `permissions.ts`, `mutator.ts` (401→refresh→replay, single-flight), `api.ts` (rotation, downloads), `ConfirmDialog`. Plus a backend parity test that fails if the UI permission map drifts from `core/rbac.py`.
- Backend: closed the weakest files — `shared/pdf.py` 50 → 93 %, `shared/events.py` 52 → 80 %, `users/service.py` → 99 % — with fakes for the browser/Redis edges and an OpenAPI-driven HTTP smoke over every parameterless `GET`.
- **Branch protection** (require CI + 1 review on `main`) is a GitHub repository setting, not a file — still to enable in the UI.
- **Gate:** red CI blocks merge — *once branch protection is on*; coverage ≥ 90 % enforced by `--cov-fail-under`; frontend has real tests. **Met.**

### Phase 2 — Security hardening (1 week) ▸ *before any external/user exposure*
1. **Auth transport**: access token in `HttpOnly; Secure; SameSite=Strict` cookie; refresh in `HttpOnly` cookie scoped to `/api/v1/auth/refresh`; double-submit CSRF token. Update `mutator.ts`/`api.ts`/SSE to use `credentials:'include'` (EventSource can't send headers — cookie auth also fixes that).
2. **Persistent lockout + shared limiter**: `failed_login_count` / `locked_until` on `users` with exponential backoff; move the Phase 0 buckets to Redis so every worker shares them (today they are per-process).
3. **Security headers for the SPA build** (CSP at the edge) and explicit CORS methods/headers instead of `*`.
4. **MFA (TOTP)** for admin/finance: enroll, verify, recovery codes; enforce per-role.
5. **Idempotency keys** on money POSTs (`billings`, `payments`, `issue`, `approve`) with an `idempotency_keys(key, response_hash, expires_at)` table.
6. **Reset-token hardening**: exchange the URL token for a POST body / one-time link, stop logging it.
- **Gate:** security checklist in [`docs/SECURITY.md`](SECURITY.md) (new) signed off; smoke: expired token, forged token, CSRF-less POST, spoofed IP, brute-force all behave.

### Phase 3 — Data-integrity fixes (3–4 days)
- `issue_billing` + baseline accept: `SELECT … FOR UPDATE` the billing/project row; add **concurrency tests** (two async sessions, one commits, other 409). *(Payments and void are already locked in Phase 0.)*
- `allocate_number`: narrow the `except` to unique-violation, retry lock once.
- **Persist issued/signed PDFs**: on `issue`/`sign`, render once, store via `media`, write `sha256` + `media_id` to the document + audit; PDF endpoint serves stored bytes when present. Backfill script for existing issued docs.
- Standardize audit update diffs to `{field:{from,to}}`.
- **Gate:** new concurrency + PDF-freeze tests; a stored signed PDF re-downloads byte-identical and its hash matches audit.

### Phase 4 — Operability (1 week)
- `Dockerfile` (multi-stage, non-root), `docker-compose.yml` (api, worker if added, postgres 18, redis, caddy TLS).
- `/healthz` (liveness) + `/readyz` (DB + Redis ping); helm/systemd example.
- **Migrations on release**: document `alembic upgrade head` ordering + zero-downtime notes; add `alembic check` in CI.
- **Observability**: structlog JSON, request duration histogram, `/metrics`, Sentry hook (env-gated).
- **Backups**: nightly `pg_dump` + storage sync runbook; restore drill documented.
- **Gate:** `docker compose up` serves the suite end-to-end; `/readyz` reflects DB loss; restore drill passes.

### Phase 5 — Finish the Bin + UX polish (1 week)
- Complete Bin UI (route presence for 7 modules, restore confirmation), commit the in-progress slice.
- `<ErrorBoundary>` + route `errorElement`; axe-core in CI; focus trap in `ConfirmDialog`.
- Pagination contract everywhere lists are shown; "load more" on pickers.
- Landing chunk diet: lazy hero art, webp/avif, route split.
- **Gate:** full E2E journey from [`SOFT_DELETE_PLAN.md`](SOFT_DELETE_PLAN.md) §5 passes; axe 0 criticals.

### Phase 6 — Product depth (quarter)
- **AR aging** (due dates + buckets + aging export).
- **Global search** (`/api/v1/search` across clients/projects/quotations/billing).
- **Read-only client portal** with signed magic links to certificates/billings.
- Optional: scheduled jobs (warranty expiry reminders, stale-quotation expiry), webhooks, CSV/GL export.
- **Gate:** each feature behind its own spec + tests; portal security review.

---

## 4. Concrete quick wins (do this week, ≤ 1 day each)

1. ~~Fix the 3 `tsc` errors~~ — done in Phase 0.
2. ~~Add `Settings` production validator (S6)~~ — done in Phase 0.
3. ~~Add `SecurityHeadersMiddleware` (S4)~~ — done in Phase 0.
4. ~~Throttle the three auth routes (S2)~~ — done in Phase 0.
5. ~~`SELECT … FOR UPDATE` in `record_payment` (D1)~~ — done in Phase 0.
6. ~~Add `vitest` with one `money.test.ts`~~ — done in Phase 1 (81 tests / 7 files, MSW-backed transport tests, RBAC parity).

---

## 5. Definition of "solid foundation" (acceptance for the whole plan)

A release is considered foundation-complete when:

- [ ] CI is required on `main` *(pipeline landed in Phase 1; branch protection still to enable)*; backend coverage ≥ 90 %, frontend has unit tests, both green.
- [ ] No token in `localStorage`; auth is cookie-based with CSRF; brute force is throttled/locked; admin can enable MFA.
- [ ] Production startup refuses placeholder secrets / localhost CORS / missing storage.
- [ ] All money POSTs are idempotent; payment/issue/baseline paths are concurrency-tested.
- [ ] Issued PDFs are stored and hashed; re-downloads are byte-identical.
- [ ] `docker compose up` runs the suite; `/readyz` gates traffic; backups + restore drill documented.
- [ ] Security headers, trusted hosts, structured logs, `/metrics` present.
- [ ] Bin UI shipped; no dead code; `tsc`/`oxlint`/`build` clean.
- [ ] `docs/` holds: `DATA_MODEL.md`, `SOFT_DELETE_PLAN.md`, `QUOTATION_EXCEL_PLAN.md`, **`SECURITY.md`**, **`OPERATIONS.md`**, and this plan.

---

## 6. Risk register (top items)

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| XSS → token theft (localStorage) | Med | High | Phase 2 cookie auth + CSP |
| Brute force / credential stuffing | Med (was High) | High | Phase 0 throttling; Phase 2 persistent lockout |
| Double payment from double-submit | Med | High (money) | Phase 0 row lock; Phase 2 idempotency |
| Red typecheck reaches prod | Low | Med | Phase 0 fix + Phase 1 CI gate (landed) |
| Cannot prove a signed PDF matches the record | Med | High (legal) | Phase 3 PDF freeze + hash |
| Migration breaks prod on deploy | Med | High | Phase 4 release runbook + `alembic check` |
| Placeholder secret in prod | Low (was Low-Med) | Critical | Phase 0 startup validator |

---

## 7. Suggested sequencing summary

```
Phase 0  Stabilize ──▶ Phase 1 CI/tests ──▶ Phase 2 Security ──▶ Phase 3 Integrity
                                                   │
                                                   ▼
                              Phase 4 Operability ──▶ Phase 5 Bin/UX ──▶ Phase 6 Product
```

Phases 0-3 are the "make it trustworthy" arc and are non-negotiable before
external users. Phases 4-5 make it operable and complete. Phase 6 is roadmap.

---

*This document is the working plan; tick the §5 checklist as phases land and
keep it in version control alongside the code.*
