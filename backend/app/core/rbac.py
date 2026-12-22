"""Role-based access control (point 3).

Roles: admin · sales_estimator · engineer · project_manager · finance · fabricator
Permissions are coarse action strings; modules declare what they need.
"""

from enum import StrEnum

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.core.exceptions import PermissionDeniedError, UnauthorizedError
from app.modules.users.models import User


class Role(StrEnum):
    ADMIN = "admin"
    SALES_ESTIMATOR = "sales_estimator"
    ENGINEER = "engineer"
    PROJECT_MANAGER = "project_manager"
    FINANCE = "finance"
    FABRICATOR = "fabricator"


# role -> allowed permissions
ROLE_PERMISSIONS: dict[Role, set[str]] = {
    Role.ADMIN: {"*"},
    Role.SALES_ESTIMATOR: {
        "client.read", "client.write",
        "project.read", "project.write",
        "quotation.read", "quotation.write", "quotation.issue",
        "bom.read", "bom.write",
        "certificate.read", "certificate.write",
        "billing.read",
        "media.read", "media.upload",
        "dashboard.read",
    },
    Role.ENGINEER: {
        "client.read", "project.read",
        "quotation.read",
        "bom.read", "bom.write",
        "certificate.read", "certificate.write",
        "billing.read",
        "media.read", "media.upload",
        "dashboard.read",
    },
    Role.PROJECT_MANAGER: {
        "client.read", "project.read", "project.write",
        "quotation.read",
        "bom.read",
        "certificate.read", "certificate.write", "certificate.issue",
        "billing.read", "billing.write", "billing.issue",
        "media.read", "media.upload",
        "dashboard.read",
    },
    Role.FINANCE: {
        "client.read", "project.read",
        "quotation.read",
        "billing.read", "billing.write", "billing.issue", "billing.approve",
        "payment.write",
        "certificate.read",
        "media.read", "media.upload",
        "dashboard.read",
    },
    Role.FABRICATOR: {
        "client.read", "project.read", "quotation.read", "bom.read",
        "certificate.read", "billing.read",
        "media.read",
        "dashboard.read",
    },
}


def has_permission(role: str | Role, permission: str) -> bool:
    try:
        resolved = Role(role)
    except ValueError:
        return False  # unknown/invalid role gets nothing
    perms = ROLE_PERMISSIONS.get(resolved, set())
    return "*" in perms or permission in perms


def require(permission: str):
    """FastAPI dependency factory: require('quotation.write').

    401 when there is no valid session (re-login) · 403 when the session is
    valid but the role lacks the permission.
    """

    async def _checker(
        request: Request,
        session: AsyncSession = Depends(get_session),
    ):
        role = getattr(request.state, "role", None)
        if role is None:
            raise UnauthorizedError("Authentication required.")
        user_id = request.state.user.get("id") if isinstance(request.state.user, dict) else None
        if user_id is not None:
            row = (
                await session.execute(
                    select(User.is_active, User.service_ended_at, User.role).where(
                        User.id == user_id
                    )
                )
            ).one_or_none()
            if row is not None:
                if not row.is_active or row.service_ended_at is not None:
                    raise UnauthorizedError("Account is inactive or its service has ended.")
                role = row.role
                # Hand the DB-fresh role back so downstream filters (e.g. the
                # bin's per-entity view) never act on the token's stale copy.
                request.state.role = role
        if not has_permission(role, permission):
            raise PermissionDeniedError(f"Missing permission: {permission}")
        return request.state.user

    return _checker
