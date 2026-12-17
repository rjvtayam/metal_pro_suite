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
    avatar_media_id: UUID | None = None
    avatar_url: str | None = None
    created_at: datetime | None = None
    service_ended_at: datetime | None = None


class MeUpdateRequest(BaseSchema):
    full_name: str = Field(min_length=2, max_length=200)
    email: EmailStr | None = None


class ChangePasswordRequest(BaseSchema):
    current_password: str = Field(min_length=8, max_length=200)
    new_password: str = Field(min_length=8, max_length=200)


class ChangePasswordResponse(BaseSchema):
    message: str


class UserCreate(BaseSchema):
    email: EmailStr
    password: str = Field(min_length=8, max_length=200)
    full_name: str = Field(min_length=2, max_length=200)
    role: UserRole = UserRole.FABRICATOR
    avatar_media_id: UUID | None = None
    send_welcome_email: bool = True


class UserUpdate(BaseSchema):
    email: EmailStr | None = None
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    role: UserRole | None = None
    is_active: bool | None = None
    avatar_media_id: UUID | None = None


class EndServiceRequest(BaseSchema):
    reason: str = Field(min_length=3, max_length=300)
    effective_at: datetime | None = None


class SelfEndServiceRequest(BaseSchema):
    password: str = Field(min_length=8, max_length=200)
    reason: str = Field(min_length=3, max_length=300)


class SelfEndServiceResponse(BaseSchema):
    message: str
    service_ended_at: datetime


class UserOut(BaseSchemaORM):
    id: UUID
    email: str
    full_name: str
    role: str
    is_active: bool
    last_login: datetime | None = None
    avatar_media_id: UUID | None = None
    avatar_url: str | None = None
    created_at: datetime | None = None
    service_ended_at: datetime | None = None
    service_end_reason: str | None = None
    ended_by: UUID | None = None
    ended_by_name: str | None = None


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
    email_sent: bool = False


class WelcomeEmailOut(BaseSchema):
    email_sent: bool
    message: str


LoginResponse.model_rebuild()
