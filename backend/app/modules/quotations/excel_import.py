"""Excel quotation import — parse the house-format working .xlsx.

The house workbook (Sheet1) is label-driven, so every generation of the
format parses (rows shift, labels do not):

    E1:F3 address box | A4 QUOTATION | A5 Customer: / C5 name /
    C6 address (C7 second line) | E5 Ref No: / F5 ref | E6 Date: / F6 date
    A8 Attention: / A9 CC:
    row 10 headers ITEM|QTY|UNIT|PROJECT DESCRIPTION|UNIT PRICE|AMOUNT
    rows 12+ items: col A `N.)` starts a line; D-only rows are sub-lines
    row with E=`Total Amount` / F=Σ or Σ×1.12 (cached) → integrity check
    A(total+2)..C(total+4) Lead Time / Payment / Validity
    figure caption below the total ('Figure …' text)

Rules:
  * Values only (data_only=True) — never evaluate formulas.
  * Money: Decimal(str(v)) quantized HALF_UP; line = qty × unit_price.
  * Σ lines vs cached total cell: mismatch > ₱0.01 → UnprocessableError(422)
    quoting both cell references (protects against stale formula caches).
    The cached total may be net or VAT-inclusive (Σ×1.12 — the reference
    `CORRECT FORMAT.xlsx` writes `=SUM(...)×(1+12%)`).
  * Errors carry cell refs ("F11") so the user can fix the workbook.
"""

import asyncio
import io
import re
from dataclasses import dataclass, field
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from uuid import UUID

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import UnprocessableError

MONEY = Decimal("0.01")
VAT_RATE = Decimal("0.12")  # house totals are VAT-inclusive (Σ × 1.12)
ITEM_RE = re.compile(r"^(\d+)\.\)$")

# label cell -> (value column offset from label column, field name)
DATE_FORMATS = (
    "%b. %d, %Y",   # Dec. 1, 2026
    "%b %d, %Y",    # Dec 1, 2026
    "%B. %d, %Y",   # December 1, 2026
    "%B %d, %Y",
    "%m/%d/%Y",
    "%Y-%m-%d",
)


@dataclass
class ParsedItem:
    line_no: int
    description: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    cell: str  # e.g. "A11" — for error messages


@dataclass
class ParsedQuotation:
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
    total_cell: str | None = None  # cached total cell ref (F28)
    items: list[ParsedItem] = field(default_factory=list)
    # figure image bytes extracted from the workbook (row >= 37 anchor)
    figure_png: bytes | None = None


def _text(value) -> str | None:
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def _to_decimal(value, cell: str) -> Decimal:
    if value is None or (isinstance(value, str) and not value.strip()):
        raise UnprocessableError(f"{cell}: missing numeric value.", details={"cell": cell})
    if isinstance(value, Decimal):
        return value
    if isinstance(value, int | float):
        # str() of a float from openpyxl is its shortest repr — exact enough
        # for currency cells; quantize immediately so no float math happens.
        try:
            return Decimal(str(value))
        except InvalidOperation as exc:
            raise UnprocessableError(
                f"{cell}: not a valid number.", details={"cell": cell}
            ) from exc
    cleaned = str(value).replace(",", "").replace("₱", "").replace("PHP", "").strip()
    try:
        return Decimal(cleaned)
    except InvalidOperation as exc:
        raise UnprocessableError(
            f"{cell}: not a valid number ({value!r}).", details={"cell": cell}
        ) from exc


def _money(value, cell: str) -> Decimal:
    return _to_decimal(value, cell).quantize(MONEY, rounding=ROUND_HALF_UP)


def _parse_date(value, cell: str) -> date | None:
    if value is None:
        return None
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    text = str(value).strip()
    if not text:
        return None
    for fmt in DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise UnprocessableError(
        f"{cell}: cannot parse date {text!r} (expected e.g. 'Dec. 1, 2026').",
        details={"cell": cell},
    )


def _find_label(ws, label: str, max_row: int = 12) -> tuple[int, int] | None:
    """Locate a header label cell ('Customer:', 'Ref No:' …) in rows 1..max_row."""
    target = label.lower()
    for row in ws.iter_rows(min_row=1, max_row=max_row, max_col=10):
        for cell in row:
            if cell.value is not None and str(cell.value).strip().lower() == target:
                return cell.row, cell.column
    return None


def _value_right_of(ws, row: int, col: int, span: int = 4) -> str | None:
    """First non-empty cell to the right of a label (C4 after A4, F4 after E4)."""
    for offset in range(1, span + 1):
        value = _text(ws.cell(row=row, column=col + offset).value)
        if value:
            return value
    return None


def _find_total_row(ws, start_row: int) -> int | None:
    for row in range(start_row, ws.max_row + 1):
        if _text(ws.cell(row=row, column=5).value) == "Total Amount":
            return row
    return None


def _parse_terms(ws, start_row: int, end_row: int, out: ParsedQuotation) -> None:
    mapping = {
        "lead time:": "lead_time_text",
        "payment:": "payment_terms",
        "validity:": "validity_terms",
    }
    for row in range(start_row, min(end_row, ws.max_row) + 1):
        label = _text(ws.cell(row=row, column=1).value)
        if label and label.lower() in mapping:
            value = _text(ws.cell(row=row, column=3).value)
            if value:
                setattr(out, mapping[label.lower()], value)


def _parse_caption(ws, total_row: int) -> str | None:
    """Figure caption lives in merged A58:F58 — first 'Figure …' text below total."""
    for row in range(total_row + 1, ws.max_row + 1):
        for col in range(1, 7):
            value = _text(ws.cell(row=row, column=col).value)
            if value and value.lower().startswith("figure"):
                return value
    return None


def _parse_items(ws, header_row: int, total_row: int) -> list[ParsedItem]:
    items: list[ParsedItem] = []
    current: ParsedItem | None = None
    for row in range(header_row + 1, total_row):
        a_val = ws.cell(row=row, column=1).value
        d_val = _text(ws.cell(row=row, column=4).value)
        match = ITEM_RE.match(str(a_val).strip()) if a_val is not None else None

        if match:
            qty_cell = f"B{row}"
            price_cell = f"E{row}"
            qty = _to_decimal(ws.cell(row=row, column=2).value, qty_cell)
            if qty <= 0:
                raise UnprocessableError(
                    f"{qty_cell}: quantity must be greater than zero.",
                    details={"cell": qty_cell},
                )
            unit_price = _money(ws.cell(row=row, column=5).value, price_cell)
            if not d_val:
                raise UnprocessableError(
                    f"D{row}: missing item description.", details={"cell": f"D{row}"}
                )
            current = ParsedItem(
                line_no=len(items) + 1,
                description=d_val,
                qty=qty,
                unit=_text(ws.cell(row=row, column=3).value) or "pcs",
                unit_price=unit_price,
                cell=f"A{row}",
            )
            items.append(current)
            # per-line cached amount check (F column) when present
            cached = ws.cell(row=row, column=6).value
            if cached is not None:
                expected = (qty * unit_price).quantize(MONEY, rounding=ROUND_HALF_UP)
                found = _money(cached, f"F{row}")
                if abs(expected - found) > MONEY:
                    raise UnprocessableError(
                        f"F{row}: line amount {found} does not equal "
                        f"qty × unit price ({expected}).",
                        details={"cell": f"F{row}", "expected": str(expected),
                                 "found": str(found)},
                    )
        elif current is not None and d_val:
            # description sub-line (D-only row)
            sep = "\n" if current.description else ""
            merged = current.description + sep + d_val
            if len(merged) > 2000:
                raise UnprocessableError(
                    f"D{row}: description exceeds 2000 characters.",
                    details={"cell": f"D{row}"},
                )
            current.description = merged
        elif current is not None and not d_val:
            # blank row inside the block (r15/r20 spacers) — keep as empty line
            # only when followed by more D content; trailing blanks are stripped
            # by _strip_trailing_blank_lines below.
            current.description += "\n"

    # strip trailing blank sub-lines (r15-style spacers at block end)
    for item in items:
        item.description = item.description.rstrip("\n")
        if not item.description:
            raise UnprocessableError(
                f"{item.cell}: item has no description.", details={"cell": item.cell}
            )
    return items


def _extract_figure(ws) -> bytes | None:
    """Figure image = the anchored picture at/below row 37 (0-based), largest."""
    best: bytes | None = None
    best_area = 0
    for img in getattr(ws, "_images", []):
        anchor = img.anchor
        frm = getattr(anchor, "_from", None)
        if frm is None or frm.row < 37:
            continue
        try:
            data = img._data()
        except Exception:  # noqa: BLE001 — unreadable embedded image
            continue
        ext = getattr(anchor, "ext", None)
        area = (ext.cx or 0) * (ext.cy or 0) if ext is not None else len(data)
        if area >= best_area:
            best, best_area = data, area
    return best


def parse_workbook(data: bytes) -> ParsedQuotation:
    """Parse house-format workbook bytes → ParsedQuotation (422 on problems)."""
    try:
        wb = load_workbook(io.BytesIO(data), data_only=True)
    except Exception as exc:  # noqa: BLE001 — BadZipFile, InvalidFileException…
        raise UnprocessableError(
            "File is not a readable .xlsx workbook.", details={"reason": str(exc)}
        ) from exc

    ws = wb[wb.sheetnames[0]]
    out = ParsedQuotation()

    cust = _find_label(ws, "Customer:")
    if cust is None:
        raise UnprocessableError(
            "Sheet does not look like a Metal-Pro quotation "
            "(no 'Customer:' label found in the header block).",
            details={"expected": "Customer: label in A4"},
        )
    out.client_name = _value_right_of(ws, *cust)
    address = _text(ws.cell(row=cust[0] + 1, column=cust[1] + 2).value)
    continuation = _text(ws.cell(row=cust[0] + 2, column=cust[1] + 2).value)
    if address and continuation:
        # two-line address block (C6/C7 in the reference) → one joined string
        address = f"{address}{'' if address.endswith(',') else ','} {continuation}"
    out.client_address = address

    ref = _find_label(ws, "Ref No:")
    if ref:
        out.client_ref_no = _value_right_of(ws, *ref, span=2)
    dt = _find_label(ws, "Date:")
    if dt:
        date_value = ws.cell(row=dt[0], column=dt[1] + 1).value
        out.issue_date = _parse_date(date_value, f"{get_column_letter(dt[1] + 1)}{dt[0]}")
    att = _find_label(ws, "Attention:")
    if att:
        out.client_attention = _value_right_of(ws, *att)
    cc = _find_label(ws, "CC:")
    if cc:
        out.client_cc = _value_right_of(ws, *cc)

    # table: header row contains 'ITEM' in col A
    header_row = None
    for row in range(cust[0], min(cust[0] + 10, ws.max_row) + 1):
        if _text(ws.cell(row=row, column=1).value) == "ITEM":
            header_row = row
            break
    if header_row is None:
        raise UnprocessableError(
            "Quotation table header (ITEM/QTY/UNIT…) not found.",
            details={"expected": "row with 'ITEM' in column A"},
        )

    total_row = _find_total_row(ws, header_row + 1)
    if total_row is None:
        raise UnprocessableError(
            "Total row ('Total Amount') not found below the item table.",
            details={"expected": "E-column label 'Total Amount'"},
        )
    out.total_cell = f"F{total_row}"

    out.items = _parse_items(ws, header_row, total_row)
    if not out.items:
        raise UnprocessableError(
            "No line items found (expected rows like '1.)' in column A).",
            details={"cell": f"A{header_row + 1}"},
        )

    # integrity: Σ recomputed lines vs the workbook's cached total — the house
    # total is VAT-inclusive (Σ × 1.12); older working files store the net Σ.
    cached_total = _money(ws.cell(row=total_row, column=6).value, out.total_cell)
    computed = sum(
        ((i.qty * i.unit_price).quantize(MONEY, rounding=ROUND_HALF_UP) for i in out.items),
        Decimal("0"),
    ).quantize(MONEY, rounding=ROUND_HALF_UP)
    vat_inclusive = (computed * (Decimal("1") + VAT_RATE)).quantize(
        MONEY, rounding=ROUND_HALF_UP
    )
    if min(abs(computed - cached_total), abs(vat_inclusive - cached_total)) > MONEY:
        raise UnprocessableError(
            f"{out.total_cell}: cached total {cached_total} does not match the "
            f"sum of line amounts ({computed}) or that sum plus 12% VAT "
            f"({vat_inclusive}). Recalculate the workbook "
            "(Ctrl+Alt+F9) and re-upload.",
            details={"cell": out.total_cell, "expected": str(computed),
                     "found": str(cached_total)},
        )

    _parse_terms(ws, total_row, total_row + 4, out)
    out.figure_caption = _parse_caption(ws, total_row)
    out.figure_png = _extract_figure(ws)
    return out


async def import_quotation(
    session: AsyncSession,
    *,
    project_id: UUID,
    filename: str | None,
    data: bytes,
    actor_id: UUID | None = None,
):
    """Upload → parse → create quotation → store source file + figure.

    Orchestration only: parsing/validation happens before any DB write so a
    422 leaves no partial quotation behind. Attachments: the original .xlsx is
    the SUPPORTING source file (drives has_source_file / Detailed export);
    the figure image is an ANNEX_PHOTO (re-embedded by General export).
    """
    from app.modules.media import service as media_service
    from app.modules.media.schemas import AttachmentCreate
    from app.modules.quotations import service as quotation_service
    from app.modules.quotations.schemas import QuotationCreate, QuotationItemIn
    from app.shared.storage_models import AttachmentEntity, AttachmentKind

    name = (filename or "").strip()
    if name.lower().startswith("~$"):
        raise UnprocessableError(
            "Excel lock file uploaded (~$…). Close the workbook and upload the "
            "real file.",
            details={"filename": name},
        )
    if not name.lower().endswith(".xlsx"):
        raise UnprocessableError(
            "Only .xlsx workbooks can be imported.",
            details={"filename": name or "(no name)"},
        )
    if not data.startswith(b"PK\x03\x04"):
        raise UnprocessableError(
            "File content is not an .xlsx workbook (bad signature).",
            details={"filename": name},
        )

    # Zip inflate + XML parse of the whole workbook is pure CPU; off-loop.
    parsed = await asyncio.to_thread(parse_workbook, data)

    payload = QuotationCreate(
        project_id=project_id,
        issue_date=parsed.issue_date,
        client_ref_no=parsed.client_ref_no,
        client_attention=parsed.client_attention,
        client_cc=parsed.client_cc,
        lead_time_text=parsed.lead_time_text,
        payment_terms=parsed.payment_terms,
        validity_terms=parsed.validity_terms,
        figure_caption=parsed.figure_caption,
        items=[
            QuotationItemIn(
                line_no=item.line_no,
                description=item.description,
                qty=item.qty,
                unit=item.unit,
                unit_price=item.unit_price,
            )
            for item in parsed.items
        ],
    )
    quotation = await quotation_service.create_quotation(
        session, payload, actor_id=actor_id
    )

    # original working file → Detailed export (SUPPORTING = source file)
    source = await media_service.upload_media(
        session, filename=name or "quotation.xlsx", data=data, actor_id=actor_id
    )
    await media_service.attach(
        session,
        AttachmentCreate(
            entity_type=AttachmentEntity.QUOTATION,
            entity_id=quotation.id,
            kind=AttachmentKind.SUPPORTING,
            media_id=source.id,
            sort_order=0,
        ),
        actor_id=actor_id,
    )

    # figure image → General export re-embeds it
    if parsed.figure_png:
        figure = await media_service.upload_media(
            session, filename="figure.png", data=parsed.figure_png, actor_id=actor_id
        )
        await media_service.attach(
            session,
            AttachmentCreate(
                entity_type=AttachmentEntity.QUOTATION,
                entity_id=quotation.id,
                kind=AttachmentKind.ANNEX_PHOTO,
                media_id=figure.id,
                sort_order=1,
            ),
            actor_id=actor_id,
        )

    # no explicit commit — get_session commits after the request handler
    return await quotation_service.get_quotation(session, quotation.id)
