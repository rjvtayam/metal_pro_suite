import { useState } from 'react'
import type {
  ComparisonDeltaDecimal,
  ComparisonDeltaInt,
  DashboardComparisonOut,
} from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import type { ComparisonGrain } from '../../shared/lib/preferences'
import { Icon, PanelHead } from '../../shared/ui/Panel'
import { PeriodComparisonChart, type ComparisonMetric } from './DashboardCharts'
import {
  exportComparisonCsv,
  formatPctBadge,
  formatSignedIntDelta,
  formatSignedMoneyDelta,
  grainShortLabel,
  stepAnchorDate,
  type ComparisonMatchMode,
} from './comparisonUtils'

const ICON_COMPARE = (
  <>
    <path d="M3 3v18h18" />
    <path d="M7 16v-5M11 16V8M16 16v-7M20 16v-3" />
  </>
)

const ICON_PREV = <path d="m15 18-6-6 6-6" />
const ICON_NEXT = <path d="m9 18 6-6-6-6" />
const ICON_DOWNLOAD = (
  <>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </>
)

function DeltaPill({
  pctChange,
  isPositive,
}: {
  pctChange: string | null | undefined
  isPositive: boolean
}) {
  const badge = formatPctBadge(pctChange, isPositive)
  const cls =
    badge.trend === 'up'
      ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300'
      : badge.trend === 'down'
        ? 'border-rose-400/35 bg-rose-500/15 text-rose-300'
        : 'border-white/15 bg-white/10 text-white/60'
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${cls}`}>
      {badge.label}
    </span>
  )
}

function MoneyMetricCard({
  title,
  accentClass,
  metric,
  previousLabel,
}: {
  title: string
  accentClass: string
  metric: ComparisonDeltaDecimal | undefined
  previousLabel: string
}) {
  const cur = metric ? formatCurrency(metric.current) : '₱0.00'
  const prev = metric ? formatCurrency(metric.previous) : '₱0.00'
  const deltaNum = Number(metric?.delta ?? 0)
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-2.5 sm:p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/55">
          {title}
        </span>
        {metric && <DeltaPill pctChange={metric.pct_change} isPositive={deltaNum > 0} />}
      </div>
      <div className={`mt-1.5 text-sm font-extrabold tabular-nums sm:mt-2 sm:text-lg ${accentClass}`}>{cur}</div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-white/50">
        <span className="truncate">Prior ({previousLabel}): {prev}</span>
        {metric && (
          <span className="shrink-0 font-mono text-[10px] font-semibold text-white/75">
            {formatSignedMoneyDelta(metric.delta)}
          </span>
        )}
      </div>
    </div>
  )
}

function CountMetricCard({
  title,
  accentClass,
  metric,
  previousLabel,
}: {
  title: string
  accentClass: string
  metric: ComparisonDeltaInt | undefined
  previousLabel: string
}) {
  const cur = metric?.current ?? 0
  const prev = metric?.previous ?? 0
  const delta = metric?.delta ?? 0
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.035] p-2.5 sm:p-3.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/55">
          {title}
        </span>
        {metric && <DeltaPill pctChange={metric.pct_change} isPositive={delta > 0} />}
      </div>
      <div className={`mt-1.5 text-sm font-extrabold tabular-nums sm:mt-2 sm:text-lg ${accentClass}`}>{cur}</div>
      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-white/50">
        <span className="truncate">Prior ({previousLabel}): {prev}</span>
        {metric && (
          <span className="shrink-0 font-mono text-[10px] font-semibold text-white/75">
            {formatSignedIntDelta(delta)}
          </span>
        )}
      </div>
    </div>
  )
}

/**
 * Executive Weekly (WoW), Monthly (MoM), and Yearly (YoY) comparison band.
 */
export function DashboardComparison({
  grain,
  mode,
  anchorDate,
  todayIso,
  data,
  loading,
  canReadBilling,
  onGrainChange,
  onModeChange,
  onAnchorChange,
}: {
  grain: ComparisonGrain
  mode: ComparisonMatchMode
  anchorDate: string
  todayIso: string
  data: DashboardComparisonOut | undefined
  loading: boolean
  canReadBilling: boolean
  onGrainChange: (next: ComparisonGrain) => void
  onModeChange: (next: ComparisonMatchMode) => void
  onAnchorChange: (nextIso: string) => void
}) {
  const [chartMetric, setChartMetric] = useState<ComparisonMetric>(
    canReadBilling ? 'billed' : 'documents',
  )
  const [rightTab, setRightTab] = useState<'matrix' | 'annual'>(
    grain === 'year' ? 'annual' : 'matrix',
  )

  const kpis = data?.kpis
  const curLabel = data?.current_label ?? 'Current'
  const prevLabel = data?.previous_label ?? 'Previous'
  const nextIso = stepAnchorDate(anchorDate, grain, 1)
  const canStepNext = nextIso <= todayIso
  const isAtToday = anchorDate === todayIso

  const metricTabs: { value: ComparisonMetric; label: string }[] = canReadBilling
    ? [
        { value: 'billed', label: 'Billed' },
        { value: 'collected', label: 'Collected' },
        { value: 'contracted', label: 'Contracted' },
        { value: 'documents', label: 'Documents' },
      ]
    : [{ value: 'documents', label: 'Documents' }]

  const activeMetric = metricTabs.some((t) => t.value === chartMetric)
    ? chartMetric
    : metricTabs[0].value

  const varianceRows: Array<{
    label: string
    cur: string
    prev: string
    delta: string
    pct: string | null | undefined
    positive: boolean
  }> = [
    ...(canReadBilling
      ? [
          {
            label: 'Billed (Net)',
            cur: kpis ? formatCurrency(kpis.billed_net.current) : '₱0.00',
            prev: kpis ? formatCurrency(kpis.billed_net.previous) : '₱0.00',
            delta: kpis ? formatSignedMoneyDelta(kpis.billed_net.delta) : '₱0.00',
            pct: kpis?.billed_net.pct_change,
            positive: Number(kpis?.billed_net.delta ?? 0) > 0,
          },
          {
            label: 'Collected',
            cur: kpis ? formatCurrency(kpis.collected.current) : '₱0.00',
            prev: kpis ? formatCurrency(kpis.collected.previous) : '₱0.00',
            delta: kpis ? formatSignedMoneyDelta(kpis.collected.delta) : '₱0.00',
            pct: kpis?.collected.pct_change,
            positive: Number(kpis?.collected.delta ?? 0) > 0,
          },
          {
            label: 'Accepted Contracts',
            cur: kpis ? formatCurrency(kpis.contracted_value.current) : '₱0.00',
            prev: kpis ? formatCurrency(kpis.contracted_value.previous) : '₱0.00',
            delta: kpis ? formatSignedMoneyDelta(kpis.contracted_value.delta) : '₱0.00',
            pct: kpis?.contracted_value.pct_change,
            positive: Number(kpis?.contracted_value.delta ?? 0) > 0,
          },
        ]
      : []),
    {
      label: 'New Projects',
      cur: String(kpis?.projects_created.current ?? 0),
      prev: String(kpis?.projects_created.previous ?? 0),
      delta: formatSignedIntDelta(kpis?.projects_created.delta ?? 0),
      pct: kpis?.projects_created.pct_change,
      positive: (kpis?.projects_created.delta ?? 0) > 0,
    },
    {
      label: 'Quotations Created',
      cur: String(kpis?.quotations_count.current ?? 0),
      prev: String(kpis?.quotations_count.previous ?? 0),
      delta: formatSignedIntDelta(kpis?.quotations_count.delta ?? 0),
      pct: kpis?.quotations_count.pct_change,
      positive: (kpis?.quotations_count.delta ?? 0) > 0,
    },
    {
      label: 'Certificates (COC/WAC)',
      cur: String(kpis?.certificates_count.current ?? 0),
      prev: String(kpis?.certificates_count.previous ?? 0),
      delta: formatSignedIntDelta(kpis?.certificates_count.delta ?? 0),
      pct: kpis?.certificates_count.pct_change,
      positive: (kpis?.certificates_count.delta ?? 0) > 0,
    },
    {
      label: 'Total Documents',
      cur: String(kpis?.documents_total.current ?? 0),
      prev: String(kpis?.documents_total.previous ?? 0),
      delta: formatSignedIntDelta(kpis?.documents_total.delta ?? 0),
      pct: kpis?.documents_total.pct_change,
      positive: (kpis?.documents_total.delta ?? 0) > 0,
    },
  ]

  return (
    <section
      aria-label="Weekly, monthly, and yearly analytics comparison"
      className="tech-card tech-card-dark rounded-xl border border-white/10 p-3.5 text-white shadow-[0_14px_34px_-18px_rgba(0,0,0,0.72)] sm:rounded-2xl sm:p-5"
    >
      <PanelHead
        icon={ICON_COMPARE}
        title="Period comparison analytics"
        subtitle={
          data
            ? `${grainShortLabel(grain)} (${mode === 'ptd' ? 'To-Date Fair Match' : 'Full Period'}) · ${curLabel} vs. ${prevLabel}`
            : 'Comparing current performance against previous week, month, or year'
        }
        dark
        right={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {/* Grain switch: Week / Month / Year */}
            <div
              role="group"
              aria-label="Comparison period grain"
              className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            >
              {(['week', 'month', 'year'] as ComparisonGrain[]).map((g) => {
                const active = grain === g
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      onGrainChange(g)
                      if (g === 'year') setRightTab('annual')
                    }}
                    aria-pressed={active}
                    className={`rounded-md inline-flex min-h-[24px] items-center px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                      active ? 'bg-white text-[#141519] shadow-sm' : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {g}
                  </button>
                )
              })}
            </div>

            {/* PTD vs Full Period toggle */}
            <div
              role="group"
              aria-label="Comparison matching mode"
              className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
            >
              {(
                [
                  { value: 'ptd', label: 'To-Date' },
                  { value: 'full', label: 'Full' },
                ] as const
              ).map((opt) => {
                const active = mode === opt.value
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onModeChange(opt.value)}
                    aria-pressed={active}
                    className={`rounded-md inline-flex min-h-[24px] items-center px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                      active ? 'bg-brand text-white shadow-sm' : 'text-white/55 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>

            {/* Historical Anchor Navigation */}
            <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => onAnchorChange(stepAnchorDate(anchorDate, grain, -1))}
                aria-label={`Previous ${grain}`}
                className="rounded-md inline-flex min-h-[24px] min-w-[24px] items-center justify-center p-1 text-white/65 transition hover:bg-white/10 hover:text-white"
              >
                <Icon d={ICON_PREV} className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAnchorChange(todayIso)}
                disabled={isAtToday}
                className="inline-flex min-h-[24px] items-center px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white/75 transition hover:text-white disabled:opacity-40"
              >
                Current
              </button>
              <button
                type="button"
                onClick={() => onAnchorChange(nextIso)}
                disabled={!canStepNext}
                aria-label={`Next ${grain}`}
                className="rounded-md inline-flex min-h-[24px] min-w-[24px] items-center justify-center p-1 text-white/65 transition hover:bg-white/10 hover:text-white disabled:opacity-30"
              >
                <Icon d={ICON_NEXT} className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Export CSV */}
            {data && (
              <button
                type="button"
                onClick={() => exportComparisonCsv(data)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white/80 transition hover:bg-white/15 hover:text-white"
              >
                <Icon d={ICON_DOWNLOAD} className="h-3 w-3" />
                CSV
              </button>
            )}
          </div>
        }
      />

      {/* Row A: 4 Summary Variance Cards */}
      <div className="mt-3 grid grid-cols-2 gap-2 sm:mt-4 sm:gap-3 xl:grid-cols-4">
        {canReadBilling ? (
          <>
            <MoneyMetricCard
              title="Billed (Net)"
              accentClass="text-sky-300"
              metric={kpis?.billed_net}
              previousLabel={prevLabel}
            />
            <MoneyMetricCard
              title="Payments Collected"
              accentClass="text-emerald-300"
              metric={kpis?.collected}
              previousLabel={prevLabel}
            />
            <MoneyMetricCard
              title="Accepted Contracts"
              accentClass="text-rose-300"
              metric={kpis?.contracted_value}
              previousLabel={prevLabel}
            />
            <CountMetricCard
              title="Operational Documents"
              accentClass="text-violet-300"
              metric={kpis?.documents_total}
              previousLabel={prevLabel}
            />
          </>
        ) : (
          <>
            <CountMetricCard
              title="New Projects"
              accentClass="text-sky-300"
              metric={kpis?.projects_created}
              previousLabel={prevLabel}
            />
            <CountMetricCard
              title="Quotations Created"
              accentClass="text-rose-300"
              metric={kpis?.quotations_count}
              previousLabel={prevLabel}
            />
            <CountMetricCard
              title="Certificates (COC/WAC)"
              accentClass="text-emerald-300"
              metric={kpis?.certificates_count}
              previousLabel={prevLabel}
            />
            <CountMetricCard
              title="Total Documents"
              accentClass="text-violet-300"
              metric={kpis?.documents_total}
              previousLabel={prevLabel}
            />
          </>
        )}
      </div>

      {/* Row B: Dual-Period Bucket Chart + Variance Matrix / Annual Benchmark */}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:mt-4 sm:gap-4 xl:grid-cols-12">
        <div className="rounded-xl border border-white/10 bg-black/20 p-3 sm:p-4 xl:col-span-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/85">
                {grain === 'week'
                  ? 'Daily breakdown (Mon – Sun)'
                  : grain === 'month'
                    ? 'Weekly breakdown (W1 – W5)'
                    : 'Monthly breakdown (Jan – Dec)'}
              </h3>
              <p className="text-[11px] text-white/45">
                Aligned interval comparison between active and preceding {grain}
              </p>
            </div>

            <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
              {metricTabs.map((tab) => {
                const active = activeMetric === tab.value
                return (
                  <button
                    key={tab.value}
                    type="button"
                    onClick={() => setChartMetric(tab.value)}
                    aria-pressed={active}
                    className={`rounded-md inline-flex min-h-[24px] items-center px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                      active ? 'bg-white text-[#141519]' : 'text-white/55 hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>
          </div>

          <PeriodComparisonChart
            buckets={data?.buckets ?? []}
            metric={activeMetric}
            currentLabel={curLabel}
            previousLabel={prevLabel}
            loading={loading}
          />
        </div>

        <div className="flex flex-col rounded-xl border border-white/10 bg-black/20 p-3 sm:p-4 xl:col-span-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <h3 className="font-mono text-[11px] font-bold uppercase tracking-wider text-white/85">
              {rightTab === 'matrix' ? 'Period Variance Matrix' : 'Multi-Year Annual Benchmark'}
            </h3>
            <div className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5">
              <button
                type="button"
                onClick={() => setRightTab('matrix')}
                className={`rounded-md inline-flex min-h-[24px] items-center px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                  rightTab === 'matrix' ? 'bg-white text-[#141519]' : 'text-white/55 hover:text-white'
                }`}
              >
                Variance
              </button>
              <button
                type="button"
                onClick={() => setRightTab('annual')}
                className={`rounded-md inline-flex min-h-[24px] items-center px-2 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                  rightTab === 'annual' ? 'bg-white text-[#141519]' : 'text-white/55 hover:text-white'
                }`}
              >
                Yearly
              </button>
            </div>
          </div>

          {rightTab === 'matrix' ? (
            <div className="flex-1 overflow-x-auto">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-white/45">
                    <th className="py-2 pr-2 font-semibold">Metric</th>
                    <th className="px-2 py-2 text-right font-semibold">Current</th>
                    <th className="px-2 py-2 text-right font-semibold">Prior</th>
                    <th className="py-2 pl-2 text-right font-semibold">Change</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {varianceRows.map((row) => (
                    <tr key={row.label} className="transition hover:bg-white/[0.03]">
                      <td className="py-2 pr-2 font-medium text-white/80">{row.label}</td>
                      <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-white">
                        {row.cur}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-white/50">
                        {row.prev}
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <DeltaPill pctChange={row.pct} isPositive={row.positive} />
                      </td>
                    </tr>
                  ))}
                  {canReadBilling && kpis && (
                    <tr className="bg-white/[0.02]">
                      <td className="py-2 pr-2 font-medium text-white/80">Collection Rate</td>
                      <td className="px-2 py-2 text-right font-mono font-bold tabular-nums text-emerald-300">
                        {kpis.collection_rate_cur}%
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-white/50">
                        {kpis.collection_rate_prev}%
                      </td>
                      <td className="py-2 pl-2 text-right font-mono text-[10px] font-bold text-white/70">
                        {(Number(kpis.collection_rate_cur) - Number(kpis.collection_rate_prev)) >= 0
                          ? '+'
                          : ''}
                        {(Number(kpis.collection_rate_cur) - Number(kpis.collection_rate_prev)).toFixed(1)}
                        pp
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="flex-1 space-y-2.5 overflow-y-auto">
              {(data?.annual_trend ?? []).map((yr) => {
                const billedNum = Number(yr.billed_net)
                const collNum = Number(yr.collected)
                const rate =
                  billedNum > 0 ? Math.min(100, Math.round((collNum / billedNum) * 100)) : 0
                return (
                  <div
                    key={yr.year}
                    className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-extrabold text-white">
                        FY {yr.year}
                      </span>
                      <span className="font-mono text-[10px] text-white/55">
                        {yr.projects_count} {yr.projects_count === 1 ? 'project' : 'projects'} ·{' '}
                        {yr.documents_count} docs
                      </span>
                    </div>
                    {canReadBilling && (
                      <>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                          <span className="text-sky-300">
                            Billed: <strong>{formatCurrency(yr.billed_net)}</strong>
                          </span>
                          <span className="text-emerald-300">
                            Collected: <strong>{formatCurrency(yr.collected)}</strong>
                          </span>
                        </div>
                        <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-sky-400 to-emerald-400"
                            style={{ width: `${rate}%` }}
                          />
                        </div>
                        <div className="mt-1 flex justify-between font-mono text-[10px] text-white/45">
                          <span>Accepted quotes: {formatCurrency(yr.contracted_value)}</span>
                          <span>{rate}% collected</span>
                        </div>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
