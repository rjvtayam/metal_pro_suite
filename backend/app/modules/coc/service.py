"""coc service — Certificate of Completion lifecycle (spec §3.7, sample 1).

Rules:
  * Numbering: allocate_number('coc', <year>) at creation -> COC-2026-0001
    (gapless, year-scoped; a voided number is never reused).
  * Draft is the only editable state (content + scope rows + annex photos).
  * Issue snapshots the client (name + address), sets the issue/completion date
    and freezes the certification text; issued/signed rows are immutable.
  * Sign records the verifier block (name + position). Void (with reason) is the
    only post-issue mutation — certificates are never hard-deleted (point E).
"""

import uuid
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import ConflictError, ImmutableDocumentError, NotFoundError
from app.modules.clients.service import get_client
from app.modules.coc.models import (
    CertificateStatus,
    CocAnnexPhoto,
    CocCertificate,
    CocScopeRow,
)
from app.modules.coc.schemas import CocCreate, CocIssue, CocSign, CocUpdate
from app.modules.media.service import ensure_media_ids
from app.modules.projects.models import Project
from app.modules.projects.service import get_project
from app.modules.users.models import User
from app.shared import audit
from app.shared.events import queue_event
from app.shared.numbering import allocate_number, year_scope
from app.shared.soft_delete import (
    ensure_parent_live,
    fetch_for_restore,
    restore_record,
    soft_delete_record,
)

MUTABLE_STATUS = CertificateStatus.DRAFT


async def _actor_name(session: AsyncSession, actor_id: uuid.UUID | None) -> str | None:
    if actor_id is None:
        return None
    return (
        await session.execute(select(User.full_name).where(User.id == actor_id))
    ).scalar_one_or_none()


def _client_address(client) -> str | None:
    parts = [
        client.address_line1,
        client.address_line2,
        client.city,
        client.region,
        client.postal_code,
    ]
    line = ", ".join(p for p in parts if p)
    return line or None


def _apply_scope_rows(coc: CocCertificate, rows) -> None:
    for i, spec in enumerate(rows, start=1):
        coc.scope_rows.append(
            CocScopeRow(
                line_no=spec.line_no or i,
                description=spec.description,
                before_photo_id=spec.before_photo_id,
                after_photo_id=spec.after_photo_id,
                remarks=spec.remarks,
            )
        )


def _apply_annex_photos(coc: CocCertificate, photos) -> None:
    for photo in photos:
        coc.annex_photos.append(
            CocAnnexPhoto(
                section=photo.section,
                media_id=photo.media_id,
                sort_order=photo.sort_order,
            )
        )


async def _ensure_photo_media(session: AsyncSession, payload) -> None:
    """Photo FKs must point at uploaded media — 404, not a DB IntegrityError."""
    ids: list[uuid.UUID | None] = []
    for row in payload.scope_rows:
        ids.extend([row.before_photo_id, row.after_photo_id])
    ids.extend(photo.media_id for photo in payload.annex_photos)
    await ensure_media_ids(session, ids)


async def create_coc(
    session: AsyncSession, payload: CocCreate, *, actor_id: uuid.UUID | None = None
) -> CocCertificate:
    project = await get_project(session, payload.project_id)
    await _ensure_photo_media(session, payload)

    coc = CocCertificate(
        coc_no=await allocate_number(session, "coc", year_scope()),
        project_id=project.id,
        subject=payload.subject or project.subject,
        po_number=payload.po_number if payload.po_number is not None else project.po_number,
        issue_date=payload.issue_date,
        completion_date=payload.completion_date or project.completion_date,
        certification_text=payload.certification_text,
        status=CertificateStatus.DRAFT,
        prepared_by=actor_id,
        prepared_by_name=await _actor_name(session, actor_id),
    )
    # append while transient — after the first flush a sync lazy-load would
    # raise MissingGreenlet on an async session (same rule as quotations/billing)
    _apply_scope_rows(coc, payload.scope_rows)
    _apply_annex_photos(coc, payload.annex_photos)

    session.add(coc)
    await session.flush()
    await audit.record(
        session,
        actor_id=actor_id,
        action="coc.created",
        entity="coc",
        entity_id=coc.id,
        diff={"coc_no": coc.coc_no},
    )
    queue_event(
        session,
        entity="coc",
        action="created",
        entity_id=coc.id,
        project_id=coc.project_id,
    )
    await session.flush()
    return await get_coc(session, coc.id)


async def update_coc(
    session: AsyncSession,
    coc_id: uuid.UUID,
    payload: CocUpdate,
    *,
    actor_id: uuid.UUID | None = None,
) -> CocCertificate:
    """Draft-only full replacement of the editable content."""
    coc = await get_coc(session, coc_id)
    _require_draft(coc)
    await _ensure_photo_media(session, payload)

    if payload.subject is not None:
        coc.subject = payload.subject
    coc.po_number = payload.po_number
    if payload.issue_date is not None:
        coc.issue_date = payload.issue_date
    if payload.completion_date is not None:
        coc.completion_date = payload.completion_date
    coc.certification_text = payload.certification_text

    coc.scope_rows.clear()  # delete-orphan cascade drops the old rows on flush
    _apply_scope_rows(coc, payload.scope_rows)
    coc.annex_photos.clear()
    _apply_annex_photos(coc, payload.annex_photos)

    await audit.record(
        session,
        actor_id=actor_id,
        action="coc.updated",
        entity="coc",
        entity_id=coc.id,
        diff={"coc_no": coc.coc_no, "scope_rows": len(payload.scope_rows)},
    )
    queue_event(
        session,
        entity="coc",
        action="updated",
        entity_id=coc.id,
        project_id=coc.project_id,
    )
    await session.flush()
    return await get_coc(session, coc.id)


async def issue_coc(
    session: AsyncSession,
    coc_id: uuid.UUID,
    payload: CocIssue,
    *,
    actor_id: uuid.UUID | None = None,
) -> CocCertificate:
    """draft -> issued: snapshot the client, freeze dates; no further edits."""
    coc = await get_coc(session, coc_id)
    if coc.status != CertificateStatus.DRAFT:
        raise ConflictError("Only draft certificates can be issued.")
    if not coc.scope_rows:
        raise ConflictError("Cannot issue a COC with no scope rows.")

    project = await get_project(session, coc.project_id)
    client = await get_client(session, project.client_id)

    coc.client_name_snapshot = client.name
    coc.client_address_snapshot = _client_address(client)

    if payload.issue_date is not None:
        coc.issue_date = payload.issue_date
    coc.issue_date = coc.issue_date or date.today()
    if payload.completion_date is not None:
        coc.completion_date = payload.completion_date
    coc.completion_date = coc.completion_date or project.completion_date

    coc.status = CertificateStatus.ISSUED
    coc.issued_at = date.today()

    await audit.record(
        session,
        actor_id=actor_id,
        action="coc.issued",
        entity="coc",
        entity_id=coc.id,
        diff={"coc_no": coc.coc_no, "client": coc.client_name_snapshot},
    )
    queue_event(
        session,
        entity="coc",
        action="issued",
        entity_id=coc.id,
        project_id=coc.project_id,
    )
    await session.flush()
    return await get_coc(session, coc.id)


async def sign_coc(
    session: AsyncSession,
    coc_id: uuid.UUID,
    payload: CocSign,
    *,
    actor_id: uuid.UUID | None = None,
) -> CocCertificate:
    """issued -> signed: record the verifier block (name + position)."""
    coc = await get_coc(session, coc_id)
    if coc.status != CertificateStatus.ISSUED:
        raise ConflictError("Only issued certificates can be signed.")

    coc.verified_by_name = payload.verified_by_name
    coc.verified_by_position = payload.verified_by_position
    coc.verified_at = date.today()
    coc.status = CertificateStatus.SIGNED

    await audit.record(
        session,
        actor_id=actor_id,
        action="coc.signed",
        entity="coc",
        entity_id=coc.id,
        diff={"coc_no": coc.coc_no, "verified_by": payload.verified_by_name},
    )
    queue_event(
        session,
        entity="coc",
        action="signed",
        entity_id=coc.id,
        project_id=coc.project_id,
    )
    await session.flush()
    return await get_coc(session, coc.id)


async def void_coc(
    session: AsyncSession,
    coc_id: uuid.UUID,
    reason: str,
    *,
    actor_id: uuid.UUID | None = None,
) -> CocCertificate:
    """Void (never delete) a draft/issued/signed certificate."""
    coc = await get_coc(session, coc_id)
    if coc.status == CertificateStatus.VOID:
        raise ConflictError("Certificate is already void.")
    coc.status = CertificateStatus.VOID
    coc.voided_at = date.today()
    coc.void_reason = reason
    await audit.record(
        session,
        actor_id=actor_id,
        action="coc.voided",
        entity="coc",
        entity_id=coc.id,
        diff={"coc_no": coc.coc_no, "reason": reason},
    )
    queue_event(
        session,
        entity="coc",
        action="voided",
        entity_id=coc.id,
        project_id=coc.project_id,
    )
    await session.flush()
    return await get_coc(session, coc.id)


async def get_coc(session: AsyncSession, coc_id: uuid.UUID) -> CocCertificate:
    stmt = (
        select(CocCertificate)
        .where(CocCertificate.id == coc_id, CocCertificate.deleted_at.is_(None))
        .options(selectinload(CocCertificate.scope_rows), selectinload(CocCertificate.annex_photos))
    )
    coc = (await session.execute(stmt)).scalar_one_or_none()
    if coc is None:
        raise NotFoundError(f"COC {coc_id} not found")

    prepared_position: str | None = None
    if coc.prepared_by:
        from app.shared.pdf import role_title

        role = (
            await session.execute(select(User.role).where(User.id == coc.prepared_by))
        ).scalar_one_or_none()
        prepared_position = role_title(role)
    coc.prepared_by_position = prepared_position  # type: ignore[attr-defined]

    if coc.client_name_snapshot:
        coc.client_name = coc.client_name_snapshot  # type: ignore[attr-defined]
        coc.client_address = coc.client_address_snapshot  # type: ignore[attr-defined]
    else:
        project = await get_project(session, coc.project_id)
        client = await get_client(session, project.client_id)
        coc.client_name = client.name  # type: ignore[attr-defined]
        coc.client_address = _client_address(client)  # type: ignore[attr-defined]

    return coc


async def list_cocs(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status_filter: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[CocCertificate]:
    stmt = (
        select(CocCertificate)
        .where(CocCertificate.deleted_at.is_(None))
        .order_by(CocCertificate.created_at.desc())
        .offset(max(offset, 0))
        .limit(min(limit, 500))
    )
    if project_id:
        stmt = stmt.where(CocCertificate.project_id == project_id)
    if status_filter:
        stmt = stmt.where(CocCertificate.status == status_filter)
    return list((await session.execute(stmt)).scalars())


async def count_cocs(
    session: AsyncSession,
    *,
    project_id: uuid.UUID | None = None,
    status_filter: str | None = None,
) -> int:
    stmt = select(func.count(CocCertificate.id)).where(CocCertificate.deleted_at.is_(None))
    if project_id:
        stmt = stmt.where(CocCertificate.project_id == project_id)
    if status_filter:
        stmt = stmt.where(CocCertificate.status == status_filter)
    return int((await session.execute(stmt)).scalar_one())


def _require_draft(coc: CocCertificate) -> None:
    if coc.status == MUTABLE_STATUS:
        return
    if coc.status == CertificateStatus.VOID:
        raise ImmutableDocumentError("Voided certificates are read-only.")
    raise ImmutableDocumentError(
        "Issued/signed certificates are immutable — void and recreate instead."
    )


async def _media_uri(session: AsyncSession, media_id: uuid.UUID | None) -> str | None:
    """Absolute presigned URL for a media row, else None (template placeholder).

    Relative '/media/…' paths cannot load inside a set_content() render, so
    media_url() resolves against the internal base when no CDN is configured
    and signs the link for the duration of the render.
    """
    if media_id is None:
        return None
    from app.shared.storage import media_url
    from app.shared.storage_models import Media

    media = await session.get(Media, media_id)
    return media_url(media.storage_key) if media else None


async def build_pdf_context(session: AsyncSession, coc_id: uuid.UUID) -> dict:
    """Context for templates/coc.html (sample 1, 3 A4 landscape pages)."""
    from app.shared.pdf import fmt_date

    coc = await get_coc(session, coc_id)
    project = await get_project(session, coc.project_id)

    client_name = coc.client_name_snapshot
    client_address = coc.client_address_snapshot
    if not client_name:  # draft preview — resolve the live client
        client = await get_client(session, project.client_id)
        client_name = client.name
        client_address = _client_address(client)

    scope_rows = []
    for row in coc.scope_rows:
        scope_rows.append(
            {
                "description": row.description,
                "before_photo": await _media_uri(session, row.before_photo_id),
                "after_photo": await _media_uri(session, row.after_photo_id),
                "remarks": row.remarks,
            }
        )

    facility: list[str] = []
    installation: list[str] = []
    for photo in coc.annex_photos:
        uri = await _media_uri(session, photo.media_id)
        if uri is None:
            continue
        (facility if photo.section == "facility" else installation).append(uri)

    prepared_position = None
    if coc.prepared_by_name and coc.prepared_by:
        from app.shared.pdf import role_title

        role = (
            await session.execute(select(User.role).where(User.id == coc.prepared_by))
        ).scalar_one_or_none()
        prepared_position = role_title(role)

    return {
        "coc_no": coc.coc_no,
        "subject": coc.subject,
        "po_number": coc.po_number,
        "issue_date": fmt_date(coc.issue_date),
        "completion_date": fmt_date(coc.completion_date),
        "client_name": client_name,
        "client_address": client_address,
        "certification_text": coc.certification_text,
        "scope_rows": scope_rows,
        "facility_photos": facility,
        "installation_photos": installation,
        "prepared_by_name": coc.prepared_by_name,
        "prepared_by_position": prepared_position,
        "verified_by_name": coc.verified_by_name,
        "verified_by_position": coc.verified_by_position,
    }


# --- soft delete / retrieve (bin) -------------------------------------------


async def soft_delete_coc(
    session: AsyncSession, coc_id: uuid.UUID, *, actor_id=None
) -> None:
    """Move to the bin. D1/D2: draft certificates only — issued/signed/void
    are compliance records; their mistake-recovery path is the void flow."""
    coc = await get_coc(session, coc_id)
    _require_draft(coc)
    await soft_delete_record(
        session,
        obj=coc,
        entity="coc",
        actor_id=actor_id,
        project_id=coc.project_id,
        diff={"coc_no": coc.coc_no, "status": str(coc.status)},
    )


async def restore_coc(
    session: AsyncSession, coc_id: uuid.UUID, *, actor_id=None
) -> CocCertificate:
    """Retrieve from the bin. D4: the project must be live first."""
    coc = await fetch_for_restore(session, CocCertificate, coc_id, label="COC")
    await ensure_parent_live(session, Project, coc.project_id, label="Project")
    await restore_record(
        session,
        obj=coc,
        entity="coc",
        actor_id=actor_id,
        project_id=coc.project_id,
        diff={"coc_no": coc.coc_no, "status": str(coc.status)},
    )
    # Re-fetch so scope_rows + annex_photos are eager-loaded — see
    # restore_quotation.
    return await get_coc(session, coc.id)
