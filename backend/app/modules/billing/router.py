"""billing router — thin; snapshot/issue logic lives in service.py.

Flow: POST (draft, PB-2026-0001-01) → PATCH header / PUT items (draft only)
→ POST /issue (freeze prev/todate + totals) → POST /approve → payments.
POST /{id}/void with a reason replaces an issued document (number reuse).
GET /{id}/pdf renders the 19-column matrix form (sample 3).
"""

import uuid

from fastapi import APIRouter, Depends, Query, Request, Response, status

from app.core.db import SessionDep
from app.core.rbac import require
from app.modules.billing import service
from app.modules.billing.schemas import (
    BillingCreate,
    BillingHeaderUpdate,
    BillingItemsUpdate,
    BillingOut,
    LedgerRow,
    PaymentCreate,
    PaymentOut,
    VoidRequest,
)

router = APIRouter()


def _actor_id(request: Request) -> uuid.UUID | None:
    user = getattr(request.state, "user", None)
    return user["id"] if user else None


@router.get("", response_model=list[BillingOut])
async def list_billings(
    response: Response,
    session: SessionDep,
    project_id: uuid.UUID | None = Query(default=None),
    billing_type: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    _: object = Depends(require("billing.read")),
):
    response.headers["X-Total-Count"] = str(
        await service.count_billings(
            session,
            project_id=project_id,
            billing_type=billing_type,
            status_filter=status_filter,
        )
    )
    return await service.list_billings(
        session,
        project_id=project_id,
        billing_type=billing_type,
        status_filter=status_filter,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=BillingOut, status_code=status.HTTP_201_CREATED)
async def create_billing(
    payload: BillingCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    return await service.create_billing(session, payload, actor_id=_actor_id(request))


@router.get("/ledger", response_model=list[LedgerRow])
async def ar_ledger(
    session: SessionDep,
    _: object = Depends(require("billing.read")),
):
    """Billed vs collected per project (finance / AR view)."""
    return await service.ar_ledger(session)


@router.get("/{billing_id}", response_model=BillingOut)
async def get_billing(
    billing_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("billing.read")),
):
    return await service.get_billing(session, billing_id)


@router.patch("/{billing_id}", response_model=BillingOut)
async def update_header(
    billing_id: uuid.UUID,
    payload: BillingHeaderUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    return await service.update_header(
        session, billing_id, payload, actor_id=_actor_id(request)
    )


@router.put("/{billing_id}/items", response_model=BillingOut)
async def update_items(
    billing_id: uuid.UUID,
    payload: BillingItemsUpdate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    """Replace THIS PERIOD columns for the given contract lines (draft only)."""
    return await service.update_items(
        session, billing_id, payload.items, actor_id=_actor_id(request)
    )


@router.post("/{billing_id}/issue", response_model=BillingOut)
async def issue_billing(
    billing_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.issue")),
):
    return await service.issue_billing(session, billing_id, actor_id=_actor_id(request))


@router.post("/{billing_id}/approve", response_model=BillingOut)
async def approve_billing(
    billing_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.approve")),
):
    return await service.approve_billing(
        session, billing_id, actor_id=_actor_id(request)
    )


@router.post("/{billing_id}/void", response_model=BillingOut)
async def void_billing(
    billing_id: uuid.UUID,
    payload: VoidRequest,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    return await service.void_billing(
        session, billing_id, payload.reason, actor_id=_actor_id(request)
    )


@router.delete("/{billing_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_billing(
    billing_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    await service.soft_delete_billing(session, billing_id, actor_id=_actor_id(request))


@router.post("/{billing_id}/restore", response_model=BillingOut)
async def restore_billing(
    billing_id: uuid.UUID,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("billing.write")),
):
    return await service.restore_billing(session, billing_id, actor_id=_actor_id(request))


@router.post(
    "/{billing_id}/payments",
    response_model=PaymentOut,
    status_code=status.HTTP_201_CREATED,
)
async def record_payment(
    billing_id: uuid.UUID,
    payload: PaymentCreate,
    request: Request,
    session: SessionDep,
    _: object = Depends(require("payment.write")),
):
    return await service.record_payment(
        session, billing_id, payload, actor_id=_actor_id(request)
    )


@router.get("/{billing_id}/pdf")
async def billing_pdf(
    billing_id: uuid.UUID,
    session: SessionDep,
    _: object = Depends(require("billing.read")),
):
    """Render the progress/final billing form (sample 3) as PDF."""
    from app.shared.pdf import pdf_response, render_pdf

    context = await service.build_pdf_context(session, billing_id)
    pdf = await render_pdf("billing.html", context)
    return pdf_response(pdf, f"{context['billing_no']}.pdf")
