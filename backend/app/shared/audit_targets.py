"""Shared entity -> workspace route resolution for AuditLog and Notifications."""

from collections.abc import Iterable
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.billing.models import Billing, Payment
from app.modules.bom.models import Bom
from app.modules.coc.models import CocCertificate
from app.modules.quotations.models import Quotation
from app.modules.warranty_acceptance.models import WacCertificate
from app.shared.audit_models import AuditLog

_TAB_BY_ENTITY = {
    "quotation": "quotation",
    "bom": "bom",
    "coc": "coc",
    "wac": "warranty",
    "billing": "billing",
    "payment": "billing",
}


def parse_uuid(raw: str | None) -> UUID | None:
    if not raw:
        return None
    try:
        return UUID(raw)
    except ValueError:
        return None


async def resolve_project_ids(
    session: AsyncSession, logs: Iterable[AuditLog]
) -> dict[tuple[str, str], UUID]:
    """Batch-resolve document entity IDs -> parent project_id for workspace deep links."""
    by_entity: dict[str, set[UUID]] = {
        "quotation": set(),
        "bom": set(),
        "coc": set(),
        "wac": set(),
        "billing": set(),
        "payment": set(),
    }
    for log in logs:
        if log.entity in by_entity:
            uid = parse_uuid(log.entity_id)
            if uid is not None:
                by_entity[log.entity].add(uid)

    out: dict[tuple[str, str], UUID] = {}
    model_map = [
        ("quotation", Quotation, Quotation.id, Quotation.project_id),
        ("bom", Bom, Bom.id, Bom.project_id),
        ("coc", CocCertificate, CocCertificate.id, CocCertificate.project_id),
        ("wac", WacCertificate, WacCertificate.id, WacCertificate.project_id),
        ("billing", Billing, Billing.id, Billing.project_id),
    ]
    for entity, _, id_col, proj_col in model_map:
        ids = by_entity[entity]
        if not ids:
            continue
        res = (await session.execute(select(id_col, proj_col).where(id_col.in_(ids)))).all()
        for doc_id, proj_id in res:
            out[(entity, str(doc_id))] = proj_id

    if by_entity["payment"]:
        pay_res = (
            await session.execute(
                select(Payment.id, Billing.project_id)
                .join(Billing, Billing.id == Payment.billing_id)
                .where(Payment.id.in_(by_entity["payment"]))
            )
        ).all()
        for pay_id, proj_id in pay_res:
            out[("payment", str(pay_id))] = proj_id

    return out


def build_target_path(
    entity: str,
    entity_id: str | None,
    action: str,
    proj_lookup: dict[tuple[str, str], UUID],
    *,
    fallback: str | None = None,
) -> str | None:
    if action.endswith("deleted"):
        return "/bin"
    if entity == "project" and entity_id:
        return f"/projects/{entity_id}"
    if entity in _TAB_BY_ENTITY and entity_id:
        pid = proj_lookup.get((entity, entity_id))
        if pid is not None:
            return f"/projects/{pid}/{_TAB_BY_ENTITY[entity]}"
        return "/projects"
    if entity == "client":
        return "/clients"
    if entity == "user":
        return "/users"
    if entity == "mail_settings":
        return "/settings"
    return fallback
