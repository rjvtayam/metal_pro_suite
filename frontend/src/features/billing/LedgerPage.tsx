import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useArLedgerApiV1BillingsLedgerGet } from '../../shared/api/generated/endpoints'
import type { LedgerRow } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString } from '../../shared/lib/money'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, Icon, PanelHead } from '../../shared/ui/Panel'
import { inputClass } from '../../shared/ui/form-controls'

const ICON_LEDGER = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16.5 14.5h.01" />
  </>
)
const ICON_SEARCH = (
  <>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </>
)

function toCents(v: string): bigint {
  const t = (v ?? '').trim()
  if (!t) return 0n
  const neg = t.startsWith('-')
  const [i, f = ''] = (neg ? t.slice(1) : t).split('.')
  const frac = (f + '00').slice(0, 2)
  const c = BigInt((i || '0') + frac)
  return neg ? -c : c
}

function sumField(rows: LedgerRow[], pick: (r: LedgerRow) => string): string {
  const total = rows.reduce<bigint>((acc, r) => acc + toCents(pick(r)), 0n)
  return formatCurrency(centsToString(total))
}

export function LedgerPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')

  const { data: res, isLoading } = useArLedgerApiV1BillingsLedgerGet({
    query: { queryKey: ['ledger', 'all'] },
  })
  const rows: LedgerRow[] = res?.status === 200 ? res.data : []

  const term = search.trim().toLowerCase()
  const filtered = term
    ? rows.filter(
        (r) =>
          r.project_code.toLowerCase().includes(term) ||
          r.subject.toLowerCase().includes(term),
      )
    : rows

  const columns: Column<LedgerRow>[] = [
    {
      key: 'code',
      header: 'Project',
      sortValue: (r) => r.project_code,
      render: (r) => (
        <span className="font-mono text-xs font-semibold text-brand">{r.project_code}</span>
      ),
    },
    {
      key: 'subject',
      header: 'Subject',
      sortValue: (r) => r.subject,
      render: (r) => <span className="font-medium text-ink">{r.subject}</span>,
    },
    {
      key: 'contract',
      header: 'Contract',
      className: 'text-right',
      sortValue: (r) => Number(r.contract_amount),
      render: (r) => <span className="tabular-nums">{formatCurrency(r.contract_amount)}</span>,
    },
    {
      key: 'billed',
      header: 'Billed (Net)',
      className: 'text-right',
      sortValue: (r) => Number(r.billed_amount),
      render: (r) => <span className="tabular-nums">{formatCurrency(r.billed_amount)}</span>,
    },
    {
      key: 'collected',
      header: 'Collected',
      className: 'text-right',
      sortValue: (r) => Number(r.collected_amount),
      render: (r) => (
        <span className="font-medium tabular-nums text-emerald-700">
          {formatCurrency(r.collected_amount)}
        </span>
      ),
    },
    {
      key: 'outstanding',
      header: 'Outstanding',
      className: 'text-right',
      sortValue: (r) => Number(r.outstanding_amount),
      render: (r) => {
        const due = toCents(r.outstanding_amount) > 0n
        return (
          <span className={`font-semibold tabular-nums ${due ? 'text-brand' : 'text-steel'}`}>
            {formatCurrency(r.outstanding_amount)}
          </span>
        )
      },
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_LEDGER}
        title="Accounts Receivable Ledger"
        subtitle="Real-time billed vs. collected balances across all active and historical projects."
        stats={[
          { label: 'Contract', value: isLoading ? '—' : sumField(rows, (r) => r.contract_amount) },
          { label: 'Billed', value: isLoading ? '—' : sumField(rows, (r) => r.billed_amount) },
          { label: 'Collected', value: isLoading ? '—' : sumField(rows, (r) => r.collected_amount) },
          { label: 'Outstanding', value: isLoading ? '—' : sumField(rows, (r) => r.outstanding_amount) },
        ]}
      />

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_LEDGER}
          title="Project AR balances"
          right={
            <Chip>
              {filtered.length} of {rows.length} projects
            </Chip>
          }
        />

        <div className="relative mt-3.5">
          <span
            className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel"
            aria-hidden
          >
            <Icon d={ICON_SEARCH} />
          </span>
          <input
            className={`${inputClass} pl-9`}
            placeholder="Filter by project code or subject…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={filtered}
            rowKey={(r) => r.project_id}
            loading={isLoading}
            onRowClick={(r) => navigate(`/projects/${r.project_id}/billing`)}
            emptyMessage="No projects in the ledger yet."
          />
        </div>
      </div>
    </div>
  )
}
