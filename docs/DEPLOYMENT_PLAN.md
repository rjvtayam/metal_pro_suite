# PLAN — Production Deployment (Neon · Vercel · Render Free)

Status: **DIRECTION REVISED — 26 Dec 2026. D1 backend = Render Free (owner has no credit card —
Oracle signup is blocked at card verification, so the VM path is dropped; §4-D1) · D2 = Neon ·
D3 = Vercel Hobby for now · D5 media = Neon Object Storage (supersedes R2, §4-D5) ·
Phase 5 email = Resend HTTP API (Render Free blocks all outbound SMTP — §4-D1, §6). Phase 0
COMPLETE — P0-1…P0-9 all landed
(6299828, 74914c5, 7d3daa9, plus the media-tracking and jinja2 repo fixes), CI green end-to-end;
D7 resolved to free hostnames (§4-D7, owner 16 Dec 2026). Phase 1 COMPLETE — Neon project linked
(`neon init`/`neon deploy`, branch `production`, bucket `uploads`), migrations at head
`55fd0f0a5993`, first admin bootstrapped, Postgres + Object Storage wired into the code and
E2E-proven against live Neon (login → upload → signed serve, sha256 round-trip). Next: Phase 2
(Render Free backend).**
Date: 15 Dec 2026
Scope: take METAL PRO SUITE from the local Windows dev loop (uvicorn :8000 + vite :5173 + local
Postgres) to a public HTTPS deployment with CI/CD, backups and a rollback path — at **$0/mo**.

---

## 1. Objective

1. Public URL where Metal-Pro staff can log in and work, backed by a managed Postgres.
2. One-command deploys: push to `main` → backend and frontend update themselves.
3. Keep the three hard constraints the code imposes: **long-lived SSE**, **Playwright/Chromium
   PDF rendering**, and **relative `/api/v1` URLs in the SPA** (see §2) — the plan must satisfy
   all three on a **free** hosting budget, with a documented paid escape hatch.
4. Cost near zero until there are real users; every paid piece is a listed trigger, not a default.

---

## 2. Current state (as-built, verified 15 Dec 2026)

Deployment-relevant facts, each traced to the code:

| # | Fact | Where | Consequence for deploy |
|---|------|-------|------------------------|
| F1 | SSE at `GET /api/v1/events/stream` read via `fetch` streaming with Bearer token + auto-reconnect/backoff | `frontend/src/shared/lib/realtime.tsx` | Backend must be an **always-on process** — no serverless functions, no request timeouts under ~the stream lifetime. Render Free spins down after 15 min idle → the UptimeRobot pinger (§7 Phase 7) keeps it warm; cold start ≈ 1 min if it ever sleeps |
| F2 | PDFs render through **Playwright Chromium** (pooled driver) | `backend/app/shared/pdf.py`, `pyproject.toml [pdf]` | Container needs Chromium + system libs and RAM headroom — Render Free has **512 MB**, the tightest constraint in this plan; **verify a real PDF render on the instance in Phase 2 step 3** (§12) |
| F3 | **All SPA calls are relative** (`/api/v1/...`, `/media/...`); dev relies on the vite proxy | `api.ts`, `mutator.ts`, `realtime.tsx`, `vite.config.ts` | Production needs an API base URL (D4-A) |
| F4 | Production guard refuses dev defaults: placeholder `JWT_SECRET`, localhost `ALLOWED_ORIGINS`, wildcard `ALLOWED_HOSTS` | `config.py::_guard_production` | `ENV=production` demands real secrets/hosts — deploy env must be complete or the app won't boot |
| F5 | Client IP (audit + login throttling) read only from `cf-connecting-ip` / `x-real-ip`, and only when `TRUST_PROXY_HEADERS=true` | `core/deps.py::get_client_ip` | Render's proxy sets `X-Forwarded-For` → extend the helper (P0-4) |
| F6 | Rate-limit buckets are **per-process memory** | `config.py` | Fine for a single container; wrong the day we run 2 replicas (→ Redis, D6) |
| F7 | Event bus is in-process unless `REDIS_URL` is set | `shared/events.py` | Same as F6 — single instance needs no Redis |
| F8 | Object storage: S3-compatible server-side SigV4 flow **or** local-disk mode (`storage/` dir) | `shared/storage.py`, `.env.example` | Render Free's filesystem is **ephemeral** (lost on every redeploy/spin-down) → bucket mode (D5, Neon Object Storage) is mandatory; local-disk mode is dev-only |
| F9 | `/healthz` endpoint, no auth | `app/main.py:105` | UptimeRobot target (keeps the free instance awake, §4-D1) |
| F10 | Migrations: Alembic, CI runs `alembic check` (models ≡ migrations) | `.github/workflows/ci.yml` | Run `alembic upgrade head` as the container CMD before uvicorn |
| F11 | CI already green on **ubuntu-latest**: ruff · pytest cov ≥90 · `alembic check` · tsc · oxlint · build · `npm test` | `ci.yml` | Linux prod is proven compatible; CI is the deploy gate |
| F12 | SMTP: env-driven (`SMTP_*`) + `smtp_settings` table (in flight) | `.env.example`, `app/shared/mail.py` | **Render Free blocks outbound ports 25/465/587 entirely** → Phase 5 sends via the **Resend HTTP API** (port 443) instead of `smtplib`; the SMTP path stays for a future self-hosted/VM move (§4-D1) |
| F13 | **No admin bootstrap path** — `POST /users` is admin-only (`require("*")`) | `users/router.py:242` | A fresh prod DB cannot get its first admin via the API → P0 item |
| F14 | JWT access 15 min + refresh 30 d, tokens in `localStorage` | `.env.example`, `api.ts` | HTTPS-only (Render terminates TLS); CORS must allow the Authorization header (preflights) |

Dev loop today: Windows · local Postgres 16 · uvicorn (no `--reload`) · vite proxy · local storage.

---

## 3. Target architecture

```
                    ┌──────────────────────────  HTTPS  ──────────────────────────┐
 Browser ──────────►│  VERCEL  (static SPA: Vite build, edge CDN)  [Hobby]       │
   │                │  https://<project>.vercel.app                              │
   │                └─────────────────────────────────────────────────────────────┘
   │
   │  fetch + SSE (Authorization: Bearer), CORS preflight
   ▼
 ┌───────────────────────────────────────────────────┐       ┌──────────────────┐
 │  RENDER FREE WEB SERVICE  (Singapore, Docker)     │──────►│  NEON (Postgres) │
 │  https://api.<public-ip>.nip.io                   │  SQL  │  ap-southeast-1  │
 │   ├─ Render proxy: auto Let's Encrypt TLS         │       │  Singapore       │
 │   │    (no Caddy, no SSH, no self-managed OS)     │       └──────────────────┘
 │   ├─ container CMD: alembic upgrade head && uvicorn│
 │   └─ free instance: 0.1 CPU / 512 MB, idle ⇒ sleep │       ┌──────────────────┐
 └───────────────────────────────────────────────────┘       │  NEON OBJECT     │
   │                                                          │  STORAGE (media, │
   │  HTTPS 443 — Resend API (reset links, notifications)     │  D5)             │
   ▼                                                          └──────────────────┘
 ┌───────────────────────┐   ┌───────────────────────────────┐        ▲ presigned PUT / CDN GET
 │  RESEND (free tier,   │   │  GITHUB ACTIONS (ci.yml +     │       │
 │  HTTP API, no SMTP)   │   │  deploy.yml → Render deploy)  │       │
 └───────────────────────┘   └───────────────────────────────┘       │
   ▲                                                                │
   └── UptimeRobot (free) pings /healthz every 10 min → keeps the instance awake
```

Region rule of thumb: users are in the Philippines → **Render in Singapore** and **Neon in
Singapore** (both regions verified available, 26 Dec 2026) so the API↔DB hop stays domestic.

---

## 4. Platform decisions

### D1 — Backend host: **Render Free web service** (owner decision, revised 26 Dec 2026) ✅

**Supersedes the Oracle Always Free VM.** The VM was the owner pick on 15 Dec 2026, but OCI
signup requires a credit card for identity verification and the owner has no card — the account
stuck at card verification, so every Oracle-specific step in this plan is dropped. Render Free
was re-verified against Render's own docs (`render.com/docs/free`, `render.com/docs/regions`,
26 Dec 2026):

| Render Free fact | What it means for us |
|---|---|
| **No credit card** to sign up or run free instances | The blocker that killed D1-Oracle does not apply |
| **Singapore region available** | Matches Neon Singapore (D2) — domestic API↔DB hop |
| Web service: **0.1 CPU / 512 MB RAM**, single instance | Enough for FastAPI + asyncpg; **PDF (Chromium) is the RAM risk — Phase 2 step 3 proves it** |
| **Spins down after 15 min idle** (~1 min cold start) | UptimeRobot pings `/healthz` every 10 min → never idles; spun-down hours don't count against the **750 free instance hours/month** (a full month ≈ 720 h, fits) |
| **Ephemeral filesystem** — lost on redeploy/spin-down | Nothing may live on disk: Neon DB (D2) + Neon Object Storage (D5) already guarantee that; local-disk storage mode is dev-only (F8) |
| Custom domains + managed TLS on Free | nip.io hostname (D7) gets a real LE cert, same as before — no Caddy needed |
| WebSockets/SSE supported | F1 long-lived stream is fine |
| **Outbound ports 25, 465, 587 all blocked** (25 blocked on *every* Render plan) | SMTP is impossible → **Phase 5 email = Resend HTTP API over port 443** (§6); this is a hard platform fact, not a setting |

Trade-offs the owner accepted (vs. the Oracle VM this replaces):

1. **Zero self-management** — no SSH, no OS patching, no Caddy, no firewall, no watchdog cron.
   Render terminates TLS and proxies to the container. Deploys are git-driven (§8).
2. **Sleep risk mitigated, not eliminated** — if UptimeRobot ever stops pinging, the first
   request after 15 min idle takes ~1 min (Render shows a loading page). Listed in §12.
3. **512 MB RAM** is the one real capacity question: Playwright Chromium PDF renders must fit
   alongside uvicorn. Phase 2 step 3 renders a real quotation PDF *before* launch; if it OOMs,
   the escape hatch is paid compute at **$25/mo (1 CPU / 2 GB)** — the $7 tier is also 512 MB
   (it only removes sleep), so RAM costs the $25 step (§12, §13).
4. **750 free instance hours/month** — fine with the pinger keeping it awake most of the time;
   if the budget runs out mid-month the service suspends until the next reset (§12).

Why the other free hosts still lose (each cell verified on the vendor's own pricing/docs page,
15 Dec 2026; Render column re-verified 26 Dec 2026):

| Host | Sleeps idle? | CPU / RAM | Custom domain | Outbound email | Monthly |
|---|---|---|---|---|---|
| **Render Free** ✅ | ⚠️ after 15 min (pinger mitigates) | **0.1** CPU / 512 MB | ✅ | ❌ SMTP blocked → **HTTP API instead (Resend)** | **$0** |
| ~~Oracle Always Free~~ | never | 2 OCPU / 12 GB | ✅ | ✅ (25 blocked, 587 fine) | $0 — **unavailable: signup needs a card** |
| Railway Free | ⚠️ after 5–10 min | 1 vCPU / 0.5 GB | ❌ **0 domains on Free** | ✅ | $0 ($5 credit) |
| Fly.io Free | n/a | $5 credit ≈ 256 MB only | ✅ | ✅ | $0 |
| Koyeb | — | no free tier (Pro $29) | — | — | — |
| Railway Hobby / Render paid ($7–25) / VPS | never | good | ✅ | ✅ | $5–25 |

Rejected (kept as paid escape hatches): Railway Hobby $5/mo, Render paid compute ($7/mo removes
sleep at the same 512 MB; **$25/mo = 1 CPU / 2 GB** is the RAM step-up — same Dockerfile, zero
ops), Hetzner/DO VPS + Docker Compose (that was the Oracle path — it still needs a card).

**Email decision (Phase 5):** because Render Free blocks every SMTP port, mail goes through the
**Resend HTTP API** (`api.resend.com`, port 443 — never blocked). Resend's free plan is
**3,000 emails/month (100/day), 3 custom domains, DKIM/SPF/DMARC, no credit card** (verified on
`resend.com/pricing`, 26 Dec 2026) — far above this app's volume (password resets, welcome
mails, notifications). Fallback: Brevo free (300/day, also HTTP API, no card). `app/shared/mail.py`
gains a Resend transport; the `smtplib` SMTP path and the `smtp_settings` table stay intact for a
future self-hosted move (their tests keep passing, SMTP is mocked there anyway).

### D2 — Database: **Neon** (owner choice) ✅

- Region **Singapore (`ap-southeast-1`)**; create branch `production` from the default branch.
- Use the **direct (non-pooler)** endpoint: one always-on uvicorn → direct connections are
  simplest and Alembic must never go through PgBouncer (see `.env.example` header).
- URL form `postgresql+asyncpg://…neon.tech/db?sslmode=require` — **verify `alembic upgrade
  head` accepts the URL on first connect** (Phase 1 step 3); if the driver rejects `sslmode`,
  switch to the driver's documented form before proceeding.
- Free tier (autosuspend) is fine: the app's own queries wake it in <1 s. Upgrade to
  Launch/PITR once real company data exists.

### D3 — Frontend: **Vercel, Hobby for now** (owner decision) ✅

- Project root **`frontend/`** (monorepo subdir), framework **Vite**, build `npm run build`,
  output `dist`, **Node 24** (matches CI); install honors `.npmrc` `legacy-peer-deps`.
- License caveat acknowledged by owner: Hobby's non-commercial terms → revisit **before real
  commercial go-live** (triggers: Pro $20/mo or Cloudflare Pages — same `VITE_API_BASE` wiring,
  zero code difference).

### D4 — How the SPA reaches the API

| Option | How | Pros | Cons |
|---|---|---|---|
| **A. Direct cross-origin (chosen)** | Add `VITE_API_BASE` (e.g. `https://api.<public-ip>.nip.io`); ~6 fetch sites prefix it; dev keeps `''` → vite proxy unchanged | SSE goes browser→Render directly (no intermediary buffering); CORS is already a first-class config (`ALLOWED_ORIGINS`) | Small code change (P0-3) |
| B. Same-origin via Vercel rewrites | `vercel.json` rewrites `/api/*` → backend | Zero code change | SSE hops through Vercel's proxy — buffering/timeout risk on F1 |
| C. Everything behind one proxy | Serve `dist/` from the backend host | One origin, one cert | Abandons the Vercel choice |

**Chosen: A.** ~6 lines (P0-3) and the SSE path — the app's weakest link — stays direct.

### D5 — Media/files: **Neon Object Storage** (supersedes Cloudflare R2, 17 Dec 2026) ✅

- Owner's `neon init --services postgres,object-storage` prompt put storage on Neon too: one
  vendor, one credential set, one bill — and bucket data branches with the database. R2 remains
  a valid fallback (same `STORAGE_*` contract), but launch uses Neon.
- The S3-compatible flow already implemented (`STORAGE_*` env, server-side SigV4 PUT/GET) is
  unchanged; Neon requires **path-style + header SigV4** (no virtual-hosted DNS), which
  `shared/storage.py` does. `STORAGE_PUBLIC_BASE_URL` stays empty — bytes flow through the
  HMAC-gated `/media/{key}` route, so a leaked URL still expires (§5 F8).
- Bucket `uploads` is `public_read` on branch `production` (region `ap-southeast-1`); the app
  never links to the bucket directly. Local-disk mode still loses files if the instance is
  reclaimed — bucket mode remains the correct home (D1).

### D6 — Redis: **not at launch** (single container keeps F6/F7 in-process)

Add **Upstash/Redis** only when we scale to ≥2 containers or need cross-instance SSE fanout —
listed in §13, not a launch blocker.

### D7 — Domain (resolved 16 Dec 2026 — no owned domain; free hostnames at launch)

Owner owns no registered domain and prefers free, so launch runs entirely on free hostnames:

| Name | Points to | Used for |
|---|---|---|
| `<project>.vercel.app` | Vercel-managed | SPA (`ALLOWED_ORIGINS`, `FRONTEND_BASE_URL`) |
| `api.<Render-public-IP>.nip.io` | A record → Render service IP (automatic) | API (`ALLOWED_HOSTS`, `INTERNAL_BASE_URL`, CORS) — Render provisions the LE cert on the custom domain |

Verified 16 Dec 2026: nip.io/sslip.io have run 10+ years and Let's Encrypt raised their rate
limit to 250k certs/week (no wildcard support — the per-hostname cert is exactly what Render
requests for a custom domain). Render assigns a stable public IP to a free web service for the
service's lifetime; if the service is ever recreated, update `API_DOMAIN` + `VITE_API_BASE` +
`ALLOWED_*` (§9 runbook).

Every `metalpro.ph` hostname elsewhere in this document reads as the free equivalent until a real
domain is registered — recommended at commercial go-live; the swap is five values (`API_DOMAIN`,
`VITE_API_BASE`, `ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `INTERNAL_BASE_URL`/`FRONTEND_BASE_URL`) and
Render re-issues the cert automatically. **Email caveat:** with no domain of its own, SPF/DKIM
can't be aligned to app-generated mail — Phase 5 sends through Resend's HTTP API with the From
address on a verified sender domain (Resend free allows 3 custom domains, so registering the real
domain later upgrades this in place); `SMTP_FROM_EMAIL` in `.env.example` is a placeholder.

---

## 5. Pre-launch code work (Phase 0 — all local + CI, nothing public yet)

| # | Item | Files | Notes |
|---|------|-------|-------|
| P0-1 | **Land or park the in-flight WIP** (notifications, mail, dashboard comparison, role rename — 93 files) | working tree | Deploy only from a `main` that is CI-green; do not ship a half-finished tree — ✅ **landed** as `74914c5` (115 files) after full gates, 16 Dec 2026 |
| P0-2 | **Dockerfile + .dockerignore** for the backend | `backend/Dockerfile` (new) | `python:3.12-slim` (multi-arch — Render runs **amd64**, so no ARM caveat anymore) → `pip install ".[pdf]"` → `playwright install --with-deps chromium` → non-root user → `EXPOSE 8000` → `CMD sh -c "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"`. Render supplies `PORT` at runtime |
| P0-3 | **`VITE_API_BASE` support** (D4-A) | `shared/lib/api.ts` (refresh/request/download), `shared/lib/mutator.ts` (`buildUrl`), `shared/lib/realtime.tsx` (2 SSE fetches) | One helper `apiUrl(p) = import.meta.env.VITE_API_BASE + p`; unset → `''` → dev/proxy behavior byte-identical |
| P0-4 | **Proxy-aware client IP** (F5) | `core/deps.py::get_client_ip` | When `TRUST_PROXY_HEADERS`, also honour `x-forwarded-for` (first hop) — Render's proxy sets that; keeps login throttling + audit IPs honest |
| P0-5 | **Admin bootstrap** (F13) | new `app/cli.py` (or env-driven first-run in `create_app`) | Recommended: if `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` are set **and** `users` is empty, create the admin on startup (idempotent, never overwrites) |
| P0-6 | **Gates green** | – | `ruff` · `pytest` (≥272, cov ≥90) · `alembic check` · `tsc -b` · `oxlint` · `npm run build` · `npm test` |
| P0-7 | **Chromium container flags** | `backend/app/shared/pdf.py` | Launch args: `--disable-dev-shm-usage --no-sandbox --disable-gpu` (small `/dev/shm` + non-root container) |
| P0-8 | ~~Compose stack + Caddyfile + watchdog~~ → **superseded by Render (D1-rev)** | `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/watchdog.sh` | **Not used on Render**: Render terminates TLS itself (no Caddy), hosts the container natively (no compose), and needs no idle-reclamation watchdog (its spin-down is a feature, not a risk — mitigated by the pinger). Files kept in git as the paid-VPS escape hatch (§11) |
| P0-9 | **Deploy workflow** (reworked for Render) | `.github/workflows/deploy.yml` | Render's native GitHub integration deploys on push to `main` (Docker build + `alembic upgrade head` in the container CMD → a failed migration fails the deploy). If the CLI path is preferred instead: `render deploy` with a `RENDER_API_KEY` secret. Replaces the old SSH/`VM_*` secrets |

---

## 6. Environment & secrets matrix

Backend container env (docker-compose `env_file`). `ENV=production` turns F4's guard on — every
row marked required must be present or the app refuses to boot.

| Variable | Example / source | Required | Notes |
|---|---|---|---|
| `ENV` | `production` | ✅ | enables the startup guard |
| `DATABASE_URL` | Neon direct URL + `?sslmode=require` | ✅ | D2; never the pooler for Alembic |
| `JWT_SECRET` | `openssl rand -hex 32` | ✅ | rotate = all sessions logged out |
| `ALLOWED_ORIGINS` | `["https://<project>.vercel.app"]` (+ the API nip.io hostname during bring-up) | ✅ | JSON list |
| `ALLOWED_HOSTS` | `["api.<Render-IP>.nip.io"]` | ✅ | no `*` allowed in production (F4) |
| `TRUST_PROXY_HEADERS` | `true` | ✅ | only after P0-4 lands (Render's proxy sets XFF, F5) |
| `INTERNAL_BASE_URL` | `https://api.<Render-IP>.nip.io` | ✅ | absolutizes `/media/…` for PDF renders (storage.py:150) |
| `FRONTEND_BASE_URL` | `https://<project>.vercel.app` | ✅ | reset links, mail deep-links |
| `PORT` | `10000` (Render sets it) | auto | Render's proxy binds to the assigned `$PORT` |
| `REDIS_URL` | *(empty)* | | D6 — add with Upstash later |
| `STORAGE_ENDPOINT/BUCKET/ACCESS_KEY/SECRET_KEY/REGION/PUBLIC_BASE_URL` | Neon Object Storage (`neon init` values: `AWS_ENDPOINT_URL_S3`, bucket `uploads`, `AWS_REGION`=`ap-southeast-1`) | ✅ (D5) | media never depends on the (ephemeral) host disk; `PUBLIC_BASE_URL` stays empty (signed `/media/…` route) |
| `RESEND_API_KEY` + `EMAIL_FROM` | Resend free-tier API key (`re_…`), From on a verified sender domain | Phase 5 | **HTTP API over port 443** — Render blocks 25/465/587, SMTP cannot work here (§4-D1). `SMTP_*`/`smtp_settings` remain for a future self-hosted move |
| `BOOTSTRAP_ADMIN_EMAIL/PASSWORD` | first admin (P0-5) | first boot only | delete after the user exists |
| `RATE_LIMIT_ENABLED` + tunables | defaults from `.env.example` | | per-IP buckets behind Render's proxy (P0-4) |

Frontend build env (Vercel):

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_BASE` | `https://api.metalpro.ph` | build-time (P0-3); leave empty in preview until API exists |
| `NODE_VERSION` | `24` | matches CI |

GitHub Actions secrets: **none required for CI**; the deploy path uses Render's native GitHub
integration (auto-deploy on `main`) or — if kept in `deploy.yml` — a single `RENDER_API_KEY`
(P0-9). The old `VM_HOST`/`VM_SSH_KEY`/`VM_USER` SSH secrets are obsolete.

---

## 7. Deployment phases

### Phase 0 — pre-launch code (§5)
Local work, CI-green on `main`. No public surface yet.

### Phase 1 — Neon database (~15 min) — ✅ COMPLETE (17 Dec 2026)

1. ~~Create project → region **Singapore** → branch `production`.~~ `neon init` linked project
   `metal-pro-suite` (Singapore); `.neon` pins branch `production` (`br-dawn-cloud-biudifqz`).
2. ~~Create role + DB, copy the **direct** endpoint into `DATABASE_URL`.~~ Role/DB
   `metalpro_suite` provisioned; `.env.local` holds direct + pooler URLs and the
   `AWS_*` object-storage values (gitignored).
3. ~~`alembic upgrade head` against Neon.~~ Exit 0 — SSL/driver proven (F10); the config
   validator normalizes Neon's raw `postgres://…sslmode…channel_binding` URL for asyncpg.
4. ~~`alembic current` == `alembic heads`.~~ Head `55fd0f0a5993` (includes the in-flight
   notifications migration), `alembic current` == head.
5. First admin bootstrapped via `python -m app.cli create-admin`.
6. **Object Storage (D5):** bucket `uploads` (`public_read`) created on `production`; upload →
   SigV4 PUT → serve round-trip E2E-verified against live Neon (sha256 match), plus
   `neon bucket object list` confirmation. Regression-pinned by a golden SigV4 vector
   (`tests/test_storage_bucket.py`).
7. Note Neon's backup/restore path (§10).

### Phase 2 — Render account + backend service (~30 min)
1. Register at `render.com` — **no credit card** (D1-rev; this is the step that blocked Oracle).
   Pick **Singapore** as the workspace region.
2. Create a **Web Service** from the repo: root `backend/`, Docker runtime (uses the existing
   `backend/Dockerfile`), compute plan **Free**, region **Singapore**.
3. **PDF/RAM proof (the one hard gate):** after the first deploy, trigger a real quotation PDF
   render from the app → confirms Chromium + Playwright fit in **512 MB** on Render's amd64
   (F2). Stop here if it OOMs — escape hatches in §11/§13 ($25/mo compute for 2 GB RAM, or a
   background-render queue).
4. Set the §6 env (bring-up values) in Render's dashboard → `https://api.<Render-IP>.nip.io/healthz`
   returns 200 (the container CMD runs `alembic upgrade head` first, F10).
5. Confirm Render's health check path is `/healthz` and the service stays up across one
   manual redeploy (ephemeral FS sanity — nothing may depend on local disk, F8).
6. **No watchdog/backup timers to install** — instead verify the free-instance mechanics:
   UptimeRobot (Phase 7) pings every 10 min, and confirm Neon's backup retention for pg_dump
   replacement in the Neon dashboard (§10).

### Phase 3 — frontend on Vercel (~20 min)
1. Import repo → root **`frontend/`** → framework Vite → Node 24 → build `npm run build` →
   output `dist`.
2. Set `VITE_API_BASE` (§6) → deploy.

### Phase 4 — CI/CD wiring (~20 min)
1. Connect the repo to Render's GitHub integration (P0-9) → push to `main` → confirm the
   auto-deploy runs end-to-end (build → migrate → serve).
2. GitHub branch protection: require `CI / backend` + `CI / frontend` green before merge.
3. Confirm a no-op push produces a **zero-downtime** redeploy (Render keeps the old instance
   until the new one is healthy).

### Phase 5 — email + CORS cutover (~30 min)
1. Create the **Resend** account (free, no card), add the sending domain, verify DNS
   (SPF/DKIM), grab the API key → `RESEND_API_KEY` + `EMAIL_FROM` in Render env (§6).
2. Wire the Resend HTTP transport into `app/shared/mail.py` (env-gated: `RESEND_API_KEY` set →
   API path, else `SMTP_*` → smtplib) and send a **test mail** through the app's test-send
   flow — port 443, works on Render Free by construction. Note: the `smtp_settings` "test
   connection" button is SMTP-only and **cannot work on Render Free** (ports blocked) — it
   stays for self-hosted moves; the API path needs its own test affordance (small Phase 5
   code item).
3. Backend: narrow `ALLOWED_ORIGINS`/`ALLOWED_HOSTS` to the real hosts, update
   `FRONTEND_BASE_URL`/`INTERNAL_BASE_URL` → redeploy.
4. Frontend: `VITE_API_BASE=https://api.<Render-IP>.nip.io` → redeploy.
5. Browser network tab: no CORS errors, SSE status flips to **live**, cross-tab badge updates.

### Phase 6 — production smoke (§9 checklist)
Full E2E against the public URL with a real account.

### Phase 7 — hardening & handover
1. Uptime monitor (UptimeRobot/BetterStack free) → `/healthz` every 10 min + alert email.
2. Turn on Vercel + GitHub deploy logs as the log trail; optional Sentry (backend + frontend).
3. Runbook (§10): rollback, secret rotation, Neon restore, Resend test send, sleep/cold-start
   behavior (pinger status).
4. Remove bootstrap secrets, confirm `DEBUG=false`, `RATE_LIMIT_ENABLED=true`.

---

## 8. CI/CD

| Stage | Tool | Gate |
|---|---|---|
| Push / PR | GitHub Actions `ci.yml` (exists, green) | ruff · pytest cov ≥90 · `alembic check` · tsc · oxlint · build · `npm test` |
| Merge to `main` | Render GitHub integration (or `deploy.yml` → `render deploy`, P0-9) | container CMD runs `alembic upgrade head` first — a failed migration fails the deploy, the previous instance keeps serving |
| Merge to `main` | Vercel auto-deploy (frontend) | static build; `VITE_API_BASE` baked at build time |
| Branch protection | GitHub settings | require `CI / backend` + `CI / frontend` green before merge |

Deploy = git push. Rollback = re-run the workflow against the previous commit (or `git revert` +
push — §10). Migrations must stay **backward-compatible** (expand → migrate → contract) so a
rollback never meets a schema it cannot run against.

---

## 9. Production verification checklist (Phase 6)

- [ ] `/healthz` → 200; login with the bootstrapped admin
- [ ] Create client → `CLT-2026-0001` (fresh Neon numbering, no residue)
- [ ] Quotation create → issue → **PDF download renders** (Chromium fits in 512 MB, D1 canary)
- [ ] Two browser tabs: action in tab A updates tab B (**SSE live**, F1)
- [ ] Idle 30 min → UptimeRobot kept it awake (no sleep); if it did sleep, first request wakes in ~1 min
- [ ] Media upload (Neon Object Storage, D5) → thumbnail renders → signed URL works **after a redeploy**
- [ ] Password-reset mail sends via the **Resend HTTP API** (port 443) and the link opens the SPA
- [ ] Wrong password 10× → throttled (F6, proves P0-4 IP plumbing); audit shows real IPs
- [ ] Viewer role sees no delete buttons; API answers 403 (RBAC intact in prod)
- [ ] `ENV=production` guard: boot with a localhost origin → refuses (F4 sanity)
- [ ] Zero console errors on login/dashboard/register pages

---

## 10. Rollback & recovery

| Failure | Recovery | RTO |
|---|---|---|
| Bad backend deploy | Render dashboard → previous **deploy** (one click), or `git revert` + push; container CMD migrations are expand-only | minutes |
| Bad frontend deploy | Vercel → previous deployment (one click) | minutes |
| Bad migration | Revert the migration commit, redeploy (expand-contract keeps old code valid); Neon restore for data | <1 h |
| Data loss / corruption | Neon restore to a **new branch**, point a maintenance deploy at it, diff back | hours |
| Lost secrets | Rotate `JWT_SECRET` (logs everyone out) + Neon Object Storage keys + `RESEND_API_KEY` | minutes |
| Render service deleted / region outage | Recreate the Web Service from the repo (all state lives in Neon + Object Storage + git); update the nip.io hostname if the IP changed (§9 runbook) | hours |
| Render files (logs, build cache) | Render holds logs in the dashboard; Neon + Object Storage hold everything that matters — the instance is disposable by design | — |

**Backups.** Primary path = Neon's restore-to-a-new-branch flow (rows above); **confirm the
free tier's backup retention in the Neon dashboard at Phase 2** — if it's thinner than the old
14-day `pg_dump`, keep `deploy/backup.timer` as the scheduled dump (it runs wherever systemd
does — i.e. only on a self-hosted box, §13). A second offsite copy (Object Storage) is §13.

---

## 11. Cost estimate (USD/month, launch scale)

| Service | Plan | Cost |
|---|---|---|
| Render web service (backend) | **Free** (0.1 CPU / 512 MB, Singapore) | **$0** |
| Neon Postgres | Free (autosuspend) → Launch when real data arrives | $0 → $19 |
| Vercel SPA | Hobby (owner: revisit Pro/CF-Pages before commercial go-live) | $0 |
| Neon Object Storage (D5, same Neon project) | bundled with the free plan | $0 |
| UptimeRobot pinger (keeps the instance awake) | free tier | $0 |
| Email (Resend HTTP API — Phase 5) | free tier: 3,000/mo, 100/day | $0 |
| Domain (real, at commercial go-live — deferred, $0 at launch per D7) | yearly | ~$1–15 |
| **Total** | | **≈ $1/mo** (domain only) · paid escape hatches: Render compute $7–25, Vercel Pro $20, Neon Launch $19 |

---

## 12. Risks & mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| Render **spins the instance down** after 15 min idle (~1 min cold start) | med | **UptimeRobot pings `/healthz` every 10 min** (Phase 7) → never idles in practice; SSE clients auto-reconnect (F1); accept a one-time ~1 min wake if the pinger stops |
| Render free **750 instance hours/month** exhausted → service suspends until next reset | low | pinger hours are counted, but spun-down hours are free; monitor the dashboard's included-usage page; $7/mo compute removes the cap |
| Render free **5 GB bandwidth / 500 build-mins per month** exceeded → builds disabled or service suspended for the month (no card on file = auto-suspend, not overage) | low–med | API + SPA traffic is KB-scale per page; watch the billing dashboard; overage is $0.15/GB — add a card only if real users appear |
| **Chromium PDF OOMs in 512 MB** (F2, the tightest constraint) | med | Phase 2 step 3 proves a real PDF render *before* launch; fallback = $25/mo compute (1 CPU/2 GB) or a background-render queue (§13) |
| Render service deleted / region outage | low | recreate the Web Service from the repo — all state lives in Neon + Object Storage + git (§10) |
| SSE buffered/dropped by Render's proxy | low (D4-A chosen) | direct browser→API stream; reconnect+backoff already built; verified live in Phase 6 |
| Neon autosuspend cold start | low | app queries keep it warm; sub-second wake |
| Login throttling collapses to one bucket behind Render's proxy | med | **P0-4** before enabling `TRUST_PROXY_HEADERS` |
| Half-finished WIP deployed | med | **P0-1**: deploy only CI-green `main`; branch protection |
| First admin impossible (F13) | certain w/o P0-5 | bootstrap env vars, removed after first login |
| Vercel Hobby license vs commercial use | accepted (owner) | revisit at commercial go-live (D3) |
| Migrations fail on Neon (SSL/URL form) | low | Phase 1 step 3 proves it *before* any deploy depends on it |
| Two containers → split event bus + rate buckets (F6/F7) | later | Redis (D6) is the listed trigger to revisit |
| **Render blocks outbound 25/465/587 — SMTP impossible** | certain | **Phase 5 = Resend HTTP API on port 443** (§4-D1, §6) — no SMTP dependency anywhere in the launch path |

---

## 13. Later (explicitly out of scope for launch)

1. Redis/Upstash: cross-instance SSE fanout + shared rate buckets (D6).
2. Sentry (or equivalent) for backend + frontend error tracking.
3. Neon preview branches per PR; Vercel preview deployments per PR (already one click).
4. `smtp_settings` UI + notification emails once the in-flight WIP (P0-1) lands — the UI keeps
   working; delivery on Render goes through the Resend transport (§4-D1).
5. CDN in front of Object Storage, image thumbnails, backup-restore drills (quarterly).
6. Second backup target: Object Storage copy of the nightly `pg_dump` (the `deploy/backup.sh`
   script runs on any box with Docker — or as a Render Cron Job, $0.00016/min while active).
7. Paid-tier decision record: exact triggers for Render paid compute ($7 sleep-free / $25 2 GB),
   Vercel Pro, Neon Launch.

---

## 14. Decisions & remaining open questions

| # | Decision | Status |
|---|---|---|
| D1 | Backend = **Render Free web service** (0.1 CPU / 512 MB, Singapore, self-managed-free, $0) | ✅ owner, **26 Dec 2026 — supersedes the Oracle VM** (15 Dec): OCI signup requires a credit card the owner doesn't have; Render Free re-verified on Render's docs/pricing (§4-D1). Trade-offs accepted: 15-min sleep (pinger), 512 MB (PDF gate in Phase 2) |
| D2 | DB = **Neon** (Singapore, direct) | ✅ owner |
| D3 | Frontend = **Vercel Hobby** | ✅ owner — revisit at commercial go-live |
| D4 | SPA→API = **direct `VITE_API_BASE`** | ✅ engineering |
| D5 | Media = **Neon Object Storage** (was Cloudflare R2) | ✅ owner, 17 Dec 2026 — superseded by the `neon init --services postgres,object-storage` prompt (§4-D5); same `STORAGE_*` contract, R2 stays a valid fallback |
| D6 | Redis | ⏸ not at launch |
| D7 | Launch hostnames: `<project>.vercel.app` + `api.<Render-IP>.nip.io` — owner owns no domain, free only | ✅ owner, 16 Dec 2026 — real domain deferred to commercial go-live (§4-D7); VM-IP wording updated for Render 26 Dec 2026 |
| D8 | Email transport: **Resend HTTP API** (free 3,000/mo, no card) — SMTP is impossible on Render Free | ✅ owner, 26 Dec 2026 — SMTP path + `smtp_settings` kept for a future self-hosted move (§4-D1) |
| — | Timeline for the in-flight WIP (P0-1): ship in this launch, or deploy from today's green state and land it next? | ✅ ship in this launch — landed as `74914c5` (115 files, all gates green), 16 Dec 2026 |
