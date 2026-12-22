"""Quotation Excel import/export — house-format round trip.

The fixture workbook is synthetic and follows the customer block layout in
docs/QUOTATION_EXCEL_PLAN.md §1.3 (never the real client file). Covers:

  * parser: header fields, multi-line descriptions, figure extraction
  * import: 422s carrying cell refs, no partial writes, SUPPORTING +
    ANNEX_PHOTO attachments, canonical QT number, Decimal HALF_UP totals
  * General export: cell-by-cell house format matching `CORRECT FORMAT.xlsx`
    (Arial Black red title, ₱ formats, VAT-inclusive total + `VAT Included`,
    print area, H{N+2} annotation, signature block, no internal pricing leaked)
  * Detailed export: byte-identical original, 409 when none is stored
  * RBAC: viewer cannot import (403), no token 401, unknown id 404
"""

import hashlib
import io
import re
import uuid
from datetime import date
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from openpyxl import Workbook, load_workbook
from openpyxl.drawing.image import Image as XLImage
from PIL import Image as PILImage
from sqlalchemy import func, select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.db import SessionLocal, engine
from app.core.exceptions import ConflictError, UnprocessableError
from app.modules.clients import service as clients_service
from app.modules.clients.schemas import ClientCreate
from app.modules.media import service as media_service
from app.modules.projects import service as projects_service
from app.modules.projects.schemas import ProjectCreate
from app.modules.quotations import excel_export, excel_import
from app.modules.quotations import service as quotation_service
from app.modules.quotations.models import Quotation, QuotationStatus
from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
from app.shared.storage_models import Attachment, AttachmentEntity

XLSX_MEDIA = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"

# ------------------------------------------------------------------- fixture ---

SUBJECT = "Fabrication of Operator's Working Table GI"
CLIENT_NAME = "Synthetic Client Corp"
# live client row -> joined address the General export renders while unissued
LIVE_ADDRESS = "123 Sample St., Calamba City, LAGUNA, 4027"
FIXTURE_ADDRESS = "123 Sample St., Calamba City, Laguna"
CLIENT_REF = "DLG-2026-Q049"
ATTENTION = "Ms. Juan Dela Cruz"
CC_EMAIL = "procurement@synthetic.ph"
DATE_TEXT = "Dec. 01, 2026"

ITEM1_LINE = "Fabrication of operator's working table"
ITEM1_DESC = f"{ITEM1_LINE}\n\nMaterials:\nGI pipe 2x2x1.2mm\nDeliver and install on-site"
ITEM2_LINE = "Steel bracket, powder-coated"

LEAD_TIME = "30 working days"
PAYMENT = "50% down payment, 50% before delivery"
VALIDITY = "30 days from date of quotation"
CAPTION = "Figure 1. Working table layout"

SUBTOTAL = Decimal("16255.00")
VAT = Decimal("1950.60")
GRAND_TOTAL = Decimal("18205.60")

EXPECTED_FILENAME = "DLG-2026-Q049_Fabrication_of_Operators_Working_Table_GI.xlsx"


def _png(size=(16, 16), color=(179, 20, 27)) -> bytes:
    buf = io.BytesIO()
    PILImage.new("RGB", size, color).save(buf, format="PNG")
    return buf.getvalue()


def _house_xlsx(
    *,
    total: float | None = None,
    amount1: float | None = None,
    qty1: float | None = None,
    drop_customer: bool = False,
    with_figure: bool = True,
) -> bytes:
    """Synthetic house-format workbook (values only, as the parser expects)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"

    if not drop_customer:
        ws["A6"] = "Customer:"
        ws["C6"] = CLIENT_NAME
    ws["E6"] = "Ref No:"
    ws["F6"] = CLIENT_REF
    ws["C7"] = FIXTURE_ADDRESS
    ws["E7"] = "Date:"
    ws["F7"] = DATE_TEXT
    ws["A9"] = "Attention:"
    ws["C9"] = ATTENTION
    ws["A10"] = "CC:"
    ws["C10"] = CC_EMAIL

    headings = ("ITEM", "QTY", "UNIT", "PROJECT DESCRIPTION", "UNIT PRICE", "AMOUNT")
    for col, heading in enumerate(headings, start=1):
        ws.cell(row=11, column=col, value=heading)

    # row 12 stays blank (table spacer)
    ws["A13"] = "1.)"
    ws["B13"] = 10 if qty1 is None else qty1
    ws["C13"] = "set"
    ws["D13"] = ITEM1_LINE
    ws["E13"] = 1500.5
    ws["F13"] = 15005.0 if amount1 is None else amount1
    # row 14 blank inside the block -> blank description line
    ws["D15"] = "Materials:"
    ws["D16"] = "GI pipe 2x2x1.2mm"
    ws["D17"] = "Deliver and install on-site"
    # row 18 blank separator, row 19 second item, row 20 closes the box
    ws["A19"] = "2.)"
    ws["B19"] = 5
    ws["C19"] = "pc"
    ws["D19"] = ITEM2_LINE
    ws["E19"] = 250
    ws["F19"] = 1250

    ws["E21"] = "Total Amount"
    ws["F21"] = 16255.0 if total is None else total

    ws["A22"] = "Lead Time:"
    ws["C22"] = LEAD_TIME
    ws["A23"] = "Payment:"
    ws["C23"] = PAYMENT
    ws["A24"] = "Validity:"
    ws["C24"] = VALIDITY

    ws["A26"] = CAPTION  # first 'Figure …' text below the total

    if with_figure:
        # same pixel box as the reference photo → renders at the exact
        # reference ext (5010150×6448425 EMU, 34-row band)
        ws.add_image(XLImage(io.BytesIO(_png(size=(526, 677)))), "A43")

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _with_cells(data: bytes, **cells: str) -> bytes:
    """Re-save the fixture with a few cells overwritten (parser edge cases)."""
    wb = load_workbook(io.BytesIO(data))
    ws = wb.active
    for ref, value in cells.items():
        ws[ref] = value
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


async def _db_reachable() -> bool:
    try:
        async with engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return True
    except Exception:
        return False


@pytest.fixture()
async def db_session():
    await engine.dispose()
    if not await _db_reachable():
        pytest.skip("PostgreSQL not reachable")
    session = SessionLocal()
    transaction = await session.begin()
    try:
        yield session
    finally:
        await transaction.rollback()
        await session.close()
        await engine.dispose()


@pytest.fixture()
def local_storage(tmp_path, monkeypatch):
    """Uploads land in a per-test temp dir (auto-cleaned)."""
    monkeypatch.setattr(settings, "storage_local_dir", str(tmp_path))
    return tmp_path


async def _project(session: AsyncSession):
    client = await clients_service.create_client(
        session,
        ClientCreate(
            name=CLIENT_NAME,
            address_line1="123 Sample St.",
            city="Calamba City",
            region="LAGUNA",
            postal_code="4027",
        ),
    )
    return await projects_service.create_project(
        session, ProjectCreate(client_id=client.id, subject=SUBJECT)
    )


async def _quotation_count(session: AsyncSession, project_id) -> int:
    result = await session.execute(
        select(func.count()).select_from(Quotation).where(Quotation.project_id == project_id)
    )
    return int(result.scalar_one())


# --------------------------------------------------------------------- parser ---


def test_parse_house_workbook_reads_header_lines_and_figure():
    parsed = excel_import.parse_workbook(_house_xlsx())

    assert parsed.client_name == CLIENT_NAME
    assert parsed.client_address == FIXTURE_ADDRESS
    assert parsed.client_ref_no == CLIENT_REF
    assert parsed.issue_date == date(2026, 12, 1)
    assert parsed.client_attention == ATTENTION
    assert parsed.client_cc == CC_EMAIL
    assert parsed.lead_time_text == LEAD_TIME
    assert parsed.payment_terms == PAYMENT
    assert parsed.validity_terms == VALIDITY
    assert parsed.figure_caption == CAPTION
    assert parsed.total_cell == "F21"
    assert parsed.figure_png is not None and parsed.figure_png.startswith(b"\x89PNG")

    assert len(parsed.items) == 2
    first, second = parsed.items
    assert first.description == ITEM1_DESC  # blank line kept as an empty line
    assert first.qty == Decimal("10")
    assert first.unit == "set"
    assert first.unit_price == Decimal("1500.50")
    assert first.cell == "A13"
    assert second.description == ITEM2_LINE
    assert second.qty == Decimal("5")
    assert second.unit == "pc"
    assert second.unit_price == Decimal("250.00")


def test_import_accepts_vat_inclusive_total():
    """The reference `CORRECT FORMAT.xlsx` caches `=SUM(...)×(1+12%)` in the
    total cell — the integrity check must accept net or VAT-inclusive."""
    parsed = excel_import.parse_workbook(_house_xlsx(total=18205.60))

    assert parsed.total_cell == "F21"
    assert len(parsed.items) == 2


def test_import_joins_two_line_address():
    """Reference-style header prints the address on C6/C7 — joined back."""
    data = _with_cells(
        _house_xlsx(),
        C7="123 Sample St.,",
        C8="Calamba City, LAGUNA, 4027",
    )

    parsed = excel_import.parse_workbook(data)

    assert parsed.client_address == "123 Sample St., Calamba City, LAGUNA, 4027"


def test_money_math_is_decimal_half_up():
    # 3 × 0.335 = 1.005 -> HALF_UP -> 1.01 (banker's rounding would say 1.00)
    assert quotation_service.line_amount(Decimal("3"), Decimal("0.335")) == Decimal("1.01")

    subtotal, vat, total = quotation_service.compute_totals(
        [(Decimal("10"), Decimal("1500.50")), (Decimal("5"), Decimal("250"))]
    )
    assert subtotal == SUBTOTAL
    assert vat == VAT
    assert total == GRAND_TOTAL


# --------------------------------------------------------------------- import ---


async def test_import_creates_quotation_with_header_and_source_file(
    db_session, local_storage
):
    project = await _project(db_session)
    data = _house_xlsx()

    quotation = await excel_import.import_quotation(
        db_session,
        project_id=project.id,
        filename="house_working.xlsx",
        data=data,
        actor_id=None,
    )

    assert re.fullmatch(r"QT-\d{4}-\d{4}-R1", quotation.quotation_no)
    assert quotation.status == QuotationStatus.DRAFT
    assert quotation.issue_date == date(2026, 12, 1)
    assert quotation.client_ref_no == CLIENT_REF
    assert quotation.client_attention == ATTENTION
    assert quotation.client_cc == CC_EMAIL
    assert quotation.lead_time_text == LEAD_TIME
    assert quotation.payment_terms == PAYMENT
    assert quotation.validity_terms == VALIDITY
    assert quotation.figure_caption == CAPTION
    assert quotation.has_source_file is True

    assert len(quotation.items) == 2
    first = quotation.items[0]
    assert first.line_no == 1
    assert first.description == ITEM1_DESC
    assert first.qty == Decimal("10")
    assert first.unit == "set"
    assert first.unit_price == Decimal("1500.50")
    assert first.amount == Decimal("15005.00")
    # snapshot totals recomputed in Decimal (VAT on top of subtotal)
    assert quotation.subtotal == SUBTOTAL
    assert quotation.vat_amount == VAT
    assert quotation.total_amount == GRAND_TOTAL

    # original .xlsx = SUPPORTING source file, figure = ANNEX_PHOTO; both on disk
    links = (
        await db_session.execute(
            select(Attachment).where(
                Attachment.entity_type == str(AttachmentEntity.QUOTATION),
                Attachment.entity_id == quotation.id,
            )
        )
    ).scalars().all()
    assert {link.kind for link in links} == {"supporting", "annex_photo"}
    for link in links:
        media = await media_service.get_media(db_session, link.media_id)
        stored = local_storage / media.storage_key
        assert stored.is_file()
        if link.kind == "supporting":
            assert stored.read_bytes() == data  # the original bytes are kept


async def test_import_total_mismatch_is_422_with_cell_ref(db_session, local_storage):
    project = await _project(db_session)

    with pytest.raises(UnprocessableError) as exc:
        await excel_import.import_quotation(
            db_session,
            project_id=project.id,
            filename="house.xlsx",
            data=_house_xlsx(total=99999.0),
        )

    assert exc.value.status == 422
    assert exc.value.details and exc.value.details.get("cell") == "F21"
    assert "F21" in exc.value.message
    assert await _quotation_count(db_session, project.id) == 0  # no partial write


async def test_import_line_amount_mismatch_is_422_with_cell_ref(db_session, local_storage):
    project = await _project(db_session)

    with pytest.raises(UnprocessableError) as exc:
        await excel_import.import_quotation(
            db_session,
            project_id=project.id,
            filename="house.xlsx",
            data=_house_xlsx(amount1=999.99),
        )

    assert exc.value.status == 422
    assert exc.value.details and exc.value.details.get("cell") == "F13"
    assert "F13" in exc.value.message
    assert await _quotation_count(db_session, project.id) == 0


async def test_import_zero_qty_is_422_with_cell_ref(db_session, local_storage):
    project = await _project(db_session)

    with pytest.raises(UnprocessableError) as exc:
        await excel_import.import_quotation(
            db_session,
            project_id=project.id,
            filename="house.xlsx",
            data=_house_xlsx(qty1=0),
        )

    assert exc.value.status == 422
    assert exc.value.details and exc.value.details.get("cell") == "B13"
    assert await _quotation_count(db_session, project.id) == 0


async def test_import_non_house_workbook_is_422(db_session, local_storage):
    project = await _project(db_session)

    with pytest.raises(UnprocessableError) as exc:
        await excel_import.import_quotation(
            db_session,
            project_id=project.id,
            filename="house.xlsx",
            data=_house_xlsx(drop_customer=True),
        )

    assert exc.value.status == 422
    assert "Customer:" in exc.value.message
    assert await _quotation_count(db_session, project.id) == 0


async def test_import_rejects_bad_files_without_partial_write(db_session, local_storage):
    project = await _project(db_session)
    cases = [
        ("~$house_working.xlsx", _house_xlsx(), "lock file"),
        ("notes.csv", _house_xlsx(), "Only .xlsx"),
        ("house.xlsx", b"NOT-A-ZIP", "bad signature"),
        ("house.xlsx", b"PK\x03\x04junk-not-a-workbook", "readable"),
    ]

    for filename, data, needle in cases:
        with pytest.raises(UnprocessableError) as exc:
            await excel_import.import_quotation(
                db_session, project_id=project.id, filename=filename, data=data
            )
        assert needle in exc.value.message, filename
        assert exc.value.status == 422

    assert await _quotation_count(db_session, project.id) == 0


# --------------------------------------------------------------------- export ---


async def test_export_general_renders_house_format(db_session, local_storage):
    project = await _project(db_session)
    quotation = await excel_import.import_quotation(
        db_session,
        project_id=project.id,
        filename="house_working.xlsx",
        data=_house_xlsx(),
    )

    payload, name = await excel_export.export_general(db_session, quotation.id)
    assert name == EXPECTED_FILENAME

    wb = load_workbook(io.BytesIO(payload))
    assert wb.sheetnames == ["Sheet1"]  # never the estimator's second sheet
    ws = wb.active
    ranges = {str(r) for r in ws.merged_cells.ranges}

    # letterhead + title + header block
    assert "E1:F3" in ranges and "A4:F4" in ranges
    assert ws["A4"].value == "QUOTATION"
    assert ws["A4"].font.bold is True and ws["A4"].font.size == 16
    assert ws["A4"].font.name == "Arial Black"
    assert ws["A4"].font.color.rgb == "FFFF0000"  # red house title
    assert ws.row_dimensions[1].height == 24.0
    assert ws.row_dimensions[4].height == 21.0
    assert ws["C5"].value == CLIENT_NAME and ws["C5"].font.bold is True
    assert ws["F5"].value == CLIENT_REF
    assert ws["F6"].value == DATE_TEXT
    assert ws["F6"].number_format == excel_export.DATE_FMT
    # unissued quotation -> live client address split over C6/C7 (reference style)
    assert ws["C6"].value == "123 Sample St., Calamba City,"
    assert ws["C7"].value == "LAGUNA, 4027"
    assert f"{ws['C6'].value} {ws['C7'].value}" == LIVE_ADDRESS
    assert ws["A8"].value == "Attention:" and ws["C8"].value == ATTENTION
    assert ws["A9"].value == "CC:" and ws["C9"].value == CC_EMAIL

    # table header + spacer (C11 carries no border, D11 closes the box)
    assert ws["A10"].value == "ITEM"
    assert ws["D10"].value == "PROJECT DESCRIPTION"
    assert ws["E10"].value == "UNIT PRICE" and ws["F10"].value == "AMOUNT"
    assert ws["C11"].border.left is None
    assert ws["D11"].border.top.style == "thin"

    # items: one row per description line, blank line hand-sized
    assert ws["A12"].value == "1.)" and ws["A12"].font.bold is True
    assert ws["D12"].value == ITEM1_LINE
    assert ws["B12"].value == 10 and ws["C12"].value == "set"
    assert ws["E12"].value == 1500.5 and ws["E12"].number_format == excel_export.ACCOUNTING
    assert ws["F12"].value == 15005
    assert ws["D13"].value is None
    assert ws.row_dimensions[13].height == 15.6  # first blank line
    assert ws["D14"].value == "Materials:" and ws["D14"].font.bold is True
    assert ws["D15"].value == "GI pipe 2x2x1.2mm" and not ws["D15"].font.bold
    assert ws["D16"].value == "Deliver and install on-site"
    assert ws["A17"].value is None  # blank separator between item blocks
    assert ws["A18"].value == "2.)" and ws["F18"].value == 1250
    assert ws["A19"].value is None and ws["D19"].border.bottom.style == "thin"
    # the reference closes the box with left+right+bottom on all six columns
    assert ws["C19"].border.right.style == "thin"
    assert ws["F19"].border.left.style == "thin"

    # totals row: VAT-inclusive value in PESO, label in ACCOUNTING
    assert ws["E20"].value == "Total Amount" and ws["E20"].font.bold is True
    assert ws["F20"].value == 18205.6  # subtotal 16255.00 × 1.12
    assert ws["F20"].number_format == excel_export.PESO
    assert "₱" in ws["F20"].number_format
    # `VAT Included` row directly under the total (reference row 28)
    assert ws["F21"].value == "VAT Included" and ws["F21"].font.bold is True
    assert ws["F21"].number_format == excel_export.PESO
    assert ws["E21"].value is None and ws["E21"].font.bold is True

    # terms block (values as-is, no invented fallbacks, no `VAT Excluded`)
    assert ws["A22"].value == "Lead Time:" and ws["C22"].value == LEAD_TIME
    assert ws["F22"].value is None
    assert ws["A23"].value == "Payment:" and ws["C23"].value == PAYMENT
    assert ws["A24"].value == "Validity:" and ws["C24"].value == VALIDITY

    # house signature block
    assert ws["A26"].value == "Prepared By:" and ws["E26"].value == "Noted by:"
    assert ws["A28"].value == "Ms. Teng Donato" and ws["A28"].font.bold is True
    assert ws["E28"].value == "Elmer E. Donato" and ws["E28"].font.bold is True
    assert ws["A29"].value == "Technical Sales Representative"
    assert ws["E29"].value == "Gen. Manager"

    # figure photo band (column C, reference box, 34 rows) + merged caption
    # at total + 11 + band
    assert ws["A65"].value == CAPTION
    assert "A65:F65" in ranges
    assert ws.row_dimensions[65].height == 24.75
    figure = next(im for im in ws._images if im.anchor._from.row == 30)
    assert figure.anchor._from.col == 2  # column C, like the reference
    assert (figure.anchor.ext.cx, figure.anchor.ext.cy) == (5010150, 6448425)

    # on-screen annotation outside the print area; internal cost block never emitted
    assert ws["H22"].value == f"{SUBJECT.upper()} - Materials"  # total + 2
    assert ws["H22"].font.bold is True
    assert ws["H4"].value is None
    assert ws["H34"].value is None

    # page setup
    assert ws.print_area == "'Sheet1'!$A$1:$F$65"
    assert ws.page_setup.orientation == "portrait"
    assert ws.page_setup.paperSize == 9
    assert ws.page_setup.horizontalDpi == 300
    assert ws.page_margins.left == 0.15
    # figure + logo + two signature images
    assert len(ws._images) == 4


async def test_export_general_without_figure_uses_shorter_sheet(
    db_session, local_storage
):
    project = await _project(db_session)
    quotation = await excel_import.import_quotation(
        db_session,
        project_id=project.id,
        filename="house.xlsx",
        data=_house_xlsx(with_figure=False),
    )

    links = (
        await db_session.execute(
            select(Attachment).where(
                Attachment.entity_type == str(AttachmentEntity.QUOTATION),
                Attachment.entity_id == quotation.id,
            )
        )
    ).scalars().all()
    assert {link.kind for link in links} == {"supporting"}  # no figure stored

    payload, _ = await excel_export.export_general(db_session, quotation.id)
    ws = load_workbook(io.BytesIO(payload)).active
    assert ws["A31"].value == CAPTION  # caption at total + 10 without a photo
    assert ws.print_area == "'Sheet1'!$A$1:$F$31"
    assert len(ws._images) == 3  # logo + two signatures


async def test_export_detailed_returns_original_bytes(db_session, local_storage):
    project = await _project(db_session)
    data = _house_xlsx()
    quotation = await excel_import.import_quotation(
        db_session, project_id=project.id, filename="house_working.xlsx", data=data
    )

    payload, name = await excel_export.export_detailed(db_session, quotation.id)

    assert name == "house_working.xlsx"
    assert payload == data
    assert hashlib.sha256(payload).hexdigest() == hashlib.sha256(data).hexdigest()


async def test_export_detailed_requires_stored_source(db_session, local_storage):
    project = await _project(db_session)
    quotation = await quotation_service.create_quotation(
        db_session,
        QuotationCreate(
            project_id=project.id,
            items=[
                QuotationItemIn(
                    description="Manual line",
                    qty=Decimal("1"),
                    unit="pc",
                    unit_price=Decimal("100.00"),
                )
            ],
        ),
    )
    detail = await quotation_service.get_quotation(db_session, quotation.id)
    assert detail.has_source_file is False

    with pytest.raises(ConflictError) as exc:
        await excel_export.export_detailed(db_session, quotation.id)
    assert exc.value.status == 409


# ----------------------------------------------------------------------- RBAC ---


def test_import_endpoint_enforces_authentication_and_rbac():
    from app.core.security import create_access_token
    from app.main import create_app

    files = {"file": ("house_working.xlsx", _house_xlsx(), XLSX_MEDIA)}
    params = {"project_id": str(uuid.uuid4())}

    with TestClient(create_app()) as client:
        res = client.post("/api/v1/quotations/import", params=params, files=files)
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"

        fabricator = create_access_token(user_id=uuid.uuid4(), role="fabricator")
        res = client.post(
            "/api/v1/quotations/import",
            params=params,
            files=files,
            headers={"Authorization": f"Bearer {fabricator}"},
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "permission_denied"


def test_export_endpoint_auth_and_errors():
    from app.core.security import create_access_token
    from app.main import create_app

    admin = create_access_token(user_id=uuid.uuid4(), role="admin")
    auth = {"Authorization": f"Bearer {admin}"}
    missing = str(uuid.uuid4())

    with TestClient(create_app()) as client:
        res = client.get(f"/api/v1/quotations/{missing}/export")
        assert res.status_code == 401
        assert res.json()["error"]["code"] == "unauthorized"

        res = client.get(f"/api/v1/quotations/{missing}/export", headers=auth)
        assert res.status_code == 404
        assert res.json()["error"]["code"] == "not_found"

        res = client.get(f"/api/v1/quotations/{missing}/export?variant=pdf", headers=auth)
        assert res.status_code == 422
        assert res.json()["error"]["code"] == "validation_error"


def test_put_keeps_formula_lookalike_text_literal():
    """A leading '=' must never become a live formula in the workbook.

    openpyxl types `\"=...\"` as data_type \"f\", so a client-supplied name or
    remark would execute in the recipient's Excel (formula injection, audit
    T2). `_put` forces those cells back to text; numbers are untouched.
    """
    ws = Workbook().active

    injected = excel_export._put(ws, 1, 1, '=HYPERLINK("http://evil.example","click")')
    assert injected.data_type == "s"  # inline string, not "f"
    assert injected.value.startswith("=HYPERLINK")  # literal text is preserved

    plain = excel_export._put(ws, 1, 2, "Fabricate truss")
    assert plain.data_type == "s"
    assert plain.value == "Fabricate truss"

    number = excel_export._put(ws, 1, 3, 1500.5)
    assert number.data_type == "n"
    assert number.value == 1500.5
