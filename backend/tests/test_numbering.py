"""Numbering format tests — the exact conventions from the review (point 2)."""

import pytest

from app.core.exceptions import SequenceError
from app.shared.numbering import (
    format_number,
    project_scope,
    year_scope,
)


def test_quotation_format_matches_review_example():
    assert format_number("quotation", year_scope(2026), 5) == "QT-2026-0005"


def test_coc_format_matches_review_example():
    assert format_number("coc", year_scope(2026), 2) == "COC-2026-0002"


def test_client_and_project_formats():
    assert format_number("client", year_scope(2026), 1) == "CLT-2026-0001"
    assert format_number("project", year_scope(2026), 1) == "PRJ-2026-0001"


def test_progress_billing_reuses_project_sequence():
    # PB-2026-0001-01, PB-2026-0001-02 — matches the review example
    scope = project_scope(1, year=2026)
    assert scope == "2026:0001"
    assert format_number("progress_billing", scope, 1) == "PB-2026-0001-01"
    assert format_number("progress_billing", scope, 2) == "PB-2026-0001-02"


def test_final_billing_format():
    # FB-2026-0001 — matches the review example
    assert format_number("final_billing", project_scope(1, year=2026), 1) == "FB-2026-0001"


def test_wac_format():
    assert format_number("wac", year_scope(2026), 1) == "WAC-2026-0001"


def test_unknown_doc_type_rejected():
    with pytest.raises(SequenceError):
        format_number("invoice", "2026", 1)


def test_counters_are_independent_per_doc_type():
    """QT-2026-0005, COC-2026-0002, PB-2026-0001-01 may coexist for one project —
    each doc type keeps its own strictly sequential per-year counter."""
    assert format_number("quotation", "2026", 5) != format_number("coc", "2026", 5)
