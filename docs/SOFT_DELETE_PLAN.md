# PLAN — Soft Delete & Retrieve (Bin) across all modules + Header Icons

Status: **COMPLETE (14 Dec 2026) — all 6 phases built, gated and E2E-verified. D1/D2 answered by user (12 Dec 2026): "working documents only" — issued/signed/approved records stay locked to the bin and keep using the void flow. D7 hard purge pulled forward from Phase 7 (26 Dec 2026, user request): admin-only `DELETE /bin/{entity}/{id}` with a type-DELETE confirmation in the Bin UI.**
Date: 12 Dec 2026
Scope: every record page — Clients, Projects, Quotations, BOM, COC, WAC, Billing — plus a global **Bin** in the app header. Notifications icon is rendered but inert until a later project (per user direction).

---

## 1. Objective

Give the suite a professional, auditable **move-to-bin → retrieve** lifecycle:

1. Any list/detail page gets a **Move to bin** action (soft delete — row disappears, never destroyed).
2. A **Bin page** (`/bin`) shows everything deleted — who deleted it, when, why it can/cannot be restored — with one-click **Restore**.
3. The app header gains a **bin icon with a live count badge** and a **bell icon** (visual placeholder now; the notifications feature ships later).
4. Zero data loss, full audit trail, RBAC enforced, realtime-synced across sessions.

---

## 2. Current state (as-built, verified 12 Dec 2026)

### 2.1 Data model
| Fact | Location |
|---|---|
| `SoftDeleteMixin` already exists (`deleted_at TIMESTAMPTZ NULL`) | `backend/app/shared/base.py:40-43` |
| **Have** `deleted_at`: `Quotation` · `Project` · `Client` | `quotations/models.py:40` · `projects/models.py:25` · `clients/models.py:13` |
| **Missing** `deleted_at`: `Bom` · `CocCertificate` · `WacCertificate` · `Billing` (+ children `BomItem`, `CocScopeRow`, `CocAnnexPhoto`, `BillingItem`, `Payment`, `ClientContact`) | `bom/models.py:26,50` · `coc/models.py:26,66,87` · `warranty_acceptance/models.py:27` · `billing/models.py:44,102,137` |
| Partial unique indexes already `WHERE deleted_at IS NULL` | `clients/models.py:21` · `projects/models.py:32` · `quotations/models.py:52` |

### 2.2 Existing endpoints
| Fact | Location |
|---|---|
| **Only** delete endpoint today: `DELETE /clients/{id}` → `soft_delete_client` (sets `deleted_at`, audit `client.deleted`, event `deleted`) — **no restore anywhere** | `clients/router.py:101` · `clients/service.py:299-310` |
| Void flows (state-machine, not soft delete): COC / WAC / Billing | `coc/router.py:113` · `warranty_acceptance/router.py:114` · `billing/router.py:141` |
| Lists/details already filter `X.deleted_at.is_(None)` for client/project/quotation (e.g. dashboard sums, ledger, overview) | `clients/service.py:119,149` · `projects/service.py:132+` · `dashboard/service.py:148-432` |
| Detail lookups 404 on deleted rows | `clients/service.py:199` · `projects/service.py:228` |

### 2.3 Infrastructure to reuse (no new patterns invented)
| Concern | Existing mechanism |
|---|---|
| RBAC | `require("{module}.write")` factory, `ROLE_PERMISSIONS` map, admin `*` — `app/core/rbac.py:26-101` |
| Audit | `record(session, *, actor_id, action, entity, entity_id, diff, ip)` — `app/shared/audit.py:11` |
| Realtime | `queue_event(session, *, entity, action, entity_id, project_id)` published on commit — `shared/events.py:130`, `core/db.py:58` |
| Errors | `NotFoundError` · `ConflictError` · `ImmutableDocumentError` — `core/exceptions.py:21,26,43` |
| Migrations | Alembic `backend/migrations/versions/` (7 revisions, standard hash naming) |
| List caps | `le=500` routers + `min(limit,500)` services + frontend `limit: 500` (zero truncation rule) |
| Frontend route | `app/router.tsx` children + lazy `app/routeElements.tsx` |
| Frontend header | `app/AppShell.tsx:214-232` (sticky header; icons = hand-rolled inline SVG, `ICONS` map at `:41` — **no icon library**) |
| Query invalidation | `shared/lib/realtime.tsx:21-85` — global keys (`dashboard`, `audit-logs`) + per-entity switch |
| Confirms today | `window.confirm` (`QuotationTab.tsx:586` · `BomTab.tsx:483` · `BillingTab.tsx:600`); **no toast lib** |
| Codegen | orval → `src/shared/api/generated` (`npm run codegen`) |
| Tests | `backend/tests/` (18 files, 163 baseline); existing soft-delete test `test_integration_db.py:150` |

### 2.4 Two concepts that must not be confused
- **`is_active = false` "Archive client"** (`ClientDrawer.tsx:203-220`) — a *soft state toggle*; row stays listed with an "Archived" badge. **Unchanged by this plan.**
- **`deleted_at` soft delete** — row leaves all lists, lands in the Bin, restorable. **This plan.**

---

## 3. Decisions (all confirmed with user, 12 Dec 2026)

| # | Decision | Proposed rule | Rationale |
|---|---|---|---|
| D1 | **Deletable states** | Working documents only: Quotation `draft/sent/rejected/expired/superseded` · BOM `draft` · COC/WAC `draft` · Billing `draft` · Client/Project: any state subject to D2 | Matches "issued/signed are immutable" guardrail |
| D2 | **Blocked deletions (409)** | Client with live projects · Project with issued/approved billings **or** issued/signed certificates · Quotation `accepted` (approved baseline) · issued/signed/void certificates · issued/approved/void billings | Legal/financial records must never vanish from ledgers; mistake-recovery for those stays on the existing **void** flow |
| D3 | **Cascade** | Deleting a **Project** soft-deletes its children with one shared timestamp ("cascade stamp"); Restore re-clears children whose `deleted_at` equals that stamp. Independently-deleted children (different stamp) stay deleted | Restore is exact and needs zero extra schema |
| D4 | **Restore rules** | Restore 409 if the parent (project → its children, client → its projects) is still in the bin; restore parent first | No orphaned hidden records |
| D5 | **Numbering** | Restored records keep their numbers; no collisions possible — `document_sequences` is monotonic (`SELECT … FOR UPDATE`), numbers are never reused | House numbering rule |
| D6 | **Bin read RBAC** | `GET /bin` returns only entities the role can `*.read` (viewer sees all reads; delete/restore buttons hidden without `*.write`) | Reuses coarse permissions; no new permission strings |
| D7 | **Hard purge** | ~~Out of scope (optional Phase 7, admin-only)~~ **Shipped 26 Dec 2026 (user request)**: `DELETE /api/v1/bin/{entity}/{id}` — admin only (`require("*")`), record must already be in the bin (404/409 mirror restore), cascades down the D3 tree + quotation revision chains, one `{entity}.purged` audit row per removed record, SSE `purged` events; UI = per-row "Delete forever" behind a type-DELETE `ConfirmDialog` | User asked for delete + retrieve only (12 Dec), then noticed the missing affordance in the Bin UI and requested it |
| D8 | **Notifications** | Bell icon renders now, **inert** (`aria-disabled`, tooltip "Coming soon"); full notif feature = separate later project | Per user direction |
| D9 | **Children** (`bom_items`, `billing_items`, `payments`, coc rows) | No own `deleted_at`, no own bin entry — follow their parent | Keeps schema and bin simple |
| D10 | **Users & media** | Not in scope (user deactivation exists; attachment unlink exists) | Avoid mixing account/file lifecycle into the record bin |

---

## 4. Target design

### 4.1 Data model (Phase 1)
One Alembic migration, `add deleted_at`:

```
boms, coc_certificates, wac_certificates, billings
  + deleted_at TIMESTAMPTZ NULL
  + partial index  idx_<table>_deleted_at ON (deleted_at) WHERE deleted_at IS NOT NULL   -- bin scans
```

ORM: add `SoftDeleteMixin` to `Bom`, `CocCertificate`, `WacCertificate`, `Billing`. Nothing else changes — children inherit visibility through parent filters already in place.

### 4.2 API surface (Phases 2–3)

| Method & path | Purpose | Success | Errors |
|---|---|---|---|
| `DELETE /api/v1/{module}/{id}` | Move to bin | 204 | 404 missing/already deleted · 409 per D2 · 403 no `{module}.write` |
| `POST /api/v1/{module}/{id}/restore` | Retrieve | 200 + entity | 404 · 409 per D4 · 403 |
| `GET /api/v1/bin?entity=&limit=500` | Bin listing (merged across entities) | 200 `{items, counts}` | 403 |
| `DELETE /api/v1/bin/{entity}/{id}` | **D7 hard purge** (admin only) — removes the binned record + its D3 tree | 200 `{purged: {entity: n}}` | 404 missing · 409 not in the bin · 422 unknown entity · 403 non-admin |

`{module}` ∈ `clients · projects · quotations · boms · cocs · wacs · billings` (7 modules; clients' DELETE already exists → gains only `/restore`).

Bin item shape (one row per deleted record):
```jsonc
{
  "entity": "quotation",          // drives tabs + restore URL
  "id": "01…",                    // UUIDv7
  "code": "QT-2026-0003-R1",      // display number (client_code / project_code / quotation_no / bom no / coc_no / wac_no / billing_no)
  "title": "Waste bin in coops…", // subject/name fallback
  "status": "draft",              // current state (null for client)
  "project_code": "PRJ-2026-0005",// context when applicable
  "deleted_at": "2026-12-12T…",
  "deleted_by": "Juan Dela Cruz", // LEFT JOIN audit_logs (action = '{entity}.deleted', latest per entity_id)
  "restorable": true,             // server-computed per D2/D4 (false → reason string)
  "block_reason": null
}
```
`counts` = per-entity totals for the header badge and bin tabs.

**Filter sweep (same phase — silent-bug prevention):** every query that feeds a visible list/count must gain `deleted_at IS NULL` for the four new tables: lists & detail & overview joins (per module services), `dashboard/service.py` status/sum queries, AR ledger joins, Excel/PDF lookups. Client/project/quotation already covered (§2.2).

### 4.3 Per-module delete/restore (Phase 2)

Each service gets a pair mirroring the existing `soft_delete_client` pattern (`clients/service.py:299-310`):

```python
async def soft_delete_x(session, id, *, actor_id, reason=None) -> None:
    x = await get_x(...)                      # 404 when missing OR already deleted
    assert_deletable(x)                       # D2 guard → ConflictError / ImmutableDocumentError
    stamp = datetime.now(tz=UTC)              # cascade stamp (D3)
    x.deleted_at = stamp
    await audit.record(..., action="x.deleted",  diff={"status": x.status, "cascade": n_children})
    queue_event(session, entity="x", action="deleted", entity_id=..., project_id=...)
    await session.flush()

async def restore_x(session, id, *, actor_id) -> X:   # mirror: guard D4, clear deleted_at,
                                                     # audit "x.restored", event "restored"
```

Project special-casing (D3): one transaction sets the shared stamp on `project` + `quotation/bom/coc/wac/billing` rows of that project; restore matches `deleted_at == parent_stamp` on children. Audit `diff` records the cascade count.

### 4.4 Frontend (Phases 4–5)

**Per-page actions** — new shared `ConfirmDialog` (`shared/ui/ConfirmDialog.tsx`, styled modal, danger variant; `window.confirm` stays everywhere else — no big-bang refactor):

| Page | Action placement |
|---|---|
| `ClientsPage` / `ClientDrawer` | "Move to bin" (danger) beside existing Archive/Restore — copy clarifies: Archive = hide from active work, Bin = remove & retrieve |
| `ProjectsPage` | row action menu → Move to bin |
| `CocListPage` | row action (draft rows only; others show the 409 reason on click or are hidden per D2) |
| `QuotationTab` · `BomTab` · `CocTab` · `WacTab` · `BillingTab` | per-record action beside existing status buttons; disabled with tooltip when D2 blocks |

Delete → confirm → mutation → TanStack invalidation (entity key + `['bin']`) → row disappears; other sessions update via existing SSE (`realtime.tsx`).

**Bin page** — `/bin` route (`features/bin/BinPage.tsx`, lazy via `routeElements.tsx`):
- Tabs: **All · Clients · Projects · Quotations · BOM · COC · WAC · Billing** with count chips (from `counts`)
- `DataTable` (existing shared component): Code · Title · Status · Project · Deleted (date) · Deleted by · Actions
- Row actions: **Restore** (primary) — blocked rows show the `block_reason` instead (per D4/D2); **Delete forever** (danger, admin only, D7) sits beside Restore (and under the reason on D4-blocked rows — purge never needs a live parent), gated by a type-DELETE phrase in `ConfirmDialog`
- `limit: 500` (zero truncation), empty states per tab, RBAC-hidden buttons via `can(role, …)`

**Header icons** (`AppShell.tsx` right cluster, before the user block — visible on dashboard and every app page):
1. **Bin button** — inline-SVG trash icon (matches `ICONS` style), **count badge** (red dot/number) from `GET /bin` counts query (`staleTime` 60 s + `['bin']` realtime invalidation), `aria-label="Bin"`, navigates to `/bin`
2. **Bell button** — inline-SVG bell, rendered **inert** per D8: `aria-disabled`, `title="Notifications — coming soon"`, no route, no query

**Realtime** — add global `['bin']` invalidation beside `dashboard`/`audit-logs` in `realtime.tsx:22-23`.

**Codegen** — `npm run codegen` after backend routes exist (orval reads live OpenAPI from `:8000`).

---

## 5. Phases, gates, acceptance criteria

| Phase | Deliverables (files) | Gate (all must pass) | Acceptance |
|---|---|---|---|
| **1. Schema** | `bom/coc/warranty_acceptance/billing models.py` + new `migrations/versions/*_add_deleted_at_*.py` | `alembic upgrade head` clean · `ruff check app tests e2e_quotation_excel.py` | 4 tables have `deleted_at` + index; existing 163 tests still green |
| **2. Delete/restore + filter sweep** | 7 modules' `service.py`/`router.py`; filter sweep in lists, `dashboard/service.py`, ledger, overview | ruff · **pytest ≥ 163 + new soft-delete tests** | API: delete → 404 on GET → `GET /bin` shows it → restore → GET 200 again; D2 matrix returns 409; cascade works; audit + SSE events recorded |
| **3. Bin endpoint** | `app/shared/bin_router.py` (or `modules/bin/`) + tests | ruff · pytest | Merged listing + counts; RBAC filters by read permission; `deleted_by` resolved; limit 500 |
| **4. Per-page delete UI** | `shared/ui/ConfirmDialog.tsx`; actions in `ClientDrawer`, `ProjectsPage`, `CocListPage`, 5 workspace tabs | `tsc -b` · `oxlint src` · `npm run build` | Confirm → row vanishes → reappears in Bin; blocked states explain why; viewer sees no buttons |
| **5. Bin page + header icons** | `features/bin/BinPage.tsx`, `router.tsx`, `routeElements.tsx`, `AppShell.tsx` (bin + bell), `realtime.tsx` `['bin']` | tsc · oxlint · build | Header badge count correct & live; `/bin` restore round-trip works across tabs; bell inert; zero console errors |
| **6. E2E verification + ship** | browser pass + gates | **ruff · pytest · tsc · oxlint · build — all green** | Full journey (below) verified in browser; committed & pushed |

**End-to-end journey (Phase 6 script):** login → delete a draft quotation in its tab → header badge shows 1 → open Bin → row shows code/deleted-by → Restore → badge 0 → quotation visible again in tab → repeat smoke for BOM/COC/WAC/billing/client/project → attempt blocked deletion (issued COC) → 409 message shown → viewer role: no delete buttons, API 403 → zero console errors.

---

## 6. Test plan (backend — new `tests/test_soft_delete_db.py`)

1. **Round-trip per entity** — delete → absent from list & `GET /{id}` 404 → present in `/bin` → restore → present again (7 modules).
2. **D2 restriction matrix** — parametrized: each blocked state → 409 with stable error code; issued/signed documents untouched.
3. **Cascade (D3)** — delete project → children hidden → bin shows only the project row → restore → children visible; a child deleted *before* the project stays deleted after restore.
4. **D4 orphans** — restore child while parent deleted → 409; restore parent → child restorable.
5. **RBAC (D6)** — viewer: GET `/bin` OK (reads), DELETE/restore 403; sales_estimator cannot delete billing (no `billing.write`); finance cannot delete quotation.
6. **Audit & events** — `{entity}.deleted` / `.restored` rows in `audit_logs`; pending SSE events queued with right entity/action.
7. **Integrity** — dashboard summary & AR ledger totals exclude deleted records; restored record keeps its number (D5); partial unique indexes hold (delete → recreate same code allowed → restore does not collide).
8. **Regression** — existing `test_integration_db.py:150` (deleted-client blocks project creation) stays green; full suite ≥ baseline **163**.

---

## 7. Risks & mitigations

| Risk | Mitigation |
|---|---|
| Missed `deleted_at` filter → deleted rows still counted in dashboard/ledger (silent wrong numbers) | Filter sweep is Phase 2 checklist item; tests in §6.7 assert sums/counts |
| Cascade stamp collision with an independent delete | Impossible in practice: stamps are transaction-scoped microsecond timestamps; independent deletes run in their own transactions (documented in D3) |
| Orval codegen needs the backend running | Phase 4 starts with `:8000` up + `npm run codegen`; generated hooks land in `src/shared/api/generated` |
| Bin query load | 7 small indexed queries merged in Python; partial index per table; `limit 500` |
| Users confuse **Archive** (is_active) with **Bin** (deleted_at) | Distinct copy in `ClientDrawer` (D-§2.4); Bin badge only reflects `deleted_at` |
| Restore of a record whose project was later deleted | D4 → 409 with "restore the project first" |
| SSE invalidation misses | Global `['bin']` key + existing per-entity switch covers every list |

---

## 8. Non-goals (explicit)

- Notifications/bell **feature** (later project — D8)
- Auto-retention / scheduled purge (D7's hard purge shipped 26 Dec 2026 as a manual admin action only)
- Soft delete for users, media, audit logs (D10)
- Per-page "show deleted" list toggles (retrieval happens in the Bin)
- Replacing existing **void** flows or the **Archive** (`is_active`) toggle
