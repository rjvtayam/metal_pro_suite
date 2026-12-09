"""Excel quotation export — General (generated house sheet) + Detailed (original).

General
    A freshly generated customer sheet in the exact house format, rebuilt
    cell-by-cell from the reference workbook (docs/QUOTATION_EXCEL_PLAN.md §1.3):

        rows  1-3    letterhead block: merged E1:F3 address box + logo at A1
        row   5      `QUOTATION` (merged A5:F5)
        rows  6-10   Customer / Ref No / Date / Attention / CC
        row  11      table header ITEM|QTY|UNIT|PROJECT DESCRIPTION|UNIT PRICE|AMOUNT
        row  12      blank spacer
        rows  13+    items — one spreadsheet row per description line, blanks kept
        row  N       blank row closing the table box
        row  N+1     Total Amount (₱ accounting format)
        rows  N+2..4 Lead Time / Payment / Validity (+ `VAT Excluded` in F)
        rows  N+5..8 Prepared By / Noted by signature box
        row  N+10    figure photo (20 rows tall)
        row  N+30    figure caption (merged A:F)
        H4           on-screen `{ref} {subject}` — outside the print area

    Only that customer block (`A1:F{last}` + `H4`) is ever produced. The
    estimator's internal pricing/margin region (H34+ and the second sheet) is
    never read, never serialized, never leaves the server.

Detailed
    The stored original working `.xlsx`, streamed byte for byte. No openpyxl
    re-save — re-saving would rewrite the file.

Money rule: every amount is computed/rounded in `Decimal` first; only the final
cell write hands openpyxl a number (Excel stores IEEE doubles anyway). No
formulas: openpyxl-written formulas have no cached value, so previews would
render blanks.
"""

import io
import re
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from functools import cache
from math import ceil
from pathlib import Path
from uuid import UUID

from openpyxl import Workbook
from openpyxl.drawing.image import Image as XLImage
from openpyxl.drawing.spreadsheet_drawing import AnchorMarker, OneCellAnchor
from openpyxl.drawing.xdr import XDRPositiveSize2D
from openpyxl.styles import Alignment, Border, Font, Side
from openpyxl.worksheet.properties import PageSetupProperties
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import ConflictError, NotFoundError
from app.modules.clients.service import get_client
from app.modules.media import service as media_service
from app.modules.projects.service import get_project
from app.modules.quotations import service
from app.shared import storage
from app.shared.storage_models import Attachment, AttachmentEntity, AttachmentKind

# --------------------------------------------------------------------- format ---

ASSET_DIR = Path(__file__).resolve().parents[2] / "shared" / "templates"
LETTERHEAD = ASSET_DIR / "mpro_document_logo.png"
SIGNATURE_PREPARED = ASSET_DIR / "signature_teng_donato.png"
SIGNATURE_NOTED = ASSET_DIR / "signature_elmer_donato.png"

# The address block printed inside the merged E1:F3 box on every house sheet.
LETTERHEAD_ADDRESS = (
    "Block 35, Lot 16, Seattle St.\n"
    "Calamba Hills, Bo. Barandal\n"
    "Calamba City, Laguna 4027\n"
    "Telefax No: 049 566 5506\n"
    "Email: admin@metalpro-industrial.com"
)

# Column widths (character units) straight off the reference sheet.
COL_WIDTHS = {
    "A": 5.7109375,
    "B": 5.28515625,
    "C": 7.28515625,
    "D": 53.5703125,
    "E": 14.28515625,
    "F": 15.7109375,
    "G": 17.7109375,
    "H": 62.7109375,
}
DEFAULT_COL_WIDTH = 8.7109375
DEFAULT_ROW_HEIGHT = 15.0
BASE_COL_WIDTH = 8

ACCOUNTING = r'_(* #,##0.00_);_(* \(#,##0.00\);_(* "-"??_);_(@_)'
PESO = r'_-[$₱-464]* #,##0.00_-;\-[$₱-464]* #,##0.00_-;_-[$₱-464]* "-"??_-;_-@_-'
DATE_FMT = "d-mmm-yy"

MONTH_ABBR = ("Jan.", "Feb.", "Mar.", "Apr.", "May", "Jun.",
              "Jul.", "Aug.", "Sep.", "Oct.", "Nov.", "Dec.")

# Fixed rows of the house sheet.
LETTERHEAD_ROWS = (1, 2, 3)
LETTERHEAD_ROW_HEIGHT = 24.0
TITLE_ROW = 5
TITLE_ROW_HEIGHT = 21.0
TABLE_HEADER_ROW = 11
ITEM_START_ROW = 13
# Offsets from the Total Amount row.
SIGNATURE_BOTTOM_OFFSET = 8   # row that closes the Prepared By / Noted by box
FIGURE_ROW_OFFSET = 10        # first row of the photo band
FIGURE_BAND_ROWS = 20         # the photo is 20 rows tall
CAPTION_ROW_OFFSET = 30       # caption row when a photo is present

# Sub-lines this short that end in ':' are section headers ("Materials:"),
# which the reference sheet renders bold; longer colon lines stay regular.
SECTION_HEADER_MAX = 20
# Blank description lines are hand-sized in the reference workbook: the first
# one is 15.6 pt, later ones 15.75 pt. Reproduced so the generated sheet
# matches the house file row for row.
BLANK_LINE_HEIGHTS = (15.6, 15.75)

# Figure caption band: A:F is ~101 characters wide, so the caption wraps; the
# reference row is 24.75 pt for a two-line caption.
CAPTION_WIDTH_CHARS = 95
CAPTION_LINE_PT = 12.375
CAPTION_MIN_LINES = 2

# Image anchors (EMU) and offsets, copied from the reference drawing XML.
LETTERHEAD_EXT = (2436480, 813249)          # A1, 2.66" × 0.89" (3:1 document logo)
FIGURE_EXT = (6781800, 3733800)             # A43, 7.42" × 4.08"
SIGNATURE_PREPARED_EXT = (810791, 400873)   # over "Ms. Teng Donato"
SIGNATURE_PREPARED_OFF = (142875, 161926)
SIGNATURE_NOTED_EXT = (859467, 261731)      # over "Elmer E. Donato"
SIGNATURE_NOTED_OFF = (62787, 186722)

# ------------------------------------------------------------------ payload ---


@dataclass(frozen=True)
class ExportLine:
    line_no: int
    description: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    amount: Decimal


@dataclass
class GeneralSheet:
    """Everything the customer sheet renders — no ORM objects, no DB session."""

    subject: str
    quotation_no: str = ""
    client_name: str | None = None
    client_address: str | None = None
    client_ref_no: str | None = None
    issue_date: date | None = None
    client_attention: str | None = None
    client_cc: str | None = None
    lead_time_text: str | None = None
    payment_terms: str | None = None
    validity_terms: str | None = None
    figure_caption: str | None = None
    subtotal: Decimal = Decimal("0.00")
    lines: list[ExportLine] = field(default_factory=list)
    figure_png: bytes | None = None
    # The house signature block is fixed: Teng Donato prepares, Elmer E.
    # Donato (Manager) notes. Overridable for tests / future signers.
    prepared_by_name: str = "Ms. Teng Donato"
    noted_by_name: str = "Elmer E. Donato"
    noted_by_position: str = "Manager"


# -------------------------------------------------------------------- styles ---

_THIN = Side(style="thin")
F8 = Font(name="Calibri", size=8)
F11 = Font(name="Calibri", size=11)
F11_BOLD = Font(name="Calibri", size=11, bold=True)
F12_BOLD = Font(name="Calibri", size=12, bold=True)
F16_BOLD = Font(name="Calibri", size=16, bold=True)
F_ARIAL_10_BOLD = Font(name="Arial", size=10, bold=True)   # D6
F_TAHOMA_10_BOLD = Font(name="Tahoma", size=10, bold=True, color="FF222222")  # F9/F10

AL_NONE = Alignment()
AL_CENTER = Alignment(horizontal="center")
AL_CENTER_MID = Alignment(horizontal="center", vertical="center")
AL_LEFT = Alignment(horizontal="left")
AL_LEFT_MID = Alignment(horizontal="left", vertical="center")
AL_MID = Alignment(vertical="center")
AL_RIGHT_MID_WRAP = Alignment(horizontal="right", vertical="center", wrap_text=True)
AL_CAPTION = Alignment(horizontal="center", vertical="center", wrap_text=True)


@cache
def _b(
    left: bool = False, right: bool = False, top: bool = False, bottom: bool = False
) -> Border:
    return Border(
        left=_THIN if left else None,
        right=_THIN if right else None,
        top=_THIN if top else None,
        bottom=_THIN if bottom else None,
    )


def _put(
    ws,
    row: int,
    col: int,
    value=None,
    *,
    font: Font = F11,
    align: Alignment = AL_NONE,
    fmt: str | None = None,
    border: Border | None = None,
):
    """Write one cell with its complete style — font/alignment/border are always
    explicit so no workbook-default index can leak in."""
    cell = ws.cell(row=row, column=col)
    cell.value = value
    cell.font = font
    cell.alignment = align
    if fmt is not None:
        cell.number_format = fmt
    cell.border = border if border is not None else _b()
    return cell


def _num(value: Decimal):
    """Decimal → the number openpyxl writes. Integer results stay exact ints;
    everything else goes through float only here, at the cell-write boundary."""
    if value == value.to_integral_value():
        return int(value)
    return float(value)


def _date_text(value: date | None) -> str:
    d = value or date.today()
    return f"{MONTH_ABBR[d.month - 1]} {d.day}, {d.year}"


def _is_section_header(text: str) -> bool:
    """`Materials:` → bold; a long line ending in ':' stays regular."""
    stripped = text.strip()
    return stripped.endswith(":") and len(stripped) <= SECTION_HEADER_MAX


# ------------------------------------------------------------------- builder ---


def build_general_workbook(data: GeneralSheet) -> bytes:
    """Render the customer sheet → .xlsx bytes (values only, no formulas)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Sheet1"
    for col, width in COL_WIDTHS.items():
        ws.column_dimensions[col].width = width

    ref = data.client_ref_no or data.quotation_no

    # --- row plan (pure arithmetic, so the layout is known before writing) --
    blocks: list[tuple[int, list[str], ExportLine]] = []
    row = ITEM_START_ROW
    for index, line in enumerate(data.lines):
        if index:
            row += 1  # blank separator between two item blocks
        parts = (line.description or "").strip("\n").split("\n")
        blocks.append((row, parts, line))
        row += len(parts)
    closure_row = row          # blank row that closes the table box
    total_row = row + 1        # "Total Amount"

    has_figure = bool(data.figure_png)
    figure_row = total_row + FIGURE_ROW_OFFSET if has_figure else None
    if data.figure_caption:
        caption_row = (
            total_row + CAPTION_ROW_OFFSET if has_figure else total_row + FIGURE_ROW_OFFSET
        )
    else:
        caption_row = None

    last_row = total_row + SIGNATURE_BOTTOM_OFFSET
    if caption_row is not None:
        last_row = caption_row
    elif figure_row is not None:
        last_row = figure_row + FIGURE_BAND_ROWS - 1

    # --- letterhead box (rows 1-3) ----------------------------------------
    for r in LETTERHEAD_ROWS:
        ws.row_dimensions[r].height = LETTERHEAD_ROW_HEIGHT
    _put(ws, 1, 5, LETTERHEAD_ADDRESS, font=F8, align=AL_RIGHT_MID_WRAP,
         border=_b(left=True, right=True, top=True, bottom=True))
    _put(ws, 1, 6, border=_b(right=True, top=True))
    _put(ws, 2, 5, border=_b(left=True))
    _put(ws, 2, 6, border=_b(right=True))
    _put(ws, 3, 5, border=_b(left=True, bottom=True))
    _put(ws, 3, 6, border=_b(right=True, bottom=True))
    ws.merge_cells("E1:F3")

    # --- title (row 5) -----------------------------------------------------
    ws.row_dimensions[TITLE_ROW].height = TITLE_ROW_HEIGHT
    _put(ws, TITLE_ROW, 1, "QUOTATION", font=F16_BOLD, align=AL_CENTER)
    ws.merge_cells("A5:F5")

    # --- header block (rows 6-10) ------------------------------------------
    _put(ws, 6, 1, "Customer:", border=_b(left=True, top=True))
    _put(ws, 6, 2, border=_b(top=True))
    _put(ws, 6, 3, data.client_name, font=F11_BOLD, border=_b(top=True))
    _put(ws, 6, 4, font=F_ARIAL_10_BOLD, border=_b(top=True))
    _put(ws, 6, 5, "Ref No:" + " " * 13, fmt=ACCOUNTING, border=_b(top=True))
    _put(ws, 6, 6, ref, fmt=ACCOUNTING, border=_b(right=True, top=True))

    _put(ws, 7, 1, border=_b(left=True))
    _put(ws, 7, 3, data.client_address)
    _put(ws, 7, 5, "Date:", fmt=ACCOUNTING)
    _put(ws, 7, 6, _date_text(data.issue_date), align=AL_LEFT, fmt=DATE_FMT,
         border=_b(right=True))

    _put(ws, 8, 1, border=_b(left=True))
    _put(ws, 8, 6, align=AL_LEFT, fmt=DATE_FMT, border=_b(right=True))

    _put(ws, 9, 1, "Attention:", border=_b(left=True))
    _put(ws, 9, 3, data.client_attention, font=F11_BOLD)
    _put(ws, 9, 6, font=F_TAHOMA_10_BOLD, align=AL_CENTER, border=_b(right=True))

    _put(ws, 10, 1, "CC:", border=_b(left=True))
    _put(ws, 10, 3, data.client_cc, font=F11_BOLD)
    _put(ws, 10, 6, font=F_TAHOMA_10_BOLD, align=AL_CENTER, border=_b(right=True))

    # --- table header (row 11) + spacer (row 12) ---------------------------
    headings = ("ITEM", "QTY", "UNIT", "PROJECT DESCRIPTION", "UNIT PRICE", "AMOUNT")
    for col, text in enumerate(headings, start=1):
        if col <= 5:
            border = _b(left=True, right=True, top=True, bottom=True)
        else:
            border = _b(right=True, top=True, bottom=True)
        fmt = ACCOUNTING if col >= 5 else None
        _put(ws, TABLE_HEADER_ROW, col, text, font=F11_BOLD, align=AL_CENTER,
             fmt=fmt, border=border)

    _put(ws, 12, 1, font=F11_BOLD, align=AL_CENTER, border=_b(left=True))
    _put(ws, 12, 2, font=F11_BOLD, align=AL_CENTER, border=_b(left=True, right=True))
    _put(ws, 12, 3, font=F11_BOLD, align=AL_CENTER)  # C12 carries no border
    _put(ws, 12, 4, font=F11_BOLD, align=AL_CENTER,
         border=_b(left=True, right=True, top=True))
    _put(ws, 12, 5, font=F11_BOLD, align=AL_CENTER, fmt=ACCOUNTING,
         border=_b(left=True, right=True))
    _put(ws, 12, 6, font=F11_BOLD, align=AL_CENTER, fmt=ACCOUNTING,
         border=_b(right=True, top=True))

    # --- item rows ---------------------------------------------------------
    blank_seen = 0
    for index, (start, parts, line) in enumerate(blocks):
        if index:  # blank separator row between item blocks
            _sub_row(ws, start - 1, None, font_d=F12_BOLD)
            blank_seen += 1

        _put(ws, start, 1, f"{line.line_no}.)", font=F11_BOLD, align=AL_CENTER_MID,
             border=_b(left=True, right=True))
        _put(ws, start, 2, _num(line.qty), font=F11_BOLD, align=AL_CENTER_MID,
             border=_b(left=True, right=True))
        _put(ws, start, 3, line.unit, font=F11_BOLD, align=AL_CENTER_MID,
             border=_b(left=True, right=True))
        _put(ws, start, 4, parts[0] or None, font=F11_BOLD, align=AL_LEFT_MID,
             fmt=ACCOUNTING, border=_b(left=True, right=True))
        _put(ws, start, 5, _num(line.unit_price), font=F11_BOLD, align=AL_LEFT_MID,
             fmt=ACCOUNTING, border=_b(left=True, right=True))
        _put(ws, start, 6, _num(line.amount), font=F11_BOLD, align=AL_MID,
             fmt=ACCOUNTING, border=_b(right=True))

        for offset, text in enumerate(parts[1:], start=1):
            if not text:
                height = BLANK_LINE_HEIGHTS[min(blank_seen, len(BLANK_LINE_HEIGHTS) - 1)]
                blank_seen += 1
                _sub_row(ws, start + offset, None, font_d=F12_BOLD, height=height)
            else:
                font_d = F11_BOLD if _is_section_header(text) else F11
                _sub_row(ws, start + offset, text, font_d=font_d)

    # --- row closing the table box ----------------------------------------
    _put(ws, closure_row, 1, font=F11, align=AL_CENTER_MID,
         border=_b(left=True, right=True, bottom=True))
    _put(ws, closure_row, 2, font=F11, align=AL_CENTER_MID,
         border=_b(left=True, right=True, bottom=True))
    _put(ws, closure_row, 3, font=F11, align=AL_CENTER_MID,
         border=_b(left=True, bottom=True))
    _put(ws, closure_row, 4, font=F11, align=AL_MID, fmt=ACCOUNTING,
         border=_b(left=True, right=True, bottom=True))
    _put(ws, closure_row, 5, fmt=ACCOUNTING,
         border=_b(left=True, right=True, bottom=True))
    _put(ws, closure_row, 6, fmt=ACCOUNTING, border=_b(right=True, bottom=True))

    # --- Total Amount row ---------------------------------------------------
    _put(ws, total_row, 1, border=_b(left=True, top=True, bottom=True))
    _put(ws, total_row, 2, border=_b(top=True, bottom=True))
    _put(ws, total_row, 3, border=_b(top=True, bottom=True))
    _put(ws, total_row, 4, border=_b(top=True, bottom=True))
    _put(ws, total_row, 5, "Total Amount", font=F11_BOLD, fmt=ACCOUNTING,
         border=_b(top=True, bottom=True))
    _put(ws, total_row, 6, _num(data.subtotal), font=F11_BOLD, fmt=PESO,
         border=_b(left=True, right=True, top=True, bottom=True))

    # --- terms (total+1 … total+3) ----------------------------------------
    terms = (
        ("Lead Time:", data.lead_time_text),
        ("Payment:", data.payment_terms),
        ("Validity:", data.validity_terms),
    )
    for offset, (label, value) in enumerate(terms, start=1):
        r = total_row + offset
        _put(ws, r, 1, label, border=_b(left=True))
        _put(ws, r, 3, value, align=AL_LEFT_MID if label == "Validity:" else AL_NONE)
        _put(ws, r, 6, "VAT Excluded" if offset == 1 else None,
             align=AL_CENTER if offset == 1 else AL_NONE, fmt=ACCOUNTING,
             border=_b(right=True))

    # --- Prepared By / Noted by box (total+4 … total+8) --------------------
    for offset in (4, 6):  # two empty rows inside the box
        _put(ws, total_row + offset, 1, border=_b(left=True))
        _put(ws, total_row + offset, 6, fmt=ACCOUNTING, border=_b(right=True))

    _put(ws, total_row + 5, 1, "Prepared By:", border=_b(left=True))
    _put(ws, total_row + 5, 5, "Noted by:")
    _put(ws, total_row + 5, 6, fmt=ACCOUNTING, border=_b(right=True))

    _put(ws, total_row + 7, 1, data.prepared_by_name, font=F11_BOLD,
         border=_b(left=True))
    _put(ws, total_row + 7, 5, data.noted_by_name, font=F11_BOLD)
    _put(ws, total_row + 7, 6, fmt=ACCOUNTING, border=_b(right=True))

    bottom = total_row + SIGNATURE_BOTTOM_OFFSET
    _put(ws, bottom, 1, border=_b(left=True, bottom=True))
    _put(ws, bottom, 2, border=_b(bottom=True))
    _put(ws, bottom, 3, border=_b(bottom=True))
    _put(ws, bottom, 4, border=_b(bottom=True))
    _put(ws, bottom, 5, data.noted_by_position, border=_b(bottom=True))
    _put(ws, bottom, 6, fmt=ACCOUNTING, border=_b(right=True, bottom=True))

    # --- figure + caption ---------------------------------------------------
    if figure_row is not None:
        _add_picture(ws, _one_cell(0, figure_row - 1, 0, 0, FIGURE_EXT), data.figure_png)
    if caption_row is not None:
        _write_caption(ws, caption_row, data.figure_caption or "")

    # --- images: logo, then the two signatures (reference drawing order) ----
    _add_picture(ws, _one_cell(0, 0, 0, 0, LETTERHEAD_EXT), _asset(LETTERHEAD))
    _add_picture(
        ws,
        _one_cell(0, total_row + 4, *SIGNATURE_PREPARED_OFF, SIGNATURE_PREPARED_EXT),
        _asset(SIGNATURE_PREPARED),
    )
    _add_picture(
        ws,
        _one_cell(4, total_row + 4, *SIGNATURE_NOTED_OFF, SIGNATURE_NOTED_EXT),
        _asset(SIGNATURE_NOTED),
    )

    # --- on-screen caption (outside the print area, like the reference) -----
    _put(ws, 4, 8, f"{ref} {data.subject}".strip(), font=F11)

    # --- page setup ---------------------------------------------------------
    ws.sheet_format.baseColWidth = BASE_COL_WIDTH
    ws.sheet_format.defaultColWidth = DEFAULT_COL_WIDTH
    ws.sheet_format.defaultRowHeight = DEFAULT_ROW_HEIGHT
    ws.print_area = f"A1:F{last_row}"
    ws.page_setup.orientation = "portrait"
    ws.page_setup.paperSize = 9  # A4
    ws.page_setup.horizontalDpi = 300
    ws.page_setup.verticalDpi = 300
    ws.sheet_properties.pageSetUpPr = PageSetupProperties(fitToPage=True)
    margins = ws.page_margins
    margins.left, margins.right = 0.15, 0.0
    margins.top, margins.bottom = 0.25, 0.5
    margins.header = margins.footer = 0.511811023622047

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()


def _sub_row(ws, row: int, value, *, font_d: Font, height: float | None = None) -> None:
    """A description continuation row: only verticals, no top/bottom borders.

    `font_d` styles only the D cell — the reference bolds `Materials:` (and
    sizes blank rows at 12 pt) in D while A/B/C/E/F on that row stay Calibri 11.
    """
    if height is not None:
        ws.row_dimensions[row].height = height
    _put(ws, row, 1, font=F11, align=AL_CENTER_MID, border=_b(left=True, right=True))
    _put(ws, row, 2, font=F11, align=AL_CENTER_MID, border=_b(left=True, right=True))
    _put(ws, row, 3, font=F11, align=AL_CENTER_MID, border=_b(left=True, right=True))
    _put(ws, row, 4, value, font=font_d, align=AL_LEFT_MID, fmt=ACCOUNTING,
         border=_b(left=True, right=True))
    _put(ws, row, 5, font=F11, align=AL_LEFT_MID, fmt=ACCOUNTING,
         border=_b(left=True, right=True))
    _put(ws, row, 6, font=F11, align=AL_MID, fmt=ACCOUNTING, border=_b(right=True))


def _write_caption(ws, row: int, caption: str) -> None:
    lines = max(CAPTION_MIN_LINES, ceil(max(1, len(caption)) / CAPTION_WIDTH_CHARS))
    ws.row_dimensions[row].height = round(CAPTION_LINE_PT * lines, 2)
    _put(ws, row, 1, caption, font=F11_BOLD, align=AL_CAPTION)
    ws.merge_cells(start_row=row, start_column=1, end_row=row, end_column=6)


# -------------------------------------------------------------------- images ---


def _asset(path: Path) -> bytes | None:
    """A missing optional asset must not 500 the export."""
    try:
        return path.read_bytes()
    except OSError:
        return None


def _add_picture(ws, anchor, payload: bytes | None) -> None:
    if not payload:
        return
    try:
        image = XLImage(io.BytesIO(payload))
    except Exception:  # noqa: BLE001 — a corrupt annex photo must not 500 the export
        return
    image.anchor = anchor
    ws.add_image(image)


def _one_cell(
    col: int, row: int, col_off: int, row_off: int, ext: tuple[int, int]
) -> OneCellAnchor:
    cx, cy = ext
    return OneCellAnchor(
        _from=AnchorMarker(col=col, row=row, colOff=col_off, rowOff=row_off),
        ext=XDRPositiveSize2D(cx=cx, cy=cy),
    )


# ------------------------------------------------------------------ loaders ---


async def _load_attachment(
    session: AsyncSession, quotation_id: UUID, kind: AttachmentKind
) -> Attachment | None:
    stmt = (
        select(Attachment)
        .where(
            Attachment.entity_type == str(AttachmentEntity.QUOTATION),
            Attachment.entity_id == quotation_id,
            Attachment.kind == str(kind),
        )
        .order_by(Attachment.sort_order, Attachment.created_at)
        .limit(1)
    )
    return (await session.execute(stmt)).scalar_one_or_none()


async def _figure_bytes(session: AsyncSession, quotation_id: UUID) -> bytes | None:
    link = await _load_attachment(session, quotation_id, AttachmentKind.ANNEX_PHOTO)
    if link is None:
        return None
    media = await media_service.get_media(session, link.media_id)
    if not (media.mime or "").startswith("image/"):
        return None
    try:
        return storage.read_local(media.storage_key)
    except NotFoundError:
        return None


async def _source_file(session: AsyncSession, quotation_id: UUID) -> tuple[bytes, str] | None:
    link = await _load_attachment(session, quotation_id, AttachmentKind.SUPPORTING)
    if link is None:
        return None
    media = await media_service.get_media(session, link.media_id)
    try:
        data = storage.read_local(media.storage_key)
    except NotFoundError:
        return None
    return data, media.original_name or "quotation.xlsx"


async def _sheet_data(session: AsyncSession, quotation) -> GeneralSheet:
    project = await get_project(session, quotation.project_id)

    client_name = quotation.client_name_snapshot
    client_address = quotation.client_address_snapshot
    if client_name is None:  # not issued yet → live client rows
        client = await get_client(session, project.client_id)
        client_name = client.name
        client_address = ", ".join(
            p for p in (
                client.address_line1, client.address_line2, client.city,
                client.region, client.postal_code,
            ) if p
        ) or None

    return GeneralSheet(
        subject=project.subject,
        quotation_no=quotation.quotation_no,
        client_name=client_name,
        client_address=client_address,
        client_ref_no=quotation.client_ref_no,
        issue_date=quotation.issue_date,
        client_attention=quotation.client_attention,
        client_cc=quotation.client_cc,
        lead_time_text=quotation.lead_time_text,
        payment_terms=quotation.payment_terms,
        validity_terms=quotation.validity_terms,
        figure_caption=quotation.figure_caption,
        subtotal=quotation.subtotal,
        lines=[
            ExportLine(
                line_no=item.line_no,
                description=item.description,
                qty=item.qty,
                unit=item.unit,
                unit_price=item.unit_price,
                amount=item.amount,
            )
            for item in quotation.items
        ],
        figure_png=await _figure_bytes(session, quotation.id),
    )


# --------------------------------------------------------------- filenames ---


def _slug(text: str) -> str:
    """`Fabrication of Operator's Working Table GI` →
    `Fabrication_of_Operators_Working_Table_GI` (their naming style)."""
    stripped = (text or "").replace("'", "").replace("\u2019", "")
    return re.sub(r"_{2,}", "_", re.sub(r"[^A-Za-z0-9]+", "_", stripped)).strip("_")


def _download_name(prefix: str, slug: str) -> str:
    ref = re.sub(r"[^A-Za-z0-9._-]+", "_", prefix or "").strip("._") or "quotation"
    stem = f"{ref}_{slug}" if slug else ref
    return f"{stem[:180]}.xlsx"


# ----------------------------------------------------------------- handlers ---


async def export_general(session: AsyncSession, quotation_id: UUID) -> tuple[bytes, str]:
    """Generated customer sheet → (bytes, download filename)."""
    quotation = await service.get_quotation(session, quotation_id)
    data = await _sheet_data(session, quotation)
    payload = build_general_workbook(data)
    name = _download_name(
        data.client_ref_no or data.quotation_no, _slug(data.subject)
    )
    return payload, name


async def export_detailed(session: AsyncSession, quotation_id: UUID) -> tuple[bytes, str]:
    """Original uploaded working file, byte identical → (bytes, filename)."""
    await service.get_quotation(session, quotation_id)  # 404 on unknown/deleted
    found = await _source_file(session, quotation_id)
    if found is None:
        raise ConflictError(
            "No working Excel file is stored for this quotation. "
            "Upload the working .xlsx first, then download the Detailed Quotation."
        )
    # media._clean_name already reduced the original to [A-Za-z0-9_.-].
    data, name = found
    return data, name
