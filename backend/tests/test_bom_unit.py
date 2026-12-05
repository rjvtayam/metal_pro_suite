"""BOM money math + schema validation — Decimal only, no database.

Quantization contract: amount = qty * unit_price quantized HALF_UP to 2dp.
3 x 10.005 = 30.015 exactly (Decimal never goes through float) -> 30.02.
"""

import uuid
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.modules.bom.schemas import BomCreate, BomItemIn, BomStatusUpdate
from app.modules.bom.service import line_amount


def test_line_amount_quantizes_half_up():
    # 3 x 10.005 = 30.015 -> HALF_UP -> 30.02 (never 30.01 from binary float)
    assert line_amount(Decimal("3"), Decimal("10.005")) == Decimal("30.02")
    assert line_amount(Decimal("1"), Decimal("99.995")) == Decimal("100.00")
    assert line_amount(Decimal("2.5"), Decimal("3.33")) == Decimal("8.33")


def test_line_amount_is_decimal_not_float():
    amount = line_amount(Decimal("3"), Decimal("10.005"))
    assert isinstance(amount, Decimal)
    assert not isinstance(amount, float)


def test_line_amount_zero_price():
    assert line_amount(Decimal("7"), Decimal("0.00")) == Decimal("0.00")
    assert line_amount(Decimal("4"), Decimal("25.00")) == Decimal("100.00")


def test_item_defaults_are_decimal_safe():
    item = BomItemIn(description="Steel plate")
    assert item.qty == Decimal("1")
    assert item.unit == "pcs"
    assert item.unit_price == Decimal("0")
    assert item.line_no is None
    assert item.item_code is None
    assert item.phase is None


def test_extra_field_rejected():
    # BaseSchema extra="forbid" — unknown keys never reach the service
    with pytest.raises(ValidationError):
        BomItemIn(description="Steel plate", bogus=1)
    with pytest.raises(ValidationError):
        BomCreate(
            project_id=uuid.uuid4(),
            items=[BomItemIn(description="Steel plate")],
            nope=True,
        )


def test_qty_must_be_positive():
    with pytest.raises(ValidationError):
        BomItemIn(description="Steel plate", qty=0)
    with pytest.raises(ValidationError):
        BomItemIn(description="Steel plate", qty=Decimal("-2"))


def test_unit_price_must_not_be_negative():
    with pytest.raises(ValidationError):
        BomItemIn(description="Steel plate", unit_price=Decimal("-0.01"))


def test_empty_description_rejected():
    with pytest.raises(ValidationError):
        BomItemIn(description="   ")  # whitespace is stripped, then min_length=1


def test_empty_items_list_rejected():
    with pytest.raises(ValidationError):
        BomCreate(project_id=uuid.uuid4(), items=[])


def test_bom_create_defaults_to_estimating():
    payload = BomCreate(
        project_id=uuid.uuid4(),
        items=[BomItemIn(description="Steel plate")],
    )
    assert payload.bom_type == "estimating"
    assert payload.notes is None
    assert payload.items[0].qty == Decimal("1")


def test_status_update_accepts_known_status_only():
    assert BomStatusUpdate(status="released").status == "released"
    with pytest.raises(ValidationError):
        BomStatusUpdate(status="archived")
