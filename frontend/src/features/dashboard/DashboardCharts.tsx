/**
 * Dashboard analytics — hand-rolled SVG charts (no chart library).
 *
 *  * ModuleRadar — spider-web coverage of the six pipeline modules
 *    (all records vs. completed, straight off the live queries).
 *  * FlowChart   — cumulative line comparison across inquiry, quotation,
 *    BOM and COC over the trailing 14 days.
 *
 * Both animate through the shared `.reveal.in` hooks in index.css (the radar
 * scales out from its centre, the lines draw via pathLength=100), so they
 * play when scrolled into view and land instantly under reduced motion.
 */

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

/* --------------------------------------------------------------- radar */

const RADAR = { cx: 230, cy: 120, r: 80 }
const RINGS = [0.25, 0.5, 0.75, 1]

function radarVertex(i: number, r: number): [number, number] {
  const angle = ((-90 + i * 60) * Math.PI) / 180
  return [RADAR.cx + Math.cos(angle) * r, RADAR.cy + Math.sin(angle) * r]
}

function radarPolygon(radii: number[]): string {
  return radii
    .map((r, i) => {
      const [x, y] = radarVertex(i, r)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
}

export function ModuleRadar({ axes, loading }: { axes: RadarAxis[]; loading: boolean }) {
  if (loading && axes.every((a) => a.total === 0)) {
    return <div className="skeleton h-[236px] w-full rounded-xl" />
  }

  const maxTotal = Math.max(1, ...axes.map((a) => a.total))
  const scaleMax = Math.max(4, Math.ceil(maxTotal / 2) * 2)
  const totalRadii = axes.map((a) => (a.total / scaleMax) * RADAR.r)
  const doneRadii = axes.map((a) => (a.done / scaleMax) * RADAR.r)

  return (
    <div>
      <svg
        viewBox="0 0 460 244"
        className="w-full"
        role="img"
        aria-label={`Spider chart of module coverage: ${axes
          .map((a) => `${a.label} ${a.total} total, ${a.done} completed`)
          .join('; ')}`}
      >
        {/* web rings */}
        {RINGS.map((k) => (
          <polygon
            key={k}
            points={radarPolygon(axes.map(() => k * RADAR.r))}
            fill="none"
            stroke={k === 1 ? '#d8d8de' : '#ededf0'}
            strokeWidth="1"
          />
        ))}

        {/* spokes + axis labels carrying the live counts */}
        {axes.map((a, i) => {
          const [tipX, tipY] = radarVertex(i, RADAR.r)
          const [labelX, labelY] = radarVertex(i, RADAR.r + 26)
          const anchor =
            Math.abs(labelX - RADAR.cx) < 14 ? 'middle' : labelX > RADAR.cx ? 'start' : 'end'
          return (
            <g key={a.label}>
              <line
                x1={RADAR.cx}
                y1={RADAR.cy}
                x2={tipX}
                y2={tipY}
                stroke="#e7e7ea"
                strokeWidth="1"
              />
              <text
                x={labelX}
                y={labelY - 6}
                textAnchor={anchor}
                dominantBaseline="middle"
                fontSize="10.5"
                fontWeight="700"
                fill="#0f0f14"
              >
                {a.label}
              </text>
              <text
                x={labelX}
                y={labelY + 8}
                textAnchor={anchor}
                dominantBaseline="middle"
                fontSize="12"
                fontWeight="800"
                fill={a.color}
              >
                {a.total}
              </text>
            </g>
          )
        })}

        {/* completed subset — dashed dark outline */}
        <polygon
          className="radar-shape later"
          points={radarPolygon(doneRadii)}
          fill="none"
          stroke="#141519"
          strokeWidth="1.8"
          strokeDasharray="5 4"
          strokeLinejoin="round"
        />

        {/* all records — brand-red fill */}
        <polygon
          className="radar-shape"
          points={radarPolygon(totalRadii)}
          fill="#b3141b"
          fillOpacity="0.16"
          stroke="#b3141b"
          strokeWidth="2.5"
          strokeLinejoin="round"
        />

        {/* vertex dots */}
        {totalRadii.map((r, i) => {
          const [x, y] = radarVertex(i, r)
          return (
            <circle
              key={axes[i].label}
              className="radar-dot"
              cx={x}
              cy={y}
              r="3.5"
              fill="#b3141b"
              stroke="#ffffff"
              strokeWidth="1.5"
              style={{ animationDelay: `${0.7 + i * 0.05}s`, transformOrigin: `${x}px ${y}px` }}
            />
          )
        })}
      </svg>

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

const PLOT = { left: 34, right: 446, top: 16, bottom: 164 }

function flowPoints(values: number[], yMax: number): [number, number][] {
  const step = (PLOT.right - PLOT.left) / (values.length - 1)
  return values.map((v, i) => [
    Math.round((PLOT.left + i * step) * 10) / 10,
    Math.round((PLOT.bottom - (v / yMax) * (PLOT.bottom - PLOT.top)) * 10) / 10,
  ])
}

function flowY(v: number, yMax: number): number {
  return PLOT.bottom - (v / yMax) * (PLOT.bottom - PLOT.top)
}

/**
 * Monotone cubic spline (Fritsch–Carlson) through every data point → smooth
 * cubic-bezier path that never overshoots: counts stay between neighbouring
 * values, so a step from 0 → 3 can't dip below the zero line or peak above 3.
 */
function smoothPath(pts: [number, number][]): string {
  const n = pts.length
  if (n < 2) return ''
  const dx: number[] = []
  const dy: number[] = []
  const secant: number[] = []
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1][0] - pts[i][0])
    dy.push(pts[i + 1][1] - pts[i][1])
    secant.push(dy[i] / dx[i])
  }
  // tangent at each vertex, clamped to preserve monotonicity
  const tangents: number[] = new Array(n)
  tangents[0] = secant[0]
  tangents[n - 1] = secant[n - 2]
  for (let i = 1; i < n - 1; i++) {
    if (secant[i - 1] * secant[i] <= 0) {
      tangents[i] = 0
    } else {
      const w1 = 2 * dx[i] + dx[i - 1]
      const w2 = dx[i] + 2 * dx[i - 1]
      tangents[i] = (w1 + w2) / (w1 / secant[i - 1] + w2 / secant[i])
    }
  }
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i]
    const c1x = pts[i][0] + h / 3
    const c1y = pts[i][1] + (tangents[i] * h) / 3
    const c2x = pts[i + 1][0] - h / 3
    const c2y = pts[i + 1][1] - (tangents[i + 1] * h) / 3
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${pts[i + 1][0]},${pts[i + 1][1]}`
  }
  return d
}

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

  const yMaxRaw = Math.max(4, ...series.flatMap((s) => s.values))
  const yMax = yMaxRaw % 2 === 0 ? yMaxRaw : yMaxRaw + 1
  const ticks = [0, yMax / 2, yMax]
  const ptsBySeries = series.map((s) => flowPoints(s.values, yMax))
  const lastIdx = dayLabels.length - 1
  const todayX = ptsBySeries[0][lastIdx][0]
  const summary = series.map((s) => `${s.label} ${s.values[lastIdx]}`).join(', ')

  return (
    <div>
      <svg
        viewBox="0 0 460 200"
        className="w-full"
        role="img"
        aria-label={`Cumulative records over the last ${dayLabels.length} days: ${summary}`}
      >
        {/* horizontal gridlines + y labels */}
        {ticks.map((t) => (
          <g key={t}>
            <line
              x1={PLOT.left}
              x2={PLOT.right}
              y1={flowY(t, yMax)}
              y2={flowY(t, yMax)}
              stroke="#ececef"
              strokeWidth="1"
            />
            <text
              x={PLOT.left - 8}
              y={flowY(t, yMax)}
              textAnchor="end"
              dominantBaseline="middle"
              fontSize="9.5"
              fill="#8a8b8f"
            >
              {t}
            </text>
          </g>
        ))}

        {/* today marker */}
        <line
          x1={todayX}
          x2={todayX}
          y1={PLOT.top}
          y2={PLOT.bottom}
          stroke="#b3141b"
          strokeOpacity="0.4"
          strokeWidth="1"
          strokeDasharray="3 4"
        />

        {/* day labels (every other day) */}
        {dayLabels.map((label, i) =>
          i % 2 === 0 ? (
            <text
              key={i}
              x={ptsBySeries[0][i][0]}
              y={187}
              textAnchor="middle"
              fontSize="9"
              fill="#8a8b8f"
            >
              {label}
            </text>
          ) : null,
        )}

        {/* one smooth line + step dots per module */}
        {series.map((s, si) => {
          const pts = ptsBySeries[si]
          return (
            <g key={s.label}>
              <path
                d={smoothPath(pts)}
                pathLength={100}
                fill="none"
                stroke={s.color}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="line-draw"
                style={{ animationDelay: `${0.15 + si * 0.18}s` }}
              />
              {pts.map(([x, y], i) => {
                const rose = i > 0 && s.values[i] !== s.values[i - 1]
                if (!rose && i !== lastIdx) return null
                return (
                  <circle
                    key={i}
                    className="chart-dot"
                    cx={x}
                    cy={y}
                    r="3.2"
                    fill={s.color}
                    stroke="#ffffff"
                    strokeWidth="1.4"
                    style={{
                      animationDelay: `${0.55 + i * 0.04}s`,
                      transformOrigin: `${x}px ${y}px`,
                    }}
                  />
                )
              })}
            </g>
          )
        })}
      </svg>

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
