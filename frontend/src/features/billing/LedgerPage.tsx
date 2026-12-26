import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useArLedgerApiV1BillingsLedgerGet } from '../../shared/api/generated/endpoints'
import type { LedgerRow } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString, pctOfCents, toCents } from '../../shared/lib/money'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, Icon, PanelHead, StatTile } from '../../shared/ui/Panel'
import { Badge, StatusBadge } from '../../shared/ui/StatusBadge'
import { inputClass } from '../../shared/ui/form-controls'

type LedgerFilter = 'all' | 'open' | 'settled' | 'unbilled'

const ICON_LEDGER = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16.5 14.5h.01" />
  </>
)
const ICON_CONTRACT = (
  <>
    <path d="M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
    <path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
  </>
)
const ICON_BILLED = (
  <>
    <path d="M7 3h8l4 4v14H7V3Z" />
    <path d="M15 3v4h4M10 12h6M10 16h4" />
  </>
)
const ICON_COLLECTED = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="m8.5 12.5 2.5 2.5 4.5-5" />
  </>
)
const ICON_SEARCH = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
)

function sumCents(rows: LedgerRow[], pick: (r: LedgerRow) => string): bigint {
  return rows.reduce<bigint>((acc, r) => acc + toCents(pick(r)), 0n)
}

function classifyRow(r: LedgerRow): Exclude<LedgerFilter, 'all'> {
  if (toCents(r.outstanding_amount) > 0n) return 'open'
  if (toCents(r.billed_amount) > 0n) return 'settled'
  return 'unbilled'
}

export function LedgerPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<LedgerFilter>('all')

  const { data: res, isLoading, error: listError } = useArLedgerApiV1BillingsLedgerGet({
    query: { queryKey: ['ledger', 'all'] },
  })
  const rows: LedgerRow[] = res?.status === 200 ? res.data : []

  const contractCents = sumCents(rows, (r) => r.contract_amount)
  const billedCents = sumCents(rows, (r) => r.billed_amount)
  const collectedCents = sumCents(rows, (r) => r.collected_amount)
  const outstandingCents = sumCents(rows, (r) => r.outstanding_amount)
  const unbilledCents = contractCents > billedCents ? contractCents - billedCents : 0n

  const billedPct = pctOfCents(billedCents, contractCents)
  const collectedPct = pctOfCents(collectedCents, billedCents)
  const outstandingPct = pctOfCents(outstandingCents, billedCents)

  const poolBase = contractCents > billedCents ? contractCents : billedCents
  const poolCollectedPct = pctOfCents(collectedCents, poolBase)
  const poolOutstandingPct = pctOfCents(outstandingCents, poolBase)
  const poolUnbilledPct = Math.max(0, 100 - poolCollectedPct - poolOutstandingPct)

  const openCount = rows.filter((r) => classifyRow(r) === 'open').length
  const settledCount = rows.filter((r) => classifyRow(r) === 'settled').length
  const unbilledCount = rows.filter((r) => classifyRow(r) === 'unbilled').length

  const term = search.trim().toLowerCase()
  const filtered = rows.filter((r) => {
    if (filter !== 'all' && classifyRow(r) !== filter) return false
    if (!term) return true
    return (
      r.project_code.toLowerCase().includes(term) ||
      r.subject.toLowerCase().includes(term) ||
      (r.client_name ?? '').toLowerCase().includes(term)
    )
  })

  const columns: Column<LedgerRow>[] = [
    {
      key: 'code',
      header: 'Project',
      sortValue: (r) => r.project_code,
      render: (r) => (
        <div>
          <span className="font-mono text-xs font-bold text-brand">{r.project_code}</span>
          {r.project_status && (
            <div className="mt-1">
              <StatusBadge status={r.project_status} />
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'subject',
      header: 'Subject & client',
      sortValue: (r) => r.subject,
      render: (r) => (
        <div className="min-w-0">
          <div className="font-semibold text-ink">{r.subject}</div>
          <div className="mt-0.5 text-xs text-steel">{r.client_name || '—'}</div>
        </div>
      ),
    },
    {
      key: 'contract',
      header: 'Contract',
      className: 'text-right',
      sortValue: (r) => Number(r.contract_amount),
      render: (r) => (
        <span className="font-mono text-xs font-medium tabular-nums text-ink">
          {formatCurrency(r.contract_amount)}
        </span>
      ),
    },
    {
      key: 'billed',
      header: 'Billed (Net)',
      className: 'text-right',
      sortValue: (r) => Number(r.billed_amount),
      render: (r) => (
        <span className="font-mono text-xs font-medium tabular-nums text-ink">
          {formatCurrency(r.billed_amount)}
        </span>
      ),
    },
    {
      key: 'collected',
      header: 'Collected',
      className: 'text-right',
      sortValue: (r) => Number(r.collected_amount),
      render: (r) => (
        <span className="font-mono text-xs font-semibold tabular-nums text-emerald-700">
          {formatCurrency(r.collected_amount)}
        </span>
      ),
    },
    {
      key: 'outstanding',
      header: 'Outstanding AR',
      className: 'text-right',
      sortValue: (r) => Number(r.outstanding_amount),
      render: (r) => {
        const due = toCents(r.outstanding_amount) > 0n
        return (
          <span
            className={`font-mono text-xs font-bold tabular-nums ${
              due ? 'text-brand' : 'text-steel'
            }`}
          >
            {formatCurrency(r.outstanding_amount)}
          </span>
        )
      },
    },
    {
      key: 'recovery',
      header: 'Collection',
      sortValue: (r) => pctOfCents(toCents(r.collected_amount), toCents(r.billed_amount)),
      render: (r) => {
        const kind = classifyRow(r)
        const rate = pctOfCents(toCents(r.collected_amount), toCents(r.billed_amount))
        return (
          <div className="min-w-[120px]">
            <div className="flex items-center justify-between gap-2">
              <Badge
                tone={kind === 'open' ? 'amber' : kind === 'settled' ? 'green' : 'grey'}
              >
                {kind === 'open' ? 'Open AR' : kind === 'settled' ? 'Settled' : 'Unbilled'}
              </Badge>
              <span className="font-mono text-[10px] font-bold tabular-nums text-steel">
                {kind === 'unbilled' ? '—' : `${rate}%`}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-label">
              <div
                className={`h-full rounded-full transition-[width] duration-500 ${
                  kind === 'settled' ? 'bg-emerald-500' : 'bg-blue-500'
                }`}
                style={{ width: `${kind === 'unbilled' ? 0 : rate}%` }}
              />
            </div>
          </div>
        )
      },
    },
  ]

  return (
    <div className="space-y-4">
      <PageBanner
        icon={ICON_LEDGER}
        title="Accounts Receivable Ledger"
        subtitle="Real-time contract vs. billed vs. collected balances across all active and historical projects. Click any row to manage progress billings and payments."
        stats={[
          { label: 'Projects', value: isLoading ? '—' : rows.length },
          { label: 'Open AR', value: isLoading ? '—' : openCount },
          { label: 'Settled', value: isLoading ? '—' : settledCount },
          { label: 'Collection rate', value: isLoading ? '—' : `${collectedPct}%` },
        ]}
      />

      {/* ---------------------------------------------------- row 1 — KPI tiles */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Contract portfolio"
          value={formatCurrency(centsToString(contractCents))}
          tone="red"
          delay={1}
          loading={isLoading}
          icon={ICON_CONTRACT}
          badge={`${rows.length} ${rows.length === 1 ? 'job' : 'jobs'}`}
          progressPct={billedPct}
          sublabel={`${billedPct}% billed · ${formatCurrency(centsToString(unbilledCents))} unbilled`}
        />
        <StatTile
          label="Billed (Net)"
          value={formatCurrency(centsToString(billedCents))}
          tone="blue"
          delay={2}
          loading={isLoading}
          icon={ICON_BILLED}
          badge={`${billedPct}% billed`}
          progressPct={billedPct}
          sublabel={
            contractCents > 0n
              ? `${billedPct}% of contract portfolio`
              : 'No contract portfolio recorded'
          }
        />
        <StatTile
          label="Collected"
          value={formatCurrency(centsToString(collectedCents))}
          tone="green"
          delay={3}
          loading={isLoading}
          icon={ICON_COLLECTED}
          badge={`${collectedPct}% rate`}
          progressPct={collectedPct}
          sublabel={
            billedCents > 0n
              ? `${settledCount} settled · ${collectedPct}% recovered`
              : 'No billings issued yet'
          }
        />
        <StatTile
          label="Outstanding AR"
          value={formatCurrency(centsToString(outstandingCents))}
          tone="amber"
          delay={4}
          loading={isLoading}
          icon={ICON_LEDGER}
          badge={openCount > 0 ? `${openCount} open` : 'Clear'}
          progressPct={outstandingPct}
          sublabel={
            openCount > 0
              ? `${outstandingPct}% of net billed awaiting payment`
              : 'All issued billings settled'
          }
        />
      </section>

      {/* ------------------------------- row 2 — portfolio recovery allocation bar */}
      <div className="tech-card anim-fade-up delay-2 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              Portfolio billing &amp; cash realization split
            </h2>
            <p className="mt-0.5 text-xs text-steel">
              Share of total contract baseline that is collected, awaiting payment, or unbilled
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 font-mono text-[11px]">
            <span className="flex items-center gap-1.5 text-ink">
              <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
              Collected {poolCollectedPct}%
            </span>
            <span className="flex items-center gap-1.5 text-ink">
              <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
              Open AR {poolOutstandingPct}%
            </span>
            <span className="flex items-center gap-1.5 text-steel">
              <span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
              Unbilled {poolUnbilledPct}%
            </span>
          </div>
        </div>

        <div className="mt-3 flex h-3 w-full overflow-hidden rounded-full bg-label">
          {!isLoading && poolBase > 0n && (
            <>
              {poolCollectedPct > 0 && (
                <div
                  className="h-full bg-emerald-500 transition-[width] duration-500"
                  style={{ width: `${poolCollectedPct}%` }}
                  title={`Collected: ${formatCurrency(centsToString(collectedCents))}`}
                />
              )}
              {poolOutstandingPct > 0 && (
                <div
                  className="h-full bg-amber-400 transition-[width] duration-500"
                  style={{ width: `${poolOutstandingPct}%` }}
                  title={`Outstanding AR: ${formatCurrency(centsToString(outstandingCents))}`}
                />
              )}
              {poolUnbilledPct > 0 && (
                <div
                  className="h-full bg-slate-300 transition-[width] duration-500"
                  style={{ width: `${poolUnbilledPct}%` }}
                  title={`Unbilled: ${formatCurrency(centsToString(unbilledCents))}`}
                />
              )}
            </>
          )}
        </div>
      </div>

      {/* -------------------------------------- row 3 — project AR balances table */}
      <div className="tech-card anim-fade-up delay-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_LEDGER}
          title="Project AR balances"
          subtitle="Click any row to open the project's Billing & Payments workspace"
          right={
            <Chip>
              {filtered.length} of {rows.length} projects
            </Chip>
          }
        />

        <div className="mt-3.5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1">
            <span
              className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel"
              aria-hidden
            >
              <Icon d={ICON_SEARCH} />
            </span>
            <input
              className={`${inputClass} pl-9 pr-8`}
              placeholder="Search by project code, subject, or client name…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-steel transition-colors hover:bg-label hover:text-ink"
              >
                <svg
                  viewBox="0 0 24 24"
                  className="h-3.5 w-3.5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  aria-hidden
                >
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <FilterChip
              active={filter === 'all'}
              count={rows.length}
              onClick={() => setFilter('all')}
            >
              All
            </FilterChip>
            <FilterChip
              active={filter === 'open'}
              count={openCount}
              onClick={() => setFilter('open')}
            >
              Open balance
            </FilterChip>
            <FilterChip
              active={filter === 'settled'}
              count={settledCount}
              onClick={() => setFilter('settled')}
            >
              Settled
            </FilterChip>
            <FilterChip
              active={filter === 'unbilled'}
              count={unbilledCount}
              onClick={() => setFilter('unbilled')}
            >
              Unbilled
            </FilterChip>
          </div>
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(r) => r.project_id}
            loading={isLoading}
            error={listError}
            onRowClick={(r) => navigate(`/projects/${r.project_id}/billing`)}
            emptyMessage={
              term || filter !== 'all'
                ? 'No ledger entries match the current search or filter.'
                : 'No projects in the ledger yet.'
            }
          />
        </div>
      </div>
    </div>
  )
}
