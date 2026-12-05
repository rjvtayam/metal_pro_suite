/**
 * Dashboard analytics — Chart.js (react-chartjs-2), dark HUD theme matching
 * the reference design: near-black panels, gradient-filled smooth curves with
 * hollow ringed points, radio-dot legends, and a dotted-grid radar with
 * boxed legend chips stacked on the left.
 *
 *  * ModuleRadar — spider-web coverage of the six pipeline modules
 *    (all records vs. completed, straight off the live queries).
 *  * FlowChart   — cumulative line comparison across inquiry, quotation,
 *    BOM and COC over the trailing 14 days.
 *
 * Both are live: DashboardPage refetches every 15 s and Chart.js re-renders
 * with its built-in transitions. Hover gives index tooltips (every series at
 * the hovered day / module) in the dark METAL PRO tooltip theme; the HTML
 * legends keep the live totals. The radar draws its per-axis counts in each
 * axis colour via a small plugin, and reduced-motion users get static charts.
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
 * defaults define `border: { dash: [] }`). Reopen the option so the dotted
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

/* --------------------------------------------------------------- radar */

export function ModuleRadar({ axes, loading }: { axes: RadarAxis[]; loading: boolean }) {
  if (loading && axes.every((a) => a.total === 0)) {
    return <div className="skeleton-dark h-[236px] w-full rounded-xl" />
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
        backgroundColor: 'rgba(239, 59, 63, 0.18)',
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
        border: { dash: [1.5, 5] },
        grid: {
          color: (ctx) =>
            ctx.tick.value === scaleMax ? 'rgba(255,255,255,0.30)' : 'rgba(255,255,255,0.13)',
        },
        angleLines: { color: 'rgba(255,255,255,0.16)', borderDash: [2, 4] },
        pointLabels: {
          color: '#e8e8ec',
          font: { family: MONO, size: 10.5, weight: 'bold' },
          /* room between the polygon and the label for the coloured count */
          padding: 22,
        },
      },
    },
  }

  /* live per-axis totals drawn in each axis colour, just outside the polygon */
  const axisCounts: Plugin<'radar'> = {
    id: 'axisCounts',
    afterDatasetsDraw(chart) {
      const scale = chart.scales.r as RadialLinearScale | undefined
      if (!scale) return
      const center = scale.getPointPosition(0, 0)
      const ctx = chart.ctx
      ctx.save()
      ctx.textBaseline = 'middle'
      for (let i = 0; i < axes.length; i++) {
        const pos = scale.getPointPosition(i, scale.drawingArea + 12)
        const dx = pos.x - center.x
        const dy = pos.y - center.y
        ctx.textAlign = Math.abs(dy) > Math.abs(dx) ? 'center' : dx > 0 ? 'left' : 'right'
        ctx.fillStyle = axes[i].color
        ctx.font = `800 12px ${MONO}`
        ctx.fillText(String(axes[i].total), pos.x, pos.y)
      }
      ctx.restore()
    },
  }

  const aria = `Spider chart of module coverage: ${axes
    .map((a) => `${a.label} ${a.total} total, ${a.done} completed`)
    .join('; ')}`

  return (
    <div className="flex gap-3">
      {/* boxed legend chips, stacked on the left */}
      <div className="flex w-[156px] shrink-0 flex-col justify-center gap-2">
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5">
          <span className="h-2.5 w-2.5 shrink-0 rounded-[3px] border-2 border-[#ef3b3f] bg-[#ef3b3f]/40" />
          <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/55">
            All records
          </span>
          <span className="ml-auto font-mono text-xs font-bold tabular-nums text-white">
            {sumTotal}
          </span>
        </div>
        <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-2.5 py-1.5">
          <span className="h-0 w-3 shrink-0 border-t-2 border-dashed border-white/75" />
          <span className="truncate text-[10px] font-bold uppercase tracking-wider text-white/55">
            Completed
          </span>
          <span className="ml-auto font-mono text-xs font-bold tabular-nums text-white">
            {sumDone}
          </span>
        </div>
        <p className="px-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white/35">
          scale 0–{scaleMax}
        </p>
      </div>

      <div className="h-[244px] min-w-0 flex-1" role="img" aria-label={aria}>
        <Radar data={data} options={options} plugins={[axisCounts]} />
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
  /** day-of-month label per value index (oldest first) */
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton-dark h-[236px] w-full rounded-xl" />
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
    <div className="relative">
      {/* radio-dot legend, top-left over the plot */}
      <div className="pointer-events-none absolute left-1 top-1 z-10 flex flex-col gap-1.5">
        {series.map((s) => (
          <span
            key={s.label}
            className="inline-flex items-center gap-2 text-[11px] font-semibold text-white/55"
          >
            <span
              className="h-2.5 w-2.5 rounded-full border-2"
              style={{ borderColor: s.color, backgroundColor: SURFACE }}
            />
            {s.label}
            <span className="font-mono font-bold tabular-nums text-white">
              {s.values[lastIdx]}
            </span>
          </span>
        ))}
      </div>

      <div
        className="h-[200px]"
        role="img"
        aria-label={`Cumulative records over the last ${dayLabels.length} days: ${summary}`}
      >
        <Line data={data} options={options} plugins={[todayMarker]} />
      </div>
    </div>
  )
}
