"""Model registry — import every module's models here so Alembic sees them all."""

from app.modules.billing.models import Billing, BillingItem, Payment  # noqa: F401
from app.modules.bom.models import Bom, BomItem  # noqa: F401
from app.modules.clients.models import Client, ClientContact  # noqa: F401
from app.modules.coc.models import CocAnnexPhoto, CocCertificate, CocScopeRow  # noqa: F401
from app.modules.mail_settings.models import SmtpSettings  # noqa: F401
from app.modules.notifications.models import NotificationRead, NotificationWatermark  # noqa: F401
from app.modules.projects.models import Project  # noqa: F401
from app.modules.quotations.models import Quotation, QuotationItem  # noqa: F401
from app.modules.users.models import User  # noqa: F401
from app.modules.warranty_acceptance.models import WacCertificate  # noqa: F401
from app.shared.audit_models import AuditLog  # noqa: F401
from app.shared.sequence_models import DocumentSequence  # noqa: F401
from app.shared.storage_models import Attachment, Media  # noqa: F401

__all__ = [
    "Attachment",
    "AuditLog",
    "Billing",
    "BillingItem",
    "Bom",
    "BomItem",
    "Client",
    "ClientContact",
    "CocAnnexPhoto",
    "CocCertificate",
    "CocScopeRow",
    "DocumentSequence",
    "Media",
    "NotificationRead",
    "NotificationWatermark",
    "Payment",
    "Project",
    "Quotation",
    "QuotationItem",
    "SmtpSettings",
    "User",
    "WacCertificate",
]
