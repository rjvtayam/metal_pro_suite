"""users service — authentication and account management.

Login: argon2id verify + JWT access token (15 min). Phase 2 adds rotating
refresh tokens + lockout after repeated failures.
"""

from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import PermissionDeniedError
from app.core.security import create_access_token, hash_password, verify_password
from app.modules.users.models import User, UserRole
from app.shared import audit


async def authenticate(
    session: AsyncSession, *, email: str, password: str, ip: str | None = None
) -> tuple[str, User]:
    """Return (access_token, user). Raises 403 on bad credentials — never
    reveals whether the email exists."""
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

    token = create_access_token(user_id=user.id, role=user.role)
    return token, user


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
    await audit.record(
        session,
        actor_id=actor_id,
        action="user.created",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email, "role": role},
    )
    await session.flush()
    return user


async def list_users(session: AsyncSession) -> list[User]:
    stmt = select(User).where(User.is_active.is_(True)).order_by(User.full_name)
    return list((await session.execute(stmt)).scalars())
