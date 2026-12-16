"""RBAC tests — role → permission map (point 3)."""

from app.core.rbac import Role, has_permission


def test_admin_has_wildcard():
    assert has_permission(Role.ADMIN, "anything.at_all")


def test_fabricator_is_read_only():
    assert has_permission(Role.FABRICATOR, "project.read")
    assert not has_permission(Role.FABRICATOR, "project.write")
    assert not has_permission(Role.FABRICATOR, "billing.write")
    assert not has_permission(Role.FABRICATOR, "quotation.write")
    assert has_permission(Role.FABRICATOR, "media.read")
    assert not has_permission(Role.FABRICATOR, "media.upload")


def test_media_upload_is_for_working_roles_only():
    for role in (
        Role.SALES_ESTIMATOR,
        Role.ENGINEER,
        Role.PROJECT_MANAGER,
        Role.FINANCE,
        Role.ADMIN,
    ):
        assert has_permission(role, "media.upload"), role
    assert not has_permission(Role.FABRICATOR, "media.upload")


def test_finance_can_bill_but_not_quote():
    assert has_permission(Role.FINANCE, "billing.write")
    assert has_permission(Role.FINANCE, "payment.write")
    assert not has_permission(Role.FINANCE, "quotation.write")
    assert not has_permission(Role.FINANCE, "quotation.issue")


def test_sales_can_quote_but_not_bill():
    assert has_permission(Role.SALES_ESTIMATOR, "quotation.write")
    assert has_permission(Role.SALES_ESTIMATOR, "quotation.issue")
    assert not has_permission(Role.SALES_ESTIMATOR, "billing.write")


def test_engineer_manages_bom_and_certificates():
    assert has_permission(Role.ENGINEER, "bom.write")
    assert has_permission(Role.ENGINEER, "certificate.write")
    assert not has_permission(Role.ENGINEER, "project.write")


def test_project_manager_issues_certificates_and_billings():
    assert has_permission(Role.PROJECT_MANAGER, "certificate.issue")
    assert has_permission(Role.PROJECT_MANAGER, "billing.write")
    assert not has_permission(Role.PROJECT_MANAGER, "quotation.write")


def test_unknown_role_gets_nothing():
    assert not has_permission("superuser", "project.read")
