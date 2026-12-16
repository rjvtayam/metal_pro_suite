"""Admin-only SMTP configuration and live test-email router."""

from fastapi import APIRouter, Depends

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.mail_settings import service
from app.modules.mail_settings.schemas import (
    SendTestEmailIn,
    SendTestEmailOut,
    SmtpSettingsOut,
    SmtpSettingsUpdate,
)

router = APIRouter()


@router.get("", response_model=SmtpSettingsOut)
async def get_mail_settings(
    session: SessionDep,
    _: object = Depends(require("*")),
):
    return await service.get_settings_out(session)


@router.put("", response_model=SmtpSettingsOut)
async def update_mail_settings(
    payload: SmtpSettingsUpdate,
    session: SessionDep,
    actor: object = Depends(require("*")),
):
    actor_id = actor["id"] if isinstance(actor, dict) else None
    return await service.upsert_settings(session, payload, actor_id=actor_id)


@router.post("/test", response_model=SendTestEmailOut)
async def test_mail_settings(
    payload: SendTestEmailIn,
    session: SessionDep,
    _: object = Depends(require("*")),
):
    return await service.send_test_email(session, recipient=str(payload.recipient))
