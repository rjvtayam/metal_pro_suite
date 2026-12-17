#!/usr/bin/env bash
# METAL PRO SUITE — Phase 2 step 4: ARM proof (plan §7 step 4, D1 caveat gate).
#
# On the actual aarch64 VM, proves — in order — that:
#   1. the backend image builds (python:3.12-slim arm64 + Chromium bundle)
#   2. `alembic upgrade head` runs against live Neon
#   3. the container boots and /healthz answers 200
#   4. a real COC PDF renders through the bundled arm64 Chromium
# Step 4 is the plan's stated gate: if it fails, stop and fall back to
# distro Chromium via executable_path (plan P0-2) before shipping anything.
#
# Usage (repo on the VM, deploy/.env filled in and chmod 600):
#   bash deploy/arm-proof.sh

set -euo pipefail

cd "$(dirname "$0")/.." # repo root

ENV_FILE="deploy/.env"
IMAGE="metalpro-api:arm-proof"
NAME="metalpro-armproof"
PORT="${PROOF_PORT:-8000}"

[ -f "$ENV_FILE" ] || {
	echo "ERROR: $ENV_FILE missing — copy deploy/.env.example and fill it in" >&2
	exit 1
}

# Starlette's TrustedHostMiddleware strips the port and exact-matches against
# ALLOWED_HOSTS, so the local curl must present the public hostname — a bare
# 127.0.0.1 Host gets "400 Invalid host header" (the production guard forbids
# putting localhost in ALLOWED_HOSTS).
API_DOMAIN="$(grep -E '^API_DOMAIN=' "$ENV_FILE" | head -n1 | cut -d= -f2- | tr -d '"')"
[ -n "$API_DOMAIN" ] || {
	echo "ERROR: API_DOMAIN not set in $ENV_FILE" >&2
	exit 1
}

log() { printf '\n==> %s\n' "$*"; }

cleanup() {
	docker rm -f "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

# --- 1/4: build the arm64 image ------------------------------------------
log "1/4 docker build (arm64) — pip + Chromium, takes a few minutes"
docker build -t "$IMAGE" backend/

# --- 2/4: alembic against live Neon --------------------------------------
log "2/4 alembic upgrade head against Neon"
docker run --rm --env-file "$ENV_FILE" "$IMAGE" alembic upgrade head

# --- 3/4: boot the container, poll /healthz ------------------------------
log "3/4 boot container, poll /healthz"
cleanup # in case of a re-run
docker run -d --name "$NAME" --env-file "$ENV_FILE" \
	-e PORT="$PORT" -p "127.0.0.1:${PORT}:${PORT}" "$IMAGE" >/dev/null

ok=""
for _ in $(seq 1 60); do
	code="$(curl -fsS -o /dev/null -w '%{http_code}' \
		-H "Host: ${API_DOMAIN}" \
		"http://127.0.0.1:${PORT}/healthz" 2>/dev/null || true)"
	if [ "$code" = "200" ]; then
		ok=1
		break
	fi
	sleep 2
done
if [ -z "$ok" ]; then
	echo "ERROR: /healthz never returned 200 — container logs:" >&2
	docker logs "$NAME" >&2 || true
	exit 1
fi
echo "[PASS] /healthz 200: $(curl -fsS -H "Host: ${API_DOMAIN}" "http://127.0.0.1:${PORT}/healthz")"

# --- 4/4: render a real PDF with the bundled Chromium (D1 caveat) --------
# Context mirrors tests/test_pdf_templates.py (StrictUndefined: every key
# the template reads must be present; 3 scope rows -> 3 pages, as asserted
# by the test suite on amd64).
log "4/4 render coc_portrait.html through arm64 Chromium"
docker run --rm --env-file "$ENV_FILE" -i "$IMAGE" python - <<'PY'
import re
import sys

from app.shared.pdf import render_pdf_sync

CTX = {
    "coc_no": "COC-2026-0001",
    "subject": "Supply & Installation of Steel Walkway",
    "po_number": "PO-2026-0101",
    "issue_date": "June 30, 2026",
    "completion_date": "June 28, 2026",
    "client_name": "ABC Steel Works",
    "client_address": "123 Kalayaan St., Makati City",
    "certification_text": None,
    "scope_rows": [
        {
            "description": f"Scope work package {i}",
            "before_photo": None,
            "after_photo": None,
            "remarks": f"Item {i}",
        }
        for i in range(1, 4)
    ],
    "facility_photos": [],
    "installation_photos": [],
    "prepared_by_name": "Juan Dela Cruz",
    "prepared_by_position": "Project Manager",
    "verified_by_name": None,
    "verified_by_position": None,
}

pdf = render_pdf_sync("coc_portrait.html", CTX)
if not pdf.startswith(b"%PDF-"):
    print(f"[FAIL] not a PDF: {pdf[:40]!r}", file=sys.stderr)
    sys.exit(1)
counts = [int(m) for m in re.findall(rb"/Count (\d+)", pdf)]
pages = max(counts) if counts else 0
if pages != 3:
    print(f"[FAIL] expected 3 pages, got {pages}", file=sys.stderr)
    sys.exit(1)
print(f"[PASS] PDF rendered on arm64: {len(pdf)} bytes, {pages} pages")
PY

log "ARM proof complete — image ready: $IMAGE"
echo "Next: deploy/.env stays for 'docker compose up -d' (Phase 2 step 6)."
