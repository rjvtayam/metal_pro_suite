"""bom schemas — Decimal money everywhere, extra=forbid (spec §3.5).

Amounts are never trusted from the client: the service recomputes
amount = qty * unit_price (HALF_UP, 2dp) on every create/update.
"""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from pydantic import Field

from app.modules.bom.models import BomStatus, BomType
from app.schemas.base import BaseSchema, BaseSchemaORM


class BomItemIn(BaseSchema):
    description: str = Field(min_length=1, max_length=2000)
    qty: Decimal = Field(default=Decimal("1"), gt=0)
    unit: str = Field(default="pcs", max_length=20)
    unit_price: Decimal = Field(default=Decimal("0.00"), ge=0)
    item_code: str | None = Field(default=None, max_length=60)
    phase: str | None = Field(default=None, max_length=60)
    line_no: int | None = Field(default=None, ge=1)


class BomCreate(BaseSchema):
    project_id: UUID
    bom_type: BomType = BomType.ESTIMATING
    notes: str | None = None
    items: list[BomItemIn] = Field(min_length=1, max_length=500)


class BomItemsUpdate(BaseSchema):
    """Draft-only edit: replaces the whole line-item set."""

    items: list[BomItemIn] = Field(min_length=1, max_length=500)


class BomItemOut(BaseSchemaORM):
    id: UUID
    line_no: int
    item_code: str | None = None
    description: str
    qty: Decimal
    unit: str
    unit_price: Decimal
    amount: Decimal
    phase: str | None = None


class BomOut(BaseSchemaORM):
    id: UUID
    project_id: UUID
    version: int
    bom_type: str
    status: str
    notes: str | None = None
    created_at: datetime
    items: list[BomItemOut] = Field(default_factory=list)


class BomStatusUpdate(BaseSchema):
    status: BomStatus
