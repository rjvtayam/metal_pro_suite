/**
 * Frontend permission gate — exact mirror of backend/app/core/rbac.py
 * (ROLE_PERMISSIONS). The API stays authoritative (403 on the wire); this only
 * decides what to render so users don't hit buttons that will bounce.
 */

const ROLE_PERMISSIONS: Record<string, ReadonlySet<string>> = {
  admin: new Set(['*']),
  sales_estimator: new Set([
    'client.read', 'client.write',
    'project.read', 'project.write',
    'quotation.read', 'quotation.write', 'quotation.issue',
    'bom.read', 'bom.write',
    'certificate.read', 'certificate.write',
    'billing.read',
    'media.read', 'media.upload',
    'dashboard.read',
  ]),
  engineer: new Set([
    'client.read', 'project.read',
    'quotation.read',
    'bom.read', 'bom.write',
    'certificate.read', 'certificate.write',
    'billing.read',
    'media.read', 'media.upload',
    'dashboard.read',
  ]),
  project_manager: new Set([
    'client.read', 'project.read', 'project.write',
    'quotation.read',
    'bom.read',
    'certificate.read', 'certificate.write', 'certificate.issue',
    'billing.read', 'billing.write', 'billing.issue',
    'media.read', 'media.upload',
    'dashboard.read',
  ]),
  finance: new Set([
    'client.read', 'project.read',
    'quotation.read',
    'billing.read', 'billing.write', 'billing.issue', 'billing.approve',
    'payment.write',
    'certificate.read',
    'media.read', 'media.upload',
    'dashboard.read',
  ]),
  fabricator: new Set([
    'client.read', 'project.read', 'quotation.read', 'bom.read',
    'certificate.read', 'billing.read',
    'media.read',
    'dashboard.read',
  ]),
}

/** can(user, 'quotation.write') — admin always true, unknown role always false. */
export function can(role: string | null | undefined, permission: string): boolean {
  if (!role) return false
  const perms = ROLE_PERMISSIONS[role]
  if (!perms) return false
  return perms.has('*') || perms.has(permission)
}
