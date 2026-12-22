"""users router — authentication (argon2id + JWT) and account management.

Auth endpoints (mounted at /api/v1):
  POST /auth/login    -> { access_token, refresh_token, user }  (public)
  POST /auth/refresh  -> { access_token, refresh_token, user }  (public)
  GET  /auth/me       -> current user                           (any authenticated role)

User management endpoints (mounted at /api/v1/users):
  GET   /users           -> list users     (admin)
  POST  /users           -> create user    (admin)
  PATCH /users/{user_id} -> update user    (admin)
"""

import uuid

from fastapi import APIRouter, BackgroundTasks, Depends, File, Query, Request, UploadFile, status

from app.core import ratelimit
from app.core.config import settings
from app.core.db import SessionDep
from app.core.deps import get_client_ip
from app.core.exceptions import DomainError, PayloadTooLargeError, UnauthorizedError
from app.core.rbac import require
from app.modules.users import service
from app.modules.users.schemas import (
    ChangePasswordRequest,
    ChangePasswordResponse,
    CurrentUser,
    EndServiceRequest,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    MeUpdateRequest,
    RefreshRequest,
    ResetLinkOut,
    ResetPasswordRequest,
    ResetPasswordResponse,
    SelfEndServiceRequest,
    SelfEndServiceResponse,
    UserCreate,
    UserOut,
    UserUpdate,
    WelcomeEmailOut,
)

auth_router = APIRouter()
router = APIRouter()


@auth_router.post("/auth/login", response_model=LoginResponse, tags=["auth"])
async def login(payload: LoginRequest, request: Request, session: SessionDep):
    ip = get_client_ip(request)
    # Request budget per IP, then the account's failure budget: a locked
    # account is refused before the password hash is even verified.
    ratelimit.throttle_login_attempt(ip)
    ratelimit.throttle_login_account(payload.email)
    try:
        access, refresh, user = await service.authenticate(
            session,
            email=payload.email,
            password=payload.password,
            ip=ip,
        )
    except DomainError:
        ratelimit.record_login_failure(payload.email)
        raise
    ratelimit.clear_login_failures(payload.email)
    return LoginResponse(
        access_token=access,
        refresh_token=refresh,
        user=await service.to_current_user(session, user),
    )


@auth_router.post("/auth/refresh", response_model=LoginResponse, tags=["auth"])
async def refresh(payload: RefreshRequest, session: SessionDep):
    access, new_refresh, user = await service.refresh_session(
        session, refresh_token=payload.refresh_token
    )
    return LoginResponse(
        access_token=access,
        refresh_token=new_refresh,
        user=await service.to_current_user(session, user),
    )


@auth_router.post("/auth/logout", tags=["auth"])
async def logout(payload: RefreshRequest, session: SessionDep) -> dict[str, bool]:
    """Revoke the server-side session behind the refresh token.

    Idempotent: an unknown or already-revoked token still returns ok, so the
    browser can always finish clearing its local state.
    """
    await service.revoke_session(session, refresh_token=payload.refresh_token)
    return {"ok": True}


@auth_router.get("/auth/me", response_model=CurrentUser, tags=["auth"])
async def me(request: Request, session: SessionDep):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    user = await service.get_current_user(session, user_dict["id"])
    return await service.to_current_user(session, user)


@auth_router.patch("/auth/me", response_model=CurrentUser, tags=["auth"])
async def update_me(payload: MeUpdateRequest, request: Request, session: SessionDep):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    user = await service.update_profile(
        session,
        user_dict["id"],
        full_name=payload.full_name,
        email=payload.email,
    )
    return await service.to_current_user(session, user)


@auth_router.post("/auth/me/avatar", response_model=CurrentUser, tags=["auth"])
async def upload_my_avatar(
    request: Request,
    session: SessionDep,
    file: UploadFile = File(...),
):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    if file.size is not None and file.size > settings.upload_max_bytes:
        raise PayloadTooLargeError(
            f"File is {file.size} bytes; the limit is {settings.upload_max_bytes}."
        )
    data = await file.read()
    user = await service.upload_my_avatar(
        session, user_dict["id"], filename=file.filename, data=data
    )
    return await service.to_current_user(session, user)


@auth_router.delete("/auth/me/avatar", response_model=CurrentUser, tags=["auth"])
async def delete_my_avatar(request: Request, session: SessionDep):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    user = await service.clear_my_avatar(session, user_dict["id"])
    return await service.to_current_user(session, user)


@auth_router.post("/auth/me/end-service", response_model=SelfEndServiceResponse, tags=["auth"])
async def end_my_service(
    payload: SelfEndServiceRequest, request: Request, session: SessionDep
):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    user = await service.end_own_service(
        session,
        user_dict["id"],
        password=payload.password,
        reason=payload.reason,
        ip=get_client_ip(request),
    )
    return SelfEndServiceResponse(
        message="Account service ended. Historical audit records remain preserved.",
        service_ended_at=user.service_ended_at,
    )


@auth_router.post("/auth/change-password", response_model=ChangePasswordResponse, tags=["auth"])
async def change_password(
    payload: ChangePasswordRequest,
    request: Request,
    session: SessionDep,
    background_tasks: BackgroundTasks,
):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        raise UnauthorizedError("Authentication required.")
    ip = get_client_ip(request)
    user = await service.change_password(
        session,
        user_dict["id"],
        current_password=payload.current_password,
        new_password=payload.new_password,
        ip=ip,
    )
    await service.schedule_password_changed_email(
        session,
        user,
        changed_via="Workspace Settings",
        ip=ip,
        background_tasks=background_tasks,
    )
    return ChangePasswordResponse(message="Password updated successfully.")


@auth_router.post("/auth/forgot-password", response_model=ForgotPasswordResponse, tags=["auth"])
async def forgot_password(
    payload: ForgotPasswordRequest,
    request: Request,
    session: SessionDep,
    background_tasks: BackgroundTasks,
):
    ip = get_client_ip(request)
    ratelimit.throttle_forgot_password(ip, payload.email)
    msg = await service.request_password_reset(
        session, email=payload.email, ip=ip, background_tasks=background_tasks
    )
    return ForgotPasswordResponse(message=msg)


@auth_router.post("/auth/reset-password", response_model=ResetPasswordResponse, tags=["auth"])
async def reset_password(
    payload: ResetPasswordRequest,
    request: Request,
    session: SessionDep,
    background_tasks: BackgroundTasks,
):
    ip = get_client_ip(request)
    ratelimit.throttle_reset_password(ip)
    user = await service.reset_password_with_token(
        session,
        token=payload.token,
        new_password=payload.new_password,
        ip=ip,
    )
    await service.schedule_password_changed_email(
        session,
        user,
        changed_via="Password Recovery Link",
        ip=ip,
        background_tasks=background_tasks,
    )
    return ResetPasswordResponse(message="Password updated. You can now sign in.")


@router.get("", response_model=list[UserOut], tags=["users"])
async def list_users(
    session: SessionDep,
    include_inactive: bool = Query(default=True),
    _: object = Depends(require("*")),  # admin only
):
    users = await service.list_users(session, include_inactive=include_inactive)
    return await service.to_user_outs(session, users)


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED, tags=["users"])
async def create_user(
    payload: UserCreate,
    session: SessionDep,
    background_tasks: BackgroundTasks,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    user = await service.create_user(
        session,
        email=payload.email,
        password=payload.password,
        full_name=payload.full_name,
        role=payload.role,
        avatar_media_id=payload.avatar_media_id,
        actor_id=actor_id,
    )
    if payload.send_welcome_email:
        await service.schedule_welcome_email(session, user, background_tasks)
    return (await service.to_user_outs(session, [user]))[0]


@router.patch("/{user_id}", response_model=UserOut, tags=["users"])
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    user = await service.update_user(
        session,
        user_id,
        email=payload.email,
        full_name=payload.full_name,
        role=payload.role,
        is_active=payload.is_active,
        avatar_media_id=payload.avatar_media_id,
        avatar_provided=("avatar_media_id" in payload.model_fields_set),
        actor_id=actor_id,
    )
    return (await service.to_user_outs(session, [user]))[0]


@router.post("/{user_id}/end-service", response_model=UserOut, tags=["users"])
async def end_user_service(
    user_id: uuid.UUID,
    payload: EndServiceRequest,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    user = await service.end_service(
        session,
        user_id,
        reason=payload.reason,
        effective_at=payload.effective_at,
        actor_id=actor_id,
    )
    return (await service.to_user_outs(session, [user]))[0]


@router.post("/{user_id}/reinstate", response_model=UserOut, tags=["users"])
async def reinstate_user_service(
    user_id: uuid.UUID,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    user = await service.reinstate_user(session, user_id, actor_id=actor_id)
    return (await service.to_user_outs(session, [user]))[0]


@router.post("/{user_id}/reset-link", response_model=ResetLinkOut, tags=["users"])
async def issue_reset_link(
    user_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    background_tasks: BackgroundTasks,
    send_email: bool = Query(default=False),
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    token, email_sent = await service.create_admin_reset_token_and_email(
        session,
        user_id,
        actor_id=actor_id,
        send_email=send_email,
        ip=get_client_ip(request),
        background_tasks=background_tasks,
    )
    return ResetLinkOut(reset_token=token, expires_in_min=15, email_sent=email_sent)


@router.post("/{user_id}/resend-welcome", response_model=WelcomeEmailOut, tags=["users"])
async def resend_welcome(
    user_id: uuid.UUID,
    session: SessionDep,
    background_tasks: BackgroundTasks,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    sent = await service.resend_welcome_email(
        session,
        user_id,
        actor_id=actor_id,
        background_tasks=background_tasks,
    )
    return WelcomeEmailOut(
        email_sent=sent,
        message="Welcome onboarding email queued for delivery.",
    )
