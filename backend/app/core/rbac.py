"""Role-based access control (point 3).

Roles: admin · sales_estimator · engineer · project_manager · finance · viewer
Permissions are coarse action strings; modules declare what they need.
"""

from enum import StrEnum

from fastapi import Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.db import get_session
from app.core.exceptions import PermissionDeniedError, UnauthorizedError


class Role(StrEnum):
    ADMIN = "admin"
    SALES_ESTIMATOR = "sales_estimator"
    ENGINEER = "engineer"
    PROJECT_MANAGER = "project_manager"
    FINANCE = "finance"
    VIEWER = "viewer"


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
    Role.VIEWER: {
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
        if not has_permission(role, permission):
            raise PermissionDeniedError(f"Missing permission: {permission}")
        return request.state.user

    return _checker
