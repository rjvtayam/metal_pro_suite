"""coc schemas — Certificate of Completion (sample format 1, spec §3.7).

Draft inputs are editable; issue snapshots the client, sign records the
verifier block, void (with reason) is the only post-issue mutation.
"""

from datetime import date, datetime
from enum import StrEnum
from uuid import UUID

from pydantic import Field, model_validator

from app.schemas.base import BaseSchema, BaseSchemaORM


class AnnexSection(StrEnum):
    FACILITY = "facility"
    INSTALLATION = "installation"


class CocOrientation(StrEnum):
    PORTRAIT = "portrait"
    LANDSCAPE = "landscape"


class CocScopeRowIn(BaseSchema):
    """Work Description | Before photo | After photo | Remarks."""

    line_no: int | None = Field(default=None, ge=1)
    description: str = Field(min_length=1, max_length=2000)
    before_photo_id: UUID | None = None
    after_photo_id: UUID | None = None
    remarks: str | None = Field(default=None, max_length=1000)


class CocAnnexPhotoIn(BaseSchema):
    section: AnnexSection
    media_id: UUID
    sort_order: int = 0


class CocCreate(BaseSchema):
    project_id: UUID
    subject: str | None = Field(default=None, max_length=500)  # default: project.subject
    po_number: str | None = Field(default=None, max_length=100)
    issue_date: date | None = None
    completion_date: date | None = None
    certification_text: str | None = None
    scope_rows: list[CocScopeRowIn] = Field(default_factory=list, max_length=200)
    annex_photos: list[CocAnnexPhotoIn] = Field(default_factory=list, max_length=64)


class CocUpdate(BaseSchema):
    """Draft-only full replacement of the editable content."""

    subject: str | None = Field(default=None, max_length=500)
    po_number: str | None = Field(default=None, max_length=100)
    issue_date: date | None = None
    completion_date: date | None = None
    certification_text: str | None = None
    scope_rows: list[CocScopeRowIn] = Field(min_length=1, max_length=200)
    annex_photos: list[CocAnnexPhotoIn] = Field(default_factory=list, max_length=64)


class CocIssue(BaseSchema):
    """issue: freeze dates + client snapshot. Scope rows must already exist."""

    issue_date: date | None = None
    completion_date: date | None = None


class CocSign(BaseSchema):
    """sign: the verifier block (name + position) is filled in."""

    verified_by_name: str = Field(min_length=1, max_length=200)
    verified_by_position: str | None = Field(default=None, max_length=200)


class VoidRequest(BaseSchema):
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def _reason_not_blank(self):
        if not self.reason.strip():
            raise ValueError("Void reason cannot be blank")
        return self


class CocScopeRowOut(BaseSchemaORM):
    id: UUID
    line_no: int
    description: str
    before_photo_id: UUID | None = None
    after_photo_id: UUID | None = None
    remarks: str | None = None


class CocAnnexPhotoOut(BaseSchemaORM):
    id: UUID
    section: str
    media_id: UUID
    sort_order: int


class CocOut(BaseSchemaORM):
    id: UUID
    coc_no: str
    project_id: UUID
    subject: str
    po_number: str | None = None
    issue_date: date | None = None
    completion_date: date | None = None
    client_name_snapshot: str | None = None
    client_address_snapshot: str | None = None
    certification_text: str | None = None
    status: str
    voided_at: date | None = None
    void_reason: str | None = None
    prepared_by_name: str | None = None
    prepared_by_position: str | None = None
    client_name: str | None = None
    client_address: str | None = None
    verified_by_name: str | None = None
    verified_by_position: str | None = None
    verified_at: date | None = None
    issued_at: date | None = None
    created_at: datetime
    scope_rows: list[CocScopeRowOut] = Field(default_factory=list)
    annex_photos: list[CocAnnexPhotoOut] = Field(default_factory=list)


class CocListOut(BaseSchemaORM):
    """List rows without the scope/annex payload."""

    id: UUID
    coc_no: str
    project_id: UUID
    subject: str
    status: str
    issue_date: date | None = None
    completion_date: date | None = None
    created_at: datetime
