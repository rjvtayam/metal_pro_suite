/**
 * Dashboard analytics — Chart.js (react-chartjs-2), dark HUD theme.
 *
 *  * FlowChart   — a KPI legend strip (dot + label + live total per series)
 *    over a gradient-filled cumulative line chart with neon-glow strokes
 *    and hollow ringed points, across the trailing 14 days.
 *  * ModuleRadar — dotted-grid spider chart beside a per-module coverage
 *    readout panel (swatch + done/total + progress bar per module), with
 *    boxed series chips and scale readout underneath.
 *
 * Both cards flex-fill: the chart canvas grows to the card's stretched
 * height so no dead space is left at the bottom. DashboardPage refetches
 * every 15 s and Chart.js re-renders with its built-in transitions. Hover
 * gives index tooltips in the dark METAL PRO tooltip theme, and
 * reduced-motion users get static charts.
 */
import {
  Chart as ChartJS,
  CategoryScale,
  Filler,
  LinearScale,
  LineElement,
  PointElement,
  RadialLinearScale,
  Tooltip,
} from 'chart.js'
import { Line, Radar } from 'react-chartjs-2'
import type { BorderOptions, ChartData, ChartOptions, Plugin } from 'chart.js'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  RadialLinearScale,
  Filler,
  Tooltip,
)

/**
 * Chart.js 4.x omits `border` from `RadialLinearScaleOptions` even though the
 * runtime radar scale reads `options.border` for its rings (the shared `scale`
 * defaults define `border: { dash: [] } }`). Reopen the option so the dotted
 * radar grid type-checks; cartesian scales already declare the same member.
 */
declare module 'chart.js' {
  interface CoreScaleOptions {
    border?: BorderOptions
  }
}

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
}

const MONO =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace'

/** card surface of .tech-card-dark — hollow point centres read as the panel */
const SURFACE = '#141519'

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shared dark tooltip theme — lifted off the #141519 panels with a brand edge. */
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
  bodyFont: { family: MONO, size: 11 },
}

/** #rrggbb → rgba() so series hexes can drive transparent gradient fills. */
function withAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  const full = v.length === 3 ? v.replace(/./g, (c) => c + c) : v
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Vertical area gradient: full colour at the top, fading to the baseline. */
function areaGradient(chart: ChartJS, color: string): string | CanvasGradient {
  const { ctx, chartArea } = chart
  if (!chartArea) return 'transparent'
  const g = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top)
  g.addColorStop(0, withAlpha(color, 0))
  g.addColorStop(1, withAlpha(color, 0.3))
  return g
}

/** Neon glow on dataset strokes — the HUD signature. Balanced save/restore. */
const lineGlow: Plugin<'line'> = {
  id: 'datasetGlow',
  beforeDatasetDraw(chart, args) {
    const ctx = chart.ctx
    ctx.save()
    const border = chart.data.datasets[args.index]?.borderColor
    if (typeof border === 'string') {
      ctx.shadowColor = withAlpha(border, 0.5)
      ctx.shadowBlur = 7
    }
  },
  afterDatasetDraw(chart) {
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
      ctx.shadowColor = withAlpha(border, 0.45)
      ctx.shadowBlur = 6
    }
  },
  afterDatasetDraw(chart) {
    chart.ctx.restore()
  },
}

/* --------------------------------------------------------------- radar */

export function ModuleRadar({ axes, loading }: { axes: RadarAxis[]; loading: boolean }) {
  if (loading && axes.every((a) => a.total === 0)) {
    return <div className="skeleton-dark h-full min-h-[260px] w-full rounded-xl" />
  }

  const maxTotal = Math.max(1, ...axes.map((a) => a.total))
  const scaleMax = Math.max(4, Math.ceil(maxTotal / 2) * 2)
  const sumTotal = axes.reduce((n, a) => n + a.total, 0)
  const sumDone = axes.reduce((n, a) => n + a.done, 0)

  const data: ChartData<'radar'> = {
    labels: axes.map((a) => a.label),
    datasets: [
      {
        label: 'All records',
        data: axes.map((a) => a.total),
        borderColor: '#ef3b3f',
        backgroundColor: 'rgba(239, 59, 63, 0.2)',
        borderWidth: 2.5,
        pointBackgroundColor: SURFACE,
        pointBorderColor: '#ef3b3f',
        pointBorderWidth: 2,
        pointRadius: 3.5,
        pointHoverRadius: 5.5,
        fill: true,
      },
      {
        label: 'Completed',
        data: axes.map((a) => a.done),
        borderColor: '#f4f4f6',
        backgroundColor: 'transparent',
        borderWidth: 1.6,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 4,
        pointBackgroundColor: '#f4f4f6',
        fill: false,
      },
    ],
  }

  const options: ChartOptions<'radar'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: REDUCED_MOTION ? false : { duration: 700 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.r}`,
        },
      },
    },
    scales: {
      r: {
        min: 0,
        max: scaleMax,
        ticks: {
          display: false,
          stepSize: scaleMax / 4,
          backdropColor: 'transparent',
        },
        /* dotted rings + dotted spokes — the reference radar grid */
        border: { dash: [2, 4] },
        grid: {
          color: (ctx) =>
            ctx.tick.value === scaleMax ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.16)',
        },
        angleLines: { color: 'rgba(255,255,255,0.18)', borderDash: [2, 4] },
        pointLabels: {
          color: '#e8e8ec',
          font: { family: MONO, size: 10.5, weight: 'bold' },
          /* snug to the polygon — the counts live in the readout panel */
          padding: 14,
        },
      },
    },
  }

  const aria = `Spider chart of module coverage: ${axes
    .map((a) => `${a.label} ${a.total} total, ${a.done} completed`)
    .join('; ')}`

  return (
    <div className="flex h-full min-h-[260px] flex-col">
      <div className="flex min-h-0 flex-1 gap-3">
        {/* per-module coverage readout */}
        <div className="flex w-[188px] shrink-0 flex-col rounded-xl border border-white/10 bg-white/[0.03] px-3 py-3">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/40">
              Coverage
            </span>
            <span className="font-mono text-[10px] font-bold tabular-nums text-white/70">
              {sumDone}/{sumTotal}
            </span>
          </div>
          <div className="mt-3 flex flex-1 flex-col justify-between gap-2.5">
            {axes.map((a) => {
              const pct = a.total > 0 ? Math.round((a.done / a.total) * 100) : 0
              return (
                <div key={a.label} className={a.total === 0 ? 'opacity-45' : ''}>
                  <div className="flex items-center gap-2">
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: a.color }}
                    />
                    <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/60">
                      {a.label}
                    </span>
                    <span className="ml-auto font-mono text-[11px] font-bold tabular-nums text-white">
                      {a.done}/{a.total}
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

        {/* dotted-grid spider chart */}
        <div className="relative min-w-0 flex-1" role="img" aria-label={aria}>
          <Radar data={data} options={options} plugins={[radarGlow]} />
        </div>
      </div>

      {/* boxed series chips + scale readout */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/55">
          <span className="h-2.5 w-2.5 rounded-[3px] border-2 border-[#ef3b3f] bg-[#ef3b3f]/40" />
          All records
          <span className="font-mono text-[11px] font-bold tabular-nums text-white">
            {sumTotal}
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/55">
          <span className="h-0 w-3 border-t-2 border-dashed border-white/75" />
          Completed
          <span className="font-mono text-[11px] font-bold tabular-nums text-white">
            {sumDone}
          </span>
        </span>
        <span className="ml-auto font-mono text-[10px] font-bold uppercase tracking-wider text-white/35">
          scale 0–{scaleMax}
        </span>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------- line chart */

export function FlowChart({
  series,
  dayLabels,
  loading,
}: {
  series: FlowSeries[]
  /** short day label per value index (oldest first) */
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton-dark h-full min-h-[236px] w-full rounded-xl" />
  }

  const lastIdx = dayLabels.length - 1
  const yMaxRaw = Math.max(4, ...series.flatMap((s) => s.values))
  const yMax = yMaxRaw % 2 === 0 ? yMaxRaw : yMaxRaw + 1
  const summary = series.map((s) => `${s.label} ${s.values[lastIdx]}`).join(', ')

  const data: ChartData<'line'> = {
    labels: dayLabels,
    datasets: series.map((s) => {
      /* dots only where the count rose + the final (live) value */
      const marked = s.values.map(
        (v, i) => (i > 0 && v !== s.values[i - 1]) || i === lastIdx,
      )
      return {
        label: s.label,
        data: s.values,
        borderColor: s.color,
        backgroundColor: (ctx) => areaGradient(ctx.chart, s.color),
        borderWidth: 2.4,
        tension: 0.4,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: (ctx) => (marked[ctx.dataIndex ?? -1] ? 3.6 : 0),
        pointHoverRadius: 5.5,
        pointBackgroundColor: SURFACE,
        pointBorderColor: '#f4f4f6',
        pointBorderWidth: 1.6,
        pointHoverBorderWidth: 2,
      }
    }),
  }

  const options: ChartOptions<'line'> = {
    responsive: true,
    maintainAspectRatio: false,
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 700 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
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
          color: '#9aa0ab',
          font: { family: MONO, size: 9 },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 7,
        },
      },
      y: {
        beginAtZero: true,
        max: yMax,
        grid: { color: 'rgba(255,255,255,0.07)' },
        border: { display: false },
        ticks: {
          color: '#9aa0ab',
          font: { family: MONO, size: 9.5 },
          stepSize: yMax / 2,
          precision: 0,
        },
      },
    },
  }

  /* dashed brand-red marker on today's (last) column */
  const todayMarker: Plugin<'line'> = {
    id: 'todayMarker',
    afterDatasetsDraw(chart) {
      const xScale = chart.scales.x
      if (!xScale) return
      const x = xScale.getPixelForValue(lastIdx)
      const { top, bottom } = chart.chartArea
      const ctx = chart.ctx
      ctx.save()
      ctx.strokeStyle = 'rgba(239,59,63,0.55)'
      ctx.lineWidth = 1
      ctx.setLineDash([3, 4])
      ctx.beginPath()
      ctx.moveTo(x, top)
      ctx.lineTo(x, bottom)
      ctx.stroke()
      ctx.restore()
    },
  }

  return (
    <div className="flex h-full min-h-[236px] flex-col">
      {/* KPI legend strip — dot + label + live total, one row, never wraps */}
      <div className="flex flex-wrap overflow-hidden rounded-lg border border-white/10 bg-white/[0.03]">
        {series.map((s, i) => (
          <span
            key={s.label}
            className={`flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap px-3 py-2 ${
              i > 0 ? 'border-l border-white/10' : ''
            }`}
          >
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-full border-2"
              style={{ borderColor: s.color, backgroundColor: SURFACE }}
            />
            <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/55">
              {s.label}
            </span>
            <span className="ml-auto font-mono text-sm font-bold tabular-nums text-white">
              {s.values[lastIdx]}
            </span>
          </span>
        ))}
      </div>

      {/* the canvas grows into the card's stretched height */}
      <div className="relative mt-3 min-h-0 flex-1">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`Cumulative records over the last ${dayLabels.length} days: ${summary}`}
        >
          <Line data={data} options={options} plugins={[todayMarker, lineGlow]} />
        </div>
      </div>
    </div>
  )
}
