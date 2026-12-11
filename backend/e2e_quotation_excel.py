"""Live E2E #4: quotation Excel import -> General / Detailed export round trip.

Uploads the authoritative reference workbook `CORRECT FORMAT.xlsx` into a
dedicated E2E client + project, then downloads both export variants and
verifies the generated General sheet against the house format: title, header
block, VAT-inclusive total + `VAT Included`, terms, signature block, figure
anchor at column C (true-aspect ext), `H{N+2}` annotation, print area
`A1:F73`. The Detailed variant must be byte-identical to the upload.

Idempotent: reuses the E2E client / project / quotation on later runs.

Credentials come from the environment — never hardcode them:
    $env:E2E_PASSWORD = "…"   (optionally E2E_EMAIL, defaults to the demo admin)
Reference workbook (override with E2E_REFERENCE), export dump dir: E2E_OUT.
"""

import hashlib
import io
import os
import sys
import tempfile
from pathlib import Path

import httpx
from openpyxl import load_workbook

BASE = "http://127.0.0.1:8000/api/v1"
XLSX_MEDIA = (
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
)

EMAIL = os.environ.get("E2E_EMAIL", "admin@metalpro.ph")
PASSWORD = os.environ.get("E2E_PASSWORD")
if not PASSWORD:
    sys.exit("E2E_PASSWORD is not set — export it before running this script.")

REFERENCE = Path(os.environ.get(
    "E2E_REFERENCE",
    r"C:\R J TAYAM\QOUTATIONS\DECEMBER\CJOY\REFERENCES\CORRECT FORMAT.xlsx",
))
if not REFERENCE.is_file():
    sys.exit(f"reference workbook not found: {REFERENCE}")
OUT_DIR = Path(os.environ.get("E2E_OUT", tempfile.gettempdir()))

CLIENT_NAME = "C-JOY Poultry Meats Production, Inc."
SUBJECT = "Waste bin in coops washer area"
CLIENT_REF = "CJ2026-Q076"
EXPECTED_FILENAME = "CJ2026-Q076_Waste_bin_in_coops_washer_area.xlsx"

r = httpx.post(
    f"{BASE}/auth/login",
    json={"email": EMAIL, "password": PASSWORD},
    timeout=30,
)
r.raise_for_status()
H = {"Authorization": f"Bearer {r.json()['access_token']}"}
print("login OK")

# --- ensure the E2E client (its live address feeds the export header) -----
clients = httpx.get(
    f"{BASE}/clients", headers=H, params={"limit": 500}, timeout=30
).json()
client = next((c for c in clients if c["name"] == CLIENT_NAME), None)
if client is None:
    res = httpx.post(
        f"{BASE}/clients",
        headers=H,
        json={
            "name": CLIENT_NAME,
            "address_line1": "Sto. Tomas-Lipa Road, Brgy. Sta. Teresita",
            "city": "Sto. Tomas",
            "region": "Batangas",
        },
        timeout=30,
    )
    res.raise_for_status()
    client = res.json()
    print(f"client created: {client['client_code']}")
else:
    print(f"client reused: {client['client_code']}")

# --- ensure the E2E project ---------------------------------------------
projects = httpx.get(
    f"{BASE}/projects",
    headers=H,
    params={"client_id": client["id"], "limit": 500},
    timeout=30,
).json()
project = next((p for p in projects if p["subject"] == SUBJECT), None)
if project is None:
    res = httpx.post(
        f"{BASE}/projects",
        headers=H,
        json={"client_id": client["id"], "subject": SUBJECT},
        timeout=30,
    )
    res.raise_for_status()
    project = res.json()
    print(f"project created: {project['project_code']}")
else:
    print(f"project reused: {project['project_code']}")

# --- ensure the imported quotation (client_ref_no is the idempotency key) -
rows = httpx.get(
    f"{BASE}/quotations",
    headers=H,
    params={"project_id": project["id"], "limit": 500},
    timeout=30,
).json()
quotation = None
for row in rows:  # list rows omit client_ref_no -> fetch details
    detail = httpx.get(
        f"{BASE}/quotations/{row['id']}", headers=H, timeout=30
    ).json()
    if detail.get("client_ref_no") == CLIENT_REF:
        quotation = detail
        break
if quotation is None:
    res = httpx.post(
        f"{BASE}/quotations/import",
        headers=H,
        params={"project_id": project["id"]},
        files={
            "file": (
                REFERENCE.name,
                REFERENCE.read_bytes(),
                XLSX_MEDIA,
            )
        },
        timeout=60,
    )
    res.raise_for_status()
    quotation = res.json()
    print(f"imported: {quotation['quotation_no']}")
else:
    print(f"quotation reused: {quotation['quotation_no']}")
assert quotation["has_source_file"] is True

# --- General export: house format ----------------------------------------
res = httpx.get(
    f"{BASE}/quotations/{quotation['id']}/export",
    headers=H,
    params={"variant": "general"},
    timeout=60,
)
res.raise_for_status()
disposition = res.headers.get("content-disposition", "")
assert f'filename="{EXPECTED_FILENAME}"' in disposition, disposition
wb = load_workbook(io.BytesIO(res.content))
assert wb.sheetnames == ["Sheet1"]
ws = wb.active

# letterhead + title
assert sorted(str(m) for m in ws.merged_cells.ranges) == ["A4:F4", "E1:F3"]
assert ws["A4"].value == "QUOTATION"
assert ws["A4"].font.name == "Arial Black" and ws["A4"].font.size == 16
assert ws["A4"].font.bold and ws["A4"].font.color.rgb == "FFFF0000"
assert ws["A4"].alignment.horizontal == "center"
assert ws.row_dimensions[1].height == 24 and ws.row_dimensions[4].height == 21

# header block (rows 5-9)
assert ws["C5"].value == CLIENT_NAME and ws["C5"].font.bold
assert ws["E5"].value == "Ref No:" + " " * 13
assert ws["F5"].value == CLIENT_REF
assert ws["C6"].value == "Sto. Tomas-Lipa Road, Brgy. Sta. Teresita,"
assert ws["C7"].value == "Sto. Tomas, Batangas"
assert ws["F6"].value == "Dec. 08, 2026" and ws["F6"].number_format == "d-mmm-yy"
assert ws["A8"].value == "Attention:" and ws["C8"].value == "Engr. Reynald Ramos"
assert ws["A9"].value is None and ws["C9"].value is None  # no CC in the file
assert ws["F8"].font.name == "Tahoma" and ws["F8"].font.color.rgb == "FF222222"
assert ws["D5"].font.name == "Arial" and ws["D5"].font.bold

# table header + item block (14 description lines -> closure 26, total 27)
assert [ws.cell(row=10, column=c).value for c in range(1, 7)] == [
    "ITEM", "QTY", "UNIT", "PROJECT DESCRIPTION", "UNIT PRICE", "AMOUNT",
]
assert ws["C11"].border.left is None  # spacer C carries no border
assert ws["A12"].value == "1.)" and ws["B12"].value == 1 and ws["C12"].value == "lot"
assert ws["D12"].value == "Fabrication of Waste Bin in Coops Washer Area"
assert ws["D12"].font.bold
assert ws["D13"].value is None and ws.row_dimensions[13].height == 15.6
assert ws["D17"].value is None and ws.row_dimensions[17].height == 15.75
assert ws["D18"].value == "Materials:" and ws["D18"].font.bold
assert ws["D25"].value == "Consumables"
assert ws["E12"].value == 133900 and ws["F12"].value == 133900
for col in "ABCDEF":  # closure row closes all six columns
    assert ws[f"{col}26"].border.bottom.style == "thin"

# totals: VAT-inclusive + `VAT Included`
assert ws["E27"].value == "Total Amount" and ws["E27"].font.bold
assert ws["F27"].value == 149968  # 133,900 × 1.12
assert "₱" in ws["F27"].number_format
assert ws["F28"].value == "VAT Included" and ws["F28"].font.bold
assert ws["E28"].value is None and ws["E28"].font.bold

# terms (no `VAT Excluded`)
assert ws["A29"].value == "Lead Time:" and ws["C29"].value == "11 Days"
assert ws["A30"].value == "Payment:" and ws["C30"].value == "30 Days"
assert ws["A31"].value == "Validity:" and ws["C31"].value == "90 Days"
assert ws["F29"].value is None and ws["F31"].value is None

# house signature block
assert ws["A33"].value == "Prepared By:" and ws["E33"].value == "Noted by:"
assert ws["A35"].value == "Ms. Teng Donato" and ws["A35"].font.bold
assert ws["E35"].value == "Elmer E. Donato" and ws["E35"].font.bold
assert ws["A36"].value == "Technical Sales Representative"
assert ws["E36"].value == "Gen. Manager"

# on-screen annotation; internal pricing never leaked
assert ws["H29"].value == f"{SUBJECT.upper()} - Materials"
assert ws["H29"].fill.fgColor.theme == 3
assert abs(ws["H29"].fill.fgColor.tint - 0.7998901333658864) < 1e-9
assert ws["H40"].value is None and ws["H4"].value is None

# images: logo at A1, both signatures on total+5, figure at column C
anchors = {
    (i.anchor._from.col, i.anchor._from.row): (
        i.anchor.ext.cx, i.anchor.ext.cy
    )
    for i in ws._images
}
assert anchors[(0, 0)] == (2436480, 813249)  # 3:1 document logo
assert anchors[(0, 32)] == (810791, 400873)  # prepared-by signature
assert anchors[(4, 32)] == (859467, 261731)  # noted-by signature
assert anchors[(2, 37)] == (4546643, 6448425)  # figure, true aspect of 1444x2048

# page setup: print area ends on figure end + 2 (reference: A1:F73)
assert ws.print_area == "'Sheet1'!$A$1:$F$73"
assert ws.page_setup.orientation == "portrait" and ws.page_setup.paperSize == 9
assert ws.page_margins.left == 0.15 and ws.page_margins.right == 0.0
print(f"general export OK: {EXPECTED_FILENAME} ({len(res.content)} bytes)")

# --- Detailed export: byte-identical original ----------------------------
res = httpx.get(
    f"{BASE}/quotations/{quotation['id']}/export",
    headers=H,
    params={"variant": "detailed"},
    timeout=60,
)
res.raise_for_status()
same = hashlib.sha256(res.content).hexdigest() == hashlib.sha256(
    REFERENCE.read_bytes()
).hexdigest()
assert same, "detailed export is not byte-identical to the uploaded file"
print(f"detailed export OK: sha256 matches ({len(res.content)} bytes)")

# --- dump the General sheet for eyeballing --------------------------------
OUT_DIR.mkdir(parents=True, exist_ok=True)
dump = OUT_DIR / "e2e_general_export.xlsx"
dump.write_bytes(httpx.get(
    f"{BASE}/quotations/{quotation['id']}/export",
    headers=H,
    params={"variant": "general"},
    timeout=60,
).content)
print(f"general sheet saved: {dump}")

print("E2E #4 OK")
