"""users service — authentication and account management.

Login: argon2id verify + JWT access token (15 min). Phase 2 adds rotating
refresh tokens + lockout after repeated failures.
"""

import logging
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    UnauthorizedError,
)
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_password_reset_token,
    decode_refresh_token,
    hash_password,
    password_fingerprint,
    verify_password,
)
from app.modules.users.models import User, UserRole
from app.shared import audit
from app.shared.events import queue_event

logger = logging.getLogger(__name__)


async def authenticate(
    session: AsyncSession, *, email: str, password: str, ip: str | None = None
) -> tuple[str, str, User]:
    """Return (access_token, refresh_token, user). Raises 403 on bad credentials."""
    stmt = select(User).where(User.email == email.lower().strip())
    user = (await session.execute(stmt)).scalar_one_or_none()

    if user is None or not user.is_active or not verify_password(password, user.password_hash):
        raise PermissionDeniedError("Invalid email or password.")

    user.last_login = datetime.now(tz=UTC)
    await audit.record(
        session,
        actor_id=user.id,
        action="user.login",
        entity="user",
        entity_id=user.id,
        ip=ip,
    )
    await session.flush()

    access = create_access_token(user_id=user.id, role=user.role)
    refresh = create_refresh_token(user_id=user.id, role=user.role)
    return access, refresh, user


async def refresh_session(session: AsyncSession, *, refresh_token: str) -> tuple[str, str, User]:
    """Exchange a valid refresh token for a rotated access + refresh pair."""
    resolved = decode_refresh_token(refresh_token)
    if resolved is None:
        raise UnauthorizedError("Invalid or expired refresh token.")
    user_id, _ = resolved
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise UnauthorizedError("Account not found or inactive.")
    access = create_access_token(user_id=user.id, role=user.role)
    new_refresh = create_refresh_token(user_id=user.id, role=user.role)
    return access, new_refresh, user


async def get_current_user(session: AsyncSession, user_id: UUID) -> User:
    user = await session.get(User, user_id)
    if user is None or not user.is_active:
        raise PermissionDeniedError("Account not found or inactive.")
    return user


async def create_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    full_name: str,
    role: str = UserRole.VIEWER,
    actor_id: UUID | None = None,
) -> User:
    user = User(
        email=email.lower().strip(),
        password_hash=hash_password(password),
        full_name=full_name,
        role=role,
    )
    session.add(user)
    try:
        await session.flush()
    except IntegrityError as exc:
        raise ConflictError(f"Email {user.email} is already registered.") from exc
    await audit.record(
        session,
        actor_id=actor_id,
        action="user.created",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email, "role": role},
    )
    queue_event(session, entity="user", action="created", entity_id=user.id)
    await session.flush()
    return user


async def update_user(
    session: AsyncSession,
    user_id: UUID,
    *,
    full_name: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    actor_id: UUID | None = None,
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.id == actor_id and is_active is False:
        raise ConflictError("You cannot deactivate your own account.")

    changes: dict[str, object] = {}
    if full_name is not None and full_name != user.full_name:
        changes["full_name"] = {"from": user.full_name, "to": full_name}
        user.full_name = full_name
    if role is not None and role != user.role:
        changes["role"] = {"from": user.role, "to": role}
        user.role = role
    if is_active is not None and is_active != user.is_active:
        changes["is_active"] = {"from": user.is_active, "to": is_active}
        user.is_active = is_active

    if changes:
        await audit.record(
            session,
            actor_id=actor_id,
            action="user.updated",
            entity="user",
            entity_id=user.id,
            diff=changes,
        )
        queue_event(session, entity="user", action="updated", entity_id=user.id)
        await session.flush()
    return user


async def list_users(session: AsyncSession, *, include_inactive: bool = True) -> list[User]:
    stmt = select(User).order_by(User.full_name)
    if not include_inactive:
        stmt = stmt.where(User.is_active.is_(True))
    return list((await session.execute(stmt)).scalars())


async def request_password_reset(
    session: AsyncSession, *, email: str, ip: str | None = None
) -> str:
    """Log an audit-tracked reset request without disclosing whether the email exists."""
    normalized = email.lower().strip()
    user = (
        await session.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    if user is not None and user.is_active:
        token = create_password_reset_token(user_id=user.id, password_hash=user.password_hash)
        await audit.record(
            session,
            actor_id=user.id,
            action="user.password_reset_requested",
            entity="user",
            entity_id=user.id,
            ip=ip,
            diff={"email": user.email},
        )
        queue_event(session, entity="user", action="password_reset_requested", entity_id=user.id)
        await session.flush()
        if not settings.is_production:
            logger.info(
                "Password reset link generated for %s: /login?reset_token=%s",
                user.email,
                token,
            )

    return (
        "If an active account matches that email, a password reset request has been logged "
        "for your administrator."
    )


async def reset_password_with_token(
    session: AsyncSession,
    *,
    token: str,
    new_password: str,
    ip: str | None = None,
) -> None:
    resolved = decode_password_reset_token(token)
    if resolved is None:
        raise UnauthorizedError("Invalid or expired password reset token.")
    user_id, expected_fp = resolved
    user = await session.get(User, user_id)
    if (
        user is None
        or not user.is_active
        or expected_fp != password_fingerprint(user.password_hash)
    ):
        raise UnauthorizedError("Invalid or expired password reset token.")

    user.password_hash = hash_password(new_password)
    await audit.record(
        session,
        actor_id=user.id,
        action="user.password_reset",
        entity="user",
        entity_id=user.id,
        ip=ip,
    )
    queue_event(session, entity="user", action="password_reset", entity_id=user.id)
    await session.flush()


async def create_admin_reset_token(
    session: AsyncSession, user_id: UUID, *, actor_id: UUID | None = None
) -> str:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if not user.is_active:
        raise ConflictError("Cannot issue a reset link for an inactive user.")
    token = create_password_reset_token(user_id=user.id, password_hash=user.password_hash)
    await audit.record(
        session,
        actor_id=actor_id,
        action="user.reset_link_issued",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email},
    )
    await session.flush()
    return token
