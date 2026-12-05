import { useQuery } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { api } from '../../shared/lib/api'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString } from '../../shared/lib/money'
import { Reveal } from '../../shared/lib/motion'
import { Icon } from '../../shared/ui/Panel'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import {
  DonutGauge,
  FlowChart,
  MiniRing,
  ModuleBars,
  StatGauge,
  TimeChart,
  type BarSeries,
} from './DashboardCharts'

interface Project {
  id: string
  project_code: string
  subject: string
  status: string
  contract_amount: string
  created_at: string
}

interface LedgerRow {
  project_id: string
  project_code: string
  subject: string
  contract_amount: string
  billed_amount: string
  collected_amount: string
  outstanding_amount: string
}

interface QuotationLite {
  id: string
  quotation_no: string
  status: string
  created_at: string
}

interface BillingLite {
  id: string
  billing_no: string
  status: string
  created_at: string
}

interface BomLite {
  id: string
  status: string
  created_at: string
}

interface CocLite {
  id: string
  coc_no: string
  status: string
  created_at: string
}

interface WacLite {
  id: string
  wac_no: string
  status: string
  created_at: string
}

/** NUMERIC(14,2) string -> exact integer cents (no floats touch money here). */
function toCents(v: string): bigint {
  const t = (v ?? '').trim()
  const neg = t.startsWith('-')
  const [i, f = ''] = (neg ? t.slice(1) : t).split('.')
  const frac = (f + '00').slice(0, 2)
  const cents = BigInt((i || '0') + frac)
  return neg ? -cents : cents
}

function sumCents(rows: { v: string }[]): bigint {
  return rows.reduce<bigint>((acc, r) => acc + toCents(r.v), 0n)
}

/* ------------------------------------------------------------ time windows */

/** Every dashboard query re-fetches on this cadence — the "live" charts. */
const LIVE_MS = 15_000

const DAY_MS = 86_400_000
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const YEAR = new Date().getFullYear()

type RangeDays = 7 | 14 | 30
type WinDay = { key: string; label: string }

/**
 * `days` local calendar days ending today; `back` shifts the window into the
 * past (used to build the preceding comparison period). Computed once at
 * module load — Date stays out of render.
 */
function makeWindow(days: number, back = 0): WinDay[] {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(startOfToday.getTime() - (days - 1 - i + back) * DAY_MS)
    return {
      key: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      label: `${MONTH_ABBR[d.getMonth()]} ${d.getDate()}`,
    }
  })
}

const WINDOWS: Record<RangeDays, { cur: WinDay[]; prev: WinDay[] }> = {
  7: { cur: makeWindow(7), prev: makeWindow(7, 7) },
  14: { cur: makeWindow(14), prev: makeWindow(14, 14) },
  30: { cur: makeWindow(30), prev: makeWindow(30, 30) },
}

const RANGE_OPTIONS: RangeDays[] = [7, 14, 30]

function dayKey(iso: string): string {
  return iso.slice(5, 10)
}

function inWin(iso: string, win: WinDay[]): boolean {
  const key = dayKey(iso)
  return win.some((w) => w.key === key)
}

/** Per-day record counts for a set of dated records, aligned to the window. */
function daily(rows: { created_at: string }[], win: WinDay[]): number[] {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    const key = dayKey(r.created_at)
    byDay.set(key, (byDay.get(key) ?? 0) + 1)
  }
  return win.map((w) => byDay.get(w.key) ?? 0)
}

/** Cumulative count per window day (running total of `daily`). */
function cumulative(rows: { created_at: string }[], win: WinDay[]): number[] {
  let run = 0
  return daily(rows, win).map((v) => (run += v))
}

/* ------------------------------------------------------------------ icons */

const ICON_CALENDAR = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M8 3v4M16 3v4M3 10h18" />
  </>
)
const ICON_CHEVRON = <path d="m6 9 6 6 6-6" />
const ICON_INFO = (
  <>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </>
)

/* ------------------------------------------------------------ page pieces */

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`tech-card rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] ${className}`}
    >
      {children}
    </div>
  )
}

/** Sentence-case card heading (+ optional hint icon) with a right slot. */
function CardHead({
  title,
  hint,
  right,
}: {
  title: string
  /** hover hint shown as a small ⓘ next to the title */
  hint?: string
  right?: ReactNode
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-1.5">
        <h3 className="truncate text-[13.5px] font-semibold text-ink">{title}</h3>
        {hint && (
          <span title={hint} className="text-steel" aria-hidden>
            <Icon d={ICON_INFO} className="h-3.5 w-3.5" />
          </span>
        )}
      </span>
      {right && <span className="flex shrink-0 items-center gap-1.5">{right}</span>}
    </div>
  )
}

/** Grey micro-pill used for card metadata, like the reference dropdowns. */
function Pill({ children, swatch }: { children: ReactNode; swatch?: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-label px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-steel">
      {swatch}
      {children}
    </span>
  )
}

const QUICK_LINKS = [
  { label: 'Projects', to: '/projects' },
  { label: 'Clients', to: '/clients' },
  { label: 'Certificates', to: '/certificates/coc' },
  { label: 'Dashboard', to: '/dashboard' },
]

function pctOf(done: number, total: number): number {
  return total > 0 ? Math.round((done / total) * 100) : 0
}

/* ------------------------------------------------------------------- page */

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = user?.role ?? null
  const [rangeDays, setRangeDays] = useState<RangeDays>(14)

  const { data: projects = [], isLoading: loadingProjects } = useQuery({
    queryKey: ['dashboard', 'projects'],
    queryFn: () => api.get<Project[]>('/projects?limit=50'),
    refetchInterval: LIVE_MS,
  })

  const { data: ledger = [], isLoading: loadingLedger } = useQuery({
    queryKey: ['dashboard', 'ledger'],
    queryFn: () => api.get<LedgerRow[]>('/billings/ledger'),
    refetchInterval: LIVE_MS,
  })

  const { data: quotations = [], isLoading: loadingQuotations } = useQuery({
    queryKey: ['dashboard', 'quotations'],
    queryFn: () => api.get<QuotationLite[]>('/quotations?limit=100'),
    refetchInterval: LIVE_MS,
  })

  const { data: billings = [], isLoading: loadingBillings } = useQuery({
    queryKey: ['dashboard', 'billings'],
    queryFn: () => api.get<BillingLite[]>('/billings?limit=100'),
    refetchInterval: LIVE_MS,
  })

  const { data: boms = [], isLoading: loadingBoms } = useQuery({
    queryKey: ['dashboard', 'boms'],
    queryFn: () => api.get<BomLite[]>('/boms?limit=100'),
    refetchInterval: LIVE_MS,
  })

  const { data: cocs = [], isLoading: loadingCocs } = useQuery({
    queryKey: ['dashboard', 'cocs'],
    queryFn: () => api.get<CocLite[]>('/certificates/coc?limit=100'),
    refetchInterval: LIVE_MS,
  })

  const { data: wacs = [], isLoading: loadingWacs } = useQuery({
    queryKey: ['dashboard', 'wacs'],
    queryFn: () => api.get<WacLite[]>('/certificates/wac?limit=100'),
    refetchInterval: LIVE_MS,
  })

  /* ---- derived figures (exact cents end to end) ---- */
  const active = projects.filter((p) => ['awarded', 'in_progress'].includes(p.status))
  const contractCents = sumCents(ledger.map((r) => ({ v: r.contract_amount })))
  const billedCents = sumCents(ledger.map((r) => ({ v: r.billed_amount })))
  const collectedCents = sumCents(ledger.map((r) => ({ v: r.collected_amount })))
  const outstandingCents = sumCents(ledger.map((r) => ({ v: r.outstanding_amount })))
  const unbilledCents = contractCents > billedCents ? contractCents - billedCents : 0n

  const draftQuotations = quotations.filter((q) => q.status === 'draft').length
  const issuedBillings = billings.filter((b) => b.status === 'issued').length
  const pending = draftQuotations + issuedBillings

  const money = (c: bigint) => formatCurrency(centsToString(c))
  const portfolioRows = [
    { label: 'Collected', value: money(collectedCents), unit: 'received', color: '#10b981' },
    { label: 'Outstanding', value: money(outstandingCents), unit: 'due', color: '#f59e0b' },
    { label: 'Unbilled', value: money(unbilledCents), unit: 'remaining', color: '#94a3b8' },
  ]

  /* ---- module coverage (all six pipeline modules) ---- */
  const moduleStats = [
    {
      label: 'Projects',
      total: projects.length,
      done: projects.filter((p) =>
        ['quoting', 'awarded', 'in_progress', 'completed'].includes(p.status),
      ).length,
    },
    {
      label: 'Quotations',
      total: quotations.length,
      done: quotations.filter((q) => q.status === 'accepted').length,
    },
    { label: 'BOM', total: boms.length, done: boms.filter((b) => b.status === 'released').length },
    { label: 'COC', total: cocs.length, done: cocs.filter((c) => c.status === 'signed').length },
    { label: 'Warranty', total: wacs.length, done: wacs.filter((w) => w.status === 'signed').length },
    {
      label: 'Billing',
      total: billings.length,
      done: billings.filter((b) => ['approved', 'paid'].includes(b.status)).length,
    },
  ]
  const covTotal = moduleStats.reduce((n, m) => n + m.total, 0)
  const covDone = moduleStats.reduce((n, m) => n + m.done, 0)
  const covPct = pctOf(covDone, covTotal)
  const miniRings = [
    { ...moduleStats[2], color: '#3b82f6', sub: 'released' },
    { ...moduleStats[3], color: '#10b981', sub: 'signed' },
    { ...moduleStats[5], color: '#f59e0b', sub: 'approved' },
  ]

  /* ---- selected window ---- */
  const win = WINDOWS[rangeDays]
  const dateRange = `${win.cur[0].label} – ${win.cur[win.cur.length - 1].label}, ${YEAR}`

  const allRows: { created_at: string }[] = [...projects, ...quotations, ...boms, ...cocs]
  const flowCurrent = cumulative(allRows, win.cur)
  const flowPrevious = cumulative(allRows, win.prev)
  const dailyAll = daily(allRows, win.cur)
  const dayLabels = win.cur.map((w) => w.label)

  const barSeries: BarSeries[] = [
    { label: 'Inquiry', color: '#64748b', values: daily(projects, win.cur) },
    { label: 'Quotation', color: '#ef3b3f', values: daily(quotations, win.cur) },
    { label: 'BOM', color: '#3b82f6', values: daily(boms, win.cur) },
    { label: 'COC', color: '#10b981', values: daily(cocs, win.cur) },
  ]

  /* ---- period deltas for the statistics gauges ---- */
  const qDelta = quotations.filter((q) => inWin(q.created_at, win.cur)).length
  const certRows: { created_at: string }[] = [...cocs, ...wacs]
  const certDelta = certRows.filter((r) => inWin(r.created_at, win.cur)).length
  const certTotal = cocs.length + wacs.length

  const chartsLoading = loadingProjects || loadingQuotations || loadingBoms || loadingCocs

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Dashboard</h1>

      {/* ------------------------------------- date range + window tabs + actions */}
      <div className="anim-fade-up flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-ink shadow-sm">
          <Icon d={ICON_CALENDAR} className="h-4 w-4 text-steel" />
          {dateRange}
          <Icon d={ICON_CHEVRON} className="h-3 w-3 text-steel" />
        </span>

        <div className="flex flex-wrap items-center gap-4">
          <nav className="flex items-center gap-5" aria-label="Time window">
            {RANGE_OPTIONS.map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setRangeDays(d)}
                aria-current={rangeDays === d ? 'page' : undefined}
                className={`relative pb-1.5 text-[13px] font-semibold transition-colors ${
                  rangeDays === d ? 'text-ink' : 'text-steel hover:text-ink'
                }`}
              >
                {d} days
                {rangeDays === d && (
                  <span className="absolute inset-x-0 -bottom-px h-0.5 rounded-full bg-brand" />
                )}
              </button>
            ))}
          </nav>

          {pending > 0 && (
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="rounded-lg bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-700 ring-1 ring-inset ring-amber-200 transition hover:bg-amber-100"
            >
              {pending} need action
            </button>
          )}

          {can(role, 'project.write') && (
            <button
              type="button"
              onClick={() => navigate('/projects')}
              className="rounded-lg bg-brand px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-90 active:scale-[.97]"
            >
              + New project
            </button>
          )}
        </div>
      </div>

      {/* ---------------------------------------------------- row 1 — KPI gauges */}
      <section className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {/* portfolio donut + money split */}
        <Reveal>
          <Card className="h-full">
            <CardHead title="Portfolio" right={<Pill>{active.length} active</Pill>} />
            {loadingLedger ? (
              <div className="skeleton mt-4 h-[124px] rounded-xl" />
            ) : (
              <div className="mt-4 flex items-center gap-4">
                <DonutGauge
                  segments={[
                    { value: Number(collectedCents), color: '#10b981' },
                    { value: Number(outstandingCents), color: '#f59e0b' },
                    { value: Number(unbilledCents), color: '#94a3b8' },
                  ]}
                  center={money(contractCents)}
                  centerLabel="portfolio"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-2.5">
                  {portfolioRows.map((r) => (
                    <div key={r.label} className="flex items-center gap-2.5">
                      <span
                        className="h-8 w-1 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                        aria-hidden
                      />
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-steel">{r.label}</div>
                        <div className="truncate font-mono text-[15px] font-extrabold tabular-nums text-ink">
                          {r.value}
                          <span className="ml-1.5 text-[11px] font-medium text-steel">
                            {r.unit}
                          </span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </Card>
        </Reveal>

        {/* overall coverage + module rings */}
        <Reveal delay={70}>
          <Card className="h-full">
            <CardHead title="Module coverage" right={<Pill>live</Pill>} />
            {loadingBoms || loadingCocs || loadingBillings ? (
              <div className="skeleton mt-4 h-[124px] rounded-xl" />
            ) : (
              <>
                <div className="mt-4">
                  <div className="flex items-end justify-between gap-2">
                    <div className="font-mono text-2xl font-extrabold leading-none tabular-nums text-ink">
                      {covDone}/{covTotal}
                    </div>
                    <div className="text-[11px] font-medium text-steel">{covPct}% completed</div>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-label">
                    <div
                      className="bar-draw h-full rounded-full bg-gradient-to-r from-[#b3141b] to-[#ef3b3f]"
                      style={{ width: `${covPct}%` }}
                    />
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-3 gap-1">
                  {miniRings.map((m) => (
                    <MiniRing
                      key={m.label}
                      pct={pctOf(m.done, m.total)}
                      color={m.color}
                      label={m.label}
                      count={`${m.done}/${m.total}`}
                      sub={m.sub}
                    />
                  ))}
                </div>
              </>
            )}
          </Card>
        </Reveal>

        {/* period deltas as open gauges */}
        <Reveal delay={140}>
          <Card className="h-full">
            <CardHead title="Statistics" right={<Pill>Last {rangeDays} days</Pill>} />
            {loadingQuotations || loadingCocs || loadingWacs ? (
              <div className="skeleton mt-4 h-[124px] rounded-xl" />
            ) : (
              <div className="mt-4 grid grid-cols-2 gap-2">
                <StatGauge
                  delta={qDelta}
                  total={quotations.length}
                  label="Quotations"
                  color="#ef3b3f"
                />
                <StatGauge
                  delta={certDelta}
                  total={certTotal}
                  label="Certificates"
                  color="#ef3b3f"
                />
              </div>
            )}
          </Card>
        </Reveal>
      </section>

      {/* ----------------------------------------- row 2 — flow chart + time view */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="flex h-full flex-col">
            <CardHead
              title="Document flow"
              hint="Cumulative records created in the selected window, compared with the preceding period of equal length."
              right={
                <>
                  <Pill
                    swatch={
                      <span className="h-0 w-3 border-t-2 border-dashed border-[#f59e0b]" />
                    }
                  >
                    Previous
                  </Pill>
                  <Pill>{dateRange}</Pill>
                </>
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <FlowChart
                current={flowCurrent}
                previous={flowPrevious}
                dayLabels={dayLabels}
                loading={chartsLoading}
              />
            </div>
          </Card>
        </Reveal>

        <Reveal delay={70}>
          <Card className="flex h-full flex-col">
            <CardHead title="Daily activity" right={<Pill>{rangeDays} days</Pill>} />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <TimeChart values={dailyAll} dayLabels={dayLabels} loading={chartsLoading} />
            </div>
          </Card>
        </Reveal>
      </section>

      {/* -------------------------------------- row 3 — stacked bars + recent list */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Reveal className="lg:col-span-2">
          <Card className="flex h-full flex-col">
            <CardHead title="Records by day" right={<Pill>{rangeDays} days</Pill>} />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <ModuleBars series={barSeries} dayLabels={dayLabels} loading={chartsLoading} />
            </div>
          </Card>
        </Reveal>

        <Reveal delay={70}>
          <Card className="flex h-full flex-col">
            <CardHead title="Recent projects" right={<Pill>{projects.length} total</Pill>} />
            {loadingProjects ? (
              <div className="mt-3 space-y-3">
                <div className="skeleton h-12 rounded-lg" />
                <div className="skeleton h-12 rounded-lg" />
                <div className="skeleton h-12 rounded-lg" />
              </div>
            ) : projects.length === 0 ? (
              <p className="mt-4 text-sm text-steel">
                No projects yet — create one from the button above.
              </p>
            ) : (
              <ul className="mt-1 divide-y divide-line/60">
                {projects.slice(0, 5).map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className="flex w-full items-center gap-3 rounded-lg px-1 py-2.5 text-left transition hover:bg-label/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">
                          {p.subject}
                        </span>
                        <span className="block font-mono text-[11px] font-semibold text-brand">
                          {p.project_code}
                        </span>
                      </span>
                      <span className="shrink-0 font-mono text-[13px] font-bold tabular-nums text-ink">
                        {formatCurrency(p.contract_amount)}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <div className="mt-2 text-center">
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="text-xs font-semibold text-steel transition hover:text-brand"
              >
                See More
              </button>
            </div>

            <div className="mt-auto flex justify-between gap-1 rounded-lg bg-[#141519] px-3 py-2.5">
              {QUICK_LINKS.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  className="text-[11px] font-semibold text-white/55 transition hover:text-white"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </Card>
        </Reveal>
      </section>
    </div>
  )
}
