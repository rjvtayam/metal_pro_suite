# PLAN — Quotation Excel: Import + General / Detailed Export

Status: **IMPLEMENTED — phases 1–3 done; General export verified cell-by-cell (values, styles, borders, heights, widths, merges, image anchors, page setup) against the authoritative reference**
Reference file: `C:\R J TAYAM\QOUTATIONS\DECEMBER\CJOY\REFERENCES\CORRECT FORMAT.xlsx` — single sheet `Sheet1`, print area `A1:F73`
Superseded: the DAIHO working files `DLG-2026-Q049_*.xlsx` (their layout is no longer authoritative)

> **Layout revision (10 Dec 2026):** `CORRECT FORMAT.xlsx` (CJOY) now defines the house format. Compared with the previously documented DAIHO layout: the title moved to `A4:F4` (**Arial Black 16 bold `FFFF0000`**, not Calibri 16), the header block runs rows 5–9 with the client address on two rows (`C6`/`C7`, line 1 keeps the trailing comma) and the CC printed only when present, the table header sits on row 10, the printed total is **VAT-inclusive** (`subtotal × 1.12`) followed by a `VAT Included` row, terms sit on total+3..5 with **no `VAT Excluded`**, the signature box closes on total+9 with both positions printed (`Technical Sales Representative` / `Gen. Manager`), the photo anchors at **column C** on total+11 fitted into a 5.48"×7.05" box, and the on-screen annotation moved from `H4` to `H{total+2}`. Older notes mentioning `E2:F2 QUOTATION`, a header on row 9, a total on `F28`, a caption on `A58`/`A63` or an annotation in `H4` are void.

---

## 1. What the reference file contains

One sheet — the DAIHO-era `Takeoff vs 3D Model` sheet is gone:

| Sheet | Content | Audience |
|---|---|---|
| `Sheet1` | **Customer quotation** rows 1–73 (print area `A1:F73`) + internal pricing notes `H30`–`H61` (columns H–T, outside the print area) + 3 images | Mixed |

### 1.1 Customer block map (the "General Quotation" layout)

`N` = the blank row that closes the item table (row 26 for the reference's single 14-line item), so the total lands on `N+1`.

| Cell(s) | Content | Example |
|---|---|---|
| `E1:F3` (merged) | Company address block — Calibri **8**, right/center, wrapped, thin box | Block 35, Lot 16, Seattle St. … |
| image at `A1` | Logo — OneCellAnchor `(0,0)`; reference ext `3581400×895350` (their 4:1 logo). We embed `mpro_document_logo.png` at its true 3:1 → `2436480×813249` | |
| `A4:F4` (merged) | `QUOTATION` — **Arial Black 16 bold `FFFF0000`**, center/center; row height 21 | QUOTATION |
| `A5` / `C5` | `Customer:` / client name (**bold**); `B5:E5` carry top borders; `D5` Arial 10 bold | C-JOY Poultry Meats Production, Inc. |
| `C6` / `C7` | Client address on two rows — split at the comma nearest the midpoint; line 1 keeps the trailing comma (reference `C6` ends in `,`) | Sto. Tomas-Lipa Road, Brgy. Sta. Teresita, / Sto. Tomas, Batangas |
| `E5` / `F5` | `Ref No:` + 13 spaces (accounting fmt) / client-style ref, right + top border | CJ2026-Q076 |
| `E6` / `F6` | `Date:` (accounting) / issue date — left aligned, `d-mmm-yy`, right border | Dec. 08, 2026 |
| `A8` / `C8` | `Attention:` / person (**bold**); `F8` Tahoma 10 bold `FF222222` + right border | Engr. Reynald Ramos |
| `A9` / `C9` | `CC:` + person — **printed only when the quotation has a CC**; otherwise the row stays blank and bordered exactly like the reference (its `A9`/`C9` are empty, `F9` Tahoma) | |
| Row 10 | `ITEM \| QTY \| UNIT \| PROJECT DESCRIPTION \| UNIT PRICE \| AMOUNT` — Calibri 11 bold, centered, full thin box (`F` = right/top/bottom only) | |
| Row 11 | spacer: `A`/`B` left(+right), `C` borderless, `D` left/right/top, `E` left/right, `F` right/top | |
| Row 12+ | Items: `A` = `N.)` bold centered; first description line **bold**; continuation lines regular; `…:` section headers ≤20 chars bold; blank lines kept as blank rows (heights 15.6 first / 15.75 later, `D` Calibri 12 bold); no text wrap — long lines overflow into E/F like the house file | |
| Row `N` | blank row closing the table box — **all six columns** left+right+bottom | 26 |
| Row `N+1` | `E` = `Total Amount` (bold, right, accounting, top+bottom) / `F` = **subtotal × 1.12** (reference caches `=SUM(F12:F25)*(1+12%)`) bold, ₱ format, full box; `A–D` left+right+bottom, centered | 149,968.00 |
| Row `N+2` | `F` = **`VAT Included`** (bold, center, ₱ format, full box); `E` empty bold right accounting; `A–D` left+right+bottom | VAT Included |
| Rows `N+3..5` | terms: `A` = `Lead Time:` / `Payment:` / `Validity:` (left border), `C` = value (`Validity:` left+center), `F` right border only — **no `VAT Excluded`** | 11 Days |
| Rows `N+5..9` | signature box (left edge `A`, right edge `F`): blank `+5`, `Prepared By:` (A) + `Noted by:` (E) on `+6`, blank `+7`, bold names on `+8` (A `Ms. Teng Donato` / E `Elmer E. Donato`), positions on `+9` closing the box (A `Technical Sales Representative` / E `Gen. Manager`, bottom borders) | |
| image at `C{N+11}` | figure photo — OneCellAnchor **column C**, 0-based row `N+10`; ext fitted into `5010150×6448425` EMU (5.48"×7.05") at the photo's **true aspect**, never stretched, never upscaled; band = height in 15-pt rows (34 rows for the reference photo → rows 38–71) | |
| Row `N+11+band` | figure caption (merged `A:F`) — Calibri 11 bold, center + wrap, height `12.375 × max(2, ceil(len/95))`; only when the quote carries one (the reference has **no** caption) | |
| `H{N+2}` | on-screen `{SUBJECT UPPER} - Materials` — bold, accounting fmt, fill `solid theme:3 tint:0.7998901333658864`, **outside** the print area | WASTE BIN IN COOPS WASHER AREA - Materials |

Reference (1 item, 14 description lines): `N=26`, total `27`, VAT `28`, terms `29–31`, signature `32–36`, figure `38–71`, print area `A1:F73` (figure end + 2; with a caption the area ends on the caption row).

### 1.2 Images (4 in generated output; 3 in the reference)

1. **Document logo** `mpro_document_logo.png` — OneCellAnchor `A1` `(0,0)`, true 3:1 ext `2436480×813249` (the reference stretches its own logo to `3581400×895350`)
2. **Figure photo** — the quotation's `ANNEX_PHOTO` bytes. The reference anchors `image3.jpeg` (1444×2048) at col C / 0-based row 37 with ext `5010150×6448425` (squashed to 0.777); we fit the same photo at true aspect → `4546643×6448425`, same anchor, same band
3. **Noted-by signature** `signature_elmer_donato.png` 222×64 — col E, 0-based row `N+5`, ext `859467×261731` (byte-identical extraction from the reference)
4. **Prepared-by signature** `signature_teng_donato.png` — col A, 0-based row `N+5`, ext `810791×400873`. The DAIHO reference carried both signatures; `CORRECT FORMAT.xlsx` carries only the noted-by one — we keep both so the confirmed house block (`Prepared By: Ms. Teng Donato` / `Noted by: Elmer E. Donato`) is signed on both sides.

### 1.3 Format spec (for byte-faithful generation)

- **Column widths** (character units): `A 5.7109375 · B 5.28515625 · C 7.28515625 · D 53.5703125 · E 14.28515625 · F 15.7109375 · G 17.7109375 · H 62.7109375`; sheet `baseColWidth 8`, `defaultColWidth 8.7109375`, `defaultRowHeight 15`
- **Row heights** — non-default only: `1–3 = 24`, `4 = 21`, blank description lines `15.6` (first) / `15.75` (later), caption `12.375 × max(2, ceil(len/95))` (≥ 24.75)
- **Fonts**: Calibri 8 (address box), Calibri 11 regular/bold (everything else), Calibri 12 bold (blank description rows, `D` only), **Arial Black 16 bold `FFFF0000` (title)**, Arial 10 (`D6`/`D7`), Arial 10 bold (`D5`), Tahoma 10 bold `FF222222` (`F8`/`F9`)
- **Borders**: thin only. Left edge = column A (column E for the letterhead box), right edge = column F. Header box top = row 5; table box rows 10→N (header `F` has no left edge, spacer row 11 partial); closure row N closes all six columns; total + VAT rows box `A–F`; terms and signature rows carry only the left (`A`) / right (`F`) edges
- **Alignment**: title center/center; header labels left/top; table header center; `N.)` center/center; first description line left/center; `Total Amount` right; `VAT Included` center; caption center + wrap
- **Number formats**: accounting `_(* #,##0.00_);…` on `E5/F5`, `E6/F6`, header `E/F`, item `D/E/F`, `Total Amount`, terms `F`; ₱ accounting `_-[$₱-464]* #,##0.00_-;…` on `F{N+1}` and `F{N+2}`; `d-mmm-yy` on `F6`/`F7`
- **Page**: portrait A4 (paper 9), 300 dpi, `fitToPage`, margins L 0.15 / R 0.0 / T 0.25 / B 0.5 / header & footer 0.511811023622047, print area `A1:F{last}` (reference `A1:F73`)
- **Merges**: `E1:F3`, `A4:F4`, plus `A{caption}:F{caption}` when a caption exists (the reference merges only the first two)
- **Values, not formulas**: the reference caches `=SUM(F12:F25)*(1+12%)` etc.; openpyxl-written formulas have no cached value, so we write the computed `Decimal` (HALF_UP, 2 dp) at the cell-write boundary

### 1.4 Internal working region (never exported)

`H30`–`H61` (columns H–T): material takeoff lines, shearing/bending/labor totals, the pricing chain (`qoutation → 5% discount → expenses → Rene 10% → overhead 1% → VAT 12% → profit`). Job-specific formulas — **never read, never serialized, never leave the server** (this is why Detailed = the original file).

---

## 2. Decisions (confirmed with user)

1. **General Quotation** button → generated customer-facing sheet only, in the exact house format above (letterhead, header block, items table, VAT-inclusive total, terms, Prepared By, figure if available).
2. **Detailed Quotation** button → the **original uploaded workbook, byte-identical** (customer sheet + pricing chain + any second sheet).
3. **Import path**: upload the working `.xlsx` → system parses the customer block → creates the quotation → stores the original file as an attachment (feeds Detailed).
4. **Ref No** on exported documents = the **client-style ref** (`DLG-2026-Q049`) in a new optional field; canonical `QT-2026-0001-R1` stays on records/API/URLs.
5. **Reference format answers**: noted-by position `Gen. Manager`; prepared-by position `Technical Sales Representative`; CC row prints only when a CC exists; the `H{N+2}` annotation matches the reference fill exactly.

---

## 3. Backend design

### 3.1 Data model — one migration (from head `22ebf88e437b`)

New nullable snapshot columns on `quotations` (document-header snapshot, consistent with issue-snapshot guardrail):

| Column | Type | Source | Notes |
|---|---|---|---|
| `client_ref_no` | VARCHAR(60) | file `F5` | shown as `Ref No:` on export |
| `client_attention` | VARCHAR(120) | file `C8` | |
| `client_cc` | VARCHAR(120) | file `C9` | |
| `lead_time_text` | VARCHAR(200) | file `C29` | e.g. "11 Days" |
| `payment_terms` | VARCHAR(200) | file `C30` | shown verbatim on export (no invented default) |
| `validity_terms` | VARCHAR(300) | file `C31` | shown verbatim on export (no invented default) |
| `figure_caption` | VARCHAR(500) | first `Figure …` text below the figure | re-printed under the figure on export (the reference carries none) |

- Extend `QuotationCreate` / `QuotationUpdate` / `QuotationOut` (+ `has_source_file: bool` on Out for the UI).
- Update `docs/DATA_MODEL.md` (authoritative spec).
- Optional enhancement: parse "6 months" from validity → set `valid_until = issue_date + 6 months`.

### 3.2 Dependency

`openpyxl` added to backend requirements (already installed in `.venv` for analysis).

### 3.3 Import — `POST /api/v1/quotations/import?project_id={uuid}` (multipart)

RBAC `quotation.write`. File limits: `.xlsx` magic (PK zip), ≤ 20 MB (media cap), `~$` lock files rejected.

Parser `app/modules/quotations/excel_import.py` — **label-driven**, so both the reference layout (labels on rows 5–9) and older working files parse:

1. Load `data_only=True` (cached values).
2. Header: locate labels (`Customer:`, `Ref No:`, `Date:`, `Attention:`, `CC:`) → fields; the client address is read from the row below the customer row in the label column + 2 (`C6`, continuation `C7` in the reference) and joined comma-aware (line 1's trailing comma is preserved); dates parsed `Dec. 08, 2026`-style (multiple formats).
3. Items: col A matches `^\d+\.\)$` = main row (qty B, unit C, unit price E); following D-only rows append to description as `\n` sub-lines, blank rows inside the block become empty lines (cap 2000 chars — schema limit).
4. Money: `Decimal(str(value)).quantize(0.01)`; recompute `amount = qty × unit_price` **HALF_UP in Python** — never trust the file.
5. **Integrity check**: Σ recomputed amounts vs the workbook's cached total cell (`F{total row}` — `F27` for the reference). House totals are VAT-inclusive, so **either** the net Σ **or** Σ×1.12 must match within ₱0.01 (`149,968 = 133,900×1.12` — the reference's cached formula); mismatch against both → `422` quoting both figures (protects against stale caches/edited formulas).
6. Terms rows by label (`Lead Time:`, `Payment:`, `Validity:`) below the total.
7. Create through existing `service.create_quotation` → QT number from sequence, audit entry, SSE event all fire as today.
8. Store original bytes via media service → attachment `entity_type=quotation`, `kind=SUPPORTING` (this is what drives `has_source_file` and the Detailed export).
9. Extract the figure image (anchor at/below 0-based row 37 — below both layouts' signature rows — largest wins) + caption (first `Figure …` text below the total) → attachment `kind=ANNEX_PHOTO`, so General export re-embeds them.
10. Errors: `422` with cell references ("row 11: missing unit price").

### 3.4 Export — `GET /api/v1/quotations/{id}/export?variant=general|detailed`

RBAC `quotation.read`. Response `Content-Disposition` attachment.

- **`variant=general`** → `app/modules/quotations/excel_export.py` builds the customer sheet from the format spec (§1.1/§1.3) + quotation/project/client data.
  - **Values, not formulas**: openpyxl-written formulas have no cached values → blank in browser/preview apps. All totals computed in `Decimal` in Python; write as `int`/`float(quantized)` only at the final cell-write boundary (presentation only — guardrail otherwise holds).
  - The printed **total is the snapshot `total_amount`** (VAT-inclusive) with the `VAT Included` row under it; when no snapshot exists the builder computes `subtotal × 1.12` HALF_UP.
  - Assets embedded from `app/shared/templates/`: `mpro_document_logo.png` (A1, 3:1 — the canonical document logo), `signature_teng_donato.png` (Prepared By), `signature_elmer_donato.png` (Noted by) — signatures are byte-identical extractions from the reference workbook; house positions `Technical Sales Representative` / `Gen. Manager`.
  - Figure block re-embedded from the quotation's `ANNEX_PHOTO` attachment at **column C, total+11**, fitted at the photo's true aspect into the reference box `5010150×6448425` EMU (never stretched, never upscaled); the band is the photo height in 15-pt rows, which places the caption (when present) and the print-area end (reference: rows 38–71 → `A1:F73`).
  - **Descriptions are written one spreadsheet row per line** — the parser flattens in-cell newlines and row boundaries identically, so the original cell grouping cannot be recovered; blank lines are preserved as blank rows (15.6 / 15.75 pt).
  - Column D is **not** wrapped (the reference never wraps); long lines overflow into the empty E/F cells exactly as they do in the house file.
  - `H{total+2}` = `{SUBJECT UPPER} - Materials` — on-screen annotation with the reference's theme fill, outside the print area; the estimator's internal pricing (`H30`+, any second sheet) is never read or written.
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

- **Import**: happy path (header fields, multi-line items, terms, ref, totals recomputed, attachment created, QT number assigned); VAT-inclusive total accepted (`Σ×1.12` matches the cache); two-line address joined; total mismatch → 422; non-xlsx → 422; >20 MB → 422; viewer role → 403.
- **Export general**: open result with openpyxl → assert `A4=QUOTATION` (Arial Black 16 `FFFF0000`), `C5` client, `F5` ref, `A8/C8` attention, `A9/C9` CC, `A10` table header, item `A12="1.)"` + D sub-lines, `E20`/`F20` total value **and** the ₱ number format, `F21` `VAT Included`, terms rows `A22…C24`, signature block `A26/E26` + names `A28/E28` + positions `A29/E29`, caption `A65` (34-row photo band), figure anchor **col C / row 30 (0-based)** with ext `5010150×6448425`, `H22` annotation with the theme fill, print area `A1:F65`; without a figure the sheet shortens to caption `A31` / print area `A1:F31`.
- **Export detailed**: no source → 409; with source → `sha256(response) == sha256(upload)` (byte-identical).
- **Money**: Decimal HALF_UP line rounding; export totals == DB snapshot totals.
- **Parity harness** (dev-only, not committed): diffs a generated sheet against the real `CORRECT FORMAT.xlsx` cell-by-cell — values, fonts, alignment, number formats, borders, row heights, column widths, merges, image anchors, page setup, `H{N+2}`. Result: **0 structural diffs in rows 1–40**; the only differences are content (different quotation text), formula-vs-value (by design), and three empty-cell alignment residues in the reference (invisible). Intentional deviations: our 3:1 document logo, the extra prepared-by signature (theirs has only the noted-by one), and the figure's true-aspect width (the reference squashes its photo).

Gates: `pytest -q` · `ruff check app tests` · `tsc -b` · `oxlint` · `vite build`.

---

## 6. Delivery phases

| # | Scope | Outcome |
|---|---|---|
| 1 | Migration + schemas + openpyxl dep + DATA_MODEL.md | ✅ Data ready |
| 2 | Parser + import endpoint + attachment + tests | ✅ Upload works end-to-end |
| 3 | General generator + detailed passthrough + tests | ✅ Both variants downloadable via API |
| 4 | Frontend buttons + import + orval regen + gates | ✅ UI complete |
| 5 | Visual parity pass: generated General vs `CORRECT FORMAT.xlsx` (structure + figure geometry) | ✅ 0 structural diffs; figure anchor/band/print area match |
| 6 | Commit(s) + push | ✅ Delivered |

---

## 7. Risks / notes

- **Style parity** is verified automatically against `CORRECT FORMAT.xlsx` — 0 structural diffs across values, styles, borders, heights, widths, merges, image anchors, page setup and the `H{N+2}` annotation. Known, intentional deviations: formula→value writes, the 3:1 document logo (theirs is 4:1), the extra prepared-by signature, and the figure width (true aspect vs their stretch). The reference also carries three invisible empty-cell alignment residues we don't copy.
- **General is single-sheet.** Any second sheet in a working file is internal and lives only in the Detailed export.
- **Blank description-line heights** (15.6 / 15.75 pt) are reproduced from the reference by position (first blank in an item / later blanks); the reference has no rule for a third blank, which reuses 15.75.
- **Figure band** = photo height in 15-pt rows, so the caption and print area follow the photo (reference photo → 34 rows, `A1:F73`). Photos are never stretched or upscaled.
- Real quotation workbooks (client data, internal margins) **stay out of git**; tests use a synthetic fixture.
- `client_ref_no` is **not** unique-constrained (client-style refs may repeat across clients).
- Sheet 2 and internal pricing (`H30`+, columns H–T) live only in Detailed (original file) — General never leaks margins.
- Excel temp locks (`~$*.xlsx`) rejected on upload.
- The `M/N` name columns and pricing notes in the reference are internal annotations — they live only in the original file, never in generated output.
