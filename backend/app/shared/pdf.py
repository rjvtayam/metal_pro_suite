"""PDF generation via Playwright HTML→PDF (point 3 shared/pdf).

Templates reproduce the sample formats cleanly:
  - coc_portrait.html     A4 portrait × 3+ pages (cover, max 3 scope rows + signatures
                          per page, annex photos)
  - coc.html              A4 landscape × 3 pages (cover + scope + annex photos)
  - wac.html              A4 portrait × 1 page
  - billing.html          A4 landscape × 1 page (19-column matrix + summary)

Template HTML is autoescaped (client-supplied text can never inject markup);
the letterhead image is inlined as a data URI so rendering needs no network.
Document-specific context is built by each module's `build_pdf_context()`.
"""

import asyncio
from contextlib import suppress
from datetime import date
from decimal import Decimal
from pathlib import Path

TEMPLATES_DIR = Path(__file__).parent / "templates"
_LETTERHEAD = TEMPLATES_DIR / "mpro_document_logo.png"

# Warm browser pool (see _get_browser): one Chromium shared by all renders.
_pw = None  # playwright driver, started lazily
_browser = None  # shared Browser, relaunched if it disconnects
_lock: asyncio.Lock | None = None  # created on first use (event-loop bound)

# Paper geometry per template (mirrors the samples' @page rules).
_LANDSCAPE = {"coc.html", "billing.html"}

# RBAC role -> printed designation (users store roles, not job titles).
ROLE_TITLES = {
    "admin": "Administrator",
    "sales_estimator": "Sales Estimator",
    "engineer": "Engineer",
    "project_manager": "Project Manager",
    "finance": "Finance",
    "fabricator": "Fabricator",
}


def role_title(role: str | None) -> str | None:
    return ROLE_TITLES.get(role or "")


def fmt_date(value: date | None) -> str:
    """June 30, 2026 — the samples' date style; '' when unset."""
    return f"{value.strftime('%B')} {value.day}, {value.year}" if value else ""


def fmt_money(value: Decimal | None) -> str:
    """1,234.56 — always 2dp, thousands separators, no currency symbol
    (the sample's amount columns are plain numbers)."""
    return f"{(value or Decimal('0.00')):,.2f}"


def fmt_qty(value: Decimal | None) -> str:
    """4.000 -> '4', 2.500 -> '2.5', 1000 -> '1000' (trailing zeros trimmed)."""
    if value is None:
        return ""
    text = format(value, "f")
    return text.rstrip("0").rstrip(".") if "." in text else text


def _letterhead_uri() -> str:
    import base64

    mime = {"png": "image/png", "jpg": "image/jpeg", "jpeg": "image/jpeg"}.get(
        _LETTERHEAD.suffix.lstrip(".").lower(), "application/octet-stream"
    )
    return f"data:{mime};base64," + base64.b64encode(_LETTERHEAD.read_bytes()).decode()


def chunk_portrait_scope_rows(
    rows: list, *, max_with_sigs: int = 3, max_mid: int = 4
) -> list[tuple[list, bool]]:
    """Partition COC scope rows for A4 Portrait pages.

    At most `max_with_sigs` (3) before/after photo rows fit comfortably together
    with the signature block on an A4 Portrait page without clipping. When there
    are more rows, earlier continuation pages carry up to `max_mid` (4) rows and
    the final split is balanced so the last page keeps 1..3 rows + signatures.
    """
    items = list(rows)
    if len(items) <= max_with_sigs:
        return [(items, True)]

    chunks: list[tuple[list, bool]] = []
    idx = 0
    total = len(items)
    while total - idx > max_with_sigs:
        remaining = total - idx
        if remaining <= max_with_sigs * 2:
            # Split evenly across the final two pages (4->2+2, 5->2+3, 6->3+3).
            take = remaining // 2
            chunks.append((items[idx : idx + take], False))
            idx += take
            break
        chunks.append((items[idx : idx + max_mid], False))
        idx += max_mid

    chunks.append((items[idx:], True))
    return chunks


def _build_coc_portrait_layout(context: dict) -> dict:
    """Compute page slices and exact numbering for coc_portrait.html."""
    scope_rows = list(context.get("scope_rows") or [])
    facility = list(context.get("facility_photos") or [])
    installation = list(context.get("installation_photos") or [])

    raw_scope = chunk_portrait_scope_rows(scope_rows)

    # First Annex page matches the 4 facility + 8 installation slots baseline;
    # any overflow photos flow cleanly onto continuation pages.
    first_facility = [
        {
            "uri": facility[i] if i < len(facility) else None,
            "label": f"Facility / Area Photo {i + 1}",
        }
        for i in range(4)
    ]
    first_installation = [
        {"uri": installation[i] if i < len(installation) else None, "label": f"Photo {i + 1}"}
        for i in range(8)
    ]
    annex_pages: list[dict] = [
        {
            "facility_slots": first_facility,
            "installation_slots": first_installation,
            "is_continuation": False,
        }
    ]

    extra_facility = facility[4:]
    extra_installation = installation[8:]
    f_idx = 0
    i_idx = 0
    while f_idx < len(extra_facility) or i_idx < len(extra_installation):
        fac_batch = [
            {"uri": u, "label": f"Facility / Area Photo {4 + f_idx + k + 1}"}
            for k, u in enumerate(extra_facility[f_idx : f_idx + 4])
        ]
        f_idx += 4
        inst_limit = 8 if fac_batch else 12
        inst_batch = [
            {"uri": u, "label": f"Photo {8 + i_idx + k + 1}"}
            for k, u in enumerate(extra_installation[i_idx : i_idx + inst_limit])
        ]
        i_idx += inst_limit
        annex_pages.append(
            {
                "facility_slots": fac_batch,
                "installation_slots": inst_batch,
                "is_continuation": True,
            }
        )

    total_pages = 1 + len(raw_scope) + len(annex_pages)
    scope_pages = [
        {
            "rows": chunk_rows,
            "show_sigs": show_sigs,
            "is_continuation": idx > 0,
            "page_no": 2 + idx,
        }
        for idx, (chunk_rows, show_sigs) in enumerate(raw_scope)
    ]

    annex_start = 2 + len(scope_pages)
    for idx, page in enumerate(annex_pages):
        page["page_no"] = annex_start + idx
        page["show_sigs"] = idx == len(annex_pages) - 1

    return {
        "portrait_scope_pages": scope_pages,
        "portrait_annex_pages": annex_pages,
        "total_pages": total_pages,
    }


def _render(template_name: str, context: dict) -> str:
    """Render a Jinja2 template from app/shared/templates/ to HTML."""
    from jinja2 import Environment, FileSystemLoader, StrictUndefined

    env = Environment(
        loader=FileSystemLoader(TEMPLATES_DIR),
        autoescape=True,  # all {{ }} output is HTML-escaped
        undefined=StrictUndefined,  # a missing context key fails loudly
    )
    ctx = dict(context)
    ctx.setdefault("letterhead_uri", _letterhead_uri())
    if template_name == "coc_portrait.html":
        ctx.update(_build_coc_portrait_layout(ctx))
    return env.get_template(template_name).render(**ctx)


# Container-safe Chromium launch flags (plan P0-7): the production image runs
# non-root with a small /dev/shm, where the default sandbox crashes. Applied
# to both the sync and warm-pool paths so a render behaves identically.
CHROMIUM_ARGS = [
    "--disable-dev-shm-usage",
    "--no-sandbox",
    "--disable-gpu",
    "--disable-extensions",
    "--no-zygote",
]


def render_pdf_sync(template_name: str, context: dict) -> bytes:
    """Render template → PDF (sync Playwright; run in a thread from async code)."""
    from playwright.sync_api import sync_playwright

    html = _render(template_name, context)
    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=CHROMIUM_ARGS)
        try:
            page = browser.new_page()
            page.set_content(html, wait_until="load")
            return page.pdf(
                print_background=True,
                prefer_css_page_size=True,  # CSS @page rules decide paper size
            )
        finally:
            browser.close()


async def _get_browser():
    """Return the shared Chromium, launching it on first use (or after a crash).

    Spawning a fresh browser per render costs ~170 ms (process start + AV scan
    of the binary); reusing one keeps every later document at page+PDF (~60 ms).
    """
    global _pw, _browser, _lock
    if _lock is None:
        _lock = asyncio.Lock()
    async with _lock:
        if _browser is not None and _browser.is_connected():
            return _browser
        if _pw is None:
            try:
                from playwright.async_api import async_playwright
            except ImportError as exc:
                raise RuntimeError(
                    "playwright is not installed — pip install playwright "
                    "&& playwright install chromium"
                ) from exc
            _pw = await async_playwright().start()
        _browser = await _pw.chromium.launch(args=CHROMIUM_ARGS)
        return _browser


async def close_browser() -> None:
    """Shut the warm browser down — called from the FastAPI lifespan."""
    global _pw, _browser
    if _lock is None:
        return
    async with _lock:
        if _browser is not None:
            with suppress(Exception):
                await _browser.close()
            _browser = None
        if _pw is not None:
            with suppress(Exception):
                await _pw.stop()
            _pw = None


async def render_pdf(template_name: str, context: dict) -> bytes:
    """Render a server-side HTML template to PDF bytes (warm or ephemeral browser)."""
    from app.core.config import settings

    html = _render(template_name, context)
    last_error: Exception | None = None
    try:
        # One retry: a browser that died between renders relaunches on the next try
        # instead of surfacing a 500 to the user.
        for _attempt in range(2):
            browser = await _get_browser()
            page = await browser.new_page()
            try:
                await page.set_content(html, wait_until="load")
                return await page.pdf(
                    print_background=True,
                    prefer_css_page_size=True,
                )
            except Exception as exc:  # transient failure — retried once, then raised
                last_error = exc
            finally:
                with suppress(Exception):
                    await page.close()
        raise last_error  # type: ignore[misc]
    finally:
        if not settings.pdf_keep_browser_warm:
            await close_browser()


def is_landscape(template_name: str) -> bool:
    return template_name in _LANDSCAPE


def pdf_response(pdf_bytes: bytes, filename: str):
    """Inline PDF response with a safe download filename."""
    from fastapi.responses import Response

    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="{filename}"'},
    )
