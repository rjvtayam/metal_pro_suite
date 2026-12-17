"""Notifications API router."""

from fastapi import APIRouter, Depends, Query

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.notifications import service
from app.modules.notifications.schemas import (
    NotificationDismissAllIn,
    NotificationKeysIn,
    NotificationListOut,
    NotificationMarkReadIn,
    NotificationReadAckOut,
)

router = APIRouter()


@router.get("", response_model=NotificationListOut)
async def list_notifications(
    session: SessionDep,
    unread_only: bool = Query(default=False),
    limit: int = Query(default=30, ge=1, le=100),
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.list_notifications(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
        unread_only=unread_only,
        limit=limit,
    )


@router.post("/read-all", response_model=NotificationReadAckOut)
async def mark_all_notifications_read(
    session: SessionDep,
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    unread = await service.mark_all_read(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
    )
    return NotificationReadAckOut(ok=True, unread_count=unread)


@router.post("/mark-read", response_model=NotificationReadAckOut)
async def mark_notification_read(
    payload: NotificationMarkReadIn,
    session: SessionDep,
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    unread = await service.mark_read(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
        notification_key=payload.key,
    )
    return NotificationReadAckOut(ok=True, unread_count=unread)


@router.post("/mark-read-batch", response_model=NotificationReadAckOut)
async def mark_notifications_read_batch(
    payload: NotificationKeysIn,
    session: SessionDep,
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.mark_many_read(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
        notification_keys=payload.keys,
    )


@router.post("/delete", response_model=NotificationReadAckOut)
async def delete_notifications(
    payload: NotificationKeysIn,
    session: SessionDep,
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.dismiss_notifications(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
        notification_keys=payload.keys,
    )


@router.post("/clear-all", response_model=NotificationReadAckOut)
async def clear_all_notifications(
    session: SessionDep,
    payload: NotificationDismissAllIn | None = None,
    current_user: dict[str, object] = Depends(require("dashboard.read")),
):
    return await service.dismiss_all(
        session,
        user_id=current_user["id"],  # type: ignore[arg-type]
        role=str(current_user["role"]),
        read_only=payload.read_only if payload is not None else False,
    )
