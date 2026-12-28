"""Warm Chromium pool (docs/UPGRADE_PLAN.md, Phase 1 — shared/pdf.py coverage).

test_pdf_templates.py proves the templates render with a real Chromium. This
file unit-tests the pool around it with a fake Playwright: reuse, relaunch after
a crash, one retry per render, and safe shutdown. No browser process is spawned,
so the test is fast and deterministic (and leaves no driver socket for the GC
to complain about on Windows).

The module globals are reset per test because the pool's lock is bound to the
event loop that created it, and pytest-asyncio gives every test a new loop.
"""

import sys
import types

import pytest

from app.shared import pdf

# Smallest valid wac.html context. The fake page never rasterises anything, but
# render_pdf does run Jinja in Python first, so every template variable must be
# defined. Kept local (not imported from test_pdf_templates) so this module never
# spawns a browser just by being collected.
_WAC_CTX = {
    "wac_no": "WAC-2026-0001",
    "po_number": "PO-2026-0101",
    "scope_of_supply": "Steel walkway fabrication and installation",
    "customer_name": "ABC Steel Works",
    "project_subject": "Supply & Installation of Steel Walkway",
    "network_no": "NET-01",
    "location": "Makati City",
    "completion_date": "June 28, 2026",
    "warranty_period": "June 28, 2026 — June 28, 2027",
    "certified_by_name": None,
    "certified_by_position": None,
    "accepted_by_org": None,
    "accepted_by_name": None,
    "accepted_by_position": None,
}


class FakePage:
    def __init__(self, outcome):
        self.outcome = outcome
        self.closed = False
        self.html = None

    async def set_content(self, html, wait_until=None):
        self.html = html

    async def pdf(self, **kwargs):
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome

    async def close(self):
        self.closed = True


class FakeBrowser:
    def __init__(self, page_outcomes, *, launch_error=None):
        self.page_outcomes = list(page_outcomes)
        self.launch_error = launch_error
        self.connected = True
        self.closed = False
        self.pages: list[FakePage] = []

    def is_connected(self):
        return self.connected

    async def new_page(self):
        outcome = self.page_outcomes.pop(0) if self.page_outcomes else b"%PDF-1.7 fake"
        page = FakePage(outcome)
        self.pages.append(page)
        return page

    async def close(self):
        self.connected = False
        self.closed = True


class FakeChromium:
    def __init__(self, browsers):
        self.browsers = browsers
        self.launches = 0

    async def launch(self, **kwargs):
        self.launches += 1
        browser = self.browsers.pop(0)
        if browser.launch_error:
            raise browser.launch_error
        return browser


class FakeDriver:
    def __init__(self, chromium):
        self.chromium = chromium
        self.stopped = False

    async def stop(self):
        self.stopped = True


class FakeAsyncPlaywright:
    def __init__(self, chromium):
        self.chromium = chromium
        self.driver = None

    async def start(self):
        self.driver = FakeDriver(self.chromium)
        return self.driver


def install_fake_playwright(monkeypatch, browsers):
    """Point `from playwright.async_api import async_playwright` at a fake."""
    chromium = FakeChromium(browsers)
    module = types.ModuleType("playwright.async_api")
    module.async_playwright = lambda: FakeAsyncPlaywright(chromium)
    monkeypatch.setitem(sys.modules, "playwright.async_api", module)
    return chromium


@pytest.fixture(autouse=True)
async def reset_pool():
    pdf._pw = None
    pdf._browser = None
    pdf._lock = None
    yield
    try:
        await pdf.close_browser()
    finally:
        pdf._pw = None
        pdf._browser = None
        pdf._lock = None


async def test_close_browser_is_a_noop_before_any_render():
    """Every app lifespan calls this; it must not create state."""
    await pdf.close_browser()
    assert pdf._lock is None
    assert pdf._browser is None


async def test_browser_is_launched_once_and_reused(monkeypatch):
    browser = FakeBrowser([])
    chromium = install_fake_playwright(monkeypatch, [browser])

    first = await pdf._get_browser()
    second = await pdf._get_browser()

    assert first is browser
    assert second is browser
    assert chromium.launches == 1


async def test_dead_browser_is_replaced_on_next_use(monkeypatch):
    dead = FakeBrowser([])
    dead.connected = False
    fresh = FakeBrowser([])
    chromium = install_fake_playwright(monkeypatch, [dead, fresh])

    first = await pdf._get_browser()
    assert first is dead
    assert dead.connected is False

    second = await pdf._get_browser()
    assert second is fresh
    assert chromium.launches == 2


async def test_missing_playwright_explains_the_install_step(monkeypatch):
    monkeypatch.setitem(sys.modules, "playwright.async_api", None)

    with pytest.raises(RuntimeError, match="playwright is not installed"):
        await pdf._get_browser()


async def test_render_pdf_returns_bytes_and_closes_the_page(monkeypatch):
    browser = FakeBrowser([b"%PDF-1.7 payload"])
    install_fake_playwright(monkeypatch, [browser])

    data = await pdf.render_pdf("wac.html", _WAC_CTX)

    assert data.startswith(b"%PDF-")
    assert browser.pages[0].closed is True


async def test_render_pdf_retries_once_after_a_transient_failure(monkeypatch):
    browser = FakeBrowser([RuntimeError("page crashed"), b"%PDF-1.7 retried"])
    install_fake_playwright(monkeypatch, [browser])

    data = await pdf.render_pdf("wac.html", _WAC_CTX)

    assert data == b"%PDF-1.7 retried"
    assert len(browser.pages) == 2
    assert all(p.closed for p in browser.pages)


async def test_render_pdf_raises_the_last_error_after_two_failures(monkeypatch):
    browser = FakeBrowser([RuntimeError("first"), RuntimeError("second")])
    install_fake_playwright(monkeypatch, [browser])

    with pytest.raises(RuntimeError, match="second"):
        await pdf.render_pdf("wac.html", _WAC_CTX)
    assert len(browser.pages) == 2


async def test_render_pdf_closes_browser_when_warm_pool_disabled(monkeypatch):
    from app.core.config import settings

    browser = FakeBrowser([b"%PDF-1.7 ephemeral"])
    install_fake_playwright(monkeypatch, [browser])
    monkeypatch.setattr(settings, "pdf_keep_browser_warm", False)

    data = await pdf.render_pdf("wac.html", _WAC_CTX)

    assert data == b"%PDF-1.7 ephemeral"
    assert browser.closed is True
    assert pdf._browser is None


async def test_close_browser_stops_the_driver_and_allows_a_relaunch(monkeypatch):
    first = FakeBrowser([])
    second = FakeBrowser([])
    chromium = install_fake_playwright(monkeypatch, [first, second])

    await pdf._get_browser()
    driver = pdf._pw
    await pdf.close_browser()

    assert first.closed is True
    assert driver.stopped is True
    assert pdf._browser is None
    assert pdf._pw is None

    relaunched = await pdf._get_browser()
    assert relaunched is second
    assert chromium.launches == 2


async def test_close_browser_swallows_errors_from_a_broken_browser(monkeypatch):
    class ExplodingBrowser(FakeBrowser):
        async def close(self):
            raise RuntimeError("already gone")

    browser = ExplodingBrowser([])
    install_fake_playwright(monkeypatch, [browser])
    await pdf._get_browser()

    await pdf.close_browser()  # must not raise: shutdown is best-effort
    assert pdf._browser is None


def test_is_landscape_matches_the_templates():
    assert pdf.is_landscape("coc_portrait.html") is False
    assert pdf.is_landscape("coc.html") is True
    assert pdf.is_landscape("billing.html") is True
    assert pdf.is_landscape("wac.html") is False


def test_chunk_portrait_scope_rows_caps_signature_page_at_three():
    assert pdf.chunk_portrait_scope_rows([]) == [([], True)]
    assert [(len(c), s) for c, s in pdf.chunk_portrait_scope_rows([1, 2, 3])] == [(3, True)]
    assert [(len(c), s) for c, s in pdf.chunk_portrait_scope_rows([1, 2, 3, 4])] == [
        (2, False),
        (2, True),
    ]
    assert [(len(c), s) for c, s in pdf.chunk_portrait_scope_rows([1, 2, 3, 4, 5])] == [
        (2, False),
        (3, True),
    ]
    for count in range(1, 13):
        chunks = pdf.chunk_portrait_scope_rows(list(range(count)))
        assert sum(len(c) for c, _ in chunks) == count
        assert [s for _, s in chunks] == [False] * (len(chunks) - 1) + [True]
        assert len(chunks[-1][0]) <= 3


def test_pdf_response_is_inline_with_a_safe_filename():
    response = pdf.pdf_response(b"%PDF-1.7 test", "WAC-2026-0001.pdf")

    assert response.media_type == "application/pdf"
    assert response.body == b"%PDF-1.7 test"
    assert response.headers["content-disposition"] == 'inline; filename="WAC-2026-0001.pdf"'


def test_role_title_maps_roles_to_printed_designations():
    assert pdf.role_title("project_manager") == "Project Manager"
    assert pdf.role_title("finance") == "Finance"
    assert pdf.role_title(None) is None
    assert pdf.role_title("unknown") is None


def test_letterhead_is_inlined_as_a_data_uri():
    """Rendering must not need the network for the letterhead."""
    uri = pdf._letterhead_uri()

    assert uri.startswith("data:image/png;base64,")
    assert len(uri) > 1000


async def test_coc_pdf_router_selects_portrait_by_default_and_landscape_option(monkeypatch):
    import uuid

    from app.modules.coc import router as coc_router
    from app.modules.coc import service as coc_service
    from app.modules.coc.schemas import CocOrientation

    calls: list[str] = []

    async def fake_context(_session, _coc_id):
        return {"coc_no": "COC-2026-0009"}

    async def fake_render(template_name: str, _context: dict) -> bytes:
        calls.append(template_name)
        return b"%PDF-1.7 test"

    monkeypatch.setattr(coc_service, "build_pdf_context", fake_context)
    monkeypatch.setattr(pdf, "render_pdf", fake_render)

    coc_id = uuid.uuid4()
    resp_default = await coc_router.coc_pdf(coc_id=coc_id, session=None)  # type: ignore[arg-type]
    assert calls[-1] == "coc_portrait.html"
    assert resp_default.headers["content-disposition"] == 'inline; filename="COC-2026-0009.pdf"'

    resp_landscape = await coc_router.coc_pdf(
        coc_id=coc_id,
        session=None,  # type: ignore[arg-type]
        orientation=CocOrientation.LANDSCAPE,
    )
    assert calls[-1] == "coc.html"
    assert (
        resp_landscape.headers["content-disposition"]
        == 'inline; filename="COC-2026-0009-landscape.pdf"'
    )
