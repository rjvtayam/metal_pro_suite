"""PDF template rendering smoke tests (samples 1–3).

Each template renders to a valid PDF with the expected page count:
  coc.html      3 pages (A4 landscape — cover, scope, annex photos)
  wac.html      1 page  (A4 portrait)
  billing.html  1 page  (A4 landscape, 19-column matrix)

Skipped when playwright/chromium is unavailable so the suite still runs
on machines without the browser download.
"""

import pytest

from app.shared.pdf import fmt_date, fmt_money, fmt_qty, render_pdf_sync

# --- formatters (pure, no browser) ------------------------------------------


def test_fmt_money_thousands_and_two_dp():
    from decimal import Decimal

    assert fmt_money(Decimal("1234567.5")) == "1,234,567.50"
    assert fmt_money(None) == "0.00"


def test_fmt_qty_trims_trailing_zeros():
    from decimal import Decimal

    assert fmt_qty(Decimal("4.000")) == "4"
    assert fmt_qty(Decimal("2.500")) == "2.5"
    assert fmt_qty(None) == ""


def test_fmt_date_style():
    from datetime import date

    assert fmt_date(date(2026, 6, 30)) == "June 30, 2026"
    assert fmt_date(None) == ""


# --- rendering (requires chromium) ------------------------------------------

COC_CTX = {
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
            "description": "Fabricate and install steel walkway",
            "before_photo": None,
            "after_photo": None,
            "remarks": "Per approved drawing",
        },
        {"description": "Paint touch-up", "before_photo": None,
         "after_photo": None, "remarks": ""},
    ],
    "facility_photos": [],
    "installation_photos": [],
    "prepared_by_name": "Juan Dela Cruz",
    "prepared_by_position": "Project Manager",
    "verified_by_name": None,
    "verified_by_position": None,
}

WAC_CTX = {
    "wac_no": "WAC-2026-0001",
    "po_number": "PO-2026-0101",
    "scope_of_supply": "Steel walkway fabrication and installation",
    "customer_name": "ABC Steel Works",
    "project_subject": "Supply & Installation of Steel Walkway",
    "network_no": "NET-01",
    "location": "Makati City",
    "completion_date": "June 28, 2026",
    "warranty_period": "June 28, 2026 – June 28, 2027",
    "certified_by_name": None,
    "certified_by_position": None,
    "accepted_by_org": None,
    "accepted_by_name": None,
    "accepted_by_position": None,
}

_ROW = {
    "item": 1, "description": "Steel walkway — supply & install",
    "c_qty": "1", "c_unit": "lot", "c_price": "1,000,000.00",
    "c_amount": "1,000,000.00", "c_weight": "100",
    "p_qty": "1", "p_acc": "40", "p_amount": "400,000.00", "p_weight": "40",
    "v_qty": "", "v_acc": "", "v_amount": "0.00", "v_weight": "0",
    "t_qty": "1", "t_acc": "40", "t_amount": "400,000.00", "t_weight": "40",
}

BILLING_CTX = {
    "billing_no": "PB-2026-0001-01",
    "title": "PROGRESS BILLING",
    "client_name": "ABC Steel Works",
    "project_subject": "Supply & Installation of Steel Walkway",
    "project_location": "Makati City",
    "po_number": "PO-2026-0101",
    "rows": [_ROW],
    "pad_rows": 7,
    "summary": {
        "accomplishment": "400,000.00",
        "recoupment": "100,000.00",
        "prior": [{"no": "3.0", "label": "DOWNPAYMENT BILLING",
                   "amount": "100,000.00"}],
        "due": "200,000.00",
    },
    "prepared_by": {"name": "Juan Dela Cruz", "designation": "Project Manager",
                    "company": "METAL-PRO INDUSTRIAL PRODUCTS AND SERVICES"},
    "evaluated_by": {"name": "Maria Santos", "position": "Project Manager"},
    "approved_by": {"name": "Elmer Donato", "position": "Division Manager"},
}


def _chromium_available() -> bool:
    try:
        from playwright.sync_api import sync_playwright  # noqa: F401
    except ImportError:
        return False
    try:
        from playwright.sync_api import sync_playwright

        with sync_playwright() as pw:
            pw.chromium.launch().close()
        return True
    except Exception:
        return False


requires_browser = pytest.mark.skipif(
    not _chromium_available(),
    reason="playwright/chromium not installed",
)


def _page_count(pdf: bytes) -> int:
    import re

    counts = [int(m) for m in re.findall(rb"/Count (\d+)", pdf)]
    return max(counts) if counts else 0


def _first_mediabox(pdf: bytes) -> tuple[float, float]:
    import re

    match = re.search(rb"/MediaBox\s*\[\s*0\s+0\s+([0-9.]+)\s+([0-9.]+)\s*\]", pdf)
    assert match is not None, "MediaBox not found in PDF"
    return float(match.group(1)), float(match.group(2))


@requires_browser
def test_coc_portrait_renders_three_pages_with_three_scope_rows():
    ctx_three = {
        **COC_CTX,
        "scope_rows": COC_CTX["scope_rows"]
        + [
            {
                "description": "Final bolt torque and weld inspection",
                "before_photo": None,
                "after_photo": None,
                "remarks": "Witnessed on site",
            }
        ],
    }
    pdf = render_pdf_sync("coc_portrait.html", ctx_three)
    assert pdf.startswith(b"%PDF-")
    assert _page_count(pdf) == 3
    w, h = _first_mediabox(pdf)
    assert w < h  # A4 portrait (width < height)


@requires_browser
def test_coc_portrait_paginates_above_three_scope_rows():
    ctx_five = {
        **COC_CTX,
        "scope_rows": [
            {
                "description": f"Scope work package {i}",
                "before_photo": None,
                "after_photo": None,
                "remarks": f"Item {i}",
            }
            for i in range(1, 6)
        ],
    }
    pdf = render_pdf_sync("coc_portrait.html", ctx_five)
    assert pdf.startswith(b"%PDF-")
    assert _page_count(pdf) == 4  # 1 cover + 2 scope pages (2 + 3 w/ sigs) + 1 annex
    w, h = _first_mediabox(pdf)
    assert w < h


@requires_browser
def test_coc_renders_three_pages():
    pdf = render_pdf_sync("coc.html", COC_CTX)
    assert pdf.startswith(b"%PDF-")
    assert _page_count(pdf) == 3
    w, h = _first_mediabox(pdf)
    assert w > h  # A4 landscape (width > height)


@requires_browser
def test_wac_renders_one_page():
    pdf = render_pdf_sync("wac.html", WAC_CTX)
    assert pdf.startswith(b"%PDF-")
    assert _page_count(pdf) == 1


@requires_browser
def test_billing_renders_one_page():
    pdf = render_pdf_sync("billing.html", BILLING_CTX)
    assert pdf.startswith(b"%PDF-")
    assert _page_count(pdf) == 1
