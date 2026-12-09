# PLAN — Quotation Excel: Import + General / Detailed Export

Status: **IMPLEMENTED — phases 1–3 done; General export verified cell-by-cell (values, styles, borders, heights, widths, merges, images, page setup) against both reference files**
Reference file: `C:\R J TAYAM\QOUTATIONS\DECEMBER\DAIHO INC LAGUNA\WORKING TABLE\DLG-2026-Q049_Fabrication_of_Operators_Working_Table_GI.xlsx`
Cross-checked against: `DLG-2026-Q049-B_Fabrication_of_Operators_Working_Table_Type_B_GI.xlsx` (identical layout → the format is standard, not per-quotation)

> **Layout revision (7 Dec 2026, 2:33 PM):** both working files were rewritten *after* the first probe pass. §1 below describes the **current** layout, re-derived from the files as they now stand. Older notes that mention `E2:F2 QUOTATION`, a header on row 9, a total on `F28` or a caption on `A58` refer to the superseded version and are void.

---

## 1. What the reference file contains

Two sheets:

| Sheet | Content | Audience |
|---|---|---|
| `Sheet1` | **Customer quotation** rows 1–63 (print area `A1:F63`) + internal working rows 65–177 + 4 images | Mixed |
| `Takeoff vs 3D Model` | Internal QC of takeoff vs 3D model | Internal only |

### 1.1 Customer block map (the "General Quotation" layout)

`N` = the blank row that closes the item table (row 32 for the reference's single 19-line item), so the total lands on `N+1`.

| Cell(s) | Content | Example |
|---|---|---|
| `E1:F3` (merged) | Company address block — Calibri **8**, right/center, wrapped, thin box | Block 35, Lot 16, Seattle St. … |
| image at `A1` | Letterhead/logo 863×197 — OneCellAnchor `(0,0)`, ext `2436480×555840` | |
| `A5:F5` (merged) | `QUOTATION` — Calibri **16 bold**, centered; row height 21 | QUOTATION |
| `A6` / `C6` | `Customer:` / client name (bold) | DAIHO (PHILS.), INC. |
| `C7` | Client address | Laguna (Factory 1) |
| `E6` / `F6` | `Ref No:` / client-style ref (accounting fmt) | DLG-2026-Q049 |
| `E7` / `F7` | `Date:` / issue date (`d-mmm-yy`) | Dec. 1, 2026 |
| `A9` / `C9` | `Attention:` / dept or person (bold) | Purchasing Dept. |
| `A10` / `C10` | `CC:` / person (bold) | Ms. Ellaine Cabrera |
| `H4` | `{ref} {project subject}` — on-screen annotation **outside** the print area | DLG-2026-Q049 Fabrication of Operator's Working Table - Type A |
| Row 11 | `ITEM \| QTY \| UNIT \| PROJECT DESCRIPTION \| UNIT PRICE \| AMOUNT` — bold, full thin box | |
| Row 12 | blank spacer row | |
| Row 13+ | Items: A `N.)`, B qty, C unit, D description, E unit price, F amount — **all bold**; D-only rows below are description sub-lines (regular, except short `…:` section headers such as `Materials:` which are bold). Blank rows inside a description are kept as empty rows | |
| Row `N` | blank row closing the table box (bottom borders) | |
| Row `N+1` | `E`=`Total Amount` (bold) / `F`=Σ — **₱ accounting format** `_-[$₱-464]* #,##0.00_-…` | 72,400.00 |
| Row `N+2` | `A`=`Lead Time:` · `C`=text · `F`=`VAT Excluded` (centered) | 6 working days from receipt of Purchase Order |
| Row `N+3` | `A`=`Payment:` · `C`=`60 days` | |
| Row `N+4` | `A`=`Validity:` · `C`=text (left/center) | 6 months from the date hereof … |
| Rows `N+5`…`N+8` | signature box: `Prepared By:` (A) + `Noted by:` (E) on `+5`, names **bold** on `+7`, `Manager` in `E+8` closing the box | Ms. Teng Donato / Elmer E. Donato |
| Rows `N+10`…`N+29` | Figure photo 1131×633 — OneCellAnchor `A`, ext `6781800×3733800` | |
| Row `N+30` (merged `A:F`) | Figure caption — Calibri **11 bold**, centered + wrapped, height 24.75 | Figure 1. Operator's Working Table… |

Reference (1 item, 19 description lines): `N=32`, total `33`, figure `43`, caption `63`.

### 1.2 Images (4)

1. **Letterhead/logo** 863×197 — OneCellAnchor `A1` `(0,0)`, ext `2436480×555840`
2. **Figure photo** 1131×633 — OneCellAnchor row 43 (0-based 42), ext `6781800×3733800`
3. **Prepared-by signature** 209×93 — OneCellAnchor (col A, row 38, off `142875/161926`), ext `810791×400873` → `app/shared/templates/signature_teng_donato.png`
4. **Noted-by signature** 222×64 — OneCellAnchor (col E, row 38, off `62787/186722`), ext `859467×261731` → `app/shared/templates/signature_elmer_donato.png`

All three repo assets are byte-identical extractions from the reference workbook. (Signature *offsets* differ by a few EMU between the two reference files — the user drags them by hand; file 1's offsets are used.)

### 1.3 Format spec (for byte-faithful generation)

- **Column widths** (character units): `A 5.7109375 · B 5.28515625 · C 7.28515625 · D 53.5703125 · E 14.28515625 · F 15.7109375 · G 17.7109375 · H 62.7109375`; sheet `baseColWidth 8`, `defaultColWidth 8.7109375`, `defaultRowHeight 15`
- **Row heights** — only these are non-default: `1–3 = 24`, `5 = 21`, blank description lines `15.6` (first) / `15.75` (later), caption `24.75`
- **Fonts**: Calibri 8 (address), Calibri 11 regular/bold (everything else), Calibri 12 bold (blank description rows, D only), Calibri 16 bold (title), Arial 10 bold (`D6`), Tahoma 10 bold `#222222` (`F9`/`F10`)
- **Borders**: thin only. Left edge = column A (column E for the letterhead box), right edge = column F. Header box top = row 6; table box rows 11→N; total box = row N+1; terms + signature box = rows N+2→N+8
- **Alignment**: ITEM/QTY/UNIT centered; item row D/E left+center, F center-only; description lines left+center; caption center + wrap
- **Number formats**: accounting `_(* #,##0.00_);_(* \(#,##0.00\);_(* "-"??_);_(@_)` on E/F and on the `Ref No:`/`Date:` label cells; ₱ accounting `_-[$₱-464]* #,##0.00_-;\-[$₱-464]* #,##0.00_-;_-[$₱-464]* "-"??_-;_-@_-` on the total; `d-mmm-yy` on `F7`/`F8`
- **Page**: portrait A4 (paper 9), 300 dpi, `fitToPage`, margins L 0.15 / R 0.0 / T 0.25 / B 0.5 / header & footer 0.511811023622047, print area `A1:F63`
- **Merges**: `A5:F5`, `A63:F63`, `E1:F3`
- **Formula caches exist** → `openpyxl(data_only=True)` reads values (`E13=18100`, `F13=72400`, `F33=72400`, `C34="6 working days from receipt of Purchase Order"`)

### 1.4 Internal working region (rows 65–177 — "Detailed" content)

Per-type material cost tables (H:K), labor/expense tables (M:T), pricing chain
(expenses ÷ 0.608 → 5% discount → TPC 5% → overhead 1% → profit), material
takeoff inputs/derivations, lead-time estimate. **Job-specific formulas — not
regenerable by the system** (this is why Detailed = the original file).

---

## 2. Decisions (confirmed with user)

1. **General Quotation** button → generated customer-facing sheet only, in the exact house format above (letterhead, header block, items table, total, terms, Prepared By, figure if available).
2. **Detailed Quotation** button → the **original uploaded workbook, byte-identical** (customer sheet + pricing chain + takeoff + `Takeoff vs 3D Model`).
3. **Import path**: upload the working `.xlsx` → system parses the customer block → creates the quotation → stores the original file as an attachment (feeds Detailed).
4. **Ref No** on exported documents = the **client-style ref** (`DLG-2026-Q049`) in a new optional field; canonical `QT-2026-0001-R1` stays on records/API/URLs.

---

## 3. Backend design

### 3.1 Data model — one migration (from head `22ebf88e437b`)

New nullable snapshot columns on `quotations` (document-header snapshot, consistent with issue-snapshot guardrail):

| Column | Type | Source | Notes |
|---|---|---|---|
| `client_ref_no` | VARCHAR(60) | file `F6` | shown as `Ref No:` on export |
| `client_attention` | VARCHAR(120) | file `C9` | |
| `client_cc` | VARCHAR(120) | file `C10` | |
| `lead_time_text` | VARCHAR(200) | file `C34` | e.g. "6 working days from receipt of Purchase Order" |
| `payment_terms` | VARCHAR(200) | file `C35` | shown verbatim on export (no invented default) |
| `validity_terms` | VARCHAR(300) | file `C36` | shown verbatim on export (no invented default) |
| `figure_caption` | VARCHAR(500) | file `A63` (merged `A:F`) | re-printed under the figure on export |

- Extend `QuotationCreate` / `QuotationUpdate` / `QuotationOut` (+ `has_source_file: bool` on Out for the UI).
- Update `docs/DATA_MODEL.md` (authoritative spec).
- Optional enhancement: parse "6 months" from validity → set `valid_until = issue_date + 6 months`.

### 3.2 Dependency

`openpyxl` added to backend requirements (already installed in `.venv` for analysis).

### 3.3 Import — `POST /api/v1/quotations/import?project_id={uuid}` (multipart)

RBAC `quotation.write`. File limits: `.xlsx` magic (PK zip), ≤ 20 MB (media cap), `~$` lock files rejected.

Parser `app/modules/quotations/excel_import.py`:
1. Load `data_only=True` (cached values).
2. Header: locate labels (`Customer:`, `Ref No:`, `Date:`, `Attention:`, `CC:`) → fields; parse `Dec. 1, 2026`-style dates (multiple formats).
3. Items: col A matches `^\d+\.\)$` = main row (qty B, unit C, unit price E); following D-only rows append to description as `\n` sub-lines, blank rows inside the block become empty lines (cap 2000 chars — schema limit).
4. Money: `Decimal(str(value)).quantize(0.01)`; recompute `amount = qty × unit_price` **HALF_UP in Python** — never trust the file.
5. **Integrity check**: Σ recomputed amounts vs the cached total cell (`F{total row}`, `F33` for the reference); mismatch > ₱0.01 → `422` quoting both figures (protects against stale caches/edited formulas).
6. Terms rows by label (`Lead Time:`, `Payment:`, `Validity:`) in column C below the total.
7. Create through existing `service.create_quotation` → QT number from sequence, audit entry, SSE event all fire as today.
8. Store original bytes via media service → attachment `entity_type=quotation`, `kind=SUPPORTING` (this is what drives `has_source_file` and the Detailed export).
9. Extract the figure image (anchor row ≥ 37, 0-based) + caption (first `Figure …` text below the total) → attachment `kind=ANNEX_PHOTO`, so General export re-embeds them.
10. Errors: `422` with cell references ("row 11: missing unit price").

### 3.4 Export — `GET /api/v1/quotations/{id}/export?variant=general|detailed`

RBAC `quotation.read`. Response `Content-Disposition` attachment.

- **`variant=general`** → `app/modules/quotations/excel_export.py` builds the customer sheet from format-spec constants (§1.3) + quotation/project/client data.
  - **Values, not formulas**: openpyxl-written formulas have no cached values → blank in browser/preview apps. All totals computed in `Decimal` in Python; write as `int`/`float(quantized)` only at the final cell-write boundary (presentation only — guardrail otherwise holds).
  - Assets embedded from `app/shared/templates/`: `mpro_document_logo.png` (A1, 3:1 — the canonical document logo), `signature_teng_donato.png` (Prepared By), `signature_elmer_donato.png` (Noted by) — signatures are byte-identical extractions from the reference workbook.
  - Figure block re-embedded from the quotation's `ANNEX_PHOTO` attachment when present (imported quotes keep their figure; manual quotes start without it).
  - **Descriptions are written one spreadsheet row per line** — the parser flattens in-cell newlines and row boundaries identically, so the original cell grouping cannot be recovered; blank lines are preserved as blank rows (15.6 / 15.75 pt).
  - Column D is **not** wrapped (the reference never wraps); long lines overflow into the empty E/F cells exactly as they do in the house file.
  - `H4` = `{ref} {subject}` — on-screen annotation only, outside the print area; the estimator's internal pricing (H34+, sheet 2) is never read or written.
  - Filename: `{client_ref_no|quotation_no}_{slug(project.subject)}.xlsx` (their naming style: `DLG-2026-Q049_Fabrication_of_Operators_Working_Table_GI.xlsx`).
- **`variant=detailed`** → **stream the stored original bytes untouched** (no openpyxl re-save — a re-save would alter the file). Filename = original upload name.
  - No stored file → `409` "No working Excel file is stored for this quotation…" (UI shows upload hint).

### 3.5 Router additions (quotations module owns this — no boundary crossing)

```
POST /api/v1/quotations/import            quotation.write   multipart  ≤20 MB, .xlsx only
GET  /api/v1/quotations/{id}/export       quotation.read    ?variant=general|detailed
```

`variant` is validated with `^(general|detailed)$`; both responses are `XLSX_MEDIA` attachments with `X-Content-Type-Options: nosniff` and `Cache-Control: private, max-age=0`.

Files: `excel_import.py`, `excel_export.py`, `app/shared/templates/{mpro_document_logo.png,signature_teng_donato.png,signature_elmer_donato.png}`, +2 routes in `router.py`.

---

## 4. Frontend (QuotationTab)

1. **Import**: `+ Import Excel (.xlsx)` button beside `+ New quotation` (tab header) → file picker → POST → invalidate queries → select the new quotation. `media.upload`-level roles only (viewer disabled via existing permission helpers).
2. **Two download buttons** on each quotation card (next to Issue/Revise actions), using the existing `api.download(path, filename)` helper:
   - **General Quotation** → `/quotations/{id}/export?variant=general`
   - **Detailed Quotation** → `?variant=detailed`; disabled + tooltip "Upload the working Excel first" when `has_source_file=false`.
3. **Attach later** (manual quotes): small "Upload working file (.xlsx)" action per quotation → media upload with `entity_type=quotation` → flips `has_source_file`.
4. Run `npm run codegen` (orval) after backend routes; gates: `tsc -b`, `oxlint`, `vite build`.

---

## 5. Tests

Backend (pytest) — **synthetic house-format fixture built by a test helper; the real client file is never committed**:

- **Import**: happy path (header fields, multi-line items, terms, ref, totals recomputed, attachment created, QT number assigned); total mismatch → 422; non-xlsx → 422; >20 MB → 422; viewer role → 403.
- **Export general**: open result with openpyxl → assert `A5=QUOTATION`, `C6` client, `F6` ref, `A11` table header, item row `A13="1.)"` + D sub-lines, `E33`/`F33` total value **and** the ₱ number format, terms rows `A34…C36`, signature names `A40`/`E40`, caption `A63`, `H4` annotation, print area `A1:F63`.
- **Export detailed**: no source → 409; with source → `sha256(response) == sha256(upload)` (byte-identical).
- **Money**: Decimal HALF_UP line rounding; export totals == DB snapshot totals.
- **Parity harness** (dev-only, not committed): `parity_check.py` diffs a generated sheet against the real reference cell-by-cell — values, fonts, alignment, number formats, borders, row heights, column widths, merges, image anchors, page setup, `H4`. Both reference files currently report **0 diffs** (file 2 differs only in its hand-dragged caption row height, 27.0 vs 24.75 pt — the same caption text has different heights in the two files, so no rule exists).

Gates: `pytest -q` · `ruff check app tests` · `tsc -b` · `oxlint` · `vite build`.

---

## 6. Delivery phases

| # | Scope | Outcome |
|---|---|---|
| 1 | Migration + schemas + openpyxl dep + DATA_MODEL.md | ✅ Data ready |
| 2 | Parser + import endpoint + attachment + tests | ✅ Upload works end-to-end |
| 3 | General generator + detailed passthrough + tests | ✅ Both variants downloadable via API |
| 4 | Frontend buttons + import + orval regen + gates | ⏳ UI complete |
| 5 | Visual parity pass: generated General vs reference file side-by-side (user eyeballs), tune styles | ✅ Automated parity = 0 diffs on both reference files; user eyeball still welcome |
| 6 | Commit(s) + push | ⏳ Delivered |

---

## 7. Risks / notes

- **Style parity** is now verified automatically (phase 5) — 0 diffs across values, styles, borders, heights, widths, merges, image anchors, page setup and `H4` on both reference files. Two known, unavoidable deviations: the caption row height on file 2 (hand-dragged, same text → different height), and the exact EMU offsets of the two signature images (also hand-dragged per file).
- **General is single-sheet.** The reference has a second sheet (`Takeoff vs 3D Model`) — it is internal and lives only in the Detailed export.
- **Blank description-line heights** (15.6 / 15.75 pt) are reproduced from the reference by position (first blank in an item / later blanks); the reference has no rule for a third blank, which reuses 15.75.
- Real quotation workbooks (client data, internal margins) **stay out of git**; tests use a synthetic fixture.
- `client_ref_no` is **not** unique-constrained (client-style refs may repeat across clients).
- Sheet 2 and internal pricing live only in Detailed (original file) — General never leaks margins.
- Excel temp locks (`~$*.xlsx`) rejected on upload.
- The `M/N` name columns (Carlo, Hil, Justine…) and pricing notes in the reference are internal annotations — they live only in the original file, never in generated output.
