import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  useDashboardComparisonApiV1DashboardComparisonGet,
  useDashboardSummaryApiV1DashboardSummaryGet,
} from '../../shared/api/generated/endpoints'
import type { DashboardComparisonOut, DashboardSummaryOut } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString, pctOfCents, toCents } from '../../shared/lib/money'
import { Reveal } from '../../shared/lib/motion'
import { getPreferences, type ComparisonGrain } from '../../shared/lib/preferences'
import { useRealtimeStatus } from '../../shared/lib/realtimeContext'
import { PanelHead, StatTile } from '../../shared/ui/Panel'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { DashboardComparison } from './DashboardComparison'
import {
  formatPctBadge,
  getLocalTodayIso,
  grainShortLabel,
  type ComparisonMatchMode,
} from './comparisonUtils'
import {
  ActionQueueCard,
  CertificatesWatchCard,
  CollectionHealthCard,
  CommercialWatchCard,
  LiveActivityCard,
  ProjectPipelineCard,
} from './DashboardCards'
import {
  CashflowChart,
  FlowChart,
  ModuleRadar,
  TeamAndPortfolioChart,
  type CashflowViewMode,
  type FlowSeries,
  type FlowViewMode,
  type RadarAxis,
  type RadarViewMode,
  type TeamChartMode,
} from './DashboardCharts'
import { DashboardGreeting, type RangeDays } from './DashboardGreeting'

function cum(vals: number[]): number[] {
  let run = 0
  return vals.map((v) => (run += v))
}

/* ------------------------------------------------------------ time windows */

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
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

const ICON_PORTFOLIO = (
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
const ICON_AR = (
  <>
    <rect x="3" y="6" width="18" height="13" rx="2" />
    <path d="M3 10h18M16 14.5h2" />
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

const ICON_CASHFLOW = (
  <>
    <path d="M3 3v18h18" />
    <path d="M7 14v4M11 10v8M15 12v6M19 7v11" />
  </>
)
const ICON_TEAM = (
  <>
    <circle cx="9" cy="8" r="3" />
    <path d="M3 19a6 6 0 0 1 12 0M16 11a2.5 2.5 0 1 0 0-5M17.5 19a5 5 0 0 0-1.5-3.6" />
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

function DarkCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`tech-card tech-card-dark rounded-xl border border-white/10 p-3.5 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.65)] sm:rounded-2xl sm:p-5 ${className}`}
    >
      {children}
    </div>
  )
}

function HudModeToggle<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
}: {
  value: T
  onChange: (next: T) => void
  options: { value: T; label: string }[]
  ariaLabel: string
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
    >
      {options.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`rounded-md inline-flex min-h-[24px] items-center px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
              active ? 'bg-white text-[#141519] shadow-sm' : 'text-white/55 hover:text-white'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------- page */

export function DashboardPage() {
  const navigate = useNavigate()
  const { user } = useAuth()
  const role = user?.role ?? null
  const realtimeStatus = useRealtimeStatus()
  const [rangeDays, setRangeDays] = useState<RangeDays>(() => getPreferences(user?.id).defaultRangeDays)
  const [compGrain, setCompGrain] = useState<ComparisonGrain>(
    () => getPreferences(user?.id).defaultComparisonGrain,
  )
  const [compMode, setCompMode] = useState<ComparisonMatchMode>('ptd')
  const todayIso = getLocalTodayIso()
  const [compAnchor, setCompAnchor] = useState<string>(todayIso)
  const [flowMode, setFlowMode] = useState<FlowViewMode>('cumulative')
  const [radarMode, setRadarMode] = useState<RadarViewMode>('rate')
  const [cashflowMode, setCashflowMode] = useState<CashflowViewMode>('cumulative')
  const [teamMode, setTeamMode] = useState<TeamChartMode>('team')

  const {
    data: res,
    isLoading,
    dataUpdatedAt,
  } = useDashboardSummaryApiV1DashboardSummaryGet(
    { days: rangeDays, tz_offset_min: TZ_OFFSET_MIN },
    {
      query: {
        queryKey: ['dashboard', 'summary', rangeDays, TZ_OFFSET_MIN],
        refetchInterval: realtimeStatus === 'live' ? false : 60_000,
      },
    },
  )

  const { data: compRes, isLoading: compLoading } = useDashboardComparisonApiV1DashboardComparisonGet(
    {
      grain: compGrain,
      mode: compMode,
      anchor_date: compAnchor,
      tz_offset_min: TZ_OFFSET_MIN,
    },
    {
      query: {
        queryKey: ['dashboard', 'comparison', compGrain, compMode, compAnchor, TZ_OFFSET_MIN],
        refetchInterval: realtimeStatus === 'live' ? false : 60_000,
      },
    },
  )

  const summary: DashboardSummaryOut | undefined = res?.status === 200 ? res.data : undefined
  const comparison: DashboardComparisonOut | undefined =
    compRes?.status === 200 ? compRes.data : undefined
  const grainTag = grainShortLabel(compGrain)

  const contractCents = toCents(summary?.contract_total)
  const billedCents = toCents(summary?.billed_total)
  const collectedCents = toCents(summary?.collected_total)
  const outstandingCents = toCents(summary?.outstanding_total)
  const unbilledCents = toCents(summary?.unbilled_total)
  const money = (c: bigint) => formatCurrency(centsToString(c))

  const billedPct = pctOfCents(billedCents, contractCents)
  const collectedPct = pctOfCents(collectedCents, billedCents)
  const outstandingPct = pctOfCents(outstandingCents, billedCents)

  const activeProjects = summary?.active_projects_count ?? 0
  const openArCount = summary?.open_ar_accounts_count ?? 0
  const issuedBillings = summary?.issued_billings_count ?? 0
  const liveBillings = summary?.live_billings_count ?? 0

  const dateKeys = summary?.date_keys ?? []
  const dayLabels = dateKeys.map(formatDayLabel)
  const dateRange = formatDateRangeLabel(dateKeys, rangeDays)

  const projDaily = summary?.daily_by_module.projects ?? []
  const quotDaily = summary?.daily_by_module.quotations ?? []
  const bomDaily = summary?.daily_by_module.boms ?? []
  const cocDaily = summary?.daily_by_module.cocs ?? []
  const wacDaily = summary?.daily_by_module.wacs ?? []
  const billDaily = summary?.daily_by_module.billings ?? []
  const payDaily = summary?.daily_by_module.payments ?? []

  const flowSeries: FlowSeries[] = [
    { label: 'Projects', color: '#64748b', values: cum(projDaily), dailyValues: projDaily },
    { label: 'Quotations', color: '#ef3b3f', values: cum(quotDaily), dailyValues: quotDaily },
    { label: 'BOM', color: '#3b82f6', values: cum(bomDaily), dailyValues: bomDaily },
    { label: 'COC', color: '#10b981', values: cum(cocDaily), dailyValues: cocDaily },
    { label: 'Warranty', color: '#8b5cf6', values: cum(wacDaily), dailyValues: wacDaily },
    { label: 'Billing', color: '#f59e0b', values: cum(billDaily), dailyValues: billDaily },
    { label: 'Payments', color: '#14b8a6', values: cum(payDaily), dailyValues: payDaily },
  ]

  const curFlowTotal = summary?.flow_current[summary.flow_current.length - 1] ?? 0
  const prevFlowTotal = summary?.flow_previous[summary.flow_previous.length - 1] ?? 0
  const flowDelta = curFlowTotal - prevFlowTotal

  const radarAxes: RadarAxis[] = (summary?.module_coverage ?? []).map((m) => ({
    label: m.label,
    color: COLOR_BY_MODULE[m.label] ?? '#ef3b3f',
    total: m.total,
    done: m.done,
  }))

  const canReadBilling = can(role, 'billing.read')

  function jumpToActionQueue() {
    const el = document.getElementById('dashboard-action-queue')
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return
    }
    navigate('/projects')
  }

  return (
    <div className="space-y-4">
      <h1 className="sr-only">Dashboard</h1>

      {/* -------------------------------------- row 0 — executive greeting HUD */}
      <DashboardGreeting
        user={user}
        summary={summary}
        loading={isLoading}
        rangeDays={rangeDays}
        onRangeChange={setRangeDays}
        dateRangeLabel={dateRange}
        realtimeStatus={realtimeStatus}
        dataUpdatedAt={dataUpdatedAt}
        canReadBilling={canReadBilling}
        canCreateProject={can(role, 'project.write')}
        onJumpToQueue={jumpToActionQueue}
        onNewProject={() => navigate('/projects')}
      />

      {/* ---------------------------------------------------- row 1 — KPI tiles */}
      <section className="grid grid-cols-2 gap-2.5 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Contract portfolio"
          value={money(contractCents)}
          tone="red"
          delay={1}
          loading={isLoading}
          icon={ICON_PORTFOLIO}
          badge={`${activeProjects} active`}
          progressPct={billedPct}
          sublabel={`${billedPct}% billed · ${money(unbilledCents)} unbilled`}
          comparisonChip={
            comparison
              ? formatPctBadge(
                  comparison.kpis.contracted_value.pct_change,
                  Number(comparison.kpis.contracted_value.delta) > 0,
                  grainTag,
                )
              : undefined
          }
        />
        <StatTile
          label="Billed (Net)"
          value={money(billedCents)}
          tone="blue"
          delay={2}
          loading={isLoading}
          icon={ICON_BILLED}
          badge={`${liveBillings} ${liveBillings === 1 ? 'billing' : 'billings'}`}
          progressPct={billedPct}
          sublabel={
            contractCents > 0n
              ? `${billedPct}% of contract portfolio`
              : 'No contract portfolio recorded'
          }
          comparisonChip={
            comparison
              ? formatPctBadge(
                  comparison.kpis.billed_net.pct_change,
                  Number(comparison.kpis.billed_net.delta) > 0,
                  grainTag,
                )
              : undefined
          }
        />
        <StatTile
          label="Collected"
          value={money(collectedCents)}
          tone="green"
          delay={3}
          loading={isLoading}
          icon={ICON_COLLECTED}
          badge={`${collectedPct}% rate`}
          progressPct={collectedPct}
          sublabel={
            billedCents > 0n
              ? `${collectedPct}% of ${money(billedCents)} billed`
              : 'No billings issued yet'
          }
          comparisonChip={
            comparison
              ? formatPctBadge(
                  comparison.kpis.collected.pct_change,
                  Number(comparison.kpis.collected.delta) > 0,
                  grainTag,
                )
              : undefined
          }
        />
        <StatTile
          label="Outstanding AR"
          value={money(outstandingCents)}
          tone="amber"
          delay={4}
          loading={isLoading}
          icon={ICON_AR}
          badge={openArCount > 0 ? `${openArCount} open` : 'Clear'}
          progressPct={outstandingPct}
          sublabel={
            openArCount > 0
              ? `${issuedBillings} awaiting approval · ${outstandingPct}% open`
              : 'All issued billings settled'
          }
          comparisonChip={
            comparison
              ? formatPctBadge(
                  comparison.kpis.documents_total.pct_change,
                  comparison.kpis.documents_total.delta > 0,
                  `docs ${grainTag}`,
                )
              : undefined
          }
        />
      </section>

      {/* ----------------------------------------- row 2 — dark HUD flow + radar */}
      <section className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-2">
        <Reveal>
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_FLOW}
              title="Document flow"
              subtitle={
                flowMode === 'cumulative'
                  ? `Running ${rangeDays}d window total · ${dateRange}`
                  : `Daily record additions · ${dateRange}`
              }
              dark
              right={
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <span
                    className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] ${
                      flowDelta > 0
                        ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-inset ring-emerald-400/30'
                        : flowDelta < 0
                          ? 'bg-amber-500/15 text-amber-300 ring-1 ring-inset ring-amber-400/30'
                          : 'bg-white/10 text-white/60'
                    }`}
                  >
                    {flowDelta > 0 ? `+${flowDelta}` : flowDelta} vs prior {rangeDays}d
                  </span>
                  <HudModeToggle
                    value={flowMode}
                    onChange={setFlowMode}
                    ariaLabel="Document flow view mode"
                    options={[
                      { value: 'cumulative', label: 'Cumulative' },
                      { value: 'daily', label: 'Daily' },
                    ]}
                  />
                </div>
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <FlowChart
                series={flowSeries}
                dayLabels={dayLabels}
                mode={flowMode}
                loading={isLoading}
              />
            </div>
          </DarkCard>
        </Reveal>

        <Reveal delay={70}>
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_RADAR}
              title="Module coverage"
              subtitle={`${summary?.quotations_in_window ?? 0} quotes · ${
                summary?.certificates_in_window ?? 0
              } certs in ${rangeDays}d`}
              dark
              right={
                <HudModeToggle
                  value={radarMode}
                  onChange={setRadarMode}
                  ariaLabel="Module coverage view mode"
                  options={[
                    { value: 'rate', label: '% Rate' },
                    { value: 'counts', label: 'Counts' },
                  ]}
                />
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <ModuleRadar axes={radarAxes} mode={radarMode} loading={isLoading} />
            </div>
          </DarkCard>
        </Reveal>
      </section>

      {/* --------------------- row 2b — financial cashflow + team & clients HUD */}
      <section className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-2">
        <Reveal className="h-full">
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_CASHFLOW}
              title="Cashflow & collections"
              subtitle={`Billings vs. payments collected · ${dateRange}`}
              dark
              right={
                <HudModeToggle
                  value={cashflowMode}
                  onChange={setCashflowMode}
                  ariaLabel="Cashflow chart view mode"
                  options={[
                    { value: 'cumulative', label: 'Cumulative' },
                    { value: 'daily', label: 'Daily' },
                  ]}
                />
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <CashflowChart
                dayLabels={dayLabels}
                dailyBilled={summary?.cashflow.daily_billed ?? []}
                dailyCollected={summary?.cashflow.daily_collected ?? []}
                billingByType={summary?.cashflow.billing_by_type ?? {}}
                paymentByMethod={summary?.cashflow.payment_by_method ?? {}}
                mode={cashflowMode}
                loading={isLoading}
              />
            </div>
          </DarkCard>
        </Reveal>

        <Reveal delay={70} className="h-full">
          <DarkCard className="flex h-full flex-col">
            <PanelHead
              icon={ICON_TEAM}
              title={teamMode === 'team' ? 'Users & role activity' : 'Top client portfolios'}
              subtitle={
                teamMode === 'team'
                  ? `RBAC staffing & operations in ${rangeDays}d window`
                  : 'Contract total vs. collected by client'
              }
              dark
              right={
                <HudModeToggle
                  value={teamMode}
                  onChange={setTeamMode}
                  ariaLabel="Team and client chart mode"
                  options={[
                    { value: 'team', label: 'Users & Roles' },
                    { value: 'clients', label: 'Top Clients' },
                  ]}
                />
              }
            />
            <div className="mt-4 flex min-h-0 flex-1 flex-col">
              <TeamAndPortfolioChart
                roleCounts={summary?.team_analytics.role_counts ?? []}
                topActors={summary?.team_analytics.top_actors ?? []}
                totalUsers={summary?.team_analytics.total_users ?? 0}
                activeUsers={summary?.team_analytics.active_users ?? 0}
                activeInWindow={summary?.team_analytics.active_in_window ?? 0}
                topClients={summary?.top_clients ?? []}
                mode={teamMode}
                loading={isLoading}
              />
            </div>
          </DarkCard>
        </Reveal>
      </section>

      {/* ------------ row 2c — weekly, monthly & yearly period comparisons */}
      <Reveal>
        <DashboardComparison
          grain={compGrain}
          mode={compMode}
          anchorDate={compAnchor}
          todayIso={todayIso}
          data={comparison}
          loading={compLoading}
          canReadBilling={canReadBilling}
          onGrainChange={(next) => {
            setCompGrain(next)
            setCompAnchor(todayIso)
          }}
          onModeChange={setCompMode}
          onAnchorChange={setCompAnchor}
        />
      </Reveal>

      {/* ------------------------- row 3 — needs action + project pipeline */}
      <section className="grid grid-cols-1 gap-3 sm:gap-4 xl:grid-cols-12">
        <Reveal className="xl:col-span-5">
          <div id="dashboard-action-queue" className="h-full">
            <ActionQueueCard
              items={summary?.action_queue ?? []}
              role={role}
              loading={isLoading}
            />
          </div>
        </Reveal>

        <Reveal delay={70} className="xl:col-span-7">
          <ProjectPipelineCard
            pipelineCounts={summary?.pipeline_counts ?? {}}
            recentProjects={summary?.recent_projects ?? []}
            totalProjects={summary?.total_projects_count ?? 0}
            loading={isLoading}
          />
        </Reveal>
      </section>

      {/* ------------ row 4 — collection + closeout + commercial + live feed */}
      <section className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
        <Reveal className="h-full">
          <CollectionHealthCard
            contractTotal={summary?.contract_total ?? '0.00'}
            billedTotal={summary?.billed_total ?? '0.00'}
            collectedTotal={summary?.collected_total ?? '0.00'}
            outstandingTotal={summary?.outstanding_total ?? '0.00'}
            unbilledTotal={summary?.unbilled_total ?? '0.00'}
            topReceivables={summary?.top_receivables ?? []}
            canReadBilling={canReadBilling}
            loading={isLoading}
          />
        </Reveal>

        <Reveal delay={70} className="h-full">
          <CertificatesWatchCard
            breakdown={summary?.certificate_breakdown}
            loading={isLoading}
          />
        </Reveal>

        <Reveal delay={140} className="h-full">
          <CommercialWatchCard
            breakdown={summary?.commercial_breakdown}
            loading={isLoading}
          />
        </Reveal>

        <Reveal delay={210} className="h-full">
          <LiveActivityCard
            items={summary?.recent_activity ?? []}
            realtimeStatus={realtimeStatus}
            role={role}
            loading={isLoading}
          />
        </Reveal>
      </section>
    </div>
  )
}
