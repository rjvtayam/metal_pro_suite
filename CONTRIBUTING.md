# Contributing

Two apps, one contract: `backend` (FastAPI + PostgreSQL) and `frontend`
(Vite + React). The OpenAPI schema is the seam — regenerate the client after
any route/schema change.

## The gate (run before every commit)

```powershell
# backend
cd backend
.venv\Scripts\python.exe -m ruff check app tests
.venv\Scripts\python.exe -m pytest -q
# coverage floor, same as CI:
.venv\Scripts\python.exe -m pytest --cov=app --cov-fail-under=90 -q

# frontend
cd ..\frontend
npm test
npx tsc -b
npm run lint
npm run build
```

All must be green. The backend suite needs PostgreSQL reachable — tests that use
the database skip themselves when it is not (and so do the Chromium render
tests). CI runs exactly these commands from
[`.github/workflows/ci.yml`](.github/workflows/ci.yml): a Postgres 16 service,
`alembic upgrade head`, `alembic check`, then the suite with a **90 %** coverage
floor; the frontend job runs `npm ci`, lint, build and tests.

### Optional: pre-commit hooks

```powershell
pip install pre-commit
pre-commit install
```

Hooks cover `ruff --fix`, oxlint, `tsc -b`, and whitespace/merge-conflict
hygiene. `ruff format` is not enforced yet: the repository predates the
formatter, so a repo-wide reformat must land as its own commit first.

## Codegen

The generated client (`frontend/src/shared/api/generated`) is produced by
Orval from the running API:

```powershell
# terminal 1 — API must be up, codegen reads its live schema
cd backend
.venv\Scripts\uvicorn.exe app.main:app --reload

# terminal 2
cd frontend
npm run codegen
```

Never hand-edit `generated/` — it is overwritten. Wrap generated models in
feature-local helpers instead.

CI enforces freshness: the `openapi client drift` job boots the API,
re-runs `npm run codegen`, and fails when the committed output is stale —
after changing any route or schema, regenerate and commit the result.

## Conventions that matter here

- **Money is `Decimal` and `NUMERIC(14,2)`.** No floats in backend code; the
  frontend previews totals with bigint cents (`shared/lib/money.ts`).
- **Issued documents are immutable.** Drafts edit, issued/approved freeze,
  `void` (or the bin, for working documents) is the only exit.
- **Soft delete, never `DELETE`.** Children cascade off the project's stamp so
  restore keeps independently binned rows binned — see
  [`docs/SOFT_DELETE_PLAN.md`](docs/SOFT_DELETE_PLAN.md).
- **Errors use the envelope** `{error:{code,message,details,request_id}}`; raise
  a `DomainError` subclass, never a bare `HTTPException`, in services.
- **Every mutation writes an audit row** with a diff, and queues its SSE event
  for after commit.
- **New settings go in `core/config.py` *and* `.env.example`.** In production,
  placeholder secrets, localhost origins and `ALLOWED_HOSTS=["*"]` refuse to
  boot (see `Settings._guard_production`).
- **Auth routes are throttled** (`core/ratelimit.py`). Do not add password
  verification or token exchange outside the helpers there.
