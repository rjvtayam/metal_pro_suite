import { useState } from 'react'
import { useListAuditLogsApiV1AuditLogsGet } from '../../shared/api/generated/endpoints'
import type { AuditLogOut } from '../../shared/api/generated/model'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, PanelHead } from '../../shared/ui/Panel'
import { Button } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'

const PAGE_SIZE = 50
const ENTITIES = ['', 'client', 'project', 'quotation', 'bom', 'billing', 'coc', 'wac', 'media', 'user']

const ICON_AUDIT = (
  <>
    <path d="M9 6h11M9 12h11M9 18h11" />
    <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" />
  </>
)

export function AuditLogsPage() {
  const { user } = useAuth()
  const [entity, setEntity] = useState('')
  const [page, setPage] = useState(0)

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
        <span>
          <span className="block font-medium text-ink">{r.actor_name ?? 'System'}</span>
          {r.actor_email && (
            <span className="block font-mono text-[11px] text-steel">{r.actor_email}</span>
          )}
        </span>
      ),
    },
    {
      key: 'action',
      header: 'Action',
      render: (r) => (
        <span className="rounded bg-label px-2 py-0.5 font-mono text-xs font-semibold text-ink">
          {r.action}
        </span>
      ),
    },
    {
      key: 'entity',
      header: 'Entity',
      render: (r) => (
        <span className="font-mono text-xs text-steel">
          {r.entity}
          {r.entity_id ? ` · ${r.entity_id.slice(0, 8)}` : ''}
        </span>
      ),
    },
    {
      key: 'diff',
      header: 'Details',
      render: (r) => (
        <span className="block max-w-[360px] truncate font-mono text-xs text-steel">
          {r.diff ? JSON.stringify(r.diff) : '—'}
        </span>
      ),
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_AUDIT}
        title="Audit Trail"
        subtitle="Append-only compliance ledger of mutations, approvals, voids, and sign-ins."
        stats={[{ label: 'Total events', value: isLoading ? '—' : total }]}
      />

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_AUDIT}
          title="Recorded events"
          right={
            <Chip>
              {rows.length} of {total} shown
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-wrap gap-1.5">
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

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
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
    </div>
  )
}
