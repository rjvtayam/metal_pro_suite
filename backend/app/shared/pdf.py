"""PDF generation via Playwright HTML→PDF (point 3 shared/pdf).

Templates reproduce the three sample formats exactly:
  - coc.html              A4 landscape × 3 pages (cover + scope + annex photos)
  - wac.html              A4 portrait × 1 page
  - billing.html          A4 landscape × 1 page (19-column matrix + summary)

Template HTML is autoescaped (client-supplied text can never inject markup);
the letterhead image is inlined as a data URI so rendering needs no network.
Document-specific context is built by each module's `build_pdf_context()`.
"""

from datetime import date
from decimal import Decimal
from pathlib import Path

TEMPLATES_DIR = Path(__file__).parent / "templates"
_LETTERHEAD = TEMPLATES_DIR / "mpro_document_logo.png"

# Paper geometry per template (mirrors the samples' @page rules).
_LANDSCAPE = {"coc.html", "billing.html"}

# RBAC role -> printed designation (users store roles, not job titles).
ROLE_TITLES = {
    "admin": "Administrator",
    "sales_estimator": "Sales Estimator",
    "engineer": "Engineer",
    "project_manager": "Project Manager",
    "finance": "Finance",
    "viewer": "Staff",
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
    return env.get_template(template_name).render(**ctx)


def render_pdf_sync(template_name: str, context: dict) -> bytes:
    """Render template → PDF (sync Playwright; run in a thread from async code)."""
    from playwright.sync_api import sync_playwright

    html = _render(template_name, context)
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        try:
            page = browser.new_page()
            page.set_content(html, wait_until="load")
            return page.pdf(
                print_background=True,
                prefer_css_page_size=True,  # CSS @page rules decide paper size
            )
        finally:
            browser.close()


async def render_pdf(template_name: str, context: dict) -> bytes:
    """Render a server-side HTML template to PDF bytes."""
    try:
        from playwright.async_api import async_playwright
    except ImportError as exc:
        raise RuntimeError(
            "playwright is not installed — pip install playwright "
            "&& playwright install chromium"
        ) from exc

    html = _render(template_name, context)
    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        try:
            page = await browser.new_page()
            await page.set_content(html, wait_until="load")
            return await page.pdf(
                print_background=True,
                prefer_css_page_size=True,
            )
        finally:
            await browser.close()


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
