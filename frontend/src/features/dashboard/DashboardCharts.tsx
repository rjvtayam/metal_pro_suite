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
  ComparisonBucketPointOut,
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

/** Shared dark tooltip theme — lifted off #141519 panels with circular color dots. */
const TOOLTIP_STYLE = {
  backgroundColor: 'rgba(18, 20, 26, 0.96)',
  titleColor: '#ffffff',
  bodyColor: '#e4e4e7',
  borderColor: 'rgba(255, 255, 255, 0.14)',
  borderWidth: 1,
  cornerRadius: 10,
  padding: 10,
  boxPadding: 5,
  boxWidth: 7,
  boxHeight: 7,
  usePointStyle: true,
  caretSize: 5,
  caretPadding: 8,
  titleMarginBottom: 6,
  titleFont: { family: MONO, size: 10, weight: 'bold' as const },
  bodyFont: { family: SANS, size: 11.5 },
}

/** #rrggbb → rgba() so series hexes can drive transparent gradient fills. */
function withAlpha(hex: string, alpha: number): string {
  const v = hex.replace('#', '')
  const full = v.length === 3 ? v.replace(/./g, (c) => c + c) : v
  const n = parseInt(full, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Vertical area gradient with configurable top opacity. */
function areaGradient(chart: ChartJS, color: string, peakAlpha = 0.16): string | CanvasGradient {
  const { ctx, chartArea } = chart
  // A zero-sized container reports a non-finite chartArea on the first pass.
  if (!chartArea || !Number.isFinite(chartArea.bottom) || !Number.isFinite(chartArea.top)) {
    return 'transparent'
  }
  const g = ctx.createLinearGradient(0, chartArea.bottom, 0, chartArea.top)
  g.addColorStop(0, withAlpha(color, 0))
  g.addColorStop(1, withAlpha(color, peakAlpha))
  return g
}

/** Horizontal gradient for dark HUD bars. */
function horizontalGradient(chart: ChartJS, from: string, to: string): string | CanvasGradient {
  const { ctx, chartArea } = chart
  if (!chartArea || !Number.isFinite(chartArea.left) || !Number.isFinite(chartArea.right)) {
    return to
  }
  const g = ctx.createLinearGradient(chartArea.left, 0, chartArea.right, 0)
  g.addColorStop(0, from)
  g.addColorStop(1, to)
  return g
}

type RadarScaleLike = {
  xCenter: number
  yCenter: number
  getPointPositionForValue: (index: number, value: number) => { x: number; y: number }
}

/** Soft vertical crosshair line that tracks the active tooltip index on line/bar charts. */
const hoverCrosshair: Plugin<'line'> = {
  id: 'hoverCrosshair',
  beforeDatasetsDraw(chart) {
    const active = chart.tooltip?.getActiveElements() ?? []
    if (active.length === 0) return
    const x = active[0].element.x
    const { top, bottom } = chart.chartArea
    const ctx = chart.ctx
    ctx.save()
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)'
    ctx.lineWidth = 1
    ctx.setLineDash([3, 3])
    ctx.beginPath()
    ctx.moveTo(x, top)
    ctx.lineTo(x, bottom)
    ctx.stroke()
    ctx.restore()
  },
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

/**
 * Decorative overlay only — it must never take the page down. During the very
 * first layout pass the radar container can still be zero-sized, which makes
 * Chart.js hand back non-finite geometry (NaN/Infinity); feeding that to
 * `createLinearGradient` throws and the error boundary replaces the whole
 * dashboard. Skip the frame instead and let Chart.js repaint once sized.
 */
function isDrawable(p: { x: number; y: number }): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y)
}

function buildSpectralRadarPlugin(axes: RadarAxis[], scaleMax: number): Plugin<'radar'> {
  return {
    id: 'radarSpectralWeb',
    beforeDatasetsDraw(chart) {
      const rScale = chart.scales.r as unknown as RadarScaleLike | undefined
      if (!rScale || axes.length === 0) return
      const { ctx } = chart
      const { xCenter: cx, yCenter: cy } = rScale
      const n = axes.length
      // Bail out before touching the canvas if the scale has no usable geometry yet.
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return
      for (let i = 0; i < n; i++) {
        if (!isDrawable(rScale.getPointPositionForValue(i, scaleMax))) return
      }

      ctx.save()

      // Concentric multi-color web rings (25%, 50%, 75%, 100%)
      const ringSteps = [0.25, 0.5, 0.75, 1]
      for (const ratio of ringSteps) {
        const val = scaleMax * ratio
        const isOuter = ratio === 1
        ctx.lineWidth = isOuter ? 1.25 : 0.9
        ctx.setLineDash(isOuter ? [4, 4] : [2, 4])
        for (let i = 0; i < n; i++) {
          const next = (i + 1) % n
          const p1 = rScale.getPointPositionForValue(i, val)
          const p2 = rScale.getPointPositionForValue(next, val)
          const g = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y)
          g.addColorStop(0, withAlpha(axes[i].color, isOuter ? 0.45 : 0.2))
          g.addColorStop(1, withAlpha(axes[next].color, isOuter ? 0.45 : 0.2))
          ctx.strokeStyle = g
          ctx.beginPath()
          ctx.moveTo(p1.x, p1.y)
          ctx.lineTo(p2.x, p2.y)
          ctx.stroke()
        }
      }

      // Color-coded radial spokes per axis
      ctx.lineWidth = 1.1
      ctx.setLineDash([2, 4])
      for (let i = 0; i < n; i++) {
        const outer = rScale.getPointPositionForValue(i, scaleMax)
        const g = ctx.createLinearGradient(cx, cy, outer.x, outer.y)
        g.addColorStop(0, withAlpha(axes[i].color, 0.14))
        g.addColorStop(1, withAlpha(axes[i].color, 0.72))
        ctx.strokeStyle = g
        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(outer.x, outer.y)
        ctx.stroke()
      }

      ctx.restore()
    },
    beforeDatasetDraw(chart, args) {
      if (args.index !== 0) return
      const rScale = chart.scales.r as unknown as RadarScaleLike | undefined
      const meta = chart.getDatasetMeta(0)
      if (!rScale || !meta?.data || meta.data.length !== axes.length) return
      const { ctx } = chart
      const { xCenter: cx, yCenter: cy } = rScale
      const pts = meta.data
      const n = pts.length
      // Same zero-size-first-layout guard as beforeDatasetsDraw.
      if (!Number.isFinite(cx) || !Number.isFinite(cy) || !pts.every(isDrawable)) return

      // Multi-color translucent sector fills radiating from center to each edge
      ctx.save()
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n
        const p1 = pts[i]
        const p2 = pts[next]
        const c1 = axes[i].color
        const c2 = axes[next].color
        const midX = (p1.x + p2.x) / 2
        const midY = (p1.y + p2.y) / 2
        const edgeGrad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y)
        edgeGrad.addColorStop(0, withAlpha(c1, 0.34))
        edgeGrad.addColorStop(1, withAlpha(c2, 0.34))

        const radialFade = ctx.createLinearGradient(cx, cy, midX, midY)
        radialFade.addColorStop(0, 'rgba(20, 21, 25, 0.04)')
        radialFade.addColorStop(0.55, withAlpha(c1, 0.16))
        radialFade.addColorStop(1, withAlpha(c2, 0.28))

        ctx.beginPath()
        ctx.moveTo(cx, cy)
        ctx.lineTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.closePath()
        ctx.fillStyle = edgeGrad
        ctx.fill()
        ctx.fillStyle = radialFade
        ctx.fill()
      }

      // Multi-color glowing perimeter edges connecting adjacent axes
      ctx.lineWidth = 2.6
      ctx.lineCap = 'round'
      ctx.lineJoin = 'round'
      for (let i = 0; i < n; i++) {
        const next = (i + 1) % n
        const p1 = pts[i]
        const p2 = pts[next]
        const grad = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y)
        grad.addColorStop(0, axes[i].color)
        grad.addColorStop(1, axes[next].color)
        ctx.shadowColor = withAlpha(axes[i].color, 0.5)
        ctx.shadowBlur = 7
        ctx.strokeStyle = grad
        ctx.beginPath()
        ctx.moveTo(p1.x, p1.y)
        ctx.lineTo(p2.x, p2.y)
        ctx.stroke()
      }
      ctx.restore()
    },
  }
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
              borderColor: 'transparent',
              backgroundColor: 'transparent',
              borderWidth: 0,
              pointBackgroundColor: axes.map((a) => a.color),
              pointBorderColor: '#ffffff',
              pointBorderWidth: 1.75,
              pointRadius: 5,
              pointHoverRadius: 7,
              fill: false,
            },
            {
              label: '100% target',
              data: axes.map(() => 100),
              borderColor: 'transparent',
              backgroundColor: 'transparent',
              borderWidth: 0,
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
              borderColor: 'transparent',
              backgroundColor: 'transparent',
              borderWidth: 0,
              pointBackgroundColor: axes.map((a) => a.color),
              pointBorderColor: '#ffffff',
              pointBorderWidth: 1.75,
              pointRadius: 4.8,
              pointHoverRadius: 7,
              fill: false,
            },
            {
              label: 'Completed',
              data: axes.map((a) => a.done),
              borderColor: '#e4e4e7',
              backgroundColor: 'rgba(255, 255, 255, 0.08)',
              borderWidth: 1.5,
              borderDash: [4, 4],
              pointRadius: 3,
              pointHoverRadius: 5,
              pointBackgroundColor: '#e4e4e7',
              pointBorderColor: SURFACE,
              pointBorderWidth: 1.2,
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
        filter: (item) => (mode === 'rate' ? item.datasetIndex === 0 : true),
        callbacks: {
          title: (items) => {
            const idx = items[0]?.dataIndex ?? 0
            return axes[idx]?.label ?? ''
          },
          labelColor: (ctx) => {
            const color =
              mode === 'counts' && ctx.datasetIndex === 1
                ? '#e4e4e7'
                : axes[ctx.dataIndex]?.color ?? '#ef3b3f'
            return {
              borderColor: color,
              backgroundColor: color,
              borderWidth: 0,
              borderRadius: 4,
            }
          },
          label: (ctx) => {
            const axis = axes[ctx.dataIndex]
            if (!axis) return ''
            const pct = axis.total > 0 ? Math.round((axis.done / axis.total) * 100) : 0
            if (mode === 'rate') {
              return ` Completion: ${pct}% (${axis.done}/${axis.total} finalized)`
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
        border: { display: false },
        grid: { display: false },
        angleLines: { display: false },
        pointLabels: {
          color: (ctx) => {
            const c = axes[ctx.index]?.color
            return c === '#64748b' ? '#cbd5e1' : (c ?? '#e8e8ec')
          },
          font: { family: SANS, size: 11, weight: 700 },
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

  const spectralRadarPlugin = buildSpectralRadarPlugin(axes, scaleMax)

  return (
    <div className="flex h-full min-h-[250px] flex-col sm:min-h-[300px]">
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
          className="relative min-h-[200px] min-w-0 flex-1 sm:min-h-[245px]"
          role="img"
          aria-label={aria}
        >
          <Radar data={data} options={options} plugins={[spectralRadarPlugin]} />
        </div>
      </div>

      {/* footer strip: summary pills + live lowest-coverage insight */}
      <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.05] px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white/60">
          <span className="h-2.5 w-2.5 rounded-full bg-[conic-gradient(from_0deg,#64748b,#ef3b3f,#3b82f6,#10b981,#8b5cf6,#f59e0b)]" />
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
        backgroundColor: (ctx) => areaGradient(ctx.chart, s.color, 0.14),
        borderWidth: 2.3,
        tension: 0.28,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: (ctx) => (marked[ctx.dataIndex ?? -1] ? 3.5 : 0),
        pointHoverRadius: 6,
        pointBackgroundColor: s.color,
        pointBorderColor: SURFACE,
        pointBorderWidth: 1.5,
        pointHoverBackgroundColor: s.color,
        pointHoverBorderColor: '#ffffff',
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
      backgroundColor: withAlpha(s.color, 0.88),
      hoverBackgroundColor: s.color,
      borderColor: SURFACE,
      borderWidth: 1,
      borderRadius: 4,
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
      padding: { top: 28, right: 10, bottom: 2, left: 2 },
    },
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 650 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          labelColor: (ctx) => {
            const c = series[ctx.datasetIndex]?.color ?? '#ef3b3f'
            return { borderColor: c, backgroundColor: c, borderWidth: 0, borderRadius: 4 }
          },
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
      padding: { top: 28, right: 10, bottom: 2, left: 2 },
    },
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 500 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          labelColor: (ctx) => {
            const c = series[ctx.datasetIndex]?.color ?? '#ef3b3f'
            return { borderColor: c, backgroundColor: c, borderWidth: 0, borderRadius: 4 }
          },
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
    <div className="flex h-full min-h-[250px] flex-col sm:min-h-[300px]">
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
              className={`relative overflow-hidden rounded-xl border px-2.5 py-1.5 text-left transition sm:px-3 sm:py-2 ${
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
      <div className="relative mt-2 min-h-[165px] flex-1 sm:min-h-[195px]">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={`${mode === 'cumulative' ? 'Cumulative' : 'Daily'} records over the last ${dayLabels.length} days: ${summary}`}
        >
          {mode === 'cumulative' ? (
            <Line data={lineData} options={lineOptions} plugins={[hoverCrosshair, todayMarker, lineGlow]} />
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
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#3b82f6', 0.24),
        borderWidth: 2.5,
        tension: 0.28,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: '#3b82f6',
        pointBorderColor: SURFACE,
        pointBorderWidth: 1.5,
        pointHoverBorderColor: '#ffffff',
        pointHoverBorderWidth: 2,
      },
      {
        label: 'Collected',
        data: cumCollected,
        borderColor: '#10b981',
        backgroundColor: (ctx) => areaGradient(ctx.chart, '#10b981', 0.24),
        borderWidth: 2.5,
        tension: 0.28,
        cubicInterpolationMode: 'monotone',
        fill: true,
        pointRadius: 3,
        pointHoverRadius: 6,
        pointBackgroundColor: '#10b981',
        pointBorderColor: SURFACE,
        pointBorderWidth: 1.5,
        pointHoverBorderColor: '#ffffff',
        pointHoverBorderWidth: 2,
      },
    ],
  }

  const barData: ChartData<'bar'> = {
    labels: dayLabels,
    datasets: [
      {
        label: 'Billed (Net)',
        data: dailyBilledNum,
        backgroundColor: 'rgba(59, 130, 246, 0.88)',
        hoverBackgroundColor: '#3b82f6',
        borderRadius: 4,
        maxBarThickness: 16,
      },
      {
        label: 'Collected',
        data: dailyCollectedNum,
        backgroundColor: 'rgba(16, 185, 129, 0.88)',
        hoverBackgroundColor: '#10b981',
        borderRadius: 4,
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
        labelColor: (ctx: { datasetIndex: number }) => {
          const c = ctx.datasetIndex === 0 ? '#3b82f6' : '#10b981'
          return { borderColor: c, backgroundColor: c, borderWidth: 0, borderRadius: 4 }
        },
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
    <div className="flex h-full min-h-[250px] flex-col sm:min-h-[300px]">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-white/55 sm:gap-1.5 sm:text-[10px]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#3b82f6] sm:h-2 sm:w-2" />
            Billed
          </div>
          <div className="mt-1 truncate font-mono text-xs font-extrabold tabular-nums text-white sm:text-sm">
            {formatCurrency(centsToString(billedCents))}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-white/55 sm:gap-1.5 sm:text-[10px]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#10b981] sm:h-2 sm:w-2" />
            Collected
          </div>
          <div className="mt-1 truncate font-mono text-xs font-extrabold tabular-nums text-emerald-300 sm:text-sm">
            {formatCurrency(centsToString(collectedCents))}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="truncate text-[9px] font-bold uppercase tracking-wider text-white/55 sm:text-[10px]">
            Window delta
          </div>
          <div
            className={`mt-1 truncate font-mono text-xs font-extrabold tabular-nums sm:text-sm ${
              gapCents > 0n ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {gapCents >= 0n ? '+' : '-'}
            {formatCurrency(centsToString(gapCents >= 0n ? gapCents : -gapCents))}
          </div>
        </div>
      </div>

      <div className="relative mt-2.5 min-h-[165px] flex-1 sm:mt-3 sm:min-h-[190px]">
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
              plugins={[hoverCrosshair, lineGlow]}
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
  fabricator: 'Fabricator',
  viewer: 'Fabricator',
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
        backgroundColor: (ctx) => horizontalGradient(ctx.chart, '#b3141b', '#ff5a60'),
        hoverBackgroundColor: '#ef3b3f',
        borderRadius: 999,
        borderSkipped: false,
        barThickness: 9,
      },
      {
        label: 'Active staff',
        data: roleCounts.map((r) => r.active),
        backgroundColor: (ctx) => horizontalGradient(ctx.chart, '#2563eb', '#60a5fa'),
        hoverBackgroundColor: '#3b82f6',
        borderRadius: 999,
        borderSkipped: false,
        barThickness: 9,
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
        backgroundColor: (ctx) => horizontalGradient(ctx.chart, '#b3141b', '#ff5a60'),
        hoverBackgroundColor: '#ef3b3f',
        borderRadius: 999,
        borderSkipped: false,
        barThickness: 9,
      },
      {
        label: 'Collected',
        data:
          topClients.length > 0
            ? topClients.map((c) => Number(toCents(c.collected_amount)) / 100)
            : [0],
        backgroundColor: (ctx) => horizontalGradient(ctx.chart, '#059669', '#34d399'),
        hoverBackgroundColor: '#10b981',
        borderRadius: 999,
        borderSkipped: false,
        barThickness: 9,
      },
    ],
  }

  const horizontalBarDecor: Plugin<'bar'> = {
    id: 'horizontalBarDecor',
    beforeDatasetsDraw(chart) {
      const { ctx, chartArea } = chart
      const meta = chart.getDatasetMeta(0)
      if (!chartArea || !meta?.data) return
      ctx.save()
      ctx.fillStyle = 'rgba(255, 255, 255, 0.035)'
      for (const el of meta.data) {
        const y = el.y
        const h = 8
        ctx.beginPath()
        ctx.roundRect(chartArea.left, y - h / 2, chartArea.width, h, 4)
        ctx.fill()
      }
      ctx.restore()
    },
    afterDatasetsDraw(chart) {
      const { ctx, chartArea } = chart
      if (!chartArea) return
      ctx.save()
      ctx.font = `600 9.5px ${MONO}`
      ctx.textBaseline = 'middle'
      ctx.textAlign = 'left'
      chart.data.datasets.forEach((ds, dIdx) => {
        const meta = chart.getDatasetMeta(dIdx)
        meta.data.forEach((el, idx) => {
          const raw = Number(ds.data[idx] ?? 0)
          if (!Number.isFinite(raw) || raw <= 0) return
          const label = mode === 'clients' ? formatAxisPeso(raw) : String(raw)
          const tx = Math.min(chartArea.right + 6, el.x + 6)
          ctx.fillStyle = dIdx === 0 ? '#fca5a5' : mode === 'team' ? '#93c5fd' : '#6ee7b7'
          ctx.fillText(label, tx, el.y)
        })
      })
      ctx.restore()
    },
  }

  const horizontalOptions: ChartOptions<'bar'> = {
    indexAxis: 'y',
    responsive: true,
    maintainAspectRatio: false,
    layout: {
      padding: { top: 4, right: 42, bottom: 2, left: 2 },
    },
    interaction: { mode: 'index', intersect: false },
    animation: REDUCED_MOTION ? false : { duration: 550 },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          labelColor: (ctx) => {
            const c =
              ctx.datasetIndex === 0 ? '#ef3b3f' : mode === 'team' ? '#3b82f6' : '#10b981'
            return { borderColor: c, backgroundColor: c, borderWidth: 0, borderRadius: 4 }
          },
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
    <div className="flex h-full min-h-[250px] flex-col sm:min-h-[300px]">
      <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="truncate text-[9px] font-bold uppercase tracking-wider text-white/55 sm:text-[10px]">
            Active accounts
          </div>
          <div className="mt-1 font-mono text-xs font-extrabold tabular-nums text-white sm:text-sm">
            {activeUsers}/{totalUsers}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="truncate text-[9px] font-bold uppercase tracking-wider text-white/55 sm:text-[10px]">
            Active in window
          </div>
          <div className="mt-1 font-mono text-xs font-extrabold tabular-nums text-blue-300 sm:text-sm">
            {activeInWindow} {activeInWindow === 1 ? 'user' : 'users'}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.035] px-2 py-1.5 sm:px-3 sm:py-2">
          <div className="truncate text-[9px] font-bold uppercase tracking-wider text-white/55 sm:text-[10px]">
            Audit events
          </div>
          <div className="mt-1 font-mono text-xs font-extrabold tabular-nums text-[#ff7b80] sm:text-sm">
            {totalActions}
          </div>
        </div>
      </div>

      <div className="relative mt-2.5 min-h-[165px] flex-1 sm:mt-3 sm:min-h-[190px]">
        <div
          className="absolute inset-0"
          role="img"
          aria-label={
            mode === 'team'
              ? 'Horizontal bar chart showing active staff and window actions per role'
              : 'Horizontal bar chart comparing contract value and collections by top client'
          }
        >
          <Bar
            data={mode === 'team' ? teamData : clientData}
            options={horizontalOptions}
            plugins={[horizontalBarDecor]}
          />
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
                    .map((a) => `${a.actor_name === 'Viewer' ? 'Fabricator' : a.actor_name} (${a.actions})`)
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

export type ComparisonMetric = 'billed' | 'collected' | 'contracted' | 'documents'

const METRIC_THEME: Record<
  ComparisonMetric,
  { label: string; color: string; isCurrency: boolean }
> = {
  billed: { label: 'Billed (Net)', color: '#3b82f6', isCurrency: true },
  collected: { label: 'Payments Collected', color: '#10b981', isCurrency: true },
  contracted: { label: 'Accepted Contracts', color: '#ef3b3f', isCurrency: true },
  documents: { label: 'Operational Documents', color: '#8b5cf6', isCurrency: false },
}

/**
 * Dual-period bar chart comparing aligned buckets (Mon-Sun, W1-W5, Jan-Dec)
 * for Current vs Previous period across Week, Month, and Year granularities.
 */
export function PeriodComparisonChart({
  buckets,
  metric,
  currentLabel,
  previousLabel,
  loading,
}: {
  buckets: ComparisonBucketPointOut[]
  metric: ComparisonMetric
  currentLabel: string
  previousLabel: string
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton-dark h-[260px] w-full rounded-xl" />
  }

  const theme = METRIC_THEME[metric]
  const labels = buckets.map((b) => b.label)

  const curValues = buckets.map((b) => {
    if (metric === 'billed') return Number(toCents(b.current_billed)) / 100
    if (metric === 'collected') return Number(toCents(b.current_collected)) / 100
    if (metric === 'contracted') return Number(toCents(b.current_contracted)) / 100
    return b.current_docs
  })

  const prevValues = buckets.map((b) => {
    if (metric === 'billed') return Number(toCents(b.previous_billed)) / 100
    if (metric === 'collected') return Number(toCents(b.previous_collected)) / 100
    if (metric === 'contracted') return Number(toCents(b.previous_contracted)) / 100
    return b.previous_docs
  })

  const data: ChartData<'bar'> = {
    labels,
    datasets: [
      {
        label: `Current (${currentLabel})`,
        data: curValues,
        backgroundColor: withAlpha(theme.color, 0.9),
        hoverBackgroundColor: theme.color,
        borderColor: theme.color,
        borderWidth: 1,
        borderRadius: 5,
        maxBarThickness: 22,
      },
      {
        label: `Previous (${previousLabel})`,
        data: prevValues,
        backgroundColor: 'rgba(148, 163, 184, 0.30)',
        hoverBackgroundColor: 'rgba(148, 163, 184, 0.48)',
        borderColor: 'rgba(203, 213, 225, 0.55)',
        borderWidth: 1,
        borderRadius: 5,
        maxBarThickness: 22,
      },
    ],
  }

  const options: ChartOptions<'bar'> = {
    responsive: true,
    maintainAspectRatio: false,
    animation: REDUCED_MOTION ? false : { duration: 420 },
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: {
        ...TOOLTIP_STYLE,
        callbacks: {
          label: (ctx) => {
            const val = Number(ctx.parsed.y ?? 0)
            const formatted = theme.isCurrency
              ? formatCurrency(val.toFixed(2))
              : String(Math.round(val))
            return `${ctx.dataset.label}: ${formatted}`
          },
          afterBody: (items) => {
            if (items.length < 2) return undefined
            const idx = items[0].dataIndex
            const cur = curValues[idx] ?? 0
            const prev = prevValues[idx] ?? 0
            const diff = cur - prev
            const sign = diff > 0 ? '+' : ''
            const diffLabel = theme.isCurrency
              ? `${diff < 0 ? '-' : sign}${formatCurrency(Math.abs(diff).toFixed(2))}`
              : `${sign}${Math.round(diff)}`
            if (prev === 0) {
              return cur > 0 ? `Delta: ${diffLabel} (NEW)` : 'Delta: 0 (flat)'
            }
            const pct = (((cur - prev) / prev) * 100).toFixed(1)
            const pctSign = Number(pct) > 0 ? '+' : ''
            return `Delta: ${diffLabel} (${pctSign}${pct}%)`
          },
        },
      },
    },
    scales: {
      x: {
        grid: { display: false },
        border: { color: 'rgba(255, 255, 255, 0.10)' },
        ticks: {
          color: 'rgba(255, 255, 255, 0.65)',
          font: { family: MONO, size: 10 },
          maxRotation: 0,
        },
      },
      y: {
        beginAtZero: true,
        grid: { color: 'rgba(255, 255, 255, 0.06)' },
        border: { display: false },
        ticks: {
          color: 'rgba(255, 255, 255, 0.55)',
          font: { family: MONO, size: 10 },
          precision: theme.isCurrency ? undefined : 0,
          callback: (val) => (theme.isCurrency ? formatAxisPeso(val) : String(val)),
        },
      },
    },
  }

  return (
    <div className="flex flex-col">
      <div className="relative h-[190px] w-full sm:h-[240px]">
        <Bar data={data} options={options} />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-3 font-mono text-[10px] text-white/60">
        <span className="inline-flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5 text-white/85">
            <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: theme.color }} />
            Current · {currentLabel}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm border border-slate-300/60 bg-slate-400/35" />
            Previous · {previousLabel}
          </span>
        </span>
        <span className="text-white/45">{theme.label}</span>
      </div>
    </div>
  )
}
