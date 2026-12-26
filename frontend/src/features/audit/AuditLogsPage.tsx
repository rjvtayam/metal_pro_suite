import { useEffect, useState } from 'react'
import {
  useListAuditActorsApiV1AuditLogsActorsGet,
  useListAuditLogsApiV1AuditLogsGet,
} from '../../shared/api/generated/endpoints'
import type { AuditActorOut, AuditLogOut } from '../../shared/api/generated/model'
import { api } from '../../shared/lib/api'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { AuditDetailDrawer } from './AuditDetailDrawer'
import {
  CATEGORY_FILTERS,
  ENTITY_FILTERS,
  actionTone,
  extractEntityReference,
  formatActionLabel,
  formatEntityLabel,
  formatReadableSummary,
} from './audit-formatters'

const PAGE_SIZE = 50
type DatePreset = 'all' | 'today' | '7d' | '30d' | 'custom'
const COMPACT_CONTROL_CLASS =
  'h-8 rounded border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand/30'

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

function isoDaysAgo(days: number): string {
  const d = new Date()
  d.setDate(d.getDate() - days)
  return d.toISOString().slice(0, 10)
}

function buildExportPath(params: {
  entity: string
  category: string
  actorId: string
  dateFrom: string
  dateTo: string
  q: string
}): string {
  const qs = new URLSearchParams()
  if (params.entity) qs.set('entity', params.entity)
  if (params.category) qs.set('category', params.category)
  if (params.actorId) qs.set('actor_id', params.actorId)
  if (params.dateFrom) qs.set('date_from', params.dateFrom)
  if (params.dateTo) qs.set('date_to', params.dateTo)
  if (params.q) qs.set('q', params.q)
  const suffix = qs.toString()
  return suffix ? `/audit-logs/export?${suffix}` : '/audit-logs/export'
}

export function AuditLogsPage() {
  const { user } = useAuth()
  const [entity, setEntity] = useState('')
  const [category, setCategory] = useState('')
  const [actorId, setActorId] = useState('')
  const [datePreset, setDatePreset] = useState<DatePreset>('all')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<AuditLogOut | null>(null)
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQ(searchInput.trim())
      setPage(0)
    }, 250)
    return () => window.clearTimeout(timer)
  }, [searchInput])

  const isAdmin = user?.role === 'admin'

  const { data: res, isLoading, error: listError } = useListAuditLogsApiV1AuditLogsGet(
    {
      entity: entity || undefined,
      category: category || undefined,
      actor_id: actorId || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      q: debouncedQ || undefined,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    },
    {
      query: {
        queryKey: ['audit-logs', entity, category, actorId, dateFrom, dateTo, debouncedQ, page],
        enabled: isAdmin,
      },
    },
  )

  const { data: actorsRes } = useListAuditActorsApiV1AuditLogsActorsGet({
    query: {
      queryKey: ['audit-actors'],
      enabled: isAdmin,
      staleTime: 60_000,
    },
  })

  if (!isAdmin) {
    return (
      <div className="rounded-xl border border-line bg-white p-6 text-sm text-brand">
        Administrator role is required to view the audit trail.
      </div>
    )
  }

  const rows: AuditLogOut[] = res?.status === 200 ? res.data : []
  const actors: AuditActorOut[] = actorsRes?.status === 200 ? actorsRes.data : []
  const totalHeader = res?.status === 200 ? res.headers.get('X-Total-Count') : null
  const total = totalHeader ? Number(totalHeader) : rows.length
  const uniqueActors = new Set(rows.map((r) => r.actor_email || r.actor_name || 'System')).size

  const hasActiveFilters = Boolean(
    entity || category || actorId || dateFrom || dateTo || debouncedQ,
  )

  const applyDatePreset = (preset: DatePreset) => {
    setDatePreset(preset)
    setPage(0)
    if (preset === 'all') {
      setDateFrom('')
      setDateTo('')
    } else if (preset === 'today') {
      const today = isoDaysAgo(0)
      setDateFrom(today)
      setDateTo(today)
    } else if (preset === '7d') {
      setDateFrom(isoDaysAgo(6))
      setDateTo(isoDaysAgo(0))
    } else if (preset === '30d') {
      setDateFrom(isoDaysAgo(29))
      setDateTo(isoDaysAgo(0))
    }
  }

  const resetAllFilters = () => {
    setEntity('')
    setCategory('')
    setActorId('')
    setDatePreset('all')
    setDateFrom('')
    setDateTo('')
    setSearchInput('')
    setDebouncedQ('')
    setPage(0)
  }

  const handleExportCsv = async () => {
    setExporting(true)
    try {
      const path = buildExportPath({
        entity,
        category,
        actorId,
        dateFrom,
        dateTo,
        q: debouncedQ,
      })
      const filename = `metalpro-audit-${entity || 'all'}-${isoDaysAgo(0)}.csv`
      await api.download(path, filename)
    } finally {
      setExporting(false)
    }
  }

  const columns: Column<AuditLogOut>[] = [
    {
      key: 'time',
      header: 'Timestamp',
      render: (r) => (
        <span className="whitespace-normal text-xs font-medium text-steel xl:whitespace-nowrap">
          {new Date(r.created_at).toLocaleString('en-PH', {
            month: 'short',
            day: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </span>
      ),
    },
    {
      key: 'actor',
      header: 'Performed By',
      render: (r) => {
        const display = r.actor_name ?? 'Automated System'
        return (
          <div className="flex items-center gap-2.5">
            <UserAvatar name={display} size="xs" />
            <div className="min-w-0">
              <span className="block truncate text-xs font-semibold text-ink">{display}</span>
              {r.actor_email && (
                <span className="block truncate text-[11px] text-steel">{r.actor_email}</span>
              )}
            </div>
          </div>
        )
      },
    },
    {
      key: 'action',
      header: 'Action',
      render: (r) => <Badge tone={actionTone(r.action)}>{formatActionLabel(r.action)}</Badge>,
    },
  {
    key: 'entity',
    header: 'Record',
    className: 'hidden lg:table-cell',
    render: (r) => {
        const ref = extractEntityReference(r)
        return (
          <div className="min-w-0">
            <span className="text-xs font-semibold text-ink">{formatEntityLabel(r.entity)}</span>
            {ref && (
              <span className="mt-0.5 block truncate font-mono text-[11px] text-steel">{ref}</span>
            )}
          </div>
        )
      },
    },
    {
      key: 'summary',
      header: 'Summary',
      render: (r) => (
        <span
          title={formatReadableSummary(r)}
          className="block max-w-[140px] truncate text-xs text-steel md:max-w-[170px] lg:max-w-[175px] xl:max-w-[320px]"
        >
          {formatReadableSummary(r)}
        </span>
      ),
    },
    {
      key: 'details',
      header: '',
      className: 'text-right',
      render: (r) => (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            setSelected(r)
          }}
          aria-label={`Inspect ${formatActionLabel(r.action)}`}
          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-steel transition hover:bg-label hover:text-brand"
        >
          <span>Details</span>
          <span aria-hidden>›</span>
        </button>
      ),
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_AUDIT}
        title="Audit Trail"
        subtitle="Append-only compliance ledger of project activity, approvals, staff changes, and sign-ins."
        stats={[
          { label: 'Matching events', value: isLoading ? '—' : total },
          { label: 'Page actors', value: isLoading ? '—' : uniqueActors },
          { label: 'Module', value: entity ? formatEntityLabel(entity) : 'ALL' },
        ]}
        actions={
          total > 0 ? (
            <Button variant="secondary" disabled={exporting} onClick={handleExportCsv}>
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
                {exporting ? 'Exporting…' : 'Export CSV'}
              </span>
            </Button>
          ) : undefined
        }
      />

      <div className="tech-card anim-fade-up delay-2 mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_AUDIT}
          title="Recorded activity"
          subtitle="Click any row to inspect change details and jump directly to the record"
          right={
            <div className="flex items-center gap-2">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand transition hover:underline"
                >
                  Reset filters
                </button>
              )}
              <Chip>
                {rows.length} of {total} shown
              </Chip>
            </div>
          }
        />

        {/* Module filter chips + Quick date presets */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {ENTITY_FILTERS.map((ent) => (
              <FilterChip
                key={ent.value || 'all'}
                active={entity === ent.value}
                onClick={() => {
                  setEntity(ent.value)
                  setPage(0)
                }}
              >
                {ent.label}
              </FilterChip>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', 'All time'],
                ['today', 'Today'],
                ['7d', '7D'],
                ['30d', '30D'],
              ] as const
            ).map(([preset, label]) => (
              <button
                key={preset}
                type="button"
                onClick={() => applyDatePreset(preset)}
                aria-pressed={datePreset === preset}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  datePreset === preset
                    ? 'border-[#141519] bg-[#141519] text-white'
                    : 'border-line bg-white text-steel hover:border-ink/40 hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Left: uniform Search (with icon), Event category, Staff actor · Right: Date range */}
        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs text-steel">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-steel"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search logs…"
                aria-label="Search audit logs"
                className={`${COMPACT_CONTROL_CLASS} w-full pl-7 sm:w-40`}
              />
            </div>

            <select
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPage(0)
              }}
              aria-label="Filter by event category"
              className={`${COMPACT_CONTROL_CLASS} min-w-0 flex-1 sm:w-40 sm:flex-none`}
            >
              {CATEGORY_FILTERS.map((c) => (
                <option key={c.value || 'all'} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={actorId}
              onChange={(e) => {
                setActorId(e.target.value)
                setPage(0)
              }}
              aria-label="Filter by staff actor"
              className={`${COMPACT_CONTROL_CLASS} min-w-0 flex-1 sm:w-40 sm:flex-none`}
            >
              <option value="">All staff members</option>
              {actors.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.full_name}
                </option>
              ))}
            </select>
          </div>

          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <span className="text-[11px] font-semibold uppercase tracking-wider">Date range:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDatePreset('custom')
                setDateFrom(e.target.value)
                setPage(0)
              }}
              aria-label="From date"
              className={`${COMPACT_CONTROL_CLASS} min-w-0 flex-1 sm:w-[136px] sm:flex-none`}
            />
            <span>to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDatePreset('custom')
                setDateTo(e.target.value)
                setPage(0)
              }}
              aria-label="To date"
              className={`${COMPACT_CONTROL_CLASS} min-w-0 flex-1 sm:w-[136px] sm:flex-none`}
            />
          </div>
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(r) => r.id}
            loading={isLoading}
            error={listError}
            onRowClick={(r) => setSelected(r)}
            emptyMessage="No audit entries match these filters."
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

      <AuditDetailDrawer
        key={selected?.id ?? 'closed'}
        entry={selected}
        onClose={() => setSelected(null)}
      />
    </div>
  )
}
