"""Live E2E #2: award a quotation, create a billing, fetch its PDF.

Idempotent: reuses an existing accepted baseline quotation / live progress
billing for the first project so it can be re-run safely.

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
H = {"Authorization": f"Bearer {r.json()['access_token']}"}
print("login OK")

projects = httpx.get(f"{BASE}/projects", headers=H, timeout=30).json()
pid = projects[0]["id"]
print("project:", projects[0]["project_code"],
      "| status:", projects[0]["status"])

# --- baseline quotation (create + issue + accept, or reuse) ---
quotations = httpx.get(f"{BASE}/quotations", headers=H,
                       params={"project_id": pid}, timeout=30).json()
baseline = next(
    (q for q in quotations
     if q.get("is_approved_baseline") and q["status"] == "accepted"),
    None,
)
if baseline:
    print("quotation: reusing", baseline["quotation_no"])
else:
    q = httpx.post(f"{BASE}/quotations", headers=H, json={
        "project_id": pid,
        "items": [{
            "description": "Fabricate and install warehouse canopy",
            "qty": "10", "unit": "pcs", "unit_price": "1000.00",
        }],
    }, timeout=30)
    q.raise_for_status()
    qid = q.json()["id"]
    print("quotation:", q.json()["quotation_no"])
    for action in ("issue", "accept"):
        resp = httpx.post(f"{BASE}/quotations/{qid}/{action}", headers=H,
                          json={}, timeout=30)
        resp.raise_for_status()
        print(f"  {action}: ok")

# --- progress billing (create, or reuse an existing one) ---
billings = httpx.get(f"{BASE}/billings", headers=H,
                     params={"project_id": pid}, timeout=30).json()
billing = next(
    (b for b in billings if b["billing_type"] == "progress"
     and b["status"] != "void"),
    None,
)
if billing:
    print("billing: reusing", billing["billing_no"],
          "| status:", billing["status"])
else:
    b = httpx.post(f"{BASE}/billings", headers=H, json={
        "project_id": pid,
        "billing_type": "progress",
        "billing_date": "2026-12-01",
        "percentage_accomplished": "40",
        "items": [{
            "line_no": 1,
            "period_qty": "4",
            "period_acc_percent": "40",
            "period_amount": "4000.00",
        }],
    }, timeout=30)
    b.raise_for_status()
    billing = b.json()
    print("billing:", billing["billing_no"],
          "| contract lines:", len(billing["items"]))
    # POST must serialize cleanly (regression: MissingGreenlet on payments)
    assert billing["payments"] == []
    assert len(billing["items"]) >= 1

bid = billing["id"]

# --- issue (freeze snapshots) if still draft ---
if billing["status"] == "draft":
    resp = httpx.post(f"{BASE}/billings/{bid}/issue", headers=H, json={},
                      timeout=30)
    resp.raise_for_status()
    issued = resp.json()
    print("  issued:", issued["status"], "| subtotal:", issued["subtotal"],
          "| net:", issued["net_amount"])
    assert issued["payments"] == []
    billing["status"] = issued["status"]

# --- approve if issued (finance step) ---
if billing["status"] == "issued":
    resp = httpx.post(f"{BASE}/billings/{bid}/approve", headers=H, json={},
                      timeout=30)
    resp.raise_for_status()
    print("  approved:", resp.json()["status"])

# --- PDF ---
resp = httpx.get(f"{BASE}/billings/{bid}/pdf", headers=H, timeout=120)
resp.raise_for_status()
assert resp.content.startswith(b"%PDF"), "not a PDF"
print(f"billing pdf: {len(resp.content)} bytes  "
      f"{resp.headers.get('content-disposition')}")

print("E2E #2 OK")
