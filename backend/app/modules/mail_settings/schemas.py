"""Pydantic schemas for Admin SMTP settings & live email testing."""

from datetime import datetime
from typing import Literal

from pydantic import EmailStr, Field

from app.schemas.base import BaseSchema

SmtpSecurity = Literal["starttls", "ssl", "none"]


class SmtpSettingsOut(BaseSchema):
    enabled: bool
    host: str
    port: int
    security: SmtpSecurity
    username: str
    has_password: bool
    from_email: str
    from_name: str
    frontend_base_url: str
    source: Literal["database", "env"]
    updated_at: datetime | None = None
    resend_configured: bool = False
    email_from: str = ""


class SmtpSettingsUpdate(BaseSchema):
    enabled: bool
    host: str = Field(max_length=255)
    port: int = Field(ge=1, le=65535)
    security: SmtpSecurity = "starttls"
    username: str = Field(default="", max_length=255)
    # Omit or pass null to keep existing stored password; empty string clears it.
    password: str | None = Field(default=None, max_length=500)
    from_email: EmailStr
    from_name: str = Field(min_length=1, max_length=150)
    frontend_base_url: str = Field(min_length=4, max_length=300)


class SendTestEmailIn(BaseSchema):
    recipient: EmailStr


class SendTestEmailOut(BaseSchema):
    ok: bool
    message: str
