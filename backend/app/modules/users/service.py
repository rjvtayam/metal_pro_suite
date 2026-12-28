"""users service — authentication and account management.

Login: argon2id verify + JWT access token (15 min) bound to an auth_sessions
row; refresh rotates the session's token hash and logout revokes it.
"""

import asyncio
import logging
from datetime import UTC, datetime, timedelta
from urllib.parse import quote
from uuid import UUID

from fastapi import BackgroundTasks
from sqlalchemy import delete, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.exceptions import (
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    UnauthorizedError,
    UnprocessableError,
    UnsupportedMediaError,
)
from app.core.security import (
    create_access_token,
    create_password_reset_token,
    create_refresh_token,
    decode_password_reset_token,
    decode_refresh_token,
    hash_password,
    hash_refresh_token,
    password_fingerprint,
    verify_password,
)
from app.modules.mail_settings import service as mail_settings_service
from app.modules.media import service as media_service
from app.modules.users.models import AuthSession, User, UserRole
from app.modules.users.schemas import CurrentUser, UserOut
from app.shared import audit, storage
from app.shared.events import queue_event
from app.shared.mail import (
    build_password_changed_message,
    build_password_reset_message,
    build_welcome_onboarding_message,
    mail_ready,
    safe_dispatch_email,
)
from app.shared.storage_models import Media, MediaKind

logger = logging.getLogger(__name__)


async def _validate_avatar_media(session: AsyncSession, media_id: UUID | None) -> None:
    if media_id is None:
        return
    media = await session.get(Media, media_id)
    if media is None:
        raise NotFoundError(f"Media not found: {media_id}")
    if media.kind != MediaKind.IMAGE:
        raise UnprocessableError("Profile picture must be an image file (JPG, PNG, WEBP, or GIF).")


async def _resolve_avatar_urls(session: AsyncSession, users: list[User]) -> dict[UUID, str]:
    media_ids = {u.avatar_media_id for u in users if u.avatar_media_id is not None}
    if not media_ids:
        return {}
    rows = (
        await session.execute(select(Media.id, Media.storage_key).where(Media.id.in_(media_ids)))
    ).all()
    return {mid: storage.sign_url(key) for mid, key in rows}


async def to_current_user(session: AsyncSession, user: User) -> CurrentUser:
    urls = await _resolve_avatar_urls(session, [user])
    return CurrentUser(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        avatar_media_id=user.avatar_media_id,
        avatar_url=urls.get(user.avatar_media_id) if user.avatar_media_id else None,
        created_at=user.created_at,
        service_ended_at=user.service_ended_at,
    )


async def to_user_outs(session: AsyncSession, users: list[User]) -> list[UserOut]:
    urls = await _resolve_avatar_urls(session, users)
    ender_ids = {u.ended_by for u in users if u.ended_by is not None}
    ender_names: dict[UUID, str] = {}
    if ender_ids:
        rows = (
            await session.execute(select(User.id, User.full_name).where(User.id.in_(ender_ids)))
        ).all()
        ender_names = {uid: name for uid, name in rows}

    return [
        UserOut(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=u.role,
            is_active=u.is_active,
            last_login=u.last_login,
            avatar_media_id=u.avatar_media_id,
            avatar_url=urls.get(u.avatar_media_id) if u.avatar_media_id else None,
            created_at=u.created_at,
            service_ended_at=u.service_ended_at,
            service_end_reason=u.service_end_reason,
            ended_by=u.ended_by,
            ended_by_name=ender_names.get(u.ended_by) if u.ended_by else None,
        )
        for u in users
    ]


async def _ensure_not_last_active_admin(session: AsyncSession, user: User) -> None:
    if user.role != UserRole.ADMIN:
        return
    remaining = int(
        (
            await session.execute(
                select(func.count(User.id)).where(
                    User.role == UserRole.ADMIN,
                    User.is_active.is_(True),
                    User.service_ended_at.is_(None),
                    User.id != user.id,
                )
            )
        ).scalar_one()
    )
    if remaining == 0:
        raise ConflictError("At least one active administrator account is required.")


async def authenticate(
    session: AsyncSession, *, email: str, password: str, ip: str | None = None
) -> tuple[str, str, User]:
    """Return (access_token, refresh_token, user). Raises 403 on bad credentials."""
    stmt = select(User).where(User.email == email.lower().strip())
    user = (await session.execute(stmt)).scalar_one_or_none()

    if user is None:
        raise PermissionDeniedError("Invalid email or password.")
    # argon2id is deliberately expensive (~100 ms); run it off the event loop
    # so one login cannot stall every other in-flight request.
    valid = await asyncio.to_thread(verify_password, password, user.password_hash)
    if not valid:
        raise PermissionDeniedError("Invalid email or password.")
    if user.service_ended_at is not None:
        raise PermissionDeniedError("This account's service has ended. Contact an administrator.")
    if not user.is_active:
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

    # Bind the refresh token to a server-side session so logout can revoke it.
    # Long-expired rows are pruned opportunistically here — no cron needed.
    now = datetime.now(tz=UTC)
    await session.execute(delete(AuthSession).where(AuthSession.expires_at < now))
    session.add(
        AuthSession(
            user_id=user.id,
            refresh_token_hash=hash_refresh_token(refresh),
            expires_at=now + timedelta(days=settings.refresh_token_ttl_days),
        )
    )
    return access, refresh, user


async def refresh_session(session: AsyncSession, *, refresh_token: str) -> tuple[str, str, User]:
    """Exchange a valid refresh token for a rotated access + refresh pair.

    The token must match a live auth_sessions row. Rotation rewrites the
    stored hash, so replaying the previous token finds nothing and fails —
    a stolen-and-used-then-rotated token is dead on its next use.
    """
    resolved = decode_refresh_token(refresh_token)
    if resolved is None:
        raise UnauthorizedError("Invalid or expired refresh token.")
    user_id, _ = resolved
    user = await session.get(User, user_id)
    if user is None or not user.is_active or user.service_ended_at is not None:
        raise UnauthorizedError("Account not found or inactive.")

    row = (
        await session.execute(
            select(AuthSession).where(
                AuthSession.refresh_token_hash == hash_refresh_token(refresh_token)
            )
        )
    ).scalar_one_or_none()
    now = datetime.now(tz=UTC)
    if row is None or row.revoked_at is not None or row.expires_at <= now:
        raise UnauthorizedError("Invalid or expired refresh token.")

    access = create_access_token(user_id=user.id, role=user.role)
    new_refresh = create_refresh_token(user_id=user.id, role=user.role)
    # Rotate in place: the old token's hash is gone, and the session's
    # lifetime slides forward with each refresh.
    row.refresh_token_hash = hash_refresh_token(new_refresh)
    row.expires_at = now + timedelta(days=settings.refresh_token_ttl_days)
    await session.flush()
    return access, new_refresh, user


async def revoke_session(session: AsyncSession, *, refresh_token: str) -> None:
    """Logout: kill the session bound to this refresh token (idempotent).

    A token that is unknown, already revoked, or garbage is a no-op so the
    client can always complete its local logout.
    """
    row = (
        await session.execute(
            select(AuthSession).where(
                AuthSession.refresh_token_hash == hash_refresh_token(refresh_token)
            )
        )
    ).scalar_one_or_none()
    if row is not None and row.revoked_at is None:
        row.revoked_at = datetime.now(tz=UTC)
        await session.flush()


async def get_current_user(session: AsyncSession, user_id: UUID) -> User:
    user = await session.get(User, user_id)
    if user is None or not user.is_active or user.service_ended_at is not None:
        raise PermissionDeniedError("Account not found or inactive.")
    return user


async def _ensure_email_available(
    session: AsyncSession, normalized_email: str, *, exclude_user_id: UUID | None = None
) -> None:
    stmt = select(User.id).where(User.email == normalized_email)
    if exclude_user_id is not None:
        stmt = stmt.where(User.id != exclude_user_id)
    existing = (await session.execute(stmt)).scalar_one_or_none()
    if existing is not None:
        raise ConflictError(f"Email {normalized_email} is already registered.")


def _reset_url(frontend_base_url: str, token: str) -> str:
    return f"{frontend_base_url.rstrip('/')}/login?reset_token={quote(token, safe='')}"


async def schedule_welcome_email(
    session: AsyncSession, user: User, background_tasks: BackgroundTasks
) -> bool:
    cfg = await mail_settings_service.resolve_mail_config(session)
    if not mail_ready(cfg):
        return False
    token = create_password_reset_token(user_id=user.id, password_hash=user.password_hash)
    setup_url = _reset_url(cfg.frontend_base_url, token)
    role_label = user.role.replace("_", " ").title()
    subject, text_body, html_body = build_welcome_onboarding_message(
        cfg,
        full_name=user.full_name,
        to_email=user.email,
        role_label=role_label,
        setup_url=setup_url,
        token=token,
    )
    background_tasks.add_task(
        safe_dispatch_email,
        cfg,
        to_email=user.email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )
    return True


async def schedule_password_changed_email(
    session: AsyncSession,
    user: User,
    *,
    changed_via: str,
    ip: str | None,
    background_tasks: BackgroundTasks,
) -> bool:
    cfg = await mail_settings_service.resolve_mail_config(session)
    if not mail_ready(cfg):
        return False
    subject, text_body, html_body = build_password_changed_message(
        full_name=user.full_name,
        changed_via=changed_via,
        ip=ip,
    )
    background_tasks.add_task(
        safe_dispatch_email,
        cfg,
        to_email=user.email,
        subject=subject,
        text_body=text_body,
        html_body=html_body,
    )
    return True


async def update_profile(
    session: AsyncSession,
    user_id: UUID,
    *,
    full_name: str,
    email: str | None = None,
) -> User:
    user = await get_current_user(session, user_id)
    cleaned = full_name.strip()
    if len(cleaned) < 2:
        raise ConflictError("Full name must be at least 2 characters.")

    changes: dict[str, object] = {}
    if cleaned != user.full_name:
        changes["full_name"] = {"from": user.full_name, "to": cleaned}
        user.full_name = cleaned

    if email is not None:
        normalized_email = email.lower().strip()
        if normalized_email != user.email:
            if user.role != UserRole.ADMIN:
                raise PermissionDeniedError(
                    "Only administrators can update their own email address."
                )
            await _ensure_email_available(session, normalized_email, exclude_user_id=user.id)
            changes["email"] = {"from": user.email, "to": normalized_email}
            user.email = normalized_email

    if changes:
        try:
            await session.flush()
        except IntegrityError as exc:
            raise ConflictError("Email address is already registered.") from exc
        await audit.record(
            session,
            actor_id=user.id,
            action="user.profile_updated",
            entity="user",
            entity_id=user.id,
            diff=changes,
        )
        queue_event(session, entity="user", action="updated", entity_id=user.id)
        await session.flush()
    return user


async def change_password(
    session: AsyncSession,
    user_id: UUID,
    *,
    current_password: str,
    new_password: str,
    ip: str | None = None,
) -> User:
    user = await get_current_user(session, user_id)
    if not await asyncio.to_thread(verify_password, current_password, user.password_hash):
        raise PermissionDeniedError("Current password is incorrect.")
    if current_password == new_password:
        raise ConflictError("New password must differ from your current password.")

    user.password_hash = await asyncio.to_thread(hash_password, new_password)
    await audit.record(
        session,
        actor_id=user.id,
        action="user.password_changed",
        entity="user",
        entity_id=user.id,
        ip=ip,
    )
    queue_event(session, entity="user", action="password_changed", entity_id=user.id)
    await session.flush()
    return user


async def upload_my_avatar(
    session: AsyncSession,
    user_id: UUID,
    *,
    filename: str | None,
    data: bytes,
) -> User:
    user = await get_current_user(session, user_id)
    media = await media_service.upload_media(
        session, filename=filename, data=data, actor_id=user.id
    )
    if media.kind != MediaKind.IMAGE:
        raise UnsupportedMediaError(
            "Profile picture must be an image file (JPG, PNG, WEBP, or GIF)."
        )
    old = str(user.avatar_media_id) if user.avatar_media_id else None
    user.avatar_media_id = media.id
    await audit.record(
        session,
        actor_id=user.id,
        action="user.profile_updated",
        entity="user",
        entity_id=user.id,
        diff={"avatar_media_id": {"from": old, "to": str(media.id)}},
    )
    queue_event(session, entity="user", action="updated", entity_id=user.id)
    await session.flush()
    return user


async def clear_my_avatar(session: AsyncSession, user_id: UUID) -> User:
    user = await get_current_user(session, user_id)
    if user.avatar_media_id is not None:
        old = str(user.avatar_media_id)
        user.avatar_media_id = None
        await audit.record(
            session,
            actor_id=user.id,
            action="user.profile_updated",
            entity="user",
            entity_id=user.id,
            diff={"avatar_media_id": {"from": old, "to": None}},
        )
        queue_event(session, entity="user", action="updated", entity_id=user.id)
        await session.flush()
    return user


async def create_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    full_name: str,
    role: str = UserRole.FABRICATOR,
    avatar_media_id: UUID | None = None,
    actor_id: UUID | None = None,
) -> User:
    await _validate_avatar_media(session, avatar_media_id)
    hashed = await asyncio.to_thread(hash_password, password)
    user = User(
        email=email.lower().strip(),
        password_hash=hashed,
        full_name=full_name,
        role=role,
        avatar_media_id=avatar_media_id,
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
        diff={
            "email": user.email,
            "role": role,
            **({"avatar_media_id": str(avatar_media_id)} if avatar_media_id else {}),
        },
    )
    queue_event(session, entity="user", action="created", entity_id=user.id)
    await session.flush()
    return user


async def update_user(
    session: AsyncSession,
    user_id: UUID,
    *,
    email: str | None = None,
    full_name: str | None = None,
    role: str | None = None,
    is_active: bool | None = None,
    avatar_media_id: UUID | None = None,
    avatar_provided: bool = False,
    actor_id: UUID | None = None,
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.id == actor_id and is_active is False:
        raise ConflictError("You cannot deactivate your own account.")
    if user.id == actor_id and role is not None and role != user.role:
        raise ConflictError("You cannot change your own role.")
    if is_active is False:
        await _ensure_not_last_active_admin(session, user)

    changes: dict[str, object] = {}
    if email is not None:
        normalized_email = email.lower().strip()
        if normalized_email != user.email:
            await _ensure_email_available(session, normalized_email, exclude_user_id=user.id)
            changes["email"] = {"from": user.email, "to": normalized_email}
            user.email = normalized_email
    if full_name is not None and full_name != user.full_name:
        changes["full_name"] = {"from": user.full_name, "to": full_name}
        user.full_name = full_name
    if role is not None and role != user.role:
        if user.role == UserRole.ADMIN and user.is_active and user.service_ended_at is None:
            await _ensure_not_last_active_admin(session, user)
        changes["role"] = {"from": user.role, "to": role}
        user.role = role
    if is_active is not None and is_active != user.is_active:
        changes["is_active"] = {"from": user.is_active, "to": is_active}
        user.is_active = is_active
        if is_active:
            user.service_ended_at = None
            user.service_end_reason = None
            user.ended_by = None
    if avatar_provided and avatar_media_id != user.avatar_media_id:
        await _validate_avatar_media(session, avatar_media_id)
        changes["avatar_media_id"] = {
            "from": str(user.avatar_media_id) if user.avatar_media_id else None,
            "to": str(avatar_media_id) if avatar_media_id else None,
        }
        user.avatar_media_id = avatar_media_id

    if changes:
        try:
            await session.flush()
        except IntegrityError as exc:
            raise ConflictError("Email address is already registered.") from exc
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


async def end_service(
    session: AsyncSession,
    user_id: UUID,
    *,
    reason: str,
    effective_at: datetime | None = None,
    actor_id: UUID | None = None,
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.id == actor_id:
        raise ConflictError("Use self-service offboarding or ask another administrator.")
    if user.service_ended_at is not None:
        raise ConflictError("This account's service has already ended.")
    await _ensure_not_last_active_admin(session, user)

    cleaned_reason = reason.strip()
    if len(cleaned_reason) < 3:
        raise ConflictError("End-of-service reason must be at least 3 characters.")
    ended_at = effective_at or datetime.now(tz=UTC)
    if ended_at.tzinfo is None:
        ended_at = ended_at.replace(tzinfo=UTC)

    user.is_active = False
    user.service_ended_at = ended_at
    user.service_end_reason = cleaned_reason
    resolved_actor: UUID | None = None
    if actor_id is not None and await session.get(User, actor_id) is not None:
        resolved_actor = actor_id
    user.ended_by = resolved_actor

    await audit.record(
        session,
        actor_id=resolved_actor,
        action="user.service_ended",
        entity="user",
        entity_id=user.id,
        diff={
            "email": user.email,
            "reason": cleaned_reason,
            "service_ended_at": ended_at.isoformat(),
        },
    )
    queue_event(session, entity="user", action="service_ended", entity_id=user.id)
    await session.flush()
    return user


async def end_own_service(
    session: AsyncSession,
    user_id: UUID,
    *,
    password: str,
    reason: str,
    ip: str | None = None,
) -> User:
    user = await get_current_user(session, user_id)
    if not await asyncio.to_thread(verify_password, password, user.password_hash):
        raise PermissionDeniedError("Password is incorrect.")
    await _ensure_not_last_active_admin(session, user)

    cleaned_reason = reason.strip()
    if len(cleaned_reason) < 3:
        raise ConflictError("End-of-service reason must be at least 3 characters.")
    ended_at = datetime.now(tz=UTC)

    user.is_active = False
    user.service_ended_at = ended_at
    user.service_end_reason = cleaned_reason
    user.ended_by = user.id

    await audit.record(
        session,
        actor_id=user.id,
        action="user.service_ended",
        entity="user",
        entity_id=user.id,
        ip=ip,
        diff={
            "email": user.email,
            "reason": cleaned_reason,
            "service_ended_at": ended_at.isoformat(),
            "self_service": True,
        },
    )
    queue_event(session, entity="user", action="service_ended", entity_id=user.id)
    await session.flush()
    return user


async def reinstate_user(
    session: AsyncSession,
    user_id: UUID,
    *,
    actor_id: UUID | None = None,
) -> User:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if user.is_active and user.service_ended_at is None:
        return user

    prev_reason = user.service_end_reason
    user.is_active = True
    user.service_ended_at = None
    user.service_end_reason = None
    user.ended_by = None

    await audit.record(
        session,
        actor_id=actor_id,
        action="user.service_reinstated",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email, "previous_reason": prev_reason},
    )
    queue_event(session, entity="user", action="service_reinstated", entity_id=user.id)
    await session.flush()
    return user


async def list_users(session: AsyncSession, *, include_inactive: bool = True) -> list[User]:
    stmt = select(User).order_by(User.full_name)
    if not include_inactive:
        stmt = stmt.where(User.is_active.is_(True))
    return list((await session.execute(stmt)).scalars())


async def request_password_reset(
    session: AsyncSession,
    *,
    email: str,
    ip: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> str:
    """Log an audit-tracked reset request and email the reset link when SMTP is enabled."""
    normalized = email.lower().strip()
    user = (
        await session.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    cfg = await mail_settings_service.resolve_mail_config(session)
    if user is not None and user.is_active and user.service_ended_at is None:
        token = create_password_reset_token(user_id=user.id, password_hash=user.password_hash)
        await audit.record(
            session,
            actor_id=user.id,
            action="user.password_reset_requested",
            entity="user",
            entity_id=user.id,
            ip=ip,
            diff={"email": user.email, "smtp_enabled": mail_ready(cfg)},
        )
        queue_event(session, entity="user", action="password_reset_requested", entity_id=user.id)
        await session.flush()
        if mail_ready(cfg) and background_tasks is not None:
            reset_url = _reset_url(cfg.frontend_base_url, token)
            subject, text_body, html_body = build_password_reset_message(
                cfg,
                full_name=user.full_name,
                reset_url=reset_url,
                token=token,
                ip=ip,
            )
            background_tasks.add_task(
                safe_dispatch_email,
                cfg,
                to_email=user.email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
        elif not settings.is_production:
            logger.info(
                "Password reset link generated for %s: /login?reset_token=%s",
                user.email,
                token,
            )

    if mail_ready(cfg):
        return (
            "If an active account matches that email, a password reset link has been sent to "
            "the inbox."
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
) -> User:
    resolved = decode_password_reset_token(token)
    if resolved is None:
        raise UnauthorizedError("Invalid or expired password reset token.")
    user_id, expected_fp = resolved
    user = await session.get(User, user_id)
    if (
        user is None
        or not user.is_active
        or user.service_ended_at is not None
        or expected_fp != password_fingerprint(user.password_hash)
    ):
        raise UnauthorizedError("Invalid or expired password reset token.")

    user.password_hash = await asyncio.to_thread(hash_password, new_password)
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
    return user


async def create_admin_reset_token(
    session: AsyncSession, user_id: UUID, *, actor_id: UUID | None = None
) -> str:
    token, _ = await create_admin_reset_token_and_email(
        session, user_id, actor_id=actor_id, send_email=False
    )
    return token


async def create_admin_reset_token_and_email(
    session: AsyncSession,
    user_id: UUID,
    *,
    actor_id: UUID | None = None,
    send_email: bool = False,
    ip: str | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> tuple[str, bool]:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if not user.is_active or user.service_ended_at is not None:
        raise ConflictError("Cannot issue a reset link for an ended or inactive user.")

    token = create_password_reset_token(user_id=user.id, password_hash=user.password_hash)
    email_sent = False
    if send_email:
        cfg = await mail_settings_service.resolve_mail_config(session)
        if not mail_ready(cfg):
            raise ConflictError(
                "Configure Resend API or enable SMTP in Settings before emailing reset links."
            )
        if background_tasks is not None:
            reset_url = _reset_url(cfg.frontend_base_url, token)
            subject, text_body, html_body = build_password_reset_message(
                cfg,
                full_name=user.full_name,
                reset_url=reset_url,
                token=token,
                ip=ip,
            )
            background_tasks.add_task(
                safe_dispatch_email,
                cfg,
                to_email=user.email,
                subject=subject,
                text_body=text_body,
                html_body=html_body,
            )
            email_sent = True

    await audit.record(
        session,
        actor_id=actor_id,
        action="user.reset_link_issued",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email, "email_sent": email_sent},
    )
    await session.flush()
    return token, email_sent


async def resend_welcome_email(
    session: AsyncSession,
    user_id: UUID,
    *,
    actor_id: UUID | None = None,
    background_tasks: BackgroundTasks | None = None,
) -> bool:
    user = await session.get(User, user_id)
    if user is None:
        raise NotFoundError(f"User {user_id} not found")
    if not user.is_active or user.service_ended_at is not None:
        raise ConflictError("Only active accounts can receive a welcome onboarding email.")
    cfg = await mail_settings_service.resolve_mail_config(session)
    if not mail_ready(cfg):
        raise ConflictError(
            "Configure Resend API or enable SMTP in Settings before sending welcome emails."
        )

    sent = False
    if background_tasks is not None:
        sent = await schedule_welcome_email(session, user, background_tasks)
    await audit.record(
        session,
        actor_id=actor_id,
        action="user.welcome_resent",
        entity="user",
        entity_id=user.id,
        diff={"email": user.email, "email_sent": sent},
    )
    await session.flush()
    return sent
