import type { UserOut, UserRole } from '../../shared/api/generated/model'
import { formatDate } from '../../shared/lib/formatters'
import { can } from '../auth/permissions'

export const ROLES: UserRole[] = [
  'admin',
  'sales_estimator',
  'engineer',
  'project_manager',
  'finance',
  'fabricator',
]

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  sales_estimator: 'Sales Estimator',
  engineer: 'Engineer',
  project_manager: 'Project Manager',
  finance: 'Finance',
  fabricator: 'Fabricator',
}

export const ROLE_DESCRIPTIONS: Array<{ role: UserRole; label: string; scope: string }> = [
  {
    role: 'admin',
    label: 'Admin',
    scope: 'Full system governance, Users & Roles, Audit Trail, Recycle Bin, SMTP & approvals',
  },
  {
    role: 'sales_estimator',
    label: 'Sales Estimator',
    scope: 'Clients & Projects write, Quotations (create & issue), BOM & Certificates edit',
  },
  {
    role: 'engineer',
    label: 'Engineer',
    scope: 'Read clients/projects/quotes/billing; Author BOMs, Certificates & upload media',
  },
  {
    role: 'project_manager',
    label: 'Project Manager',
    scope: 'Projects write, Certificates write & issue, Billing write & issue',
  },
  {
    role: 'finance',
    label: 'Finance',
    scope: 'Full Billing lifecycle (draft, issue, approve) & Payment recording',
  },
  {
    role: 'fabricator',
    label: 'Fabricator',
    scope: 'Workshop & field read-only access across Projects, Quotes, BOMs, Certificates & AR',
  },
]

export type AccessLevel = 'Full' | 'Approve' | 'Issue' | 'Edit' | 'View' | 'None'

export const PERMISSION_MODULES: Array<{
  module: string
  resolve: (role: UserRole) => AccessLevel
}> = [
  {
    module: 'Clients',
    resolve: (r) =>
      can(r, '*') ? 'Full' : can(r, 'client.write') ? 'Edit' : can(r, 'client.read') ? 'View' : 'None',
  },
  {
    module: 'Projects',
    resolve: (r) =>
      can(r, '*') ? 'Full' : can(r, 'project.write') ? 'Edit' : can(r, 'project.read') ? 'View' : 'None',
  },
  {
    module: 'Quotations',
    resolve: (r) =>
      can(r, '*')
        ? 'Full'
        : can(r, 'quotation.issue')
          ? 'Issue'
          : can(r, 'quotation.write')
            ? 'Edit'
            : can(r, 'quotation.read')
              ? 'View'
              : 'None',
  },
  {
    module: 'BOM',
    resolve: (r) =>
      can(r, '*') ? 'Full' : can(r, 'bom.write') ? 'Edit' : can(r, 'bom.read') ? 'View' : 'None',
  },
  {
    module: 'Certificates (COC/WAC)',
    resolve: (r) =>
      can(r, '*')
        ? 'Full'
        : can(r, 'certificate.issue')
          ? 'Issue'
          : can(r, 'certificate.write')
            ? 'Edit'
            : can(r, 'certificate.read')
              ? 'View'
              : 'None',
  },
  {
    module: 'Billing & AR',
    resolve: (r) =>
      can(r, '*')
        ? 'Full'
        : can(r, 'billing.approve')
          ? 'Approve'
          : can(r, 'billing.issue')
            ? 'Issue'
            : can(r, 'billing.write')
              ? 'Edit'
              : can(r, 'billing.read')
                ? 'View'
                : 'None',
  },
  {
    module: 'Payments',
    resolve: (r) =>
      can(r, '*') ? 'Full' : can(r, 'payment.write') ? 'Edit' : can(r, 'billing.read') ? 'View' : 'None',
  },
  {
    module: 'Media Uploads',
    resolve: (r) =>
      can(r, '*') ? 'Full' : can(r, 'media.upload') ? 'Edit' : can(r, 'media.read') ? 'View' : 'None',
  },
  {
    module: 'Users, Audit & Settings',
    resolve: (r) => (can(r, '*') ? 'Full' : 'None'),
  },
]

export function roleLabel(role: string): string {
  return ROLE_LABELS[role as UserRole] ?? role.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

export function userAccountState(u: UserOut): 'active' | 'suspended' | 'ended' {
  if (u.service_ended_at) return 'ended'
  return u.is_active ? 'active' : 'suspended'
}

export function generateTempPassword(length = 14): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ'
  const lower = 'abcdefghijkmnopqrstuvwxyz'
  const digits = '23456789'
  const symbols = '!@#$%&*'
  const all = upper + lower + digits + symbols
  const pick = (pool: string, rand: number) => pool[rand % pool.length]

  const bytes = new Uint32Array(length)
  crypto.getRandomValues(bytes)

  const chars = [
    pick(upper, bytes[0]),
    pick(lower, bytes[1]),
    pick(digits, bytes[2]),
    pick(symbols, bytes[3]),
  ]
  for (let i = 4; i < length; i += 1) {
    chars.push(pick(all, bytes[i]))
  }
  // Fisher-Yates shuffle with remaining entropy
  const shuffle = new Uint32Array(chars.length)
  crypto.getRandomValues(shuffle)
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = shuffle[i] % (i + 1)
    ;[chars[i], chars[j]] = [chars[j], chars[i]]
  }
  return chars.join('')
}

function csvSafe(val: unknown): string {
  const s = val == null ? '' : String(val)
  const clean = s && ['=', '+', '-', '@', '\t', '\r'].includes(s[0]) ? `'${s}` : s
  return `"${clean.replace(/"/g, '""')}"`
}

export function exportUsersCsv(rows: UserOut[]): void {
  const header = [
    'Full Name',
    'Email',
    'Role',
    'Status',
    'Last Login',
    'Joined Date',
    'Service Ended',
    'End Reason',
    'Processed By',
  ].join(',')

  const lines = rows.map((u) => {
    const st = userAccountState(u)
    const statusLabel = st === 'ended' ? 'End of Service' : st === 'active' ? 'Active' : 'Suspended'
    return [
      csvSafe(u.full_name),
      csvSafe(u.email),
      csvSafe(roleLabel(u.role)),
      csvSafe(statusLabel),
      csvSafe(u.last_login ? formatDate(u.last_login) : ''),
      csvSafe(u.created_at ? formatDate(u.created_at) : ''),
      csvSafe(u.service_ended_at ? formatDate(u.service_ended_at) : ''),
      csvSafe(u.service_end_reason ?? ''),
      csvSafe(u.ended_by_name ?? ''),
    ].join(',')
  })

  const blob = new Blob([`\ufeff${[header, ...lines].join('\n')}`], {
    type: 'text/csv;charset=utf-8;',
  })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = `metalpro-staff-directory-${new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  URL.revokeObjectURL(url)
}
