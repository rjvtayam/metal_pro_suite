import { useQuery } from '@tanstack/react-query'
import { type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { api } from '../../shared/lib/api'
import { formatCurrency, formatDate } from '../../shared/lib/formatters'
import { centsToString } from '../../shared/lib/money'
import { CountUp, Reveal } from '../../shared/lib/motion'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { Chip, Icon, PanelHead } from '../../shared/ui/Panel'
import { StatusBadge } from '../../shared/ui/StatusBadge'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { FlowChart, ModuleRadar, type FlowSeries, type RadarAxis } from './DashboardCharts'

interface Project {
  id: string
  project_code: string
  subject: string
  status: string
  contract_amount: string
  created_at: string
}

interface Client {
  id: string
  client_code: string
  name: string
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

/** CountUp formatter for money: animates a float, lands on exact cents. */
function moneyCounter(n: number): string {
  return formatCurrency(centsToString(BigInt(Math.max(0, Math.round(n * 100)))))
}

const PIPELINE_COLORS: Record<string, string> = {
  inquiry: 'bg-steel',
  quoting: 'bg-blue-500',
  awarded: 'bg-purple-500',
  in_progress: 'bg-sky-500',
  completed: 'bg-emerald-500',
  cancelled: 'bg-rose-500',
}

const PIPELINE_ORDER = [
  'inquiry',
  'quoting',
  'awarded',
  'in_progress',
  'completed',
  'cancelled',
]

/** Every dashboard query re-fetches on this cadence — the "live" charts. */
const LIVE_MS = 15_000

const DAY_MS = 86_400_000
const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** Last 14 local calendar days, oldest first (computed once — Date stays out of render). */
const WINDOW = (() => {
  const now = new Date()
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  return Array.from({ length: 14 }, (_, i) => {
    const d = new Date(startOfToday.getTime() - (13 - i) * DAY_MS)
    return {
      key: `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
      label: `${MONTH_ABBR[d.getMonth()]} ${d.getDate()}`,
    }
  })
})()

/** Cumulative count per window day for a set of dated records. */
function cumulative(rows: { created_at: string }[]): number[] {
  const byDay = new Map<string, number>()
  for (const r of rows) {
    const d = new Date(r.created_at)
    const key = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    byDay.set(key, (byDay.get(key) ?? 0) + 1)
  }
  let run = 0
  return WINDOW.map((w) => {
    run += byDay.get(w.key) ?? 0
    return run
  })
}

/* Evaluated once at module load — keeps `Date` out of render (oxlint purity). */
const TODAY = formatDate(new Date().toISOString())
const GREETING = (() => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})()

/* --------------------------------------------------------------- icons */

const ICON_FLOW = (
  <>
    <path d="M3 3v18h18" />
    <path d="m6 16 4-5 3 3 5-7" />
    <path d="M17 7h2v2" />
  </>
)
const ICON_RADAR = (
  <>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="4" />
    <path d="M12 3v18M3 12h18" />
  </>
)
const ICON_FOLDER = (
  <path d="M3 8a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Z" />
)
const ICON_WALLET = (
  <>
    <path d="M3 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8Z" />
    <path d="M16 12h5v4h-5a2 2 0 0 1 0-4Z" />
  </>
)
const ICON_FUNNEL = <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" />
const ICON_BELL = (
  <>
    <path d="M6 9a6 6 0 0 1 12 0c0 4.5 2 5.5 2 5.5H4S6 13.5 6 9Z" />
    <path d="M10 18.5a2 2 0 0 0 4 0" />
  </>
)
const ICON_USERS = (
  <>
    <circle cx="9" cy="8" r="3.5" />
    <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 11a3 3 0 1 0 0-6M17.5 20a5.6 5.6 0 0 0-2-4.3" />
  </>
)

/* ---------------------------------------------------------------- page */

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = user?.role ?? null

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

  const { data: clients = [] } = useQuery({
    queryKey: ['dashboard', 'clients'],
    queryFn: () => api.get<Client[]>('/clients?limit=6'),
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

  const draftQuotations = quotations.filter((q) => q.status === 'draft').length
  const issuedBillings = billings.filter((b) => b.status === 'issued').length
  const pending = draftQuotations + issuedBillings

  const pipeline = PIPELINE_ORDER.map((status) => ({
    status,
    count: projects.filter((p) => p.status === status).length,
  })).filter((s) => s.count > 0)
  const pipelineMax = Math.max(1, ...pipeline.map((s) => s.count))

  /* ---- live analytics: spider coverage + cumulative flow ----
     colours are the bright dark-surface variants of the brand palette
     (shared by both HUD charts so the two stay tied together) */
  const radarAxes: RadarAxis[] = [
    {
      label: 'Inquiry',
      color: '#94a3b8',
      total: projects.length,
      done: projects.filter((p) =>
        ['quoting', 'awarded', 'in_progress', 'completed'].includes(p.status),
      ).length,
    },
    {
      label: 'Quotation',
      color: '#ef3b3f',
      total: quotations.length,
      done: quotations.filter((q) => q.status === 'accepted').length,
    },
    { label: 'BOM', color: '#3b82f6', total: boms.length, done: boms.filter((b) => b.status === 'released').length },
    { label: 'COC', color: '#10b981', total: cocs.length, done: cocs.filter((c) => c.status === 'signed').length },
    { label: 'Warranty', color: '#8b5cf6', total: wacs.length, done: wacs.filter((w) => w.status === 'signed').length },
    {
      label: 'Billing',
      color: '#f59e0b',
      total: billings.length,
      done: billings.filter((b) => ['approved', 'paid'].includes(b.status)).length,
    },
  ]
  const flowSeries: FlowSeries[] = [
    { label: 'Inquiry', color: '#94a3b8', values: cumulative(projects) },
    { label: 'Quotation', color: '#ef3b3f', values: cumulative(quotations) },
    { label: 'BOM', color: '#3b82f6', values: cumulative(boms) },
    { label: 'COC', color: '#10b981', values: cumulative(cocs) },
  ]

  const firstName = (user?.full_name ?? '').split(' ')[0] || 'there'
  const columns: Column<Project>[] = [
    {
      key: 'code',
      header: 'Code',
      render: (p) => (
        <span className="font-mono text-xs font-semibold text-brand">{p.project_code}</span>
      ),
    },
    { key: 'subject', header: 'Subject', render: (p) => p.subject },
    { key: 'status', header: 'Status', render: (p) => <StatusBadge status={p.status} /> },
    {
      key: 'amount',
      header: 'Contract',
      className: 'text-right',
      render: (p) => (
        <span className="tabular-nums">{formatCurrency(p.contract_amount)}</span>
      ),
    },
  ]

  return (
    <div className="space-y-5">
      {/* ------------------------------------------------------------- hero */}
      <section className="anim-fade-up relative overflow-hidden rounded-2xl bg-[#141519] px-6 py-7 text-white sm:px-8">
        <div className="hero-grid absolute inset-0 opacity-70" aria-hidden />
        <div
          className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_85%_15%,rgb(179_20_27/0.4),transparent_55%)]"
          aria-hidden
        />
        <div
          className="anim-float absolute -right-10 -top-16 h-52 w-52 rounded-full bg-[#b3141b]/40 blur-3xl"
          aria-hidden
        />

        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="anim-fade-up delay-1 text-xs font-semibold uppercase tracking-[0.22em] text-white/50">
              {TODAY} ·{' '}
              <span className="inline-flex items-center gap-1.5 align-middle">
                <span className="relative flex h-2 w-2">
                  <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                Suite operational
              </span>
            </div>
            <h1 className="anim-fade-up delay-2 mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
              {GREETING}, {firstName}
            </h1>
            <p className="anim-fade-up delay-3 mt-1.5 text-sm text-white/60">
              Here&rsquo;s where Metal-Pro stands today —{' '}
              <span className="font-semibold text-white">{active.length} active projects</span>{' '}
              and{' '}
              <span className="font-semibold text-white">{pending} items</span> waiting on you.
            </p>
          </div>

          <div className="anim-fade-up delay-4 flex items-center gap-3">
            <button
              onClick={() => navigate('/projects')}
              className="rounded-full bg-white px-5 py-2.5 text-sm font-bold text-ink shadow-lg transition hover:bg-white/90 active:scale-[.97]"
            >
              Open projects
            </button>
            {can(role, 'project.write') && (
              <button
                onClick={() => navigate('/projects')}
                className="rounded-full border border-white/30 px-5 py-2.5 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10 active:scale-[.97]"
              >
                + New project
              </button>
            )}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------------- KPIs */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi
          label="Active projects"
          tone="red"
          icon={
            <path d="M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm5 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
          }
          delay={1}
          loading={loadingProjects}
          value={<CountUp value={active.length} format={(n) => String(Math.round(n))} />}
          sub={`${projects.length} total in portfolio`}
        />
        <Kpi
          label="Portfolio value"
          tone="blue"
          icon={<path d="M4 19V9m5 10V5m5 14v-7m5 7V8M3 21h18" />}
          delay={2}
          loading={loadingLedger}
          value={<CountUp value={Number(contractCents) / 100} format={moneyCounter} />}
          sub="Sum of live contract amounts"
        />
        <Kpi
          label="Outstanding A/R"
          tone="amber"
          icon={
            <path d="M12 3v18m5-14.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 3 5 3 5 1.1 5 3-2.2 3-5 3-5-1.1-5-3" />
          }
          delay={3}
          loading={loadingLedger}
          value={<CountUp value={Number(outstandingCents) / 100} format={moneyCounter} />}
          sub={`${formatCurrency(centsToString(collectedCents))} collected to date`}
        />
        <Kpi
          label="Needs your action"
          tone="purple"
          icon={
            <path d="M12 9v4m0 4h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" />
          }
          delay={4}
          loading={loadingQuotations || loadingBillings}
          value={<CountUp value={pending} format={(n) => String(Math.round(n))} />}
          sub={`${draftQuotations} quotations · ${issuedBillings} billings`}
        />
      </section>

      {/* ------------------------------------------- live analytics charts */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wide text-steel">
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-light text-brand">
              <Icon d={ICON_RADAR} className="h-3.5 w-3.5" />
            </span>
            Live analytics
          </h2>
          <span className="flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            <span className="relative flex h-1.5 w-1.5">
              <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
            </span>
            Auto-refresh · 15s
          </span>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          <Reveal className="h-full">
            <div className="tech-card tech-card-dark group flex h-full flex-col rounded-2xl border border-white/10 p-5 shadow-[0_18px_44px_-26px_rgba(0,0,0,0.85)]">
              <PanelHead
                dark
                icon={ICON_FLOW}
                title="Document flow"
                right={
                  <Chip dark>cumulative · 14 days</Chip>
                }
              />
              <div className="mt-4 flex min-h-0 flex-1 flex-col">
                <FlowChart
                  series={flowSeries}
                  dayLabels={WINDOW.map((w) => w.label)}
                  loading={loadingProjects || loadingQuotations || loadingBoms || loadingCocs}
                />
              </div>
            </div>
          </Reveal>

          <Reveal delay={90} className="h-full">
            <div className="tech-card tech-card-dark group flex h-full flex-col rounded-2xl border border-white/10 p-5 shadow-[0_18px_44px_-26px_rgba(0,0,0,0.85)]">
              <PanelHead
                dark
                icon={ICON_RADAR}
                title="Module coverage"
                right={
                  <Chip dark>live counts</Chip>
                }
              />
              <div className="mt-4 flex min-h-0 flex-1 flex-col">
                <ModuleRadar
                  axes={radarAxes}
                  loading={
                    loadingProjects ||
                    loadingQuotations ||
                    loadingBoms ||
                    loadingCocs ||
                    loadingWacs ||
                    loadingBillings
                  }
                />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* --------------------------------------------------- main + side col */}
      <section className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        {/* left: recent projects + A/R */}
        <div className="space-y-5 lg:col-span-2">
          <Reveal>
            <div className="tech-card group rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
              <PanelHead
                icon={ICON_FOLDER}
                title="Recent projects"
                right={
                  <button
                    onClick={() => navigate('/projects')}
                    className="group/va inline-flex items-center gap-1 text-xs font-semibold text-brand transition hover:text-brand-dark"
                  >
                    View all
                    <span
                      className="transition-transform duration-200 group-hover/va:translate-x-1"
                      aria-hidden
                    >
                      →
                    </span>
                  </button>
                }
              />
              <div className="mt-4">
                <DataTable
                  columns={columns}
                  rows={projects.slice(0, 8)}
                  rowKey={(p) => p.id}
                  loading={loadingProjects}
                  onRowClick={(p) => navigate(`/projects/${p.id}`)}
                  emptyMessage="No projects yet — create one from the Projects page."
                />
              </div>
              {/* live footer strip */}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 text-[11px]">
                <span className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-steel">
                  <span className="relative flex h-1.5 w-1.5" aria-hidden>
                    <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-500" />
                  </span>
                  Live · refreshes 15s
                </span>
                <span className="font-mono font-bold tabular-nums text-ink">
                  Showing {Math.min(8, projects.length)} of {projects.length}
                </span>
              </div>
            </div>
          </Reveal>

          {/* A/R ledger summary */}
          <Reveal delay={80}>
            <div className="tech-card group rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
              <PanelHead
                icon={ICON_WALLET}
                title="Accounts receivable"
                right={
                  <Chip>ledger-wide</Chip>
                }
              />

              {loadingLedger ? (
                <div className="mt-4 space-y-3">
                  <div className="skeleton h-5 w-full rounded" />
                  <div className="skeleton h-5 w-4/5 rounded" />
                </div>
              ) : (
                <div className="mt-4 space-y-4">
                  <ArBar
                    label="Billed of contract"
                    amount={billedCents}
                    base={contractCents}
                    barClass="bg-gradient-to-r from-[#b3141b] to-[#ef3b3f]"
                    dotClass="bg-[#ef3b3f]"
                    delay={0.1}
                  />
                  <ArBar
                    label="Collected of billed"
                    amount={collectedCents}
                    base={billedCents}
                    barClass="bg-gradient-to-r from-emerald-500 to-teal-400"
                    dotClass="bg-emerald-500"
                    delay={0.22}
                  />
                  {/* outstanding balance — dark HUD strip with a slow pan + live ping */}
                  <div
                    className="anim-fade-up relative overflow-hidden rounded-xl bg-[#141519] px-4 py-3.5 text-white"
                    style={{ animationDelay: '0.34s' }}
                  >
                    <span
                      className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_10%_50%,rgb(179_20_27/0.55),transparent_65%)]"
                      aria-hidden
                    />
                    <div className="relative flex items-center justify-between gap-3">
                      <span className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-white/60">
                        <span className="relative flex h-7 w-7 items-center justify-center rounded-md bg-white/10">
                          <Icon d={ICON_WALLET} className="h-4 w-4" />
                          <span className="absolute -right-0.5 -top-0.5 flex h-2 w-2" aria-hidden>
                            <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-amber-400" />
                            <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-500" />
                          </span>
                        </span>
                        Outstanding balance
                      </span>
                      <span className="font-mono text-lg font-extrabold tabular-nums">
                        {formatCurrency(centsToString(outstandingCents))}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </Reveal>
        </div>

        {/* right: pipeline, pending, clients */}
        <div className="space-y-5">
          {/* pipeline */}
          <Reveal delay={60}>
            <div className="tech-card group rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
              <PanelHead
                icon={ICON_FUNNEL}
                title="Project pipeline"
                right={
                  <Chip>{projects.length} total</Chip>
                }
              />
              {loadingProjects ? (
                <div className="mt-4 space-y-3">
                  <div className="skeleton h-4 w-full rounded" />
                  <div className="skeleton h-4 w-3/4 rounded" />
                  <div className="skeleton h-4 w-1/2 rounded" />
                </div>
              ) : pipeline.length === 0 ? (
                <p className="mt-3 text-sm text-steel">No projects yet.</p>
              ) : (
                <>
                  <div className="mt-3 space-y-0.5">
                    {pipeline.map((s, i) => {
                      const color = PIPELINE_COLORS[s.status] ?? 'bg-steel'
                      return (
                        <div
                          key={s.status}
                          className="anim-fade-up flex items-center gap-3 rounded-lg px-2 py-1.5 transition-colors hover:bg-label/70"
                          style={{ animationDelay: `${0.08 + i * 0.08}s` }}
                        >
                          <span className="flex w-24 shrink-0 items-center gap-2 truncate text-xs font-medium capitalize text-ink">
                            {/* halo dot — soft ring behind the solid core */}
                            <span className="relative flex h-3 w-3 shrink-0 items-center justify-center">
                              <span
                                className={`absolute h-3 w-3 rounded-full ${color} opacity-25`}
                                aria-hidden
                              />
                              <span
                                className={`relative h-1.5 w-1.5 rounded-full ${color} ring-2 ring-white`}
                                aria-hidden
                              />
                            </span>
                            {s.status.replace('_', ' ')}
                          </span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-label">
                            <div
                              className={`bar-draw h-full rounded-full ${color}`}
                              style={{
                                width: `${(s.count / pipelineMax) * 100}%`,
                                animationDelay: `${0.15 + i * 0.12}s`,
                              }}
                            />
                          </div>
                          <span className="w-5 text-right font-mono text-xs font-bold tabular-nums text-ink">
                            {s.count}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                  {/* summary footer */}
                  <div className="mt-3 flex items-center justify-between border-t border-line/60 pt-3 text-[11px]">
                    <span className="flex items-center gap-3 text-steel">
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-purple-500"
                          aria-hidden
                        />
                        {pipeline
                          .filter((s) => ['quoting', 'awarded', 'in_progress'].includes(s.status))
                          .reduce((n, s) => n + s.count, 0)}{' '}
                        in motion
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 rounded-full bg-emerald-500"
                          aria-hidden
                        />
                        {pipeline.find((s) => s.status === 'completed')?.count ?? 0} completed
                      </span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-ink">
                      {pipelineMax} peak
                    </span>
                  </div>
                </>
              )}
            </div>
          </Reveal>

          {/* pending actions */}
          <Reveal delay={140}>
            <div className="tech-card group rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
              <PanelHead icon={ICON_BELL} title="Awaiting action" />
              {loadingQuotations || loadingBillings ? (
                <div className="mt-3 space-y-2">
                  <div className="skeleton h-9 w-full rounded-lg" />
                  <div className="skeleton h-9 w-full rounded-lg" />
                </div>
              ) : pending === 0 ? (
                <p className="anim-fade-up mt-4 flex items-center gap-3 text-sm font-medium text-emerald-600">
                  <span className="relative flex h-9 w-9 items-center justify-center rounded-full bg-emerald-50 ring-1 ring-emerald-200">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-5 w-5"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2.4}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path className="check-draw" d="m5 13 4 4L19 7" />
                    </svg>
                  </span>
                  All caught up — nothing needs you right now.
                </p>
              ) : (
                <div className="mt-3 space-y-2">
                  {draftQuotations > 0 && (
                    <PendingRow
                      count={draftQuotations}
                      label="quotation drafts to issue"
                      tone="bg-amber-50 text-amber-700 border-amber-200"
                      delay={0.08}
                      onClick={() => navigate('/projects')}
                    />
                  )}
                  {issuedBillings > 0 && (
                    <PendingRow
                      count={issuedBillings}
                      label="billings awaiting approval"
                      tone="bg-blue-50 text-blue-700 border-blue-200"
                      delay={0.18}
                      onClick={() => navigate('/projects')}
                    />
                  )}
                </div>
              )}
            </div>
          </Reveal>

          {/* recent clients */}
          <Reveal delay={220}>
            <div className="tech-card group rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
              <PanelHead
                icon={ICON_USERS}
                title="Clients"
                right={
                  <button
                    onClick={() => navigate('/clients')}
                    className="group/va inline-flex items-center gap-1 text-xs font-semibold text-brand transition hover:text-brand-dark"
                  >
                    View all
                    <span
                      className="transition-transform duration-200 group-hover/va:translate-x-1"
                      aria-hidden
                    >
                      →
                    </span>
                  </button>
                }
              />
              {clients.length === 0 ? (
                <p className="mt-3 text-sm text-steel">No clients yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-line/60">
                  {clients.map((c, i) => (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => navigate('/clients')}
                        className="anim-fade-up group flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition-colors hover:bg-label/70"
                        style={{ animationDelay: `${0.1 + i * 0.07}s` }}
                      >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-light text-sm font-bold text-brand ring-1 ring-brand/15 transition group-hover:bg-brand group-hover:text-white group-hover:ring-brand/40">
                          {c.name.slice(0, 1).toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-ink transition group-hover:text-brand">
                            {c.name}
                          </span>
                          <span className="block font-mono text-[11px] text-steel">
                            {c.client_code}
                          </span>
                        </span>
                        <svg
                          viewBox="0 0 24 24"
                          className="h-4 w-4 shrink-0 -translate-x-1 text-steel opacity-0 transition duration-200 group-hover:translate-x-0 group-hover:opacity-100"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <path d="M9 6l6 6-6 6" />
                        </svg>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Reveal>
        </div>
      </section>
    </div>
  )
}

/* -------------------------------------------------------------- pieces */

const KPI_TONES = {
  red: {
    accent: 'from-[#b3141b] to-[#ef3b3f]',
    hover: 'hover:border-[#ef3b3f]/45',
    dot: 'bg-[#ef3b3f]',
    ghost: 'text-[#ef3b3f]',
    glow: 'group-hover:shadow-[0_0_18px_-4px_rgba(239,59,63,0.65)]',
  },
  blue: {
    accent: 'from-blue-600 to-sky-400',
    hover: 'hover:border-blue-400/50',
    dot: 'bg-blue-500',
    ghost: 'text-blue-500',
    glow: 'group-hover:shadow-[0_0_18px_-4px_rgba(14,165,233,0.65)]',
  },
  amber: {
    accent: 'from-amber-500 to-orange-400',
    hover: 'hover:border-amber-400/50',
    dot: 'bg-amber-500',
    ghost: 'text-amber-500',
    glow: 'group-hover:shadow-[0_0_18px_-4px_rgba(245,158,11,0.65)]',
  },
  purple: {
    accent: 'from-purple-600 to-fuchsia-400',
    hover: 'hover:border-purple-400/50',
    dot: 'bg-purple-500',
    ghost: 'text-purple-500',
    glow: 'group-hover:shadow-[0_0_18px_-4px_rgba(168,85,247,0.65)]',
  },
} as const

function Kpi({
  label,
  value,
  sub,
  tone,
  icon,
  delay,
  loading,
}: {
  label: string
  value: ReactNode
  sub: string
  tone: keyof typeof KPI_TONES
  icon: ReactNode
  delay: number
  loading: boolean
}) {
  const t = KPI_TONES[tone]
  return (
    <div
      className={`tech-card group anim-fade-up delay-${delay} overflow-hidden rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] ${t.hover}`}
    >
      {/* accent hairline with a slow light sweep */}
      <span
        className={`sweep-thin absolute inset-x-0 top-0 h-1.5 overflow-hidden bg-gradient-to-r ${t.accent}`}
        aria-hidden
      />
      {/* ghost watermark — the tile's own icon, floating very faintly */}
      <svg
        viewBox="0 0 24 24"
        className={`anim-float absolute -bottom-5 -right-4 h-28 w-28 ${t.ghost} opacity-[0.07]`}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.1}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        {icon}
      </svg>

      <div className="relative flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-steel">
            {label}
          </div>
          <div className="mt-2.5 text-[26px] font-extrabold leading-none tracking-tight text-ink">
            {loading ? <span className="skeleton inline-block h-8 w-24 rounded" /> : value}
          </div>
          {/* growing brand underline */}
          <span
            className={`anim-grow-x mt-2.5 block h-0.5 w-12 rounded-full bg-gradient-to-r ${t.accent}`}
            aria-hidden
          />
          <div className="mt-2 flex items-center gap-1.5 truncate text-xs text-steel">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} aria-hidden />
            <span className="truncate">{sub}</span>
          </div>
        </div>
        {/* icon tile with a soft tone halo behind it */}
        <span className="relative flex h-11 w-11 shrink-0 items-center justify-center">
          <span
            className={`absolute -inset-1.5 rounded-2xl bg-gradient-to-br ${t.accent} opacity-25 blur`}
            aria-hidden
          />
          <span
            className={`relative flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${t.accent} text-white shadow-md shadow-black/10 transition duration-300 ${t.glow}`}
          >
            <svg
              viewBox="0 0 24 24"
              className="h-5 w-5"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              {icon}
            </svg>
          </span>
        </span>
      </div>
    </div>
  )
}

function ArBar({
  label,
  amount,
  base,
  barClass,
  dotClass,
  delay,
}: {
  label: string
  amount: bigint
  base: bigint
  barClass: string
  dotClass: string
  /** seconds of entrance stagger */
  delay: number
}) {
  const pct = base > 0n ? Number((amount * 10000n) / base) / 100 : 0
  return (
    <div className="anim-fade-up" style={{ animationDelay: `${delay}s` }}>
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="flex min-w-0 items-center gap-2 text-steel">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotClass}`} aria-hidden />
          <span className="truncate">{label}</span>
        </span>
        <span className="flex shrink-0 items-center gap-2">
          <span className="font-semibold tabular-nums text-ink">
            {formatCurrency(centsToString(amount))}
          </span>
          <span className="rounded bg-label px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums text-steel">
            {pct.toFixed(1)}%
          </span>
        </span>
      </div>
      <div className="mt-2 h-2.5 overflow-hidden rounded-full bg-label">
        <div
          className={`bar-draw relative h-full rounded-full ${barClass}`}
          style={{ width: `${Math.min(100, pct)}%` }}
        >
          {/* glossy highlight along the top of the bar */}
          <span className="absolute inset-x-0 top-0 h-1/2 rounded-full bg-white/30" aria-hidden />
        </div>
      </div>
    </div>
  )
}

function PendingRow({
  count,
  label,
  tone,
  delay,
  onClick,
}: {
  count: number
  label: string
  tone: string
  /** seconds of entrance stagger */
  delay: number
  onClick: () => void
}) {
  return (
    <button
      onClick={onClick}
      className={`anim-fade-up group flex w-full items-center gap-3 rounded-xl border px-3 py-2.5 text-left transition hover:shadow-md ${tone}`}
      style={{ animationDelay: `${delay}s` }}
    >
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/70 text-base font-extrabold tabular-nums shadow-sm">
        {count}
      </span>
      <span className="flex-1 text-xs font-medium">{label}</span>
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4 shrink-0 opacity-40 transition duration-200 group-hover:translate-x-1 group-hover:opacity-90"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  )
}
