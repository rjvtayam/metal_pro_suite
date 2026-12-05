# METAL PRO Suite — Backend

FastAPI · Python 3.12 · SQLAlchemy 2.0 (async) · Alembic · PostgreSQL 16+
**Authoritative spec: [`../docs/DATA_MODEL.md`](../docs/DATA_MODEL.md)**

Layered layout (review point 3):

```
backend/app/
|-- core/        config, db, exceptions, rbac, deps          (shared infrastructure)
|-- shared/      numbering (race-free), audit, storage, pdf  (cross-module services)
|-- modules/
|   |-- clients/            router.py schemas.py models.py service.py
|   |-- projects/           ← lifecycle anchor (Option 1)
|   |-- quotations/         revisions + variations
|   |-- bom/                header + items
|   |-- billing/            unified billings + payments
|   |-- coc/                Certificate of Completion
|   |-- warranty_acceptance/ Work Acceptance & Warranty Certificate
|   `-- users/              RBAC + auth
|-- middleware/  request ID
`── main.py
```

## Hard rules (from the architecture review)

1. **Money = `NUMERIC(14,2)` + Python `Decimal` — never float.**
2. **Snapshot on issue** — issued quotations/billings/certificates store their
   calculated totals; history is never recalculated from editable rows.
3. **Issued/signed/void documents are immutable** — `ImmutableDocumentError`
   on mutation; only `void` (with reason) after issue. Never hard-delete.
4. **Document numbers via `document_sequences` + `SELECT … FOR UPDATE`** —
   never `MAX(id)+1`. `UNIQUE(document_number)` is the safety net.
5. **RBAC on every route** — `require("quotation.write")` style dependencies.

## Run

```powershell
# Python 3.12 required (3.15 lacks binary wheels for asyncpg/pydantic-core)
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -e ".[dev]"
copy .env.example .env        # set DATABASE_URL
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

## Verify

```powershell
pytest          # numbering formats, RBAC map, error envelope
ruff check app tests
```
