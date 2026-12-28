"""Notification API schemas."""

from datetime import datetime

from pydantic import Field, field_validator

from app.schemas.base import BaseSchema


class NotificationItemOut(BaseSchema):
    key: str
    category: str
    severity: str
    title: str
    message: str
    actor_name: str | None = None
    target_path: str
    is_read: bool
    created_at: datetime


class NotificationListOut(BaseSchema):
    items: list[NotificationItemOut]
    unread_count: int
    urgent_count: int
    total_count: int = 0


class NotificationReadAckOut(BaseSchema):
    ok: bool = True
    unread_count: int
    urgent_count: int = 0
    total_count: int = 0


class NotificationMarkReadIn(BaseSchema):
    key: str = Field(min_length=1, max_length=140)


class NotificationKeysIn(BaseSchema):
    keys: list[str] = Field(min_length=1, max_length=100)

    @field_validator("keys")
    @classmethod
    def _clean_keys(cls, values: list[str]) -> list[str]:
        cleaned: list[str] = []
        seen: set[str] = set()
        for raw in values:
            key = raw.strip()
            if not key or len(key) > 140 or key in seen:
                continue
            seen.add(key)
            cleaned.append(key)
        if not cleaned:
            raise ValueError("At least one valid notification key is required")
        return cleaned


class NotificationDismissAllIn(BaseSchema):
    read_only: bool = False
