import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useDashboardSummaryApiV1DashboardSummaryGet } from '../../shared/api/generated/endpoints'
import type { DashboardSummaryOut } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString } from '../../shared/lib/money'
import { Reveal } from '../../shared/lib/motion'
import { useRealtimeStatus } from '../../shared/lib/realtimeContext'
import { Chip, Icon, PanelHead, StatTile } from '../../shared/ui/Panel'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import {
  FlowChart,
  ModuleRadar,
  type FlowSeries,
  type RadarAxis,
} from './DashboardCharts'

/** NUMERIC(14,2) string -> exact integer cents (no floats touch money here). */
function toCents(v: string | undefined): bigint {
  const t = (v ?? '').trim()
  if (!t) return 0n
  const neg = t.startsWith('-')
  const [i, f = ''] = (neg ? t.slice(1) : t).split('.')
  const frac = (f + '00').slice(0, 2)
  const cents = BigInt((i || '0') + frac)
  return neg ? -cents : cents
}

function cum(vals: number[]): number[] {
  let run = 0
  return vals.map((v) => (run += v))
}

/* ------------------------------------------------------------ time windows */

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
type RangeDays = 7 | 14 | 30
const RANGE_OPTIONS: RangeDays[] = [7, 14, 30]
const TZ_OFFSET_MIN = -new Date().getTimezoneOffset()

function formatDayLabel(isoDate: string): string {
  const [, m, d] = isoDate.split('-').map(Number)
  if (!m || !d) return isoDate
  return `${MONTH_ABBR[m - 1] ?? ''} ${d}`
}

function formatDateRangeLabel(keys: string[], fallbackDays: number): string {
  if (keys.length === 0) return `Last ${fallbackDays} days`
  const first = keys[0]
  const last = keys[keys.length - 1]
  const year = last.slice(0, 4)
  return `${formatDayLabel(first)} – ${formatDayLabel(last)}, ${year}`
}

/* ------------------------------------------------------------------ icons */

const ICON_CALENDAR = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M8 3v4M16 3v4M3 10h18" />
  </>
)
const ICON_FLOW = (
  <>
    <path d="M3 3v18h18" />
    <path d="m7 15 4-4 4 2 5-6" />
  </>
)
const ICON_RADAR = (
  <>
    <polygon points="12 2 20 7 20 17 12 22 4 17 4 7" />
    <circle cx="12" cy="12" r="2.5" />
  </>
)

const COLOR_BY_MODULE: Record<string, string> = {
  Projects: '#64748b',
  Quotations: '#ef3b3f',
  BOM: '#3b82f6',
  COC: '#10b981',
  Warranty: '#8b5cf6',
  Billing: '#f59e0b',
}

const QUICK_LINKS = [
  { label: 'Projects', to: '/projects' },
  { label: 'Clients', to: '/clients' },
  { label: 'Certificates', to: '/certificates/coc' },
  { label: 'AR Ledger', to: '/billing/ledger' },
]

function DarkCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`tech-card tech-card-dark rounded-2xl border border-white/10 p-5 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.65)] ${className}`}
    >
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------- page */

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = user?.role ?? null
  const realtimeStatus = useRealtimeStatus()
  const [rangeDays, setRangeDays] = useState<RangeDays>(14)

  const { data: res, isLoading } = useDashboardSummaryApiV1DashboardSummaryGet(
    { days: rangeDays, tz_offset_min: TZ_OFFSET_MIN },
    {
      query: {
        queryKey: ['dashboard', 'summary', rangeDays, TZ_OFFSET_MIN],
        refetchInterval: realtimeStatus === 'live' ? false : 60_000,
      },
    },
  )

  const summary: DashboardSummaryOut | undefined = res?.status === 200 ? res.data : undefined

  const contractCents = toCents(summary?.contract_total)
  const billedCents = toCents(summary?.billed_total)
  const collectedCents = toCents(summary?.collected_total)
  const outstandingCents = toCents(summary?.outstanding_total)
  const money = (c: bigint) => formatCurrency(centsToString(c))

  const dateKeys = summary?.date_keys ?? []
  const dayLabels = dateKeys.map(formatDayLabel)
  const dateRange = formatDateRangeLabel(dateKeys, rangeDays)

  const flowSeries: FlowSeries[] = [
    {
      label: 'Projects',
      color: '#64748b',
      values: cum(summary?.daily_by_module.projects ?? []),
    },
    {
      label: 'Quotations',
      color: '#ef3b3f',
      values: cum(summary?.daily_by_module.quotations ?? []),
    },
    {
      label: 'BOM',
      color: '#3b82f6',
      values: cum(summary?.daily_by_module.boms ?? []),
    },
    {
      label: 'COC',
      color: '#10b981',
      values: cum(summary?.daily_by_module.cocs ?? []),
    },
  ]

  const radarAxes: RadarAxis[] = (summary?.module_coverage ?? []).map((m) => ({
    label: m.label,
    color: COLOR_BY_MODULE[m.label] ?? '#ef3b3f',
    total: m.total,
    done: m.done,
  }))

  const pending = summary?.pending_actions_count ?? 0
  const recentProjects = summary?.recent_projects ?? []

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Dashboard</h1>

      {/* ------------------------------------- date range + window tabs + actions */}
      <div className="anim-fade-up flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-center gap-2 rounded-lg border border-line bg-white px-3 py-2 text-xs font-semibold text-ink shadow-sm">
          <Icon d={ICON_CALENDAR} className="h-4 w-4 text-steel" />
          {dateRange}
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

      {/* ---------------------------------------------------- row 1 — KPI tiles */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={`Contract portfolio (${summary?.active_projects_count ?? 0} active)`}
          value={money(contractCents)}
          tone="red"
          delay={1}
          loading={isLoading}
        />
        <StatTile
          label="Billed (Net)"
          value={money(billedCents)}
          tone="blue"
          delay={2}
          loading={isLoading}
        />
        <StatTile
          label="Collected"
          value={money(collectedCents)}
          tone="green"
          delay={3}
          loading={isLoading}
        />
        <StatTile
          label="Outstanding AR"
          value={money(outstandingCents)}
          tone="amber"
          delay={4}
          loading={isLoading}
        />
      </section>

      {/* ----------------------------------------- row 2 — dark HUD flow + radar */}
      <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Reveal>
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_FLOW}
              title="Document flow"
              dark
              right={
                <Chip dark>
                  {realtimeStatus === 'live' ? `live · ${rangeDays}d` : `${rangeDays}d`}
                </Chip>
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <FlowChart series={flowSeries} dayLabels={dayLabels} loading={isLoading} />
            </div>
          </DarkCard>
        </Reveal>

        <Reveal delay={70}>
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_RADAR}
              title="Module coverage"
              dark
              right={
                <Chip dark>
                  {summary?.quotations_in_window ?? 0} quotes ·{' '}
                  {summary?.certificates_in_window ?? 0} certs ({rangeDays}d)
                </Chip>
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <ModuleRadar axes={radarAxes} loading={isLoading} />
            </div>
          </DarkCard>
        </Reveal>
      </section>

      {/* -------------------------------------- row 3 — recent projects + quick nav */}
      <section className="grid grid-cols-1 gap-4">
        <Reveal>
          <div className="tech-card rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[13.5px] font-semibold text-ink">
                Recent projects{' '}
                <span className="ml-1 font-mono text-xs text-steel">
                  ({summary?.total_projects_count ?? 0} total)
                </span>
              </h3>
              <button
                type="button"
                onClick={() => navigate('/projects')}
                className="text-xs font-semibold text-brand transition hover:underline"
              >
                View all projects →
              </button>
            </div>

            {isLoading ? (
              <div className="mt-3 space-y-3">
                <div className="skeleton h-12 rounded-lg" />
                <div className="skeleton h-12 rounded-lg" />
                <div className="skeleton h-12 rounded-lg" />
              </div>
            ) : recentProjects.length === 0 ? (
              <p className="mt-4 text-sm text-steel">
                No projects yet — create one from the button above.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-line/60">
                {recentProjects.map((p) => (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/projects/${p.id}`)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left transition hover:bg-label/70"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13px] font-medium text-ink">
                          {p.subject}
                        </span>
                        <span className="block font-mono text-[11px] font-semibold text-brand">
                          {p.project_code} · {p.status.replace('_', ' ')}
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

            <div className="mt-4 flex flex-wrap justify-between gap-2 rounded-lg bg-[#141519] px-4 py-2.5">
              {QUICK_LINKS.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  className="text-[11px] font-semibold text-white/65 transition hover:text-white"
                >
                  {l.label}
                </Link>
              ))}
            </div>
          </div>
        </Reveal>
      </section>
    </div>
  )
}
