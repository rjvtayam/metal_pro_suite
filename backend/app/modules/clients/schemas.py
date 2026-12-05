"""clients schemas — BaseSchema forbids unknown fields everywhere."""

from datetime import datetime
from uuid import UUID

from pydantic import EmailStr, Field

from app.schemas.base import BaseSchema, BaseSchemaORM


class ClientContactCreate(BaseSchema):
    name: str = Field(min_length=2, max_length=200)
    position: str | None = Field(default=None, max_length=120)
    email: EmailStr | None = None
    phone: str | None = Field(default=None, max_length=50)
    is_primary: bool = False


class ClientContactOut(BaseSchemaORM):
    id: UUID
    name: str
    position: str | None = None
    email: str | None = None
    phone: str | None = None
    is_primary: bool


class ClientCreate(BaseSchema):
    name: str = Field(min_length=2, max_length=300)
    address_line1: str | None = Field(default=None, max_length=300)
    address_line2: str | None = Field(default=None, max_length=300)
    city: str | None = Field(default=None, max_length=120)
    region: str | None = Field(default=None, max_length=120)
    postal_code: str | None = Field(default=None, max_length=20)
    tin: str | None = Field(default=None, max_length=30)
    phone: str | None = Field(default=None, max_length=50)
    email: EmailStr | None = None
    contacts: list[ClientContactCreate] = Field(default_factory=list)


class ClientOut(BaseSchemaORM):
    id: UUID
    client_code: str
    name: str
    address_line1: str | None = None
    address_line2: str | None = None
    city: str | None = None
    region: str | None = None
    postal_code: str | None = None
    tin: str | None = None
    phone: str | None = None
    email: str | None = None
    is_active: bool
    created_at: datetime
