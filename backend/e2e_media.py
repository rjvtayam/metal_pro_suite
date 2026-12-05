"""Live E2E #3: upload -> presigned serve -> COC before-photo -> PDF -> links.

Idempotent: always picks the current draft COC and replaces its scope rows
(draft-only full replacement).

Credentials come from the environment — never hardcode them:
    $env:E2E_PASSWORD = "…"   (optionally E2E_EMAIL, defaults to the demo admin)
"""

import io
import os
import sys

import httpx
from PIL import Image

BASE = "http://127.0.0.1:8000/api/v1"
ROOT = "http://127.0.0.1:8000"

EMAIL = os.environ.get("E2E_EMAIL", "admin@metalpro.ph")
PASSWORD = os.environ.get("E2E_PASSWORD")
if not PASSWORD:
    sys.exit("E2E_PASSWORD is not set — export it before running this script.")

r = httpx.post(
    f"{BASE}/auth/login",
    json={"email": EMAIL, "password": PASSWORD},
    timeout=30,
)
r.raise_for_status()
H = {"Authorization": f"Bearer {r.json()['access_token']}"}
print("login OK")

# --- negatives: wrong content type -> 415, oversize -> 413 ---
res = httpx.post(
    f"{BASE}/media", headers=H,
    files={"file": ("evil.html", b"<html>", "text/html")}, timeout=30,
)
assert res.status_code == 415, res.text
print("reject html upload: 415")

big = b"\x89PNG\r\n\x1a\n" + b"\x00" * (21 * 1024 * 1024)
res = httpx.post(
    f"{BASE}/media", headers=H,
    files={"file": ("big.png", big, "image/png")}, timeout=120,
)
assert res.status_code == 413, (res.status_code, res.text[:200])
print("reject oversize upload: 413")

# --- upload a real PNG (server sniffs + Pillow-verifies) ---
buf = io.BytesIO()
Image.new("RGB", (64, 48), (179, 20, 27)).save(buf, format="PNG")
png = buf.getvalue()
res = httpx.post(
    f"{BASE}/media", headers=H,
    files={"file": ("before.png", png, "image/png")}, timeout=30,
)
assert res.status_code == 201, res.text
media = res.json()
assert media["mime"] == "image/png" and media["width"] == 64
assert media["url"].startswith(f"{ROOT}/media/")
print(f"upload OK: {media['storage_key']}  {media['width']}x{media['height']}")

# --- presigned serve works, unsigned link is 401 ---
res = httpx.get(media["url"], timeout=30)
assert res.status_code == 200 and res.content == png, res.status_code
res = httpx.get(f"{ROOT}/media/{media['storage_key']}", timeout=30)
assert res.status_code == 401, res.status_code
res = httpx.get(f"{BASE}/media/{media['id']}", headers=H, timeout=30)
assert res.status_code == 200 and res.json()["id"] == media["id"]
print("serve: signed 200 / unsigned 401 / metadata 200")

# --- pick the draft COC, capture PDF image count BEFORE the photo ---
cocs = httpx.get(f"{BASE}/certificates/coc", headers=H, timeout=30).json()
coc = next(c for c in cocs if c["status"] == "draft")
detail = httpx.get(f"{BASE}/certificates/coc/{coc['id']}", headers=H, timeout=30).json()

res = httpx.get(f"{BASE}/certificates/coc/{coc['id']}/pdf", headers=H, timeout=120)
res.raise_for_status()
images_before = res.content.count(b"/Image")
print(f"coc {coc['id'][:8]}: {len(res.content)} bytes, {images_before} image XObjects")

# --- link the photo on scope row 1 (draft-only full replacement) ---
rows = [
    {k: v for k, v in row.items() if k != "id"}
    for row in detail["scope_rows"]
]
rows[0]["before_photo_id"] = media["id"]
annex = [{k: v for k, v in p.items() if k != "id"} for p in detail["annex_photos"]]
payload = {
    "subject": detail["subject"],
    "po_number": detail["po_number"],
    "issue_date": detail["issue_date"],
    "completion_date": detail["completion_date"],
    "certification_text": detail["certification_text"],
    "scope_rows": rows,
    "annex_photos": annex,
}
res = httpx.put(
    f"{BASE}/certificates/coc/{coc['id']}", headers=H, json=payload, timeout=30
)
assert res.status_code == 200, res.text
linked = res.json()["scope_rows"][0]["before_photo_id"]
assert linked == media["id"]
print(f"scope row 1 before-photo -> {linked[:8]}")

# --- unknown media id must 404, not blow up with an IntegrityError ---
bad = dict(payload)
bad["scope_rows"] = [dict(rows[0], before_photo_id=None)]
bad["scope_rows"][0]["before_photo_id"] = "00000000-0000-0000-0000-000000000001"
res = httpx.put(
    f"{BASE}/certificates/coc/{coc['id']}", headers=H, json=bad, timeout=30
)
assert res.status_code == 404, (res.status_code, res.text[:200])
print("unknown photo id: 404")

# --- polymorphic attachment link lifecycle ---
res = httpx.post(
    f"{BASE}/attachments", headers=H,
    json={
        "entity_type": "coc",
        "entity_id": coc["id"],
        "kind": "annex_photo",
        "media_id": media["id"],
    },
    timeout=30,
)
assert res.status_code == 201, res.text
link_id = res.json()["id"]

res = httpx.get(
    f"{BASE}/attachments", headers=H,
    params={"entity_type": "coc", "entity_id": coc["id"]}, timeout=30,
)
assert [x["id"] for x in res.json()] == [link_id]

res = httpx.delete(f"{BASE}/attachments/{link_id}", headers=H, timeout=30)
assert res.status_code == 204, res.status_code
res = httpx.get(
    f"{BASE}/attachments", headers=H,
    params={"entity_type": "coc", "entity_id": coc["id"]}, timeout=30,
)
assert res.json() == []
print("attachments: link -> list -> unlink OK")

# --- PDF now embeds the uploaded photo (image XObject count grew) ---
res = httpx.get(f"{BASE}/certificates/coc/{coc['id']}/pdf", headers=H, timeout=120)
res.raise_for_status()
pdf = res.content
assert pdf.startswith(b"%PDF")
images_after = pdf.count(b"/Image")
assert images_after > images_before, (
    f"photo not embedded: {images_before} -> {images_after}"
)
print(f"coc pdf: {len(pdf)} bytes, image XObjects {images_before} -> {images_after}")

print("E2E #3 OK")
