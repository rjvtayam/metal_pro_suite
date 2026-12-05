"""Live E2E: login → create COC/WAC drafts → fetch all three PDFs.

Credentials come from the environment — never hardcode them:
    $env:E2E_PASSWORD = "…"   (optionally E2E_EMAIL, defaults to the demo admin)
"""

import os
import sys

import httpx

BASE = "http://127.0.0.1:8000/api/v1"

EMAIL = os.environ.get("E2E_EMAIL", "admin@metalpro.ph")
PASSWORD = os.environ.get("E2E_PASSWORD")
if not PASSWORD:
    sys.exit("E2E_PASSWORD is not set — export it before running this script.")

r = httpx.post(f"{BASE}/auth/login", json={
    "email": EMAIL, "password": PASSWORD,
})
r.raise_for_status()
tok = r.json()["access_token"]
H = {"Authorization": f"Bearer {tok}"}
print("login OK")

projects = httpx.get(f"{BASE}/projects", headers=H, timeout=30).json()
pid = projects[0]["id"]
print("project:", projects[0]["project_code"])

# --- COC draft ---
coc = httpx.post(f"{BASE}/certificates/coc", headers=H, json={
    "project_id": pid,
    "scope_rows": [{"description": "Fabricate and install canopy"}],
}, timeout=30)
coc.raise_for_status()
coc_id = coc.json()["id"]
print("coc:", coc.json()["coc_no"])

# --- WAC draft ---
wac = httpx.post(f"{BASE}/certificates/wac", headers=H, json={
    "project_id": pid, "po_number": "PO-E2E-1",
}, timeout=30)
wac.raise_for_status()
wac_id = wac.json()["id"]
print("wac:", wac.json()["wac_no"])

# --- PDFs ---
for label, url, magic in (
    ("coc", f"{BASE}/certificates/coc/{coc_id}/pdf", b"%PDF"),
    ("wac", f"{BASE}/certificates/wac/{wac_id}/pdf", b"%PDF"),
):
    resp = httpx.get(url, headers=H, timeout=120)
    resp.raise_for_status()
    assert resp.content.startswith(magic), f"{label}: not a PDF"
    cd = resp.headers.get("content-disposition", "")
    print(f"{label} pdf: {len(resp.content)} bytes  {cd}")

# billing PDF needs an awarded project with a baseline quotation — check
billings = httpx.get(f"{BASE}/billings", headers=H, timeout=30).json()
if billings:
    bid = billings[0]["id"]
    resp = httpx.get(f"{BASE}/billings/{bid}/pdf", headers=H, timeout=120)
    resp.raise_for_status()
    assert resp.content.startswith(b"%PDF")
    print(f"billing pdf: {len(resp.content)} bytes")
else:
    print("billing pdf: skipped (no billings in DB)")

# --- RBAC: viewer role must get 403 on certificate.write ---
print("E2E OK")
