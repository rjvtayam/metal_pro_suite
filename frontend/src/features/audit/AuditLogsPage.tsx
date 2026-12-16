import { useState } from 'react'
import { useListAuditLogsApiV1AuditLogsGet } from '../../shared/api/generated/endpoints'
import type { AuditLogOut } from '../../shared/api/generated/model'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'

const PAGE_SIZE = 50
const ENTITIES = ['', 'client', 'project', 'quotation', 'bom', 'billing', 'coc', 'wac', 'media', 'user']

const ICON_AUDIT = (
  <>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" />
  </>
)

const ICON_DOWNLOAD = (
  <>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </>
)

function actionTone(action: string): 'green' | 'blue' | 'amber' | 'red' | 'grey' {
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

function summarizeDiff(diff: AuditLogOut['diff']): string {
  if (!diff || typeof diff !== 'object') return '—'
  const entries = Object.entries(diff)
  if (entries.length === 0) return '—'
  return entries
    .slice(0, 3)
    .map(([k, v]) => {
      if (v && typeof v === 'object' && 'from' in v && 'to' in v) {
        const obj = v as { from?: unknown; to?: unknown }
        return `${k}: ${String(obj.from ?? '∅')} → ${String(obj.to ?? '∅')}`
      }
      return `${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`
    })
    .join(' · ')
}

function exportAuditCsv(rows: AuditLogOut[], entity: string): void {
  const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
  const lines = [
    ['Timestamp', 'Actor', 'Actor Email', 'Action', 'Entity', 'Entity ID', 'IP', 'Diff'].join(','),
    ...rows.map((r) =>
      [
        esc(r.created_at),
        esc(r.actor_name ?? 'System'),
        esc(r.actor_email ?? ''),
        esc(r.action),
        esc(r.entity),
        esc(r.entity_id ?? ''),
        esc(r.ip ?? ''),
        esc(r.diff ? JSON.stringify(r.diff) : ''),
      ].join(','),
    ),
  ]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `metalpro-audit-${entity || 'all'}-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

export function AuditLogsPage() {
  const { user } = useAuth()
  const [entity, setEntity] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<AuditLogOut | null>(null)

  const { data: res, isLoading } = useListAuditLogsApiV1AuditLogsGet(
    { entity: entity || undefined, limit: PAGE_SIZE, offset: page * PAGE_SIZE },
    {
      query: {
        queryKey: ['audit-logs', entity, page],
        enabled: user?.role === 'admin',
      },
    },
  )

  if (user?.role !== 'admin') {
    return (
      <div className="rounded-xl border border-line bg-white p-6 text-sm text-brand">
        Administrator role is required to view the audit trail.
      </div>
    )
  }

  const rows: AuditLogOut[] = res?.status === 200 ? res.data : []
  const totalHeader = res?.status === 200 ? res.headers.get('X-Total-Count') : null
  const total = totalHeader ? Number(totalHeader) : rows.length

  const needle = search.trim().toLowerCase()
  const visibleRows = needle
    ? rows.filter((r) => {
        const diffStr = r.diff ? JSON.stringify(r.diff).toLowerCase() : ''
        return (
          (r.actor_name ?? '').toLowerCase().includes(needle) ||
          (r.actor_email ?? '').toLowerCase().includes(needle) ||
          r.action.toLowerCase().includes(needle) ||
          r.entity.toLowerCase().includes(needle) ||
          (r.entity_id ?? '').toLowerCase().includes(needle) ||
          diffStr.includes(needle)
        )
      })
    : rows

  const uniqueActors = new Set(rows.map((r) => r.actor_email || r.actor_name || 'System')).size

  const columns: Column<AuditLogOut>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (r) => (
        <span className="whitespace-nowrap font-mono text-xs text-steel">
          {new Date(r.created_at).toLocaleString('en-PH')}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Actor',
      render: (r) => (
        <div className="flex items-center gap-2.5">
          <UserAvatar name={r.actor_name ?? 'System'} size="xs" />
          <div className="min-w-0">
            <span className="block truncate font-medium text-ink">{r.actor_name ?? 'System'}</span>
            {r.actor_email && (
              <span className="block truncate font-mono text-[11px] text-steel">
                {r.actor_email}
              </span>
            )}
          </div>
        </div>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (r) => <Badge tone={actionTone(r.action)}>{r.action}</Badge>,
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (r) => (
        <span className="font-mono text-xs text-steel">
          <span className="font-semibold text-ink">{r.entity}</span>
          {r.entity_id ? ` · ${r.entity_id.slice(0, 8)}` : ''}
        </span>
      ),
    },
    {
      key: 'diff',
      header: 'Summary',
      render: (r) => (
        <span className="block max-w-[300px] truncate font-mono text-xs text-steel">
          {summarizeDiff(r.diff)}
        </span>
      ),
    },
    {
      key: 'inspect',
      header: '',
      className: 'text-right',
      render: (r) => (
        <Button variant="secondary" onClick={() => setSelected(r)}>
          Inspect
        </Button>
      ),
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_AUDIT}
        title="Audit Trail"
        subtitle="Append-only compliance ledger of mutations, approvals, voids, end-of-service events, and sign-ins."
        stats={[
          { label: 'Total events', value: isLoading ? '—' : total },
          { label: 'Page actors', value: isLoading ? '—' : uniqueActors },
          { label: 'Filter', value: entity ? entity.toUpperCase() : 'ALL' },
        ]}
        actions={
          visibleRows.length > 0 ? (
            <Button variant="secondary" onClick={() => exportAuditCsv(visibleRows, entity)}>
              <span className="inline-flex items-center gap-1.5">
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  {ICON_DOWNLOAD}
                </svg>
                Export CSV
              </span>
            </Button>
          ) : undefined
        }
      />

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_AUDIT}
          title="Recorded events"
          subtitle="Click Inspect on any row to review full JSON payloads and actor metadata"
          right={
            <Chip>
              {visibleRows.length} of {total} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {ENTITIES.map((ent) => (
              <FilterChip
                key={ent || 'all'}
                active={entity === ent}
                onClick={() => {
                  setEntity(ent)
                  setPage(0)
                }}
              >
                {ent || 'all'}
              </FilterChip>
            ))}
          </div>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search actor, action, ID, or diff…"
            className={`${inputClass} w-full max-w-xs py-1.5 text-xs`}
          />
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={visibleRows}
            rowKey={(r) => r.id}
            loading={isLoading}
            emptyMessage="No audit entries match this filter."
          />
        </div>

        {total > PAGE_SIZE && (
          <div className="mt-3 flex items-center justify-between text-xs text-steel">
            <span>
              Page {page + 1} of {Math.ceil(total / PAGE_SIZE)}
            </span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
                Previous
              </Button>
              <Button
                variant="secondary"
                disabled={(page + 1) * PAGE_SIZE >= total}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </div>

      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="Audit entry details"
        >
          <div className="w-full max-w-2xl rounded-2xl border border-line/80 bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-line/60 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <Badge tone={actionTone(selected.action)}>{selected.action}</Badge>
                  <span className="font-mono text-xs text-steel">{selected.entity}</span>
                </div>
                <p className="mt-1 font-mono text-xs text-steel">
                  {new Date(selected.created_at).toLocaleString('en-PH')} · Event ID {selected.id}
                </p>
              </div>
              <Button variant="secondary" onClick={() => setSelected(null)}>
                Close
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
              <div className="rounded-xl border border-line/60 bg-[#fafafb] p-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Actor
                </div>
                <div className="mt-1 font-semibold text-ink">
                  {selected.actor_name ?? 'System'}
                </div>
                <div className="font-mono text-[11px] text-steel">
                  {selected.actor_email ?? 'system@metalpro'}
                </div>
              </div>
              <div className="rounded-xl border border-line/60 bg-[#fafafb] p-3">
                <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                  Target & Source
                </div>
                <div className="mt-1 font-mono text-[11px] font-semibold text-ink">
                  {selected.entity_id ?? '—'}
                </div>
                <div className="font-mono text-[11px] text-steel">
                  IP: {selected.ip ?? 'internal'}
                </div>
              </div>
            </div>

            <div className="mt-4">
              <div className="mb-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                Change Payload (JSON)
              </div>
              <pre className="max-h-64 overflow-auto rounded-xl bg-[#141519] p-3.5 font-mono text-xs text-emerald-200">
                {selected.diff ? JSON.stringify(selected.diff, null, 2) : '{}'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
