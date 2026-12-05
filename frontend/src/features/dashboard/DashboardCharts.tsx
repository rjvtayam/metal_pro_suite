/**
 * Dashboard analytics — Chart.js (react-chartjs-2).
 *
 *  * ModuleRadar — spider-web coverage of the six pipeline modules
 *    (all records vs. completed, straight off the live queries).
 *  * FlowChart   — cumulative line comparison across inquiry, quotation,
 *    BOM and COC over the trailing 14 days.
 *
 * Both are live: DashboardPage refetches every 15 s and Chart.js re-renders
 * with its built-in transitions. Hover gives index tooltips (every series at
 * the hovered day / module) in the dark METAL PRO tooltip theme; the custom
 * HTML legends below keep the live totals. The radar draws its per-axis
 * counts in each axis colour via a small plugin, and reduced-motion users
 * get static charts.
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
import type { ChartData, ChartOptions, Plugin } from 'chart.js'

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  RadialLinearScale,
  Filler,
  Tooltip,
)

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

const REDUCED_MOTION =
  typeof window !== 'undefined' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** Shared dark tooltip theme — matches the #141519 command bars. */
const TOOLTIP_STYLE = {
  backgroundColor: '#141519',
  titleColor: '#ffffff',
  bodyColor: '#e4e4e7',
  borderColor: 'rgba(179,20,27,0.45)',
  borderWidth: 1,
  cornerRadius: 10,
  padding: 10,
  boxPadding: 4,
  titleFont: { family: MONO, size: 10, weight: 'bold' as const },
  bodyFont: { family: MONO, size: 11 },
}

/* --------------------------------------------------------------- radar */

export function ModuleRadar({ axes, loading }: { axes: RadarAxis[]; loading: boolean }) {
  if (loading && axes.every((a) => a.total === 0)) {
    return <div className="skeleton h-[236px] w-full rounded-xl" />
  }

  const maxTotal = Math.max(1, ...axes.map((a) => a.total))
  const scaleMax = Math.max(4, Math.ceil(maxTotal / 2) * 2)

  const data: ChartData<'radar'> = {
    labels: axes.map((a) => a.label),
    datasets: [
      {
        label: 'All records',
        data: axes.map((a) => a.total),
        borderColor: '#b3141b',
        backgroundColor: 'rgba(179, 20, 27, 0.16)',
        borderWidth: 2.5,
        pointBackgroundColor: '#b3141b',
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.5,
        pointRadius: 3.5,
        pointHoverRadius: 5.5,
        fill: true,
      },
      {
        label: 'Completed',
        data: axes.map((a) => a.done),
        borderColor: '#141519',
        backgroundColor: 'transparent',
        borderWidth: 1.8,
        borderDash: [5, 4],
        pointRadius: 0,
        pointHoverRadius: 4,
        pointBackgroundColor: '#141519',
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
        grid: {
          color: (ctx) => (ctx.tick.value === scaleMax ? '#d8d8de' : '#ededf0'),
        },
        angleLines: { color: '#e7e7ea' },
        pointLabels: {
          color: '#0f0f14',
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
    <div>
      <div className="h-[244px]" role="img" aria-label={aria}>
        <Radar data={data} options={options} plugins={[axisCounts]} />
      </div>

      {/* legend */}
      <div className="mt-1 flex items-center gap-4 text-[11px] font-semibold text-steel">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#b3141b]/25 ring-1 ring-[#b3141b]" />
          All records
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[#141519]" />
          Completed
        </span>
        <span className="ml-auto text-[10px] font-bold uppercase tracking-wider text-steel/70">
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
  /** day-of-month label per value index (oldest first) */
  dayLabels: string[]
  loading: boolean
}) {
  if (loading) {
    return <div className="skeleton h-[236px] w-full rounded-xl" />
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
        backgroundColor: s.color,
        borderWidth: 2.2,
        tension: 0.35,
        cubicInterpolationMode: 'monotone',
        pointRadius: (ctx) => (marked[ctx.dataIndex ?? -1] ? 3.2 : 0),
        pointHoverRadius: 5,
        pointBackgroundColor: s.color,
        pointBorderColor: '#ffffff',
        pointBorderWidth: 1.4,
        fill: false,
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
          color: '#8a8b8f',
          font: { family: MONO, size: 9 },
          maxRotation: 0,
          autoSkip: true,
          maxTicksLimit: 7,
        },
      },
      y: {
        beginAtZero: true,
        max: yMax,
        grid: { color: '#ececef' },
        border: { display: false },
        ticks: {
          color: '#8a8b8f',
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
      ctx.strokeStyle = 'rgba(179,20,27,0.4)'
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
    <div>
      <div
        className="h-[200px]"
        role="img"
        aria-label={`Cumulative records over the last ${dayLabels.length} days: ${summary}`}
      >
        <Line data={data} options={options} plugins={[todayMarker]} />
      </div>

      {/* legend with live totals */}
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] font-semibold text-steel">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.color }} />
            {s.label}
            <span className="font-bold tabular-nums text-ink">{s.values[lastIdx]}</span>
          </span>
        ))}
      </div>
    </div>
  )
}
