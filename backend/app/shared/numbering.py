"""Race-free document numbering (review point 2).

NEVER use MAX(id)+1 — two concurrent requests collide. This service:

1. SELECT … FOR UPDATE on document_sequences(doc_type, scope_key) **inside the
   caller's transaction** (so allocation and the document commit atomically).
2. UPDATE last_number + 1, return the formatted number.
3. UNIQUE(document_number) on every doc table is the final safety net.

Scope keys keep counters independent per doc type (and per project where needed):
  ("quotation", "2026")              -> QT-2026-0005
  ("progress_billing", "2026:0001")  -> PB-2026-0001-01
"""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.exceptions import SequenceError

# doc_type -> (prefix, zero-padded width of the running number)
DOC_FORMATS: dict[str, tuple[str, int]] = {
    "client": ("CLT", 4),
    "project": ("PRJ", 4),
    "quotation": ("QT", 4),
    "coc": ("COC", 4),
    "wac": ("WAC", 4),
    "progress_billing": ("PB", 2),
    "final_billing": ("FB", 0),  # FB reuses the project sequence; no running suffix
    "downpayment_billing": ("DP", 0),  # single DP document per project
    "retention_billing": ("RR", 0),  # single retention-release per project
}

# doc types whose number is project-scoped with NO running suffix
# (one document per project per type: DP-2026-0001, FB-2026-0001, RR-2026-0001)
SINGLE_PER_PROJECT = frozenset({"final_billing", "downpayment_billing", "retention_billing"})


def year_scope(year: int | None = None) -> str:
    import datetime

    return str(year or datetime.datetime.now(tz=datetime.UTC).year)


def project_scope(project_seq: int, year: int | None = None) -> str:
    """scope_key for project-scoped billing numbers, e.g. '2026:0001'."""
    return f"{year_scope(year)}:{project_seq:04d}"


async def allocate_number(
    session: AsyncSession,
    doc_type: str,
    scope_key: str,
    *,
    project_seq: int | None = None,
) -> str:
    """Allocate and format the next document number. Caller must be in a transaction.

    Returns e.g. 'QT-2026-0005', 'PB-2026-0001-01', 'FB-2026-0001'.
    """
    if doc_type not in DOC_FORMATS:
        raise SequenceError(f"Unknown document type: {doc_type}")

    # 1. Lock the sequence row for this (doc_type, scope_key).
    row = (
        await session.execute(
            text(
                "SELECT last_number FROM document_sequences "
                "WHERE doc_type = :t AND scope_key = :k "
                "FOR UPDATE"
            ),
            {"t": doc_type, "k": scope_key},
        )
    ).first()

    if row is None:
        # First document of this type/scope.
        try:
            await session.execute(
                text(
                    "INSERT INTO document_sequences (doc_type, scope_key, last_number) "
                    "VALUES (:t, :k, 1)"
                ),
                {"t": doc_type, "k": scope_key},
            )
        except Exception as exc:  # concurrent insert lost the race — retry the lock
            raise SequenceError(f"Sequence contention for {doc_type}/{scope_key}") from exc
        next_no = 1
    else:
        next_no = int(row[0]) + 1
        await session.execute(
            text(
                "UPDATE document_sequences SET last_number = :n "
                "WHERE doc_type = :t AND scope_key = :k"
            ),
            {"n": next_no, "t": doc_type, "k": scope_key},
        )

    return format_number(doc_type, scope_key, next_no, project_seq=project_seq)


def format_number(
    doc_type: str, scope_key: str, next_no: int, *, project_seq: int | None = None
) -> str:
    """Pure formatting — kept separate so it is trivially unit-testable."""
    if doc_type not in DOC_FORMATS:
        raise SequenceError(f"Unknown document type: {doc_type}")

    prefix, width = DOC_FORMATS[doc_type]
    year = scope_key.split(":")[0]

    if doc_type == "progress_billing":
        # PB-2026-0001-01 → project sequence from scope_key + billing sequence
        proj = scope_key.split(":")[1] if ":" in scope_key else f"{project_seq or 0:04d}"
        return f"{prefix}-{year}-{proj}-{next_no:0{width}d}"
    if doc_type in SINGLE_PER_PROJECT:
        # DP/FB/RR-{year}-{project seq} — one document per project
        proj = scope_key.split(":")[1] if ":" in scope_key else f"{project_seq or 0:04d}"
        return f"{prefix}-{year}-{proj}"

    return f"{prefix}-{year}-{next_no:0{width}d}"
