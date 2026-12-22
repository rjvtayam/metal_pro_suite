# METAL PRO SUITE — Data Model Specification (Authoritative)

> Derived from the 3 sample formats in `../SAMPLE FILES FORMAT/` + the architecture
> review of 23 Nov 2026. All monetary values: `NUMERIC(14,2)` / Python `Decimal` — **never float**.

## 0. Global conventions

- **Primary keys:** UUIDv7 (time-ordered, index locality).
- **Timestamps:** `created_at` / `updated_at` on mutable tables; append-only tables
  (`audit_logs`, `document_sequences` history) exempt.
- **Soft delete:** only on `clients`, `projects`, `quotations`, `boms` — partial unique
  indexes `UNIQUE (x) WHERE deleted_at IS NULL`.
- **Money snapshots:** every issued document (quotation, billing, certificate) stores its
  calculated subtotal/tax/total **on the record**; line items store unit prices at issue.
  Never recalculate history from editable catalog rows.
- **Immutability:** issued/signed/void certificates and issued billings are read-only;
  the service layer rejects mutations (void is the only transition after issue).

## 1. Numbering (race-free)

Table `document_sequences (doc_type, scope_key, last_number)` — PK `(doc_type, scope_key)`.
Allocation = `SELECT … FOR UPDATE` on the row **inside the caller's transaction**, then
`UPDATE … SET last_number = last_number + 1`. Backed by `UNIQUE(document_number)`.

| Doc | Format | scope_key | Example |
|-----|--------|-----------|---------|
| Project | `PRJ-{YYYY}-{NNNN}` | year | `PRJ-2026-0001` |
| Client | `CLT-{YYYY}-{NNNN}` | year | `CLT-2026-0001` |
| Quotation | `QT-{YYYY}-{NNNN}` | year | `QT-2026-0005` |
| Certificate of Completion | `COC-{YYYY}-{NNNN}` | year | `COC-2026-0002` |
| Work Acceptance & Warranty | `WAC-{YYYY}-{NNNN}` | year | `WAC-2026-0001` |
| Progress billing | `PB-{YYYY}-{project seq}-{NN}` | `year:project_seq` | `PB-2026-0001-01` |
| Final billing | `FB-{YYYY}-{project seq}` | `year:project_seq` | `FB-2026-0001` |

Never `MAX(id)+1`. Never share one counter across doc types (auditors/BIR expect
strictly sequential numbers per document type per year).

## 2. Entity-relationship overview

```
clients ─┬─< client_contacts
         └─< projects >─┬─< quotations >─< quotation_items
                        │      (revision_number, parent_quotation_id,
                        │       is_approved_baseline, type original|variation)
                        ├─< boms >─< bom_items
                        ├─< billings >─< billing_items
                        │      └─< payments
                        ├─< coc_certificates >─< coc_scope_rows
                        │      └─< attachments (via media)
                        └─< wac_certificates ─< attachments
users ──── audit_logs · document_sequences · media
```

## 3. Tables

### 3.1 users / RBAC (`modules/users`)

| Table | Key columns |
|-------|-------------|
| `users` | id, email (uniq), password_hash (argon2id), full_name, **role** enum(`admin`,`sales_estimator`,`engineer`,`project_manager`,`finance`,`viewer`), is_active, mfa_secret_enc, last_login, timestamps |
| `auth_sessions` | id, user_id → users (CASCADE), refresh_token_hash (sha256, uniq), expires_at, revoked_at, timestamps — one row per issued refresh token; refresh rotates the hash in place, `POST /auth/logout` sets revoked_at |
| `audit_logs` | id, actor_id, action, entity, entity_id, ip, diff JSONB, created_at — **append-only** |

RBAC is enforced by FastAPI dependencies per route; role → permission map lives in
`app/core/rbac.py` (checked once, tested per module).

### 3.2 clients (`modules/clients`)

| Table | Key columns |
|-------|-------------|
| `clients` | id, **client_code** `CLT-…`, name, address_line1, address_line2, city, region, postal_code, **tin**, phone, email, is_active, deleted_at, timestamps |
| `client_contacts` | id, client_id FK, name, position, email, phone, is_primary, timestamps |

Client name/address never live on projects/quotations — documents snapshot them at issue.

### 3.3 projects — the lifecycle anchor (`modules/projects`) — **Option 1**

| Column | Notes |
|--------|-------|
| id, **project_code** `PRJ-2026-0001` (uniq) | canonical code reused by PB/FB numbering |
| client_id FK (NOT NULL) | no orphan projects |
| cover_media_id FK (nullable) | display picture uploaded at creation (`media`), shown on the Overview tab |
| subject, location, **network_no**, **po_number** | network_no & location straight from the WAC sample |
| **status** enum | `inquiry → quoting → awarded → in_progress → completed → cancelled` |
| **contract_amount** NUMERIC(14,2), currency | updated when a variation quotation is accepted (point D) |
| started_at, completion_date | completion_date anchors COC + warranty dates |
| deleted_at, timestamps | soft delete |

Financial/ops dashboards filter `awarded` and beyond. Projects never import other
modules' internals — cross-module reads go through a read-only summary service.

### 3.4 quotations (`modules/quotations`)

| Table | Key columns |
|-------|-------------|
| `quotations` | id, **quotation_no** `QT-…` (uniq), project_id FK **NOT NULL**, **revision_number** (default 1), **parent_quotation_id** (self FK), **is_approved_baseline** bool, **type** enum(`original`,`variation`), status enum(`draft`,`sent`,`accepted`,`rejected`,`expired`,`superseded`), issue_date, valid_until, client snapshot fields, **subtotal / vat_amount / total_amount** NUMERIC(14,2) snapshots, **document-header snapshot** (`client_ref_no` VARCHAR(60), `client_attention` VARCHAR(120), `client_cc` VARCHAR(120), `lead_time_text` VARCHAR(200), `payment_terms` VARCHAR(200), `validity_terms` VARCHAR(300), `figure_caption` VARCHAR(500)), prepared_by, notes, timestamps |
| `quotation_items` | id, quotation_id FK, line_no, description, qty NUMERIC(14,3), unit, unit_price NUMERIC(14,2), amount NUMERIC(14,2), weight_percent NUMERIC(6,2), category, timestamps |

Revisions: creating R2 copies items into a new row with `parent_quotation_id` set;
accepting a revision flips `is_approved_baseline` on exactly one row per original line
(enforced in service) and bumps `projects.contract_amount` for variations.

**Excel import/export** (`excel_import.py` / `excel_export.py`, plan:
`docs/QUOTATION_EXCEL_PLAN.md`):

| Endpoint | RBAC | Behaviour |
|---|---|---|
| `POST /api/v1/quotations/import?project_id={uuid}` | `quotation.write` | multipart `.xlsx` ≤ 20 MB (`~$` locks and non-zip rejected). Parses the house-format customer block → creates the quotation (422 with cell refs on any problem) → stores the original bytes as attachment `kind=supporting` and the figure image as `kind=annex_photo`. |
| `GET /api/v1/quotations/{id}/export?variant=general` | `quotation.read` | Generated customer sheet in the house layout (values only, never formulas), print area `A1:F{last}`, filename `{client_ref_no\|quotation_no}_{slug(subject)}.xlsx`. The internal pricing region is never read. |
| `GET /api/v1/quotations/{id}/export?variant=detailed` | `quotation.read` | The stored original workbook, byte-identical (no re-save). `409` when no file is stored — `has_source_file` on `QuotationOut` drives the UI hint. |

### 3.5 boms (`modules/bom`)

| Table | Key columns |
|-------|-------------|
| `boms` | id, project_id FK, **version** int, bom_type enum(`estimating`,`fabrication`), status enum(`draft`,`released`,`superseded`), notes, created_by, timestamps |
| `bom_items` | id, bom_id FK, line_no, item_code, description, qty NUMERIC(14,3), unit, unit_price NUMERIC(14,2), amount, phase, timestamps |

Multiple BOMs per project are normal (estimating vs fabrication, per revision).

### 3.6 billings (`modules/billing`) — unified (point C, matches sample 3)

| Table | Key columns |
|-------|-------------|
| `billings` | id, **billing_no** (`PB-…`/`FB-…`, uniq), project_id FK, **billing_type** enum(`downpayment`,`progress`,`final`,`retention_release`), **sequence_no** (per project), billing_date, period_start, period_end, **percentage_accomplished** NUMERIC(6,2), **retention_amount**, **downpayment_amount**, **downpayment_recoupment**, snapshots: subtotal, vat_amount, withholding_tax, **net_amount**, status enum(`draft`,`issued`,`approved`,`void`), prepared_by / evaluated_by / approved_by, issued_at, voided_at, void_reason, timestamps |
| `billing_items` | id, billing_id FK, line_no, description, **contract** (qty, unit, unit_price, contract_amount, weight_percent), **period** (qty, acc_percent, amount, weight_percent), **prev** (qty, acc_percent, amount, weight_percent), **todate** (qty, acc_percent, amount, weight_percent) — all frozen snapshots at issue. `weight_percent` NUMERIC(6,2) in every group (sample 3’s Weight % columns); prev = Σ prior period weight, todate = prev + period |
| `payments` | id, billing_id FK, payment_date, amount NUMERIC(14,2), reference_no, method enum(`bank_transfer`,`cash`,`check`,`ewallet`), remarks, received_by, timestamps |

Summary block on the printed doc maps to: `1.0` = Σ todate amount · `2.0` =
`downpayment_recoupment` · `3.0/4.0` = prior billings in sequence · `5.0` = `net_amount`.
AR ledger ("billed vs collected across all projects") = `billings` + `payments` joins.

### 3.7 certificates (`modules/coc`, `modules/warranty_acceptance`)

| Table | Key columns |
|-------|-------------|
| `coc_certificates` | id, **coc_no** `COC-…` (uniq), project_id FK, subject, **po_number**, issue_date, **completion_date**, client snapshot (name + address lines), certification_text, status enum(`draft`,`issued`,`signed`,`void`), voided_at/void_reason, prepared_by, verified_by (name/position), issued_at, timestamps |
| `coc_scope_rows` | id, coc_id FK, line_no, description, before_photo_id → media, after_photo_id → media, remarks |
| `coc_annex_photos` | id, coc_id FK, section enum(`facility`,`installation`), media_id, sort_order |
| `wac_certificates` | id, **wac_no** `WAC-…` (uniq), project_id FK, **po_number**, **scope_of_supply**, customer snapshot, **network_no**, **location**, **completion_date**, **warranty_start_date**, **warranty_end_date** (added — missing from sample), status enum(`draft`,`issued`,`signed`,`void`), certified_by (name/position), accepted_by (name/position/org), accepted_at, voided_at/void_reason, timestamps |
| `attachments` | id, entity_type enum(`coc`,`wac`,`quotation`,`billing`,`project`), entity_id, kind enum(`before_photo`,`after_photo`,`annex_photo`,`signed_scan`,`delivery_receipt`,`supporting`), media_id, sort_order, uploaded_by, timestamps |
| `media` | id, storage_key (uniq), kind enum(`image`,`document`), mime, size_bytes, width, height, checksum, original_name, created_at |

Transitions: `draft → issued → signed → void`. **Issued/signed rows are immutable**
(service raises `ImmutableDocumentError`); only `void` (with reason) is allowed after issue.

### 3.8 uploads / media (`modules/media`)

Endpoints (RBAC in parentheses):

| Method | Path | Permission | Notes |
|--------|------|-----------|-------|
| POST | `/api/v1/media` | `media.upload` | multipart `file`; 201 → `MediaOut` incl. absolute presigned `url` |
| GET | `/api/v1/media?ids=…` | `media.read` | batch (no `ids` → latest 100) |
| GET | `/api/v1/media/{id}` | `media.read` | metadata + presigned `url` |
| GET | `/media/{storage_key}?exp&sig` | *(presigned)* | bytes; HMAC-SHA256 over `key:exp`, default TTL 15 min — unsigned/expired → 401 |
| POST | `/api/v1/attachments` | `media.upload` | polymorphic link (entity + media existence checked → 404) |
| GET | `/api/v1/attachments?entity_type&entity_id` | `media.read` | list links |
| DELETE | `/api/v1/attachments/{id}` | `media.upload` | unlink only — bytes/media row are kept |

Validation: content-type from **magic bytes** (JPG/PNG/WEBP/GIF/PDF), Pillow
verify + dimension probe for images; declared `Content-Type` is ignored; size
cap `upload_max_bytes` (20 MB) enforced in middleware (413 by `Content-Length`)
and again per file; storage keys are server-generated `uuid.ext` (extension
stripped to `[a-z0-9]{,12}`) under `storage/` while no bucket is configured.
`media.read` → every role (incl. viewer); `media.upload` → every role except
viewer. COC before/after + annex photo FKs 404 on unknown media ids.

## 4. Frontend structure (mirrors backend)

```
frontend/src/
|-- app/                 router, providers (QueryClient), auth gate
|-- features/
|   |-- clients/  projects/  quotations/  bom/  billing/
|   |-- coc/  warranty-acceptance/  users/  dashboard/
|   `-- project-workspace/   # /projects/:id tabs
|-- shared/ui/           DataTable, StatusBadge, CurrencyText, PdfPreviewModal,
|                        ApprovalActionBar, MoneyInput, DecimalInput
|-- shared/lib/           api (orval-generated), formatters, rbac hooks
```

- **Types:** generated from FastAPI `/openapi.json` via **orval** — no hand-written drift.
- **Server state:** TanStack Query only — issuing a billing invalidates the project
  financial summary query automatically.
- **Forms:** React Hook Form + Zod for dynamic line-item grids (quotation, BOM, billing).
- **Project Workspace:** `/projects/:id` with tabs
  `Overview | Quotation | BOM | COC | Warranty & Acceptance | Billing`.

## 5. Print/PDF targets (from the samples)

| Doc | Page setup | Engine |
|-----|-----------|--------|
| COC | A4 landscape ×3 pages (cover + scope + annex photos) | Playwright (HTML→PDF) |
| WAC | A4 portrait ×1 page | Playwright |
| Progress/Final Billing | A4 landscape ×1 page, 19-column matrix | Playwright |

Templates are server-rendered HTML with the company letterhead; PDFs stored via `media`.
