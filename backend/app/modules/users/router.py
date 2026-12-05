"""users router — authentication (argon2id + JWT) and account management.

Endpoints:
  POST /auth/login    -> { access_token, user }   (public)
  GET  /auth/me       -> current user              (any authenticated role)
  GET  /users         -> list active users         (admin)
  POST /users         -> create account            (admin)

MFA/TOTP and refresh-token rotation are Phase 2 (see service docstring).
"""


from fastapi import APIRouter, Depends, Request, status

from app.core.db import SessionDep
from app.core.deps import get_client_ip
from app.core.rbac import require
from app.modules.users import service
from app.modules.users.schemas import (
    CurrentUser,
    LoginRequest,
    LoginResponse,
    UserCreate,
    UserOut,
)

router = APIRouter()


@router.post("/auth/login", response_model=LoginResponse, tags=["auth"])
async def login(payload: LoginRequest, request: Request, session: SessionDep):
    token, user = await service.authenticate(
        session,
        email=payload.email,
        password=payload.password,
        ip=get_client_ip(request),
    )
    return LoginResponse(
        access_token=token,
        user=CurrentUser(
            id=user.id, email=user.email, full_name=user.full_name, role=user.role
        ),
    )


@router.get("/auth/me", response_model=CurrentUser, tags=["auth"])
async def me(request: Request, session: SessionDep):
    user_dict = getattr(request.state, "user", None)
    if user_dict is None:
        from app.core.exceptions import UnauthorizedError

        raise UnauthorizedError("Authentication required.")
    user = await service.get_current_user(session, user_dict["id"])
    return CurrentUser(
        id=user.id, email=user.email, full_name=user.full_name, role=user.role
    )


@router.get("", response_model=list[UserOut], tags=["users"])
async def list_users(
    session: SessionDep,
    _: object = Depends(require("*")),  # admin only
):
    return await service.list_users(session)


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
