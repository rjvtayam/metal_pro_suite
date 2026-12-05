# METAL PRO Suite

End-to-end business management suite for **Metal-Pro Industrial Products and
Services** — Calamba, Laguna, Philippines. One workspace covering the full
project lifecycle: clients → projects → quotations → bills of materials →
certificates → warranty acceptance → billing.

## Stack

| Layer     | Technology |
|-----------|------------|
| Backend   | FastAPI · PostgreSQL 18 · SQLAlchemy 2 · Alembic · Pydantic (`extra="forbid"`) |
| Auth      | JWT (HS256, 15-min access) · argon2id · role-based permissions (admin, sales_estimator, engineer, project_manager, finance, viewer) |
| PDFs      | Playwright Chromium + Jinja2 templates (COC, WAC, billing — letterhead, A4) |
| Frontend  | React · TypeScript · Vite · TanStack Query · React Hook Form + Zod · orval (OpenAPI codegen) |
| Tests     | pytest (backend) · tsc / oxlint / vite build (frontend) |

## Repository layout

```
METAL PRO SUITE/
├── backend/               FastAPI application
│   ├── app/
│   │   ├── core/          config, security, database
│   │   ├── shared/        numbering, PDF engine, storage, RBAC
│   │   └── modules/       clients, projects, quotations, bom, coc,
│   │                      warranty_acceptance, billing, users, media
│   ├── alembic/           migrations (PostgreSQL 18)
│   ├── tests/             pytest suite
│   └── .env.example       environment template (copy to .env)
├── frontend/              React SPA
│   ├── src/
│   │   ├── features/      landing, dashboard, auth, clients, projects,
│   │   │                  quotations, project-workspace tabs, certificates, billing
│   │   └── shared/        UI kit, API client (generated), lib helpers
│   └── .env.example       environment template (copy to .env.local)
└── docs/DATA_MODEL.md     authoritative data-model specification
```

## Quick start

### 1. Backend

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip install -e .
copy .env.example .env        # set DATABASE_URL + a real JWT_SECRET
.\.venv\Scripts\alembic upgrade head
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8000
```

### 2. Frontend

```powershell
cd frontend
npm install
npm run dev                   # http://localhost:5173
```

### 3. Verification

```powershell
# backend
.\.venv\Scripts\python -m pytest -q

# frontend
npx tsc -b
npx oxlint
npx vite build
```

## Environment & security

- **Never commit secrets.** `backend/.env`, `frontend/.env.local`, keys,
  uploaded media and build outputs are excluded by the root `.gitignore`.
- Tracked templates: [`backend/.env.example`](backend/.env.example) and
  [`frontend/.env.example`](frontend/.env.example) — copy them and fill in
  real values locally.
- Live E2E scripts (`backend/e2e_*.py`) read credentials from the
  `E2E_EMAIL` / `E2E_PASSWORD` environment variables.
- Verify what Git can see at any time:

  ```powershell
  git check-ignore -v backend/.env     # must report a matching rule
  git status --porcelain               # must never list .env / storage / node_modules
  ```

## Business rules (summary)

See [`docs/DATA_MODEL.md`](docs/DATA_MODEL.md) for the authoritative spec.

- Document numbers are allocated by the server (`PRJ-2026-0001`,
  `QT-2026-0001-R1`, `PB-2026-0001-01`, …) — never `MAX(id)+1`.
- All money is `NUMERIC(14,2)` / Python `Decimal` — never floats.
- Issued/signed certificates are immutable snapshots; nothing is hard-deleted.
- BOMs are versioned per (project, type) with draft → released → superseded.
- RBAC is enforced by the API (403) and mirrored by the frontend `can()`.
