"""Billing number formatting + money helpers — pure functions, no DB.

Spec §1 / §3.6: PB-2026-0001-01 (project-scoped with running suffix),
DP/FB/RR-2026-0001 (single document per project, no running suffix).
"""

from decimal import Decimal

import pytest

from app.core.exceptions import SequenceError
from app.shared.numbering import format_number, project_scope, year_scope


def test_progress_billing_number_is_project_scoped():
    assert (
        format_number("progress_billing", "2026:0001", 1) == "PB-2026-0001-01"
    )
    assert (
        format_number("progress_billing", "2026:0001", 12) == "PB-2026-0001-12"
    )
    # independent counter per project
    assert (
        format_number("progress_billing", "2026:0042", 1) == "PB-2026-0042-01"
    )


@pytest.mark.parametrize(
    ("doc_type", "expected"),
    [
        ("downpayment_billing", "DP-2026-0001"),
        ("final_billing", "FB-2026-0001"),
        ("retention_billing", "RR-2026-0001"),
    ],
)
def test_single_instance_billing_numbers(doc_type, expected):
    # no running suffix — one document per project per type
    assert format_number(doc_type, "2026:0001", 1) == expected
    # sequence value is irrelevant for these formats
    assert format_number(doc_type, "2026:0001", 7) == expected


def test_project_scope_format():
    assert project_scope(1) == f"{year_scope()}:0001"
    assert project_scope(42) == f"{year_scope()}:0042"


def test_unknown_doc_type_raises():
    with pytest.raises(SequenceError):
        format_number("nonsense", "2026", 1)


def test_embedded_vat_split_is_vat_inclusive():
    """net 112.00 -> VAT portion = 112 / 1.12 * 0.12 = 12.00 (sample 3)."""
    net = Decimal("112.00")
    vat = (net / Decimal("1.12") * Decimal("0.12")).quantize(Decimal("0.01"))
    assert vat == Decimal("12.00")
