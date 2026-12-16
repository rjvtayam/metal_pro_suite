"""dashboard router — server-side executive & operational summary."""

from datetime import date

from fastapi import APIRouter, Depends, Query

from app.core.db import SessionDep
from app.core.rbac import Role, require
from app.modules.dashboard import service
from app.modules.dashboard.schemas import (
    ComparisonGrain,
    ComparisonMode,
    DashboardComparisonOut,
    DashboardSummaryOut,
)

router = APIRouter()


@router.get("/summary", response_model=DashboardSummaryOut)
async def dashboard_summary(
    session: SessionDep,
    days: int = Query(default=14, ge=1, le=90),
    tz_offset_min: int = Query(default=0, ge=-720, le=840),
    # require() yields request.state.user = {"id", "role"} (auth middleware dict)
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.get_summary(
        session,
        days=days,
        tz_offset_min=tz_offset_min,
        include_actor_names=(current_user["role"] == Role.ADMIN),
    )


@router.get("/comparison", response_model=DashboardComparisonOut)
async def dashboard_comparison(
    session: SessionDep,
    grain: ComparisonGrain = Query(default="month"),
    mode: ComparisonMode = Query(default="ptd"),
    anchor_date: date | None = Query(default=None),
    tz_offset_min: int = Query(default=0, ge=-720, le=840),
    _current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.get_comparison(
        session,
        grain=grain,
        mode=mode,
        anchor_date=anchor_date,
        tz_offset_min=tz_offset_min,
    )
