"""Notification API schemas."""

from datetime import datetime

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


class NotificationReadAckOut(BaseSchema):
    ok: bool = True
    unread_count: int


class NotificationMarkReadIn(BaseSchema):
    key: str
