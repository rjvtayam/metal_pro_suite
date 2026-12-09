/**
 * Dashboard analytics — Chart.js (react-chartjs-2), dark HUD theme.
 *
 *  * FlowChart   — interactive 7-module selector strip over either a
 *    headroom-padded Cumulative line view (with light non-muddy area fills
 *    and an above-grid TODAY capsule) or a stacked Daily activity bar view.
 *  * ModuleRadar — anti-clipped sans-serif multi-line Radar chart supporting
 *    normalized Completion % (0–100%) and raw Record Counts modes, paired
 *    with an overall completion progress summary and module breakdown.
 */
import { useState } from 'react'
import {
  BarElement,
  Chart as ChartJS,
  CategoryScale,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  RadialLinearScale,
  Tooltip,
} from 'chart.js'
import { Bar, Line, Radar } from 'react-chartjs-2'
import type { BorderOptions, ChartData, ChartOptions, Plugin } from 'chart.js'
import type {
  ActorActivityItemOut,
  RoleUserCountOut,
  TopClientItemOut,
} from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import { centsToString, toCents } from '../../shared/lib/money'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  RadialLinearScale,
  Filler,
  Tooltip,
)

/**
 * Chart.js 4.x omits `border` from `RadialLinearScaleOptions` even though the
 * runtime radar scale reads `options.border` for its rings.
 */
declare module 'chart.js' {
  interface CoreScaleOptions {
    border?: BorderOptions
  }
}

export type FlowViewMode = 'cumulative' | 'daily'
export type RadarViewMode = 'rate' | 'counts'

export type RadarAxis = {
  label: string
  /** colour shared with the flow chart — ties the two charts together */
  color: string
  total: number
  done: number
}

export type FlowSeries = {
  label: string
  color: string
  /** one cumulative count per day, oldest first */
  values: number[]
  /** exact per-day incremental counts aligned with `values` */
  dailyValues?: number[]
}

const SANS =
  '"Segoe UI", Calibri, Carlito, system-ui, -apple-system, sans-serif'
const MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

/** card surface of .tech-card-dark — hollow point centres read as the panel */
const SURFACE = '#141519'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shared dark tooltip theme — lifted off #141519 panels with a brand edge. */
const TOOLTIP_STYLE = {
  backgroundColor: '#1b1d24',
  titleColor: '#ffffff',
  bodyColor: '#e4e4e7',
  borderColor: 'rgba(239,59,63,0.55)',
  borderWidth: 1,
  cornerRadius: 10,
  padding: 10,
  boxPadding: 4,
  titleFont: { family: MONO, size: 10, weight: 'bold' as const },
  bodyFont: { family: SANS, size: 11 },
}

/** #rrggbb → rgba() so series hexes can drive transparent gradient fills. */
function withAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  const full = v.length === 3 ? v.replace(/./g, (c) => c + c) : v
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Subtle vertical area gradient (capped at 0.13 alpha so overlapping fills stay crisp). */
function areaGradient(chart: ChartJS, color: string): string | CanvasGradient {
  const { ctx, chartArea } = chart
  if (!chartArea) return 'transparent'
  const g = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top)
  g.addColorStop(0, withAlpha(color, 0))
  g.addColorStop(1, withAlpha(color, 0.13))
  return g
}

/** Neon glow on dataset strokes — balanced save/restore. */
const lineGlow: Plugin<'line'> = {
  id: 'datasetGlow',
  beforeDatasetDraw(chart, args) {
    if (!chart.isDatasetVisible(args.index)) return
    const ctx = chart.ctx
    ctx.save()
    const border = chart.data.datasets[args.index]?.borderColor
    if (typeof border === 'string') {
      ctx.shadowColor = withAlpha(border, 0.45)
      ctx.shadowBlur = 6
    }
  },
  afterDatasetDraw(chart, args) {
    if (!chart.isDatasetVisible(args.index)) return
    chart.ctx.restore()
  },
}

const radarGlow: Plugin<'radar'> = {
  id: 'datasetGlow',
  beforeDatasetDraw(chart, args) {
    const ctx = chart.ctx
    ctx.save()
    const border = chart.data.datasets[args.index]?.borderColor
    if (typeof border === 'string') {
      ctx.shadowColor = withAlpha(border, 0.4)
      ctx.shadowBlur = 6
    }
  },
  afterDatasetDraw(chart) {
    chart.ctx.restore()
  },
}

/* --------------------------------------------------------------- radar */

export function ModuleRadar({
  axes,
  mode = 'rate',
  loading,
}: {
  axes: RadarAxis[]
  mode?: RadarViewMode
  loading: boolean
}) {
  if (loading && axes.every((a) => a.total === 0)) {
    return <div className="skeleton-dark h-full min-h-[300px] w-full rounded-xl" />
  }

  const maxTotal = Math.max(1, ...axes.map((a) => a.total))
  const countsScaleMax = Math.max(4, Math.ceil(maxTotal / 2) * 2)
  const scaleMax = mode === 'rate' ? 100 : countsScaleMax

  const sumTotal = axes.reduce((n, a) => n + a.total, 0)
  const sumDone = axes.reduce((n, a) => n + a.done, 0)
  const overallPct = sumTotal > 0 ? Math.round((sumDone / sumTotal) * 100) : 0

  const rates = axes.map((a) => (a.total > 0 ? Math.round((a.done / a.total) * 100) : 0))

  // Two-line crisp labels eliminate subpixel monospace cropping and expose values right on the axes.
  const multiLabels: string[][] = axes.map((a, idx) =>
    mode === 'rate' ? [a.label, `${rates[idx]}%`] : [a.label, `${a.done}/${a.total}`],
  )

  const data: ChartData<'radar'> =
    mode === 'rate'
      ? {
          labels: multiLabels,
          datasets: [
            {
              label: 'Completion rate',
              data: rates,
              borderColor: '#ef3b3f',
              backgroundColor: 'rgba(239, 59, 63, 0.22)',
              borderWidth: 2.3,
              pointBackgroundColor: SURFACE,
              pointBorderColor: axes.map((a) => a.color),
              pointBorderWidth: 2.3,
              pointRadius: 4.5,
              pointHoverRadius: 6.5,
              fill: true,
            },
            {
              label: '100% target',
              data: axes.map(() => 100),
              borderColor: 'rgba(255, 255, 255, 0.22)',
              backgroundColor: 'transparent',
              borderWidth: 1.2,
              borderDash: [4, 4],
              pointRadius: 0,
              pointHoverRadius: 0,
              fill: false,
            },
          ],
        }
      : {
          labels: multiLabels,
          datasets: [
            {
              label: 'All records',
              data: axes.map((a) => a.total),
              borderColor: '#ef3b3f',
              backgroundColor: 'rgba(239, 59, 63, 0.18)',
              borderWidth: 2.2,
              pointBackgroundColor: SURFACE,
              pointBorderColor: axes.map((a) => a.color),
              pointBorderWidth: 2.2,
              pointRadius: 4,
              pointHoverRadius: 6,
              fill: true,
            },
            {
              label: 'Completed',
              data: axes.map((a) => a.done),
              borderColor: '#f4f4f6',
              backgroundColor: 'rgba(255, 255, 255, 0.06)',
              borderWidth: 1.5,
              borderDash: [4, 4],
              pointRadius: 2.5,
              pointHoverRadius: 4.5,
              pointBackgroundColor: '#f4f4f6',
              pointBorderColor: '#f4f4f6',
              fill: false,
            },
          ],
        }

  const options: ChartOptions<'radar'> = {
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: { top: 14, right: 28, bottom: 14, left: 28 },
    },
    animation: REDUCED_MOTION ? false : { duration: 650 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0
            return axes[idx]?.label ?? ''
          },
          label: (ctx) => {
            const axis = axes[ctx.dataIndex]
            if (!axis) return ''
            const pct = axis.total > 0 ? Math.round((axis.done / axis.total) * 100) : 0
            if (mode === 'rate') {
              if (ctx.datasetIndex === 0) {
                return ` Completion: ${pct}% (${axis.done}/${axis.total} finalized)`
              }
              return ' Benchmark: 100% target'
            }
            if (ctx.datasetIndex === 1) {
              return ` Completed: ${axis.done}/${axis.total} (${pct}%)`
            }
            return ` All records: ${axis.total}`
          },
        },
      },
    },
    scales: {
      r: {
        min: 0,
        max: scaleMax,
        ticks: {
          display: false,
          stepSize: mode === 'rate' ? 25 : scaleMax / 4,
          backdropColor: 'transparent',
        },
        border: { dash: [2, 4] },
        grid: {
          color: (ctx) =>
            ctx.tick.value === scaleMax ? 'rgba(255,255,255,0.28)' : 'rgba(255,255,255,0.12)',
        },
        angleLines: { color: 'rgba(255,255,255,0.14)', borderDash: [2, 4] },
        pointLabels: {
          color: '#e8e8ec',
          font: { family: SANS, size: 11, weight: 600 },
          padding: 10,
        },
      },
    },
  }

  // Live lowest-coverage focus modules computed strictly from non-empty axes.
  const incompleteAxes = axes
    .filter((a) => a.total > 0 && a.done < a.total)
    .map((a) => ({ label: a.label, pct: Math.round((a.done / a.total) * 100) }))
    .sort((a, b) => a.pct - b.pct)

  const lowestSummary = (() => {
    if (sumTotal === 0) return 'No module records yet'
    if (incompleteAxes.length === 0) return 'All active modules 100% finalized'
    const minPct = incompleteAxes[0].pct
    const names = incompleteAxes
      .filter((a) => a.pct === minPct)
      .slice(0, 2)
      .map((a) => a.label)
      .join(', ')
    return `Lowest: ${names} (${minPct}%)`
  })()

  const aria = `Spider chart of module coverage: ${axes
    .map((a) => `${a.label} ${a.done} of ${a.total} completed`)
    .join('; ')}`

  return (
    <div className="flex h-full min-h-[300px] flex-col">
      <div className="flex min-h-0 flex-1 flex-col gap-3 md:flex-row">
        {/* left panel: overall progress header + per-module breakdown */}
        <div className="flex shrink-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] p-3 md:w-[214px]">
          <div className="rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-white/45">
                Overall
              </span>
              <span className="font-mono text-[10px] font-semibold tabular-nums text-white/60">
                {sumDone}/{sumTotal} done
              </span>
            </div>
            <div className="mt-1 flex items-center gap-2.5">
              <span className="text-lg font-extrabold leading-none tabular-nums text-white">
                {overallPct}%
              </span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#b3141b] to-[#ef3b3f] transition-[width] duration-500"
                  style={{ width: `${overallPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-1 flex-col justify-between gap-2">
            {axes.map((a, idx) => {
              const pct = rates[idx] ?? 0
              return (
                <div key={a.label} className={a.total === 0 ? 'opacity-45' : ''}>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: a.color }}
                    />
                    <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/65">
                      {a.label}
                    </span>
                    <span className="ml-auto font-mono text-[10.5px] font-bold tabular-nums text-white">
                      {a.done}/{a.total}
                    </span>
                    <span className="w-8 text-right font-mono text-[9.5px] tabular-nums text-white/45">
                      {pct}%
                    </span>
                  </div>
                  <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full transition-[width] duration-500"
                      style={{ width: `${pct}%`, backgroundColor: a.color }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        {/* radar canvas with crisp multi-line sans labels and ample margin */}
        <div
          className="relative min-h-[245px] min-w-0 flex-1"
          role="img"
          aria-label={aria}
        >
          <Radar data={data} options={options} plugins={[radarGlow]} />
        </div>
      </div>

      {/* footer strip: summary pills + live lowest-coverage insight */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
          <span className="h-2.5 w-2.5 rounded-[3px] border-2 border-[#ef3b3f] bg-[#ef3b3f]/40" />
          All records
          <span className="font-mono text-[11px] font-bold tabular-nums text-white">
            {sumTotal}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
          <span className="h-0 w-3 border-t-2 border-dashed border-white/75" />
          Completed
          <span className="font-mono text-[11px] font-bold tabular-nums text-white">
            {sumDone}
          </span>
        </span>
        <span className="ml-auto font-mono text-[10px] font-medium text-white/45">
          {lowestSummary} · {mode === 'rate' ? '0–100%' : `0–${scaleMax}`}
        </span>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- line / bar chart */

export function FlowChart({
  series,
  dayLabels,
  mode = 'cumulative',
  loading,
}: {
  series: FlowSeries[]
  /** short day label per value index (oldest first) */
  dayLabels: string[]
  mode?: FlowViewMode
  loading: boolean
}) {
  const [hiddenLabels, setHiddenLabels] = useState<string[]>([])

  if (loading) {
    return <div className="skeleton-dark h-full min-h-[300px] w-full rounded-xl" />
  }

  const lastIdx = Math.max(0, dayLabels.length - 1)
  const activeSeries = series.filter((s) => !hiddenLabels.includes(s.label))

  // Compute axis bounds with >= 1 integer row of headroom so points never clip at the top edge.
  const activeMax =
    mode === 'cumulative'
      ? Math.max(0, ...activeSeries.flatMap((s) => s.values))
      : Math.max(
          0,
          ...dayLabels.map((_, idx) =>
            activeSeries.reduce((sum, s) => sum + (s.dailyValues?.[idx] ?? 0), 0),
          ),
        )

  const yStep = activeMax <= 5 ? 1 : Math.ceil((activeMax + 1) / 4)
  const yMax = Math.max(4, (Math.floor(activeMax / yStep) + 1) * yStep)

  // Live Peak Day insight derived across visible series daily increments.
  let peakIdx = -1
  let peakVal = 0
  for (let i = 0; i < dayLabels.length; i++) {
    const daySum = activeSeries.reduce((sum, s) => sum + (s.dailyValues?.[i] ?? 0), 0)
    if (daySum > peakVal) {
      peakVal = daySum
      peakIdx = i
    }
  }
  const peakSummary =
    peakIdx >= 0 && peakVal > 0
      ? `Peak day: ${dayLabels[peakIdx]} (+${peakVal} ${peakVal === 1 ? 'record' : 'records'})`
      : 'No records created in window'

  const summary = series.map((s) => `${s.label} ${s.values[lastIdx] ?? 0}`).join(', ')

  function toggleSeries(label: string) {
    setHiddenLabels((prev) => {
      if (prev.includes(label)) {
        return prev.filter((item) => item !== label)
      }
      if (prev.length >= series.length - 1) return prev
      return [...prev, label]
    })
  }

  const lineData: ChartData<'line'> = {
    labels: dayLabels,
    datasets: series.map((s) => {
      const marked = s.values.map(
        (v, i) => (i > 0 && v !== s.values[i - 1]) || i === lastIdx,
      )
      return {
        label: s.label,
        data: s.values,
        hidden: hiddenLabels.includes(s.label),
        borderColor: s.color,
        backgroundColor: (ctx) => areaGradient(ctx.chart, s.color),
        borderWidth: 2.2,
        tension: 0.22,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: (ctx) => (marked[ctx.dataIndex ?? -1] ? 3.5 : 0),
        pointHoverRadius: 5.5,
        pointBackgroundColor: SURFACE,
        pointBorderColor: '#f4f4f6',
        pointBorderWidth: 1.6,
        pointHoverBorderWidth: 2,
      }
    }),
  }

  const barData: ChartData<'bar'> = {
    labels: dayLabels,
    datasets: series.map((s) => ({
      label: s.label,
      data: s.dailyValues ?? dayLabels.map(() => 0),
      hidden: hiddenLabels.includes(s.label),
      backgroundColor: withAlpha(s.color, 0.85),
      hoverBackgroundColor: s.color,
      borderColor: SURFACE,
      borderWidth: 1,
      borderRadius: 3,
      maxBarThickness: 22,
    })),
  }

  const commonScales = {
    x: {
      stacked: mode === 'daily',
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: '#9aa0ab',
        font: { family: MONO, size: 9.5 },
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 7,
      },
    },
    y: {
      stacked: mode === 'daily',
      beginAtZero: true,
      max: yMax,
      grid: { color: 'rgba(255,255,255,0.065)' },
      border: { display: false },
      ticks: {
        color: '#9aa0ab',
        font: { family: MONO, size: 9.5 },
        stepSize: yStep,
        precision: 0,
      },
    },
  }

  const lineOptions: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: { top: 22, right: 8, bottom: 2, left: 2 },
    },
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 650 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          label: (ctx) => {
            const item = series[ctx.datasetIndex]
            const daily = item?.dailyValues?.[ctx.dataIndex] ?? 0
            return daily > 0
              ? ` ${ctx.dataset.label}: ${ctx.parsed.y} (+${daily} added)`
              : ` ${ctx.dataset.label}: ${ctx.parsed.y}`
          },
        },
      },
    },
    scales: commonScales,
  }

  const barOptions: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: { top: 22, right: 8, bottom: 2, left: 2 },
    },
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 500 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: +${ctx.parsed.y} created`,
        },
      },
    },
    scales: commonScales,
  }

  /* vertical dashed marker with an above-grid TODAY pill — zero overlap with data points */
  const todayMarker: Plugin<'line'> = {
    id: 'todayMarker',
    afterDatasetsDraw(chart) {
      const xScale = chart.scales.x
      if (!xScale || lastIdx < 0) return
      const x = xScale.getPixelForValue(lastIdx)
      const { top, bottom } = chart.chartArea
      const ctx = chart.ctx
      ctx.save()
      ctx.strokeStyle = 'rgba(239,59,63,0.45)'
      ctx.lineWidth = 1
      ctx.setLineDash([3, 4])
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, bottom)
      ctx.stroke()
      ctx.setLineDash([])

      // Place badge inside the 22px layout.padding.top space strictly above chartArea.top
      const tag = 'TODAY'
      ctx.font = `700 8.5px ${MONO}`
      const textW = ctx.measureText(tag).width
      const pillW = textW + 10
      const pillH = 14
      const pillX = Math.max(chart.chartArea.left, x - pillW + 2)
      const pillY = Math.max(2, top - pillH - 4)

      ctx.fillStyle = 'rgba(239, 59, 63, 0.2)'
      ctx.strokeStyle = 'rgba(239, 59, 63, 0.5)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.roundRect(pillX, pillY, pillW, pillH, 4)
      ctx.fill()
      ctx.stroke()

      ctx.fillStyle = '#fca5a5'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(tag, pillX + pillW / 2, pillY + pillH / 2 + 0.5)
      ctx.restore()
    },
  }

  return (
    <div className="flex h-full min-h-[300px] flex-col">
      {/* 7 interactive series selector cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {series.map((s) => {
          const isHidden = hiddenLabels.includes(s.label)
          const total = s.values[lastIdx] ?? 0
          const daily = s.dailyValues ?? []
          let latestStepIdx = -1
          for (let i = daily.length - 1; i >= 0; i--) {
            if ((daily[i] ?? 0) > 0) {
              latestStepIdx = i
              break
            }
          }
          const latestNote =
            latestStepIdx >= 0 && dayLabels[latestStepIdx]
              ? `+${daily[latestStepIdx]} · ${dayLabels[latestStepIdx]}`
              : '0 in window'

          return (
            <button
              key={s.label}
              type="button"
              onClick={() => toggleSeries(s.label)}
              aria-pressed={!isHidden}
              title={isHidden ? `Show ${s.label}` : `Hide ${s.label}`}
              className={`relative overflow-hidden rounded-xl border px-3 py-2 text-left transition ${
                isHidden
                  ? 'border-white/[0.06] bg-white/[0.015] opacity-40 hover:opacity-65'
                  : 'border-white/10 bg-white/[0.035] hover:border-white/20 hover:bg-white/[0.06]'
              }`}
            >
              <div className="flex items-center justify-between gap-1.5">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: s.color }}
                  />
                  <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/60">
                    {s.label}
                  </span>
                </span>
                <span className="font-mono text-sm font-extrabold leading-none tabular-nums text-white">
                  {total}
                </span>
              </div>
              <div className="mt-1 truncate font-mono text-[9.5px] tabular-nums text-white/40">
                {latestNote}
              </div>
              <span
                className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] transition-opacity"
                style={{
                  backgroundColor: s.color,
                  opacity: isHidden ? 0 : 0.85,
                }}
                aria-hidden
              />
            </button>
          )
        })}
      </div>

      {/* main chart viewport */}
      <div className="relative mt-2 min-h-[195px] flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`${mode === 'cumulative' ? 'Cumulative' : 'Daily'} records over the last ${dayLabels.length} days: ${summary}`}
        >
          {mode === 'cumulative' ? (
            <Line data={lineData} options={lineOptions} plugins={[todayMarker, lineGlow]} />
          ) : (
            <Bar data={barData} options={barOptions} />
          )}
        </div>
      </div>

      {/* footer strip: peak day + interaction hint */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[10px] text-white/45">
        <span className="font-medium text-white/60">{peakSummary}</span>
        <span>Click cards above to filter</span>
      </div>
    </div>
  )
}

/* ----------------------------------------------------- billing vs payments */

export type CashflowViewMode = 'cumulative' | 'daily'

const BILL_TYPE_LABELS: Array<[string, string]> = [
  ['downpayment', 'DP'],
  ['progress', 'Progress'],
  ['final', 'Final'],
  ['retention_release', 'Retention'],
]

const PAY_METHOD_LABELS: Array<[string, string]> = [
  ['bank_transfer', 'Bank'],
  ['check', 'Check'],
  ['cash', 'Cash'],
  ['ewallet', 'E-wallet'],
]

function cumMoney(amounts: string[]): number[] {
  let acc = 0n
  return amounts.map((raw) => {
    acc += toCents(raw)
    return Number(acc) / 100
  })
}

function sumMoneyCents(amounts: string[]): bigint {
  return amounts.reduce((acc, raw) => acc + toCents(raw), 0n)
}

function formatAxisPeso(v: string | number): string {
  const n = Number(v)
  if (!Number.isFinite(n)) return '₱0'
  if (Math.abs(n) >= 1_000_000) return `₱${(n / 1_000_000).toFixed(1)}M`
  if (Math.abs(n) >= 1_000) return `₱${Math.round(n / 1_000)}k`
  return `₱${Math.round(n)}`
}

/**
 * Cashflow HUD chart: compares net billings issued vs. payments collected over
 * the selected window (Cumulative area curve or Daily grouped bars), with exact
 * Decimal totals across billing types and payment methods.
 */
export function CashflowChart({
  dayLabels,
  dailyBilled,
  dailyCollected,
  billingByType,
  paymentByMethod,
  mode = 'cumulative',
  loading,
}: {
  dayLabels: string[]
  dailyBilled: string[]
  dailyCollected: string[]
  billingByType: Record<string, string>
  paymentByMethod: Record<string, string>
  mode?: CashflowViewMode
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton-dark h-full min-h-[300px] w-full rounded-xl" />
  }

  const billedCents = sumMoneyCents(dailyBilled)
  const collectedCents = sumMoneyCents(dailyCollected)
  const gapCents = billedCents - collectedCents

  const cumBilled = cumMoney(dailyBilled)
  const cumCollected = cumMoney(dailyCollected)
  const dailyBilledNum = dailyBilled.map((s) => Number(toCents(s)) / 100)
  const dailyCollectedNum = dailyCollected.map((s) => Number(toCents(s)) / 100)

  const lineData: ChartData<'line'> = {
    labels: dayLabels,
    datasets: [
      {
        label: 'Billed (Net)',
        data: cumBilled,
        borderColor: '#3b82f6',
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#3b82f6'),
        borderWidth: 2.2,
        tension: 0.22,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: 2.5,
        pointHoverRadius: 5,
        pointBackgroundColor: SURFACE,
        pointBorderColor: '#93c5fd',
        pointBorderWidth: 1.6,
      },
      {
        label: 'Collected',
        data: cumCollected,
        borderColor: '#10b981',
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#10b981'),
        borderWidth: 2.2,
        tension: 0.22,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: 2.5,
        pointHoverRadius: 5,
        pointBackgroundColor: SURFACE,
        pointBorderColor: '#6ee7b7',
        pointBorderWidth: 1.6,
      },
    ],
  }

  const barData: ChartData<'bar'> = {
    labels: dayLabels,
    datasets: [
      {
        label: 'Billed (Net)',
        data: dailyBilledNum,
        backgroundColor: 'rgba(59, 130, 246, 0.85)',
        hoverBackgroundColor: '#3b82f6',
        borderRadius: 3,
        maxBarThickness: 16,
      },
      {
        label: 'Collected',
        data: dailyCollectedNum,
        backgroundColor: 'rgba(16, 185, 129, 0.85)',
        hoverBackgroundColor: '#10b981',
        borderRadius: 3,
        maxBarThickness: 16,
      },
    ],
  }

  const scales = {
    x: {
      grid: { display: false },
      border: { display: false },
      ticks: {
        color: '#9aa0ab',
        font: { family: MONO, size: 9.5 },
        maxRotation: 0,
        autoSkip: true,
        maxTicksLimit: 7,
      },
    },
    y: {
      beginAtZero: true,
      suggestedMax: 1000,
      grid: { color: 'rgba(255,255,255,0.065)' },
      border: { display: false },
      ticks: {
        color: '#9aa0ab',
        font: { family: MONO, size: 9.5 },
        maxTicksLimit: 5,
        callback: (v: string | number) => formatAxisPeso(v),
      },
    },
  }

  const commonPlugins = {
    legend: { display: false },
    tooltip: {
      ...TOOLTIP_STYLE,
      callbacks: {
        label: (ctx: { dataset: { label?: string }; parsed: { y: number | null } }) =>
          ` ${ctx.dataset.label ?? ''}: ${formatCurrency((ctx.parsed.y ?? 0).toFixed(2))}`,
      },
    },
  }

  const topTypes = BILL_TYPE_LABELS.map(([k, lbl]) => ({
    label: lbl,
    cents: toCents(billingByType[k]),
  })).filter((x) => x.cents > 0n)

  const topMethods = PAY_METHOD_LABELS.map(([k, lbl]) => ({
    label: lbl,
    cents: toCents(paymentByMethod[k]),
  })).filter((x) => x.cents > 0n)

  return (
    <div className="flex h-full min-h-[300px] flex-col">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/55">
            <span className="h-2 w-2 rounded-full bg-[#3b82f6]" />
            Billed
          </div>
          <div className="mt-1 truncate font-mono text-sm font-extrabold tabular-nums text-white">
            {formatCurrency(centsToString(billedCents))}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/55">
            <span className="h-2 w-2 rounded-full bg-[#10b981]" />
            Collected
          </div>
          <div className="mt-1 truncate font-mono text-sm font-extrabold tabular-nums text-emerald-300">
            {formatCurrency(centsToString(collectedCents))}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
            Window delta
          </div>
          <div
            className={`mt-1 truncate font-mono text-sm font-extrabold tabular-nums ${
              gapCents > 0n ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {gapCents >= 0n ? '+' : '-'}
            {formatCurrency(centsToString(gapCents >= 0n ? gapCents : -gapCents))}
          </div>
        </div>
      </div>

      <div className="relative mt-3 min-h-[190px] flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`Cashflow chart comparing net billings ${formatCurrency(centsToString(billedCents))} and collections ${formatCurrency(centsToString(collectedCents))}`}
        >
          {mode === 'cumulative' ? (
            <Line
              data={lineData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                animation: REDUCED_MOTION ? false : { duration: 600 },
                plugins: commonPlugins,
                scales,
              }}
              plugins={[lineGlow]}
            />
          ) : (
            <Bar
              data={barData}
              options={{
                responsive: true,
                maintainAspectRatio: false,
                interaction: { mode: 'index', intersect: false },
                animation: REDUCED_MOTION ? false : { duration: 500 },
                plugins: commonPlugins,
                scales,
              }}
            />
          )}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[10px] text-white/55">
        <span className="truncate">
          {topTypes.length > 0
            ? `Mix: ${topTypes.map((t) => `${t.label} ${formatAxisPeso(Number(t.cents) / 100)}`).join(' · ')}`
            : 'No issued billings yet'}
        </span>
        <span className="truncate text-white/45">
          {topMethods.length > 0
            ? `Paid via: ${topMethods.map((m) => `${m.label} ${formatAxisPeso(Number(m.cents) / 100)}`).join(' · ')}`
            : 'No payments recorded'}
        </span>
      </div>
    </div>
  )
}

/* ------------------------------------------- team roles & client portfolio */

export type TeamChartMode = 'team' | 'clients'

const ROLE_SHORT: Record<string, string> = {
  admin: 'Admin',
  sales_estimator: 'Sales Est.',
  engineer: 'Engineer',
  project_manager: 'Project Mgr',
  finance: 'Finance',
  viewer: 'Viewer',
}

/**
 * Dual-view dark HUD bar chart:
 *  * `team`    — staff accounts & window audit actions across all 6 RBAC roles
 *  * `clients` — top client portfolios (Contract vs. Collected)
 */
export function TeamAndPortfolioChart({
  roleCounts,
  topActors,
  totalUsers,
  activeUsers,
  activeInWindow,
  topClients,
  mode = 'team',
  loading,
}: {
  roleCounts: RoleUserCountOut[]
  topActors: ActorActivityItemOut[]
  totalUsers: number
  activeUsers: number
  activeInWindow: number
  topClients: TopClientItemOut[]
  mode?: TeamChartMode
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton-dark h-full min-h-[300px] w-full rounded-xl" />
  }

  const teamData: ChartData<'bar'> = {
    labels: roleCounts.map((r) => ROLE_SHORT[r.role] ?? r.role),
    datasets: [
      {
        label: 'Window actions',
        data: roleCounts.map((r) => r.actions_in_window),
        backgroundColor: 'rgba(239, 59, 63, 0.85)',
        hoverBackgroundColor: '#ef3b3f',
        borderRadius: 4,
        barThickness: 11,
      },
      {
        label: 'Active staff',
        data: roleCounts.map((r) => r.active),
        backgroundColor: 'rgba(59, 130, 246, 0.8)',
        hoverBackgroundColor: '#3b82f6',
        borderRadius: 4,
        barThickness: 11,
      },
    ],
  }

  const clientData: ChartData<'bar'> = {
    labels:
      topClients.length > 0
        ? topClients.map((c) =>
            c.client_name.length > 18 ? `${c.client_name.slice(0, 17)}…` : c.client_name,
          )
        : ['No clients yet'],
    datasets: [
      {
        label: 'Contract',
        data:
          topClients.length > 0
            ? topClients.map((c) => Number(toCents(c.contract_amount)) / 100)
            : [0],
        backgroundColor: 'rgba(239, 59, 63, 0.82)',
        hoverBackgroundColor: '#ef3b3f',
        borderRadius: 4,
        barThickness: 11,
      },
      {
        label: 'Collected',
        data:
          topClients.length > 0
            ? topClients.map((c) => Number(toCents(c.collected_amount)) / 100)
            : [0],
        backgroundColor: 'rgba(16, 185, 129, 0.85)',
        hoverBackgroundColor: '#10b981',
        borderRadius: 4,
        barThickness: 11,
      },
    ],
  }

  const horizontalOptions: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 550 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          label: (ctx) => {
            if (mode === 'team') {
              return ` ${ctx.dataset.label ?? ''}: ${ctx.parsed.x ?? 0}`
            }
            return ` ${ctx.dataset.label ?? ''}: ${formatCurrency((ctx.parsed.x ?? 0).toFixed(2))}`
          },
        },
      },
    },
    scales: {
      x: {
        beginAtZero: true,
        grid: { color: 'rgba(255,255,255,0.065)' },
        border: { display: false },
        ticks: {
          color: '#9aa0ab',
          font: { family: MONO, size: 9.5 },
          precision: 0,
          callback: (v) => (mode === 'clients' ? formatAxisPeso(v) : String(v)),
        },
      },
      y: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: '#e4e4e7',
          font: { family: SANS, size: 11, weight: 600 },
        },
      },
    },
  }

  const totalActions = roleCounts.reduce((n, r) => n + r.actions_in_window, 0)

  return (
    <div className="flex h-full min-h-[300px] flex-col">
      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
            Active accounts
          </div>
          <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-white">
            {activeUsers}/{totalUsers}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
            Active in window
          </div>
          <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-blue-300">
            {activeInWindow} {activeInWindow === 1 ? 'user' : 'users'}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-3 py-2">
          <div className="text-[10px] font-bold uppercase tracking-wider text-white/55">
            Audit events
          </div>
          <div className="mt-1 font-mono text-sm font-extrabold tabular-nums text-[#ff7b80]">
            {totalActions}
          </div>
        </div>
      </div>

      <div className="relative mt-3 min-h-[190px] flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={
            mode === 'team'
              ? 'Horizontal bar chart showing active staff and window actions per role'
              : 'Horizontal bar chart comparing contract value and collections by top client'
          }
        >
          <Bar data={mode === 'team' ? teamData : clientData} options={horizontalOptions} />
        </div>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[10px] text-white/55">
        {mode === 'team' ? (
          <>
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#ef3b3f]" />
                Actions
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#3b82f6]" />
                Active users
              </span>
            </span>
            <span className="truncate text-white/60">
              {topActors.length > 0
                ? `Top: ${topActors
                    .slice(0, 2)
                    .map((a) => `${a.actor_name} (${a.actions})`)
                    .join(' · ')}`
                : 'No operator activity in window'}
            </span>
          </>
        ) : (
          <>
            <span className="inline-flex items-center gap-3">
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#ef3b3f]" />
                Contract
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-[#10b981]" />
                Collected
              </span>
            </span>
            <span className="text-white/60">{topClients.length} clients tracked</span>
          </>
        )}
      </div>
    </div>
  )
}
