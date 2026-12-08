"""users schemas."""

from datetime import datetime
from uuid import UUID

from pydantic import EmailStr, Field

from app.modules.users.models import UserRole
from app.schemas.base import BaseSchema, BaseSchemaORM


class LoginRequest(BaseSchema):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)


class LoginResponse(BaseSchema):
    access_token: str
    refresh_token: str | None = None
    token_type: str = "bearer"
    user: "CurrentUser"


class RefreshRequest(BaseSchema):
    refresh_token: str = Field(min_length=10, max_length=2048)


class CurrentUser(BaseSchema):
    id: UUID
    email: str
    full_name: str
    role: str


class UserCreate(BaseSchema):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    full_name: str = Field(min_length=2, max_length=200)
    role: UserRole = UserRole.VIEWER


class UserUpdate(BaseSchema):
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    role: UserRole | None = None
    is_active: bool | None = None


class UserOut(BaseSchemaORM):
    id: UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    last_login: datetime | None = None


class ForgotPasswordRequest(BaseSchema):
    email: EmailStr


class ForgotPasswordResponse(BaseSchema):
    message: str


class ResetPasswordRequest(BaseSchema):
    token: str = Field(min_length=10, max_length=2048)
    new_password: str = Field(min_length=8, max_length=200)


class ResetPasswordResponse(BaseSchema):
    message: str


class ResetLinkOut(BaseSchema):
    reset_token: str
    expires_in_min: int


LoginResponse.model_rebuild()
