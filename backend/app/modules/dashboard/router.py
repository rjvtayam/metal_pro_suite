"""dashboard router — server-side executive & operational summary."""

from fastapi import APIRouter, Depends, Query

from app.core.db import SessionDep
from app.core.rbac import Role, require
from app.modules.dashboard import service
from app.modules.dashboard.schemas import DashboardSummaryOut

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
