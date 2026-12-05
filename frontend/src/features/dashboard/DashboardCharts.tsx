/**
 * Dashboard analytics — Chart.js + SVG gauges, light theme matching the
 * reference bento design (white cards, soft grid, white tooltips).
 *
 *  * FlowChart  — cumulative "this period" (blue gradient area) vs the
 *    previous equal-length period (amber dashed), with a hover crosshair.
 *  * TimeChart  — jagged per-day record counts (the "Time View" panel).
 *  * ModuleBars — stacked rounded bars per day + side legend with totals.
 *  * DonutGauge / StatGauge / MiniRing — pure-SVG ring gauges for the
 *    KPI cards (portfolio split, period deltas, module coverage).
 *
 * DashboardPage refetches every 15 s; reduced-motion users get static
 * charts. All money shown here is pre-formatted by the caller.
 */
import {
  Chart as ChartJS,
  BarController,
  BarElement,
  CategoryScale,
  Filler,
  LineElement,
  LinearScale,
  PointElement,
  Tooltip,
} from 'chart.js'
import { Bar, Line } from 'react-chartjs-2'
import type { ChartData, ChartOptions, Plugin } from 'chart.js'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarController,
  BarElement,
  Filler,
  Tooltip,
)

const MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shared light tooltip theme — white sheet with a hairline, like the reference. */
const TOOLTIP_LIGHT = {
  backgroundColor: '#ffffff',
  titleColor: '#111827',
  bodyColor: '#374151',
  borderColor: '#e5e7eb',
  borderWidth: 1,
  cornerRadius: 10,
  padding: 10,
  boxPadding: 4,
  titleFont: { family: MONO, size: 10, weight: 'bold' as const },
  bodyFont: { family: MONO, size: 11 },
}

const AXIS_TICK = '#9ca3af'
const GRID = '#eef0f4'

/** #rrggbb → rgba() so series hexes can drive transparent gradient fills. */
function withAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  const full = v.length === 3 ? v.replace(/./g, (c) => c + c) : v
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Vertical area gradient: colour at the top, fading to the baseline. */
function areaGradient(chart: ChartJS, color: string, alpha: number): string | CanvasGradient {
  const { ctx, chartArea } = chart
  if (!chartArea) return 'transparent'
  const g = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top)
  g.addColorStop(0, withAlpha(color, 0))
  g.addColorStop(1, withAlpha(color, alpha))
  return g
}

/* ---------------------------------------------------------- line charts */

/** Hover crosshair — a hairline dropped through the active index. */
const crosshair: Plugin<'line'> = {
  id: 'crosshair',
  afterDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements() ?? []
    if (!active.length) return
    const x = active[0].element.x
    const { top, bottom } = chart.chartArea
    const ctx = chart.ctx
    ctx.save()
    ctx.strokeStyle = '#d1d5db'
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
    ctx.stroke()
    ctx.restore()
  },
}

export function FlowChart({
  current,
  previous,
  dayLabels,
  loading,
}: {
  /** cumulative records in the selected window */
  current: number[]
  /** cumulative records in the preceding equal-length window */
  previous: number[]
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton h-full min-h-[240px] w-full rounded-xl" />
  }

  const lastIdx = dayLabels.length - 1
  const yMaxRaw = Math.max(4, ...current, ...previous)
  const yMax = yMaxRaw % 2 === 0 ? yMaxRaw : yMaxRaw + 1
  const summary = `now ${current[lastIdx]}, previous ${previous[lastIdx]}`

  const data: ChartData<'line'> = {
    labels: dayLabels,
    datasets: [
      {
        label: 'This period',
        data: current,
        borderColor: '#2563eb',
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#2563eb', 0.32),
        borderWidth: 2.5,
        tension: 0.4,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: 0,
        pointHoverRadius: 5,
        pointBackgroundColor: '#2563eb',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
      },
      {
        label: 'Previous period',
        data: previous,
        borderColor: '#f59e0b',
        backgroundColor: 'transparent',
        borderWidth: 2,
        borderDash: [6, 5],
        tension: 0.4,
        cubicInterpolationMode: 'monotone',
        fill: false,
        pointRadius: 0,
        pointHoverRadius: 4,
        pointBackgroundColor: '#f59e0b',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
      },
    ],
  }

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 700 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_LIGHT,
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y}`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9 },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 7,
        },
      },
      y: {
        beginAtZero: true,
        max: yMax,
        grid: { color: GRID },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9.5 },
          stepSize: yMax / 2,
          precision: 0,
        },
      },
    },
  }

  return (
    <div className="flex h-full min-h-[240px] flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`Cumulative records over ${dayLabels.length} days: ${summary}`}
        >
          <Line data={data} options={options} plugins={[crosshair]} />
        </div>
      </div>
    </div>
  )
}

export function TimeChart({
  values,
  dayLabels,
  loading,
}: {
  /** records created per day in the window */
  values: number[]
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton h-full min-h-[240px] w-full rounded-xl" />
  }

  const total = values.reduce((n, v) => n + v, 0)

  const data: ChartData<'line'> = {
    labels: dayLabels,
    datasets: [
      {
        label: 'Records',
        data: values,
        borderColor: '#ef3b3f',
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#ef3b3f', 0.14),
        borderWidth: 2,
        tension: 0,
        fill: true,
        pointRadius: 2.5,
        pointHoverRadius: 5,
        pointBackgroundColor: '#ffffff',
        pointBorderColor: '#ef3b3f',
        pointBorderWidth: 1.8,
      },
    ],
  }

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 700 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_LIGHT,
        callbacks: {
          label: (ctx) => ` ${ctx.parsed.y} records`,
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9 },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 6,
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: GRID },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9 },
          precision: 0,
          maxTicksLimit: 4,
        },
      },
    },
  }

  return (
    <div className="flex h-full min-h-[240px] flex-col">
      <div className="relative min-h-0 flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`Daily records over ${dayLabels.length} days, ${total} total`}
        >
          <Line data={data} options={options} />
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ bar chart */

export type BarSeries = {
  label: string
  color: string
  /** one count per day, oldest first */
  values: number[]
}

export function ModuleBars({
  series,
  dayLabels,
  loading,
}: {
  series: BarSeries[]
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton h-full min-h-[224px] w-full rounded-xl" />
  }

  const data: ChartData<'bar'> = {
    labels: dayLabels,
    datasets: series.map((s) => ({
      label: s.label,
      data: s.values,
      backgroundColor: s.color,
      borderRadius: 4,
      borderSkipped: false,
      barPercentage: 0.72,
      categoryPercentage: 0.82,
    })),
  }

  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: REDUCED_MOTION ? false : { duration: 700 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_LIGHT,
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y}`,
        },
      },
    },
    scales: {
      x: {
        stacked: true,
        grid: { display: false },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9 },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 7,
        },
      },
      y: {
        stacked: true,
        beginAtZero: true,
        grid: { color: GRID },
        border: { display: false },
        ticks: {
          color: AXIS_TICK,
          font: { family: MONO, size: 9 },
          precision: 0,
          maxTicksLimit: 4,
        },
      },
    },
  }

  return (
    <div className="flex h-full min-h-[224px] gap-4">
      {/* stacked bars */}
      <div className="relative min-h-0 min-w-0 flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`Daily records by module: ${series
            .map((s) => `${s.label} ${s.values.reduce((n, v) => n + v, 0)}`)
            .join(', ')}`}
        >
          <Bar data={data} options={options} />
        </div>
      </div>

      {/* side legend with totals — swatch, label, big count, unit */}
      <div className="flex w-[168px] shrink-0 flex-col justify-center gap-3.5">
        {series.map((s) => (
          <div key={s.label} className="flex items-center gap-2.5">
            <span
              className="h-8 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: s.color }}
              aria-hidden
            />
            <div className="min-w-0">
              <div className="truncate text-[11px] font-medium text-steel">{s.label}</div>
              <div className="font-mono text-base font-extrabold leading-tight tabular-nums text-ink">
                {s.values.reduce((n, v) => n + v, 0)}
                <span className="ml-1 text-[11px] font-medium text-steel">recs</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

/* -------------------------------------------------------------- gauges */

/** Full donut ring — segments are drawn with rounded caps and hairline gaps. */
export function DonutGauge({
  segments,
  center,
  centerLabel,
}: {
  segments: { value: number; color: string }[]
  center: string
  centerLabel: string
}) {
  const SIZE = 124
  const R = 52
  const SW = 12
  const C = 2 * Math.PI * R
  const GAP = 14

  const total = segments.reduce((n, s) => n + Math.max(0, s.value), 0)
  const fracs = segments.map((s) => (total > 0 ? Math.max(0, s.value) / total : 0))
  /* running arc starts — computed pure, never mutated during render */
  const starts = fracs.reduce<number[]>((acc, _f, i) => {
    acc.push(i === 0 ? 0 : acc[i - 1] + fracs[i - 1] * C)
    return acc
  }, [])
  const arcs = segments.map((s, i) => {
    const frac = fracs[i]
    if (frac <= 0) return null
    const len = Math.max(frac * C - GAP, 4)
    return (
      <circle
        key={i}
        cx={SIZE / 2}
        cy={SIZE / 2}
        r={R}
        fill="none"
        stroke={s.color}
        strokeWidth={SW}
        strokeLinecap="round"
        strokeDasharray={`${len} ${Math.max(C - len, 0)}`}
        strokeDashoffset={-starts[i]}
        transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
      />
    )
  })

  return (
    <div className="relative shrink-0" style={{ width: SIZE, height: SIZE }}>
      <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
        <circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={R}
          fill="none"
          stroke="#eef0f3"
          strokeWidth={SW}
        />
        {arcs}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-mono text-[13px] font-extrabold tabular-nums text-ink">
          {center}
        </span>
        <span className="mt-0.5 text-[10px] font-medium text-steel">{centerLabel}</span>
      </span>
    </div>
  )
}

/** 270° open gauge with a `+delta` readout, label and all-time total below. */
export function StatGauge({
  delta,
  total,
  label,
  color,
}: {
  delta: number
  total: number
  label: string
  color: string
}) {
  const SIZE = 110
  const R = 42
  const SW = 9
  const C = 2 * Math.PI * R
  const track = 0.75 * C
  const pct = total > 0 ? Math.min(1, Math.max(0, delta / total)) : 0
  const value = pct * 0.75 * C

  return (
    <div className="flex flex-col items-center">
      <div className="relative" style={{ width: SIZE, height: SIZE }}>
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke="#eef0f3"
            strokeWidth={SW}
            strokeLinecap="round"
            strokeDasharray={`${track} ${C - track}`}
            transform={`rotate(135 ${SIZE / 2} ${SIZE / 2})`}
          />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={SW}
            strokeLinecap="round"
            strokeDasharray={`${value} ${Math.max(C - value, 0)}`}
            transform={`rotate(135 ${SIZE / 2} ${SIZE / 2})`}
          />
        </svg>
        <span
          className="absolute inset-0 flex items-center justify-center pb-1 font-mono text-xl font-extrabold tabular-nums"
          style={{ color }}
        >
          +{delta}
        </span>
      </div>
      <div className="mt-1 text-[11px] font-medium text-steel">{label}</div>
      <div className="font-mono text-lg font-extrabold tabular-nums text-ink">{total}</div>
    </div>
  )
}

/** Compact ring + percentage — one column of the coverage card. */
export function MiniRing({
  pct,
  color,
  label,
  count,
  sub,
}: {
  pct: number
  color: string
  label: string
  /** "3/3" style fraction */
  count: string
  sub: string
}) {
  const SIZE = 40
  const R = 15
  const SW = 5
  const C = 2 * Math.PI * R
  const value = (Math.min(100, Math.max(0, pct)) / 100) * C

  return (
    <div className="flex flex-col items-center gap-1 text-center">
      <span className="text-[11px] font-semibold text-steel">{label}</span>
      <div className="flex items-center gap-1.5">
        <svg width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} aria-hidden>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="#eef0f3" strokeWidth={SW} />
          <circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={R}
            fill="none"
            stroke={color}
            strokeWidth={SW}
            strokeLinecap="round"
            strokeDasharray={`${value} ${Math.max(C - value, 0)}`}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        </svg>
        <span className="font-mono text-lg font-extrabold tabular-nums text-ink">{pct}%</span>
      </div>
      <span className="text-[10px] text-steel">
        {count} {sub}
      </span>
    </div>
  )
}
