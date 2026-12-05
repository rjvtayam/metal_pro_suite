"""Quotation money math — Decimal only, HALF_UP quantization (spec §0)."""

from decimal import Decimal

from app.modules.quotations.service import _split_base, compute_totals, line_amount


def test_line_amount_quantizes_half_up():
    assert line_amount(Decimal("3"), Decimal("10.005")) == Decimal("30.02")
    assert line_amount(Decimal("1"), Decimal("99.995")) == Decimal("100.00")
    assert line_amount(Decimal("2.5"), Decimal("10.10")) == Decimal("25.25")


def test_line_amount_zero_and_whole():
    assert line_amount(Decimal("7"), Decimal("0.00")) == Decimal("0.00")
    assert line_amount(Decimal("4"), Decimal("25.00")) == Decimal("100.00")


def test_totals_include_12_percent_vat():
    subtotal, vat, total = compute_totals([(Decimal("1"), Decimal("100.00"))])
    assert subtotal == Decimal("100.00")
    assert vat == Decimal("12.00")
    assert total == Decimal("112.00")


def test_totals_sum_lines_before_tax():
    # 3 × 10.005 = 30.015 -> 30.02 per line; 2 × 5 = 10.00
    subtotal, vat, total = compute_totals(
        [(Decimal("3"), Decimal("10.005")), (Decimal("2"), Decimal("5.00"))]
    )
    assert subtotal == Decimal("40.02")
    assert vat == Decimal("4.80")  # 40.02 * 0.12 = 4.8024 -> 4.80
    assert total == Decimal("44.82")


def test_totals_empty_is_zero():
    assert compute_totals([]) == (Decimal("0.00"), Decimal("0.00"), Decimal("0.00"))


def test_split_base_strips_revision_suffix():
    assert _split_base("QT-2026-0001-R1") == "QT-2026-0001"
    assert _split_base("QT-2026-0001-R12") == "QT-2026-0001"
    assert _split_base("QT-2026-0001") == "QT-2026-0001"
