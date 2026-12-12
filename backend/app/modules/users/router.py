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

from fastapi import APIRouter, Depends, Query, Request, status

from app.core import ratelimit
from app.core.db import SessionDep
from app.core.deps import get_client_ip
from app.core.exceptions import DomainError
from app.core.rbac import require
from app.modules.users import service
from app.modules.users.schemas import (
    CurrentUser,
    ForgotPasswordRequest,
    ForgotPasswordResponse,
    LoginRequest,
    LoginResponse,
    RefreshRequest,
    ResetLinkOut,
    ResetPasswordRequest,
    ResetPasswordResponse,
    UserCreate,
    UserOut,
    UserUpdate,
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
        user=CurrentUser(
            id=user.id, email=user.email, full_name=user.full_name, role=user.role
        ),
    )


@auth_router.post("/auth/refresh", response_model=LoginResponse, tags=["auth"])
async def refresh(payload: RefreshRequest, session: SessionDep):
    access, new_refresh, user = await service.refresh_session(
        session, refresh_token=payload.refresh_token
    )
    return LoginResponse(
        access_token=access,
        refresh_token=new_refresh,
        user=CurrentUser(
            id=user.id, email=user.email, full_name=user.full_name, role=user.role
        ),
    )


@auth_router.get("/auth/me", response_model=CurrentUser, tags=["auth"])
async def me(request: Request, session: SessionDep):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        from app.core.exceptions import UnauthorizedError

        raise UnauthorizedError("Authentication required.")
    user = await service.get_current_user(session, user_dict["id"])
    return CurrentUser(
        id=user.id, email=user.email, full_name=user.full_name, role=user.role
    )


@auth_router.post("/auth/forgot-password", response_model=ForgotPasswordResponse, tags=["auth"])
async def forgot_password(
    payload: ForgotPasswordRequest, request: Request, session: SessionDep
):
    ip = get_client_ip(request)
    ratelimit.throttle_forgot_password(ip, payload.email)
    msg = await service.request_password_reset(
        session, email=payload.email, ip=ip
    )
    return ForgotPasswordResponse(message=msg)


@auth_router.post("/auth/reset-password", response_model=ResetPasswordResponse, tags=["auth"])
async def reset_password(
    payload: ResetPasswordRequest, request: Request, session: SessionDep
):
    ip = get_client_ip(request)
    ratelimit.throttle_reset_password(ip)
    await service.reset_password_with_token(
        session,
        token=payload.token,
        new_password=payload.new_password,
        ip=ip,
    )
    return ResetPasswordResponse(message="Password updated. You can now sign in.")


@router.get("", response_model=list[UserOut], tags=["users"])
async def list_users(
    session: SessionDep,
    include_inactive: bool = Query(default=True),
    _: object = Depends(require("*")),  # admin only
):
    return await service.list_users(session, include_inactive=include_inactive)


@router.post("", response_model=UserOut, status_code=status.HTTP_201_CREATED, tags=["users"])
async def create_user(
    payload: UserCreate,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    return await service.create_user(
        session,
        email=payload.email,
        password=payload.password,
        full_name=payload.full_name,
        role=payload.role,
        actor_id=actor_id,
    )


@router.patch("/{user_id}", response_model=UserOut, tags=["users"])
async def update_user(
    user_id: uuid.UUID,
    payload: UserUpdate,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    return await service.update_user(
        session,
        user_id,
        full_name=payload.full_name,
        role=payload.role,
        is_active=payload.is_active,
        actor_id=actor_id,
    )


@router.post("/{user_id}/reset-link", response_model=ResetLinkOut, tags=["users"])
async def issue_reset_link(
    user_id: uuid.UUID,
    session: SessionDep,
    actor: object = Depends(require("*")),  # admin only
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    token = await service.create_admin_reset_token(session, user_id, actor_id=actor_id)
    return ResetLinkOut(reset_token=token, expires_in_min=15)
