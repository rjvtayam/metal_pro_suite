"""document_sequences — the single source of truth for document numbers.

Row-level locking (SELECT … FOR UPDATE) happens in app/shared/numbering.py
inside the caller's transaction. This table itself never stores document data.
"""

from sqlalchemy import BigInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base


class DocumentSequence(Base):
    __tablename__ = "document_sequences"

    doc_type: Mapped[str] = mapped_column(String(32), primary_key=True)
    scope_key: Mapped[str] = mapped_column(String(32), primary_key=True)
    last_number: Mapped[int] = mapped_column(BigInteger, nullable=False, default=0)
