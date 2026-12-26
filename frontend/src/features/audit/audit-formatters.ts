import type { AuditLogOut } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'

export interface AuditFieldChange {
  field: string
  from: string
  to: string
}

export interface AuditAttribute {
  label: string
  value: string
}

export const ENTITY_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'client', label: 'Client' },
  { value: 'project', label: 'Project' },
  { value: 'quotation', label: 'Quotation' },
  { value: 'bom', label: 'BOM' },
  { value: 'billing', label: 'Billing' },
  { value: 'payment', label: 'Payment' },
  { value: 'coc', label: 'COC' },
  { value: 'wac', label: 'WAC' },
  { value: 'media', label: 'Media' },
  { value: 'user', label: 'User' },
  { value: 'mail_settings', label: 'Mail' },
]

export const CATEGORY_FILTERS: { value: string; label: string }[] = [
  { value: '', label: 'All events' },
  { value: 'created', label: 'Created' },
  { value: 'updated', label: 'Updated' },
  { value: 'approved', label: 'Issued & Approved' },
  { value: 'deleted', label: 'Voided & Deleted' },
  { value: 'auth', label: 'Auth & Security' },
]

const ENTITY_LABELS: Record<string, string> = {
  client: 'Client',
  project: 'Project',
  quotation: 'Quotation',
  bom: 'BOM',
  billing: 'Billing',
  payment: 'Payment',
  coc: 'COC',
  wac: 'WAC',
  media: 'Media',
  user: 'User',
  mail_settings: 'Mail Settings',
}

const ACTION_LABELS: Record<string, string> = {
  'client.created': 'Added client',
  'client.updated': 'Updated client',
  'client.contact_added': 'Added contact person',
  'client.soft_deleted': 'Moved client to Bin',
  'client.restored': 'Restored client',
  'client.purged': 'Deleted client forever',
  'project.created': 'Created project',
  'project.status_changed': 'Updated project stage',
  'project.cascade_deleted': 'Moved project to Bin',
  'project.cascade_restored': 'Restored project',
  'project.purged': 'Deleted project forever',
  'quotation.created': 'Drafted quotation',
  'quotation.revised': 'Revised quotation',
  'quotation.issued': 'Sent quotation',
  'quotation.accepted': 'Accepted quotation',
  'quotation.rejected': 'Rejected quotation',
  'quotation.expired': 'Marked quotation expired',
  'quotation.purged': 'Deleted quotation forever',
  'bom.created': 'Drafted BOM',
  'bom.items_updated': 'Updated BOM items',
  'bom.status_changed': 'Updated BOM status',
  'bom.purged': 'Deleted BOM forever',
  'billing.created': 'Drafted billing',
  'billing.header_updated': 'Updated billing header',
  'billing.items_updated': 'Updated billing line items',
  'billing.issued': 'Issued billing',
  'billing.approved': 'Approved billing',
  'billing.voided': 'Voided billing',
  'payment.recorded': 'Recorded payment',
  'billing.purged': 'Deleted billing forever',
  'coc.created': 'Drafted COC',
  'coc.updated': 'Updated COC',
  'coc.issued': 'Issued COC',
  'coc.signed': 'Signed COC',
  'coc.voided': 'Voided COC',
  'coc.purged': 'Deleted COC forever',
  'wac.created': 'Drafted WAC',
  'wac.updated': 'Updated WAC',
  'wac.issued': 'Issued WAC',
  'wac.signed': 'Signed WAC',
  'wac.voided': 'Voided WAC',
  'wac.purged': 'Deleted WAC forever',
  'media.uploaded': 'Uploaded file',
  'user.login': 'Signed in',
  'user.created': 'Created staff account',
  'user.updated': 'Updated staff account',
  'user.profile_updated': 'Updated profile',
  'user.avatar_updated': 'Updated profile photo',
  'user.avatar_removed': 'Removed profile photo',
  'user.password_changed': 'Changed password',
  'user.password_reset_requested': 'Requested password reset',
  'user.password_reset': 'Reset password',
  'user.reset_link_issued': 'Issued password reset link',
  'user.welcome_resent': 'Resent onboarding email',
  'user.service_ended': 'Ended staff service',
  'user.service_reinstated': 'Reinstated staff account',
  'mail_settings.updated': 'Updated SMTP settings',
  'mail_settings.tested': 'Sent test email',
}

const KEY_LABELS: Record<string, string> = {
  name: 'Name',
  client_code: 'Client Code',
  project_code: 'Project Code',
  subject: 'Subject',
  po_number: 'P.O. Number',
  quotation_no: 'Quotation No.',
  billing_no: 'Billing No.',
  coc_no: 'COC No.',
  wac_no: 'WAC No.',
  version: 'Version',
  status: 'Status',
  role: 'Role',
  email: 'Email',
  full_name: 'Full Name',
  mime: 'File Format',
  size_bytes: 'File Size',
  amount: 'Amount',
  reference_no: 'Reference No.',
  method: 'Payment Method',
  reason: 'Reason',
  void_reason: 'Void Reason',
  smtp_host: 'Mail Server',
  smtp_port: 'Port',
  sender_email: 'Sender Email',
  security: 'Encryption',
  items_count: 'Line Items',
  bom_type: 'BOM Type',
}

const ROLE_NAMES: Record<string, string> = {
  admin: 'Admin',
  sales_estimator: 'Sales Estimator',
  engineer: 'Engineer',
  project_manager: 'Project Manager',
  finance: 'Finance',
  fabricator: 'Fabricator',
}

const MIME_LABELS: Record<string, string> = {
  'image/png': 'PNG Image',
  'image/jpeg': 'JPEG Image',
  'image/webp': 'WebP Image',
  'application/pdf': 'PDF Document',
}

export function actionTone(action: string): 'green' | 'blue' | 'amber' | 'red' | 'grey' {
  if (
    action.includes('created') ||
    action.includes('approved') ||
    action.includes('signed') ||
    action.includes('accepted') ||
    action.includes('reinstated') ||
    action.includes('restored')
  ) {
    return 'green'
  }
  if (action.includes('issued') || action.includes('sent') || action.includes('recorded')) {
    return 'blue'
  }
  if (
    action.includes('voided') ||
    action.includes('deleted') ||
    action.includes('purged') ||
    action.includes('rejected') ||
    action.includes('service_ended')
  ) {
    return 'red'
  }
  if (action.includes('reset') || action.includes('expired')) {
    return 'amber'
  }
  return 'grey'
}

export function formatActionLabel(action: string): string {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action]
  const parts = action.split('.')
  const verb = (parts.length > 1 ? parts[parts.length - 1] : parts[0]).replace(/_/g, ' ')
  const ent = parts.length > 1 ? formatEntityLabel(parts[0]).toLowerCase() : ''
  const capVerb = verb.charAt(0).toUpperCase() + verb.slice(1)
  return ent ? `${capVerb} ${ent}` : capVerb
}

export function formatEntityLabel(entity: string): string {
  return (
    ENTITY_LABELS[entity] ??
    entity.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
  )
}

function titleCaseWord(text: string): string {
  return text.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${Math.round(bytes)} B`
}

export function formatFieldLabel(key: string): string {
  return KEY_LABELS[key] ?? titleCaseWord(key)
}

export function formatAuditValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (key === 'size_bytes' && typeof value === 'number') return formatBytes(value)
  if (key === 'mime' && typeof value === 'string') {
    return MIME_LABELS[value] ?? value.toUpperCase()
  }
  if (key === 'role' && typeof value === 'string') {
    return ROLE_NAMES[value] ?? titleCaseWord(value)
  }
  if ((key === 'amount' || key === 'total' || key.endsWith('_amount')) && value !== '') {
    const n = Number(value)
    if (!Number.isNaN(n)) return formatCurrency(n)
  }
  if (key === 'status' && typeof value === 'string') {
    return titleCaseWord(value)
  }
  if (typeof value === 'string' || typeof value === 'number') {
    return String(value)
  }
  if (Array.isArray(value)) {
    return `${value.length} item(s)`
  }
  return Object.entries(value as Record<string, unknown>)
    .map(([k, v]) => `${formatFieldLabel(k)}: ${formatAuditValue(k, v)}`)
    .join(', ')
}

export function parseAuditDiff(diff: AuditLogOut['diff']): {
  changes: AuditFieldChange[]
  attributes: AuditAttribute[]
} {
  if (!diff || typeof diff !== 'object') {
    return { changes: [], attributes: [] }
  }
  const changes: AuditFieldChange[] = []
  const attributes: AuditAttribute[] = []

  for (const [k, raw] of Object.entries(diff)) {
    if (raw && typeof raw === 'object' && !Array.isArray(raw) && 'from' in raw && 'to' in raw) {
      const transition = raw as { from?: unknown; to?: unknown }
      changes.push({
        field: formatFieldLabel(k),
        from: formatAuditValue(k, transition.from),
        to: formatAuditValue(k, transition.to),
      })
    } else {
      attributes.push({
        label: formatFieldLabel(k),
        value: formatAuditValue(k, raw),
      })
    }
  }
  return { changes, attributes }
}

const REF_PRIORITY = [
  'billing_no',
  'quotation_no',
  'coc_no',
  'wac_no',
  'project_code',
  'client_code',
  'email',
  'original_filename',
  'filename',
]

export function extractEntityReference(row: AuditLogOut): string | null {
  if (row.diff && typeof row.diff === 'object') {
    const map = row.diff as Record<string, unknown>
    for (const key of REF_PRIORITY) {
      const val = map[key]
      if (typeof val === 'string' && val.trim()) return val.trim()
    }
  }
  return row.entity_id ? `#${row.entity_id.slice(0, 8).toUpperCase()}` : null
}

export function formatReadableSummary(row: AuditLogOut): string {
  const { changes, attributes } = parseAuditDiff(row.diff)
  const parts: string[] = []
  for (const ch of changes.slice(0, 2)) {
    parts.push(`${ch.field}: ${ch.from} → ${ch.to}`)
  }
  for (const attr of attributes) {
    if (parts.length >= 2) break
    parts.push(`${attr.label}: ${attr.value}`)
  }
  if (parts.length > 0) return parts.join(' · ')
  return `${formatActionLabel(row.action)} (${formatEntityLabel(row.entity)})`
}

export function targetActionLabel(targetPath: string | null | undefined, entity: string): string {
  if (!targetPath) return 'Open Record →'
  if (targetPath === '/bin') return 'Open Recycle Bin →'
  if (targetPath === '/settings') return 'Open Settings →'
  if (targetPath === '/users') return 'Open Users & Roles →'
  if (targetPath === '/clients') return 'Open Clients →'
  return `Open ${formatEntityLabel(entity)} →`
}
