# PLAN — Production Deployment (Neon · Vercel · Oracle Always Free VM)

Status: **DIRECTION APPROVED — 15 Dec 2026. D1 backend = Oracle Cloud Always Free VM (owner pick,
supersedes Render after the free-tier comparison in §4-D1) · D2 = Neon · D3 = Vercel Hobby for now ·
D5 media = Neon Object Storage (supersedes R2, §4-D5). Phase 0 COMPLETE — P0-1…P0-9 all landed
(6299828, 74914c5, 7d3daa9, plus the media-tracking and jinja2 repo fixes), CI green end-to-end;
D7 resolved to free hostnames (§4-D7, owner 16 Dec 2026). Phase 1 COMPLETE — Neon project linked
(`neon init`/`neon deploy`, branch `production`, bucket `uploads`), migrations at head
`55fd0f0a5993`, first admin bootstrapped, Postgres + Object Storage wired into the code and
E2E-proven against live Neon (login → upload → signed serve, sha256 round-trip). Next: Phase 2
(Oracle VM).**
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
| F1 | SSE at `GET /api/v1/events/stream` read via `fetch` streaming with Bearer token + auto-reconnect/backoff | `frontend/src/shared/lib/realtime.tsx` | Backend must be an **always-on process** — no serverless functions, no request timeouts under ~the stream lifetime, no sleep (the chosen host never sleeps, §4-D1) |
| F2 | PDFs render through **Playwright Chromium** (pooled driver) | `backend/app/shared/pdf.py`, `pyproject.toml [pdf]` | Container needs Chromium + system libs and RAM headroom — the VM ships 12 GB, comfortable; **verify arm64 Chromium in Phase 2 step 4** |
| F3 | **All SPA calls are relative** (`/api/v1/...`, `/media/...`); dev relies on the vite proxy | `api.ts`, `mutator.ts`, `realtime.tsx`, `vite.config.ts` | Production needs an API base URL (D4-A) |
| F4 | Production guard refuses dev defaults: placeholder `JWT_SECRET`, localhost `ALLOWED_ORIGINS`, wildcard `ALLOWED_HOSTS` | `config.py::_guard_production` | `ENV=production` demands real secrets/hosts — deploy env must be complete or the app won't boot |
| F5 | Client IP (audit + login throttling) read only from `cf-connecting-ip` / `x-real-ip`, and only when `TRUST_PROXY_HEADERS=true` | `core/deps.py::get_client_ip` | Caddy sets `X-Forwarded-For` → extend the helper (P0-4) |
| F6 | Rate-limit buckets are **per-process memory** | `config.py` | Fine for a single container; wrong the day we run 2 replicas (→ Redis, D6) |
| F7 | Event bus is in-process unless `REDIS_URL` is set | `shared/events.py` | Same as F6 — single instance needs no Redis |
| F8 | Object storage: S3-compatible server-side SigV4 flow **or** local-disk mode (`storage/` dir) | `shared/storage.py`, `.env.example` | The VM's disk survives redeploys, but bucket mode (D5, Neon Object Storage) stays the choice — portable + backed up |
| F9 | `/healthz` endpoint, no auth | `app/main.py:105` | Caddy routes it; uptime monitor target |
| F10 | Migrations: Alembic, CI runs `alembic check` (models ≡ migrations) | `.github/workflows/ci.yml` | Run `alembic upgrade head` as the container CMD before uvicorn |
| F11 | CI already green on **ubuntu-latest**: ruff · pytest cov ≥90 · `alembic check` · tsc · oxlint · build · `npm test` | `ci.yml` | Linux prod is proven compatible; CI is the deploy gate |
| F12 | SMTP: env-driven (`SMTP_*`) + `smtp_settings` table (in flight) | `.env.example`, `app/shared/mail.py` | Needs a real SMTP provider; OCI blocks outbound **port 25 only** — port 587 STARTTLS works (§4-D1) |
| F13 | **No admin bootstrap path** — `POST /users` is admin-only (`require("*")`) | `users/router.py:242` | A fresh prod DB cannot get its first admin via the API → P0 item |
| F14 | JWT access 15 min + refresh 30 d, tokens in `localStorage` | `.env.example`, `api.ts` | HTTPS-only (Caddy terminates TLS); CORS must allow the Authorization header (preflights) |

Dev loop today: Windows · local Postgres 16 · uvicorn (no `--reload`) · vite proxy · local storage.

---

## 3. Target architecture

```
                    ┌──────────────────────────  HTTPS  ──────────────────────────┐
 Browser ──────────►│  VERCEL  (static SPA: Vite build, edge CDN)  [Hobby]       │
   │                │  https://app.metalpro.ph                                   │
   │                └─────────────────────────────────────────────────────────────┘
   │
   │  fetch + SSE (Authorization: Bearer), CORS preflight
   ▼
 ┌───────────────────────────────────────────────────────────┐       ┌──────────────────┐
 │  ORACLE CLOUD ALWAYS FREE VM  (Ubuntu 24.04, ARM 2/12)   │──────►│  NEON (Postgres) │
 │  https://api.metalpro.ph                                  │  SQL  │  ap-southeast-1  │
 │   ├─ Caddy (auto Let's Encrypt TLS, reverse proxy)        │       │  Singapore       │
 │   │    └─ /api/v1, /media, /healthz → app container       │       └──────────────────┘
 │   ├─ docker compose:  app (FastAPI + uvicorn + Chromium)  │
 │   │    └─ CMD: alembic upgrade head && uvicorn …          │
 │   └─ watchdog cron (idle-reclamation guard, §12)          │       ┌──────────────────┐
 └───────────────────────────────────────────────────────────┘       │  CLOUDFLARE R2   │
   │                                                                 │  (media, D5)     │
   │  SMTP 587 (reset links, notifications)              ▲ presigned PUT / CDN GET
   ▼                                                     │
 ┌───────────────────────┐   ┌───────────────────────────────┐
 │  Resend/Brevo/SendGrid│   │  GITHUB ACTIONS (ci.yml +     │
 └───────────────────────┘   │  deploy.yml → SSH deploy)     │
                             └───────────────────────────────┘
   ▲
   └── UptimeRobot (free) pings /healthz every 10 min → alert email
```

Region rule of thumb: users are in the Philippines → **Neon in Singapore**; Oracle instance in
**ap-singapore-1 (Singapore)** if Always Free capacity is available there, else the nearest
Always Free region (OCI sometimes reports "out of host capacity" — retry another AD, §12).

---

## 4. Platform decisions

### D1 — Backend host: **Oracle Cloud Always Free VM** (owner decision) ✅

Verified against Oracle's Always Free documentation (15 Dec 2026): every OCI account gets, for the
life of the account, in the home region:

| Always Free resource | What we take |
|---|---|
| **A1 Flex ARM VM: 2 OCPU + 12 GB RAM total** (1,500 OCPU-h + 9,000 GB-h per month) | **one VM, 2 OCPU / 12 GB** — always on, no sleep, no cold starts |
| 200 GB block storage (boot volume included) | ~50 GB boot + headroom |
| 10 TB/month outbound data transfer | far above API + SPA traffic |
| Load balancer, object storage (20 GB), backups ×5 | future use |

Why this beats every managed free tier **for this app** (each cell verified on the vendor's own
pricing/docs page, 15 Dec 2026):

| Host | Sleeps idle? | CPU / RAM | Custom domain | Outbound SMTP | Monthly |
|---|---|---|---|---|---|
| **Oracle Always Free** ✅ | **never** | 2 OCPU / 12 GB | ✅ | ✅ (25 blocked, **587 fine**) | **$0** |
| Render Free | ⚠️ after 15 min (pinger mitigates) | **0.1** CPU / 512 MB | ✅ 2 | ❌ 465/587 blocked → no reset mails | $0 |
| Railway Free | ⚠️ after 5–10 min | 1 vCPU / 0.5 GB | ❌ **0 domains on Free** | ✅ | $0 ($5 credit) |
| Fly.io Free | n/a | $5 credit ≈ 256 MB only | ✅ | ✅ | $0 |
| Koyeb | — | no free tier (Pro $29) | — | — | — |
| Railway Hobby / Render Standard / VPS | never | good | ✅ | ✅ | $5–25 |

Rejected (kept as paid escape hatches): Railway Hobby $5/mo (same Dockerfile, zero ops), Render
Standard, Hetzner/DO VPS + Docker Compose (this plan *is* the VPS path — just at $0).

**The trade-off the owner accepted:** the VM is self-managed. Concretely:

1. One-time provisioning: account (needs a card for identity verification — no charge for Always
   Free), Ubuntu 24.04 ARM instance, SSH key, firewall (only 80/443/22 from admin IP), Docker +
   Caddy.
2. `docker compose up` runs app + Caddy; **Caddy auto-provisions/renews Let's Encrypt certs** —
   no cert ops.
3. Deploys are git-driven (§8): GitHub Actions SSHes in and runs `docker compose build && up -d`.
4. **Idle reclamation guard:** OCI may reclaim an Always Free instance whose CPU *and* network
   *and* memory stay under 20% for 7 days → a nightly watchdog cron (P0-8) does real work
   (health checks, log rotation, a light build/test job) and a resident buffer keeps memory above
   the line. Listed as a risk in §12, not an unknown.
5. **ARM (aarch64) caveat:** `python:3.12-slim` and Playwright both publish arm64 builds, but
   Phase 2 step 4 *proves* `playwright install chromium` + one PDF render on the actual VM before
   anything depends on it. Fallback if the bundled Chromium arm64 build misbehaves: point
   `pdf.py` at distro Chromium (`executable_path`) — a ~3-line change, already noted in P0-2.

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
| **A. Direct cross-origin (chosen)** | Add `VITE_API_BASE` (e.g. `https://api.metalpro.ph`); ~6 fetch sites prefix it; dev keeps `''` → vite proxy unchanged | SSE goes browser→VM directly (no intermediary buffering); CORS is already a first-class config (`ALLOWED_ORIGINS`) | Small code change (P0-3) |
| B. Same-origin via Vercel rewrites | `vercel.json` rewrites `/api/*` → backend | Zero code change | SSE hops through Vercel's proxy — buffering/timeout risk on F1 |
| C. Everything behind one proxy | Serve `dist/` from Caddy on the VM | One origin, one cert | Abandons the Vercel choice |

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
| `api.<VM-IP>.nip.io` | A record → Oracle VM IP (automatic) | API (`ALLOWED_HOSTS`, `INTERNAL_BASE_URL`, CORS) — Caddy provisions the LE cert |

Verified 16 Dec 2026: nip.io/sslip.io have run 10+ years, their site documents HTTP-01 with
Caddy, and Let's Encrypt raised their rate limit to 250k certs/week (no wildcard support — the
per-hostname cert is exactly what Caddy requests). Oracle docs: an ephemeral public IP **survives
stop/start** and only dies on instance termination, so the embedded-IP hostname is stable in normal
ops; if the VM is ever recreated, update `API_DOMAIN` + `VITE_API_BASE` + `ALLOWED_*` (§9 runbook).

Every `metalpro.ph` hostname elsewhere in this document reads as the free equivalent until a real
domain is registered — recommended at commercial go-live; the swap is five values (`API_DOMAIN`,
`VITE_API_BASE`, `ALLOWED_ORIGINS`, `ALLOWED_HOSTS`, `INTERNAL_BASE_URL`/`FRONTEND_BASE_URL`) and
Caddy re-issues its cert automatically. **Email caveat:** with no domain of its own, SPF/DKIM can't
be aligned to app-generated mail — configure SMTP so the From address belongs to the SMTP provider
(e.g. a Gmail relay) until a domain exists; `SMTP_FROM_EMAIL` in `.env.example` is a placeholder.

---

## 5. Pre-launch code work (Phase 0 — all local + CI, nothing public yet)

| # | Item | Files | Notes |
|---|------|-------|-------|
| P0-1 | **Land or park the in-flight WIP** (notifications, mail, dashboard comparison, role rename — 93 files) | working tree | Deploy only from a `main` that is CI-green; do not ship a half-finished tree — ✅ **landed** as `74914c5` (115 files) after full gates, 16 Dec 2026 |
| P0-2 | **Dockerfile + .dockerignore** for the backend | `backend/Dockerfile` (new) | `python:3.12-slim` (multi-arch: runs on the ARM VM) → `pip install ".[pdf]"` → `playwright install --with-deps chromium` → non-root user → `EXPOSE 8000` → `CMD sh -c "alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"`. Note in a comment: fallback to distro Chromium via `executable_path` if the arm64 bundle fails (D1 caveat) |
| P0-3 | **`VITE_API_BASE` support** (D4-A) | `shared/lib/api.ts` (refresh/request/download), `shared/lib/mutator.ts` (`buildUrl`), `shared/lib/realtime.tsx` (2 SSE fetches) | One helper `apiUrl(p) = import.meta.env.VITE_API_BASE + p`; unset → `''` → dev/proxy behavior byte-identical |
| P0-4 | **Proxy-aware client IP** (F5) | `core/deps.py::get_client_ip` | When `TRUST_PROXY_HEADERS`, also honour `x-forwarded-for` (first hop) — Caddy sets that; keeps login throttling + audit IPs honest |
| P0-5 | **Admin bootstrap** (F13) | new `app/cli.py` (or env-driven first-run in `create_app`) | Recommended: if `BOOTSTRAP_ADMIN_EMAIL`/`BOOTSTRAP_ADMIN_PASSWORD` are set **and** `users` is empty, create the admin on startup (idempotent, never overwrites) |
| P0-6 | **Gates green** | – | `ruff` · `pytest` (≥272, cov ≥90) · `alembic check` · `tsc -b` · `oxlint` · `npm run build` · `npm test` |
| P0-7 | **Chromium container flags** | `backend/app/shared/pdf.py` | Launch args: `--disable-dev-shm-usage --no-sandbox --disable-gpu` (small `/dev/shm` + non-root container) |
| P0-8 | **Compose stack + Caddyfile + watchdog** (new) | `deploy/docker-compose.yml`, `deploy/Caddyfile`, `deploy/watchdog.sh` (new dir) | compose: `app` (build `backend/`, `env_file`, healthcheck `/healthz`) + `caddy` (ports 80/443, `api.metalpro.ph` → `app:8000`, auto-HTTPS). watchdog: nightly systemd timer — light CPU+network work + memory floor so OCI's 7-day idle test never trips (D1.4) |
| P0-9 | **Deploy workflow** (new) | `.github/workflows/deploy.yml` | On push to `main` (after CI green): SSH to the VM, `git pull`, `docker compose build && up -d`. Secrets: `VM_HOST`, `VM_SSH_KEY`, `VM_USER`. Migrations run inside the container CMD → a failed migration fails the deploy |

---

## 6. Environment & secrets matrix

Backend container env (docker-compose `env_file`). `ENV=production` turns F4's guard on — every
row marked required must be present or the app refuses to boot.

| Variable | Example / source | Required | Notes |
|---|---|---|---|
| `ENV` | `production` | ✅ | enables the startup guard |
| `DATABASE_URL` | Neon direct URL + `?sslmode=require` | ✅ | D2; never the pooler for Alembic |
| `JWT_SECRET` | `openssl rand -hex 32` | ✅ | rotate = all sessions logged out |
| `ALLOWED_ORIGINS` | `["https://app.metalpro.ph"]` (+ `*.vercel.app` / VM hostname during bring-up) | ✅ | JSON list |
| `ALLOWED_HOSTS` | `["api.metalpro.ph"]` (+ the VM hostname during bring-up) | ✅ | no `*` allowed in production (F4) |
| `TRUST_PROXY_HEADERS` | `true` | ✅ | only after P0-4 lands (Caddy sets XFF, F5) |
| `INTERNAL_BASE_URL` | `https://api.metalpro.ph` | ✅ | absolutizes `/media/…` for PDF renders (storage.py:150) |
| `FRONTEND_BASE_URL` | `https://app.metalpro.ph` | ✅ | reset links, mail deep-links |
| `PORT` | `8000` (compose default) | auto | Caddy proxies to it |
| `REDIS_URL` | *(empty)* | | D6 — add with Upstash later |
| `STORAGE_ENDPOINT/BUCKET/ACCESS_KEY/SECRET_KEY/REGION/PUBLIC_BASE_URL` | Neon Object Storage (`neon init` values: `AWS_ENDPOINT_URL_S3`, bucket `uploads`, `AWS_REGION`=`ap-southeast-1`) | ✅ (D5) | media never depends on the VM disk; `PUBLIC_BASE_URL` stays empty (signed `/media/…` route) |
| `SMTP_ENABLED/…` | Resend/Brevo SMTP, **port 587 STARTTLS** | Phase 5 | OCI blocks 25 only; `smtp_settings` table can override once its UI lands |
| `BOOTSTRAP_ADMIN_EMAIL/PASSWORD` | first admin (P0-5) | first boot only | delete after the user exists |
| `RATE_LIMIT_ENABLED` + tunables | defaults from `.env.example` | | per-IP buckets behind Caddy (P0-4) |

Frontend build env (Vercel):

| Variable | Value | Notes |
|---|---|---|
| `VITE_API_BASE` | `https://api.metalpro.ph` | build-time (P0-3); leave empty in preview until API exists |
| `NODE_VERSION` | `24` | matches CI |

GitHub Actions secrets (deploy only): `VM_HOST` (Oracle public IP), `VM_USER` (`ubuntu`),
`VM_SSH_KEY` (ed25519 private key, comment-only access). CI itself needs no deploy secrets.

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

### Phase 2 — Oracle account + VM (~60 min)
1. Register OCI account (card required for **verification only**; Always Free never bills).
   Choose **Singapore** as home region if available — otherwise nearest region with A1 capacity.
2. Create an **A1 Flex VM**: Ubuntu 24.04 (or 22.04) arm64, **2 OCPU / 12 GB**, 50 GB boot
   volume, always-free-eligible shape. If "out of host capacity": retry another AD/time (§12).
3. Hardening: SSH key only (disable password auth), security list = 22 (admin IP), 80, 443;
   `ufw` on; automatic security updates.
4. **ARM proof (D1 caveat, gate for everything after):** on the VM run
   `docker build backend/` → container boots → `alembic upgrade head` against Neon →
   **render one quotation PDF** → confirms Chromium works on arm64. Stop here if it fails
   (fallback: distro Chromium, P0-2).
5. Install Docker Engine + compose plugin; clone the repo to `/opt/metalpro`.
6. `docker compose up -d` with the §6 env (bring-up values) → `https://<vm-host>/healthz` 200.
7. Install the watchdog timer (P0-8) **and the backup timer**
   (`deploy/backup.timer` → nightly `pg_dump`, §10) and verify both fire.

### Phase 3 — frontend on Vercel (~20 min)
1. Import repo → root **`frontend/`** → framework Vite → Node 24 → build `npm run build` →
   output `dist`.
2. Set `VITE_API_BASE` (§6) → deploy.

### Phase 4 — CI/CD wiring (~20 min)
1. Add `deploy.yml` secrets (P0-9) → push to `main` → confirm the SSH deploy runs end-to-end.
2. GitHub branch protection: require `CI / backend` + `CI / frontend` green before merge.
3. Confirm a no-op push produces a **zero-downtime** container recreate (Caddy keeps serving).

### Phase 5 — domain + CORS cutover (~30 min + DNS TTL)
1. Add `app.` / `api.` DNS records (D7); Caddy provisions the `api` cert on first request.
2. Backend: narrow `ALLOWED_ORIGINS`/`ALLOWED_HOSTS` to the real hosts, update
   `FRONTEND_BASE_URL`/`INTERNAL_BASE_URL` → redeploy.
3. Frontend: `VITE_API_BASE=https://api.metalpro.ph` → redeploy.
4. Browser network tab: no CORS errors, SSE status flips to **live**, cross-tab badge updates.

### Phase 6 — production smoke (§9 checklist)
Full E2E against the public URL with a real account.

### Phase 7 — hardening & handover
1. Uptime monitor (UptimeRobot/BetterStack free) → `/healthz` every 10 min + alert email.
2. Turn on Vercel + GitHub deploy logs as the log trail; optional Sentry (backend + frontend).
3. Runbook (§10): rollback, secret rotation, Neon restore, SMTP test send, watchdog status.
4. Remove bootstrap secrets, confirm `DEBUG=false`, `RATE_LIMIT_ENABLED=true`.

---

## 8. CI/CD

| Stage | Tool | Gate |
|---|---|---|
| Push / PR | GitHub Actions `ci.yml` (exists, green) | ruff · pytest cov ≥90 · `alembic check` · tsc · oxlint · build · `npm test` |
| Merge to `main` | `deploy.yml` (new) → SSH → `docker compose build && up -d` | container CMD runs `alembic upgrade head` first — a failed migration fails the deploy, the previous container keeps serving |
| Merge to `main` | Vercel auto-deploy (frontend) | static build; `VITE_API_BASE` baked at build time |
| Branch protection | GitHub settings | require `CI / backend` + `CI / frontend` green before merge |

Deploy = git push. Rollback = re-run the workflow against the previous commit (or `git revert` +
push — §10). Migrations must stay **backward-compatible** (expand → migrate → contract) so a
rollback never meets a schema it cannot run against.

---

## 9. Production verification checklist (Phase 6)

- [ ] `/healthz` → 200; login with the bootstrapped admin
- [ ] Create client → `CLT-2026-0001` (fresh Neon numbering, no residue)
- [ ] Quotation create → issue → **PDF download renders** (Chromium alive on arm64, D1 canary)
- [ ] Two browser tabs: action in tab A updates tab B (**SSE live**, F1)
- [ ] Leave idle 2 h → no sleep (VM never sleeps; watchdog running — `systemctl list-timers`)
- [ ] Media upload (Neon Object Storage, D5) → thumbnail renders → signed URL works **after a redeploy**
- [ ] Password-reset mail sends on **port 587** and the link opens `app.metalpro.ph`
- [ ] Wrong password 10× → throttled (F6, proves P0-4 IP plumbing); audit shows real IPs
- [ ] Viewer role sees no delete buttons; API answers 403 (RBAC intact in prod)
- [ ] `ENV=production` guard: boot with a localhost origin → refuses (F4 sanity)
- [ ] Zero console errors on login/dashboard/register pages

---

## 10. Rollback & recovery

| Failure | Recovery | RTO |
|---|---|---|
| Bad backend deploy | `deploy.yml` against the previous green commit (or `git revert` + push); container CMD migrations are expand-only | minutes |
| Bad frontend deploy | Vercel → previous deployment (one click) | minutes |
| Bad migration | Revert the migration commit, redeploy (expand-contract keeps old code valid); Neon restore for data | <1 h |
| Data loss / corruption | Neon restore to a **new branch**, point a maintenance deploy at it, diff back | hours |
| Lost secrets | Rotate `JWT_SECRET` (logs everyone out) + R2 keys + SMTP password | minutes |
| VM lost / reclaimed / region outage | Recreate from `deploy/` + `backend/Dockerfile` (all state lives in Neon + R2 + git); DNS still points at the IP or is re-pointed | hours |
| Local VM files (logs, old images) | `docker compose` + Neon/R2 hold everything that matters — the VM is disposable by design | — |

**Backups (nightly pg_dump).** `deploy/backup.timer` runs `deploy/backup.sh` at
01:00 (before the 02:00 watchdog window): `pg_dump --format=custom` inside the
pinned `postgres:17-alpine` container (no host client package; **bump
`BACKUP_PG_IMAGE` when Neon upgrades** — pg_dump can never dump a newer server,
and a version mismatch fails the run, which systemd alerts on) →
`/var/backups/metalpro/`, **14-day retention** (`BACKUP_KEEP_DAYS`), empty or
failed dumps exit non-zero → systemd mail. Install alongside the watchdog timer
(Phase 2 step 7): `systemctl enable --now backup.timer`. Restore = `pg_restore
--clean --if-exists` into a **new Neon branch**, then diff back (same flow as
the data-loss row above). An offsite second copy (OCI Object Storage) is §13.

---

## 11. Cost estimate (USD/month, launch scale)

| Service | Plan | Cost |
|---|---|---|
| Oracle Cloud VM (backend) | **Always Free** (2 OCPU / 12 GB) | **$0** |
| Neon Postgres | Free (autosuspend) → Launch when real data arrives | $0 → $19 |
| Vercel SPA | Hobby (owner: revisit Pro/CF-Pages before commercial go-live) | $0 |
| Neon Object Storage (D5, same Neon project) | bundled with the free plan | $0 |
| UptimeRobot pinger | free tier | $0 |
| SMTP (Resend/Brevo) | free tier | $0 |
| Domain (real, at commercial go-live — deferred, $0 at launch per D7) | yearly | ~$1–15 |
| **Total** | | **≈ $1/mo** (domain only) · paid escape hatches: Railway $5–8 or Render Standard $25, Vercel Pro $20, Neon Launch $19 |

---

## 12. Risks & mitigations

| Risk | Likelihood | Mitigation |
|---|---|---|
| OCI **reclaims an idle instance** (CPU+net+mem all <20% for 7 days) | low–med | **P0-8 watchdog** nightly (real CPU+network work + memory floor) + uptime pinger traffic; if it ever happens, §10 "VM lost" rebuild path |
| OCI **"out of host capacity"** for A1 in Singapore | med at signup | retry another AD/time; fall back to another Always Free region (Neon stays in Singapore — only the API hop moves) |
| **ARM + Chromium** incompatibility | low | Phase 2 step 4 proves a real PDF render on the VM *before* launch; fallback = distro Chromium via `executable_path` (P0-2) |
| Self-managed box: patches, TLS, uptime are ours | med | unattended-upgrades + Caddy auto-renew + watchdog + uptime pinger; everything else is disposable (§10) |
| SSH key / account compromise | low | key-only SSH, admin-IP firewall, no public Postgres (Neon), R2 scoped keys, secrets in compose `env_file` (chmod 600, never committed) |
| SSE buffered/dropped by a proxy | low (D4-A chosen) | direct browser→VM stream; reconnect+backoff already built |
| Neon autosuspend cold start | low | app queries keep it warm; sub-second wake |
| Login throttling collapses to one bucket behind Caddy | med | **P0-4** before enabling `TRUST_PROXY_HEADERS` |
| Half-finished WIP deployed | med | **P0-1**: deploy only CI-green `main`; branch protection |
| First admin impossible (F13) | certain w/o P0-5 | bootstrap env vars, removed after first login |
| Vercel Hobby license vs commercial use | accepted (owner) | revisit at commercial go-live (D3) |
| Migrations fail on Neon (SSL/URL form) | low | Phase 1 step 3 proves it *before* any deploy depends on it |
| Two containers → split event bus + rate buckets (F6/F7) | later | Redis (D6) is the listed trigger to revisit |
| OCI outbound port 25 blocked | certain | SMTP on **587** (allowed) — verified plan choice in §6 |

---

## 13. Later (explicitly out of scope for launch)

1. Redis/Upstash: cross-instance SSE fanout + shared rate buckets (D6).
2. Sentry (or equivalent) for backend + frontend error tracking.
3. Neon preview branches per PR; Vercel preview deployments per PR (already one click).
4. `smtp_settings` UI + notification emails once the in-flight WIP (P0-1) lands.
5. CDN in front of R2, image thumbnails, backup-restore drills (quarterly).
6. OCI Object Storage (20 GB free) as a second backup target for pg_dump.
7. Paid-tier decision record: exact triggers for Railway/Render, Vercel Pro, Neon Launch.

---

## 14. Decisions & remaining open questions

| # | Decision | Status |
|---|---|---|
| D1 | Backend = **Oracle Cloud Always Free VM** (2 OCPU/12 GB, self-managed, $0) | ✅ owner, 15 Dec 2026 — supersedes Render after the verified free-tier comparison (§4-D1); trade-off (self-management) accepted |
| D2 | DB = **Neon** (Singapore, direct) | ✅ owner |
| D3 | Frontend = **Vercel Hobby** | ✅ owner — revisit at commercial go-live |
| D4 | SPA→API = **direct `VITE_API_BASE`** | ✅ engineering |
| D5 | Media = **Neon Object Storage** (was Cloudflare R2) | ✅ owner, 17 Dec 2026 — superseded by the `neon init --services postgres,object-storage` prompt (§4-D5); same `STORAGE_*` contract, R2 stays a valid fallback |
| D6 | Redis | ⏸ not at launch |
| D7 | Launch hostnames: `<project>.vercel.app` + `api.<VM-IP>.nip.io` — owner owns no domain, free only | ✅ owner, 16 Dec 2026 — real domain deferred to commercial go-live (§4-D7) |
| — | Timeline for the in-flight WIP (P0-1): ship in this launch, or deploy from today's green state and land it next? | ✅ ship in this launch — landed as `74914c5` (115 files, all gates green), 16 Dec 2026 |
