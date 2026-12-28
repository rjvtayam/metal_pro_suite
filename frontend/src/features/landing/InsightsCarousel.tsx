import { useEffect, useState } from 'react'
import letterhead from '../../assets/mpro_document_logo.png'
import { CountUp } from '../../shared/lib/motion'
import {
  AWARDS_PRIOR,
  AWARDS_SERIES,
  BOM_PRIOR,
  BOM_SERIES,
  COC_PRIOR,
  COC_SERIES,
  MONTH_NAMES,
  MONTHS,
  QUOTES_PRIOR,
  QUOTES_SERIES,
  TURNAROUND_PRIOR,
  TURNAROUND_SERIES,
  WAC_PRIOR,
  WAC_SERIES,
} from './landingData'

const PLOT = { left: 38, right: 462, top: 22, bottom: 166 }

/** Maps values → SVG points inside the plot box (pure, no randomness). */
function plotPoints(values: number[], min: number, max: number): [number, number][] {
  const step = (PLOT.right - PLOT.left) / (values.length - 1)
  return values.map((v, i) => {
    const x = PLOT.left + i * step
    const y = PLOT.bottom - ((v - min) / (max - min)) * (PLOT.bottom - PLOT.top)
    return [Math.round(x * 10) / 10, Math.round(y * 10) / 10]
  })
}

function yFor(v: number, min: number, max: number): number {
  return PLOT.bottom - ((v - min) / (max - min)) * (PLOT.bottom - PLOT.top)
}

/**
 * Catmull-Rom spline through every data point → smooth cubic-bezier path.
 * Endpoints are clamped to their neighbours so the curve never overshoots
 * the first/last value — the look of a professional analytics chart.
 */
function smoothPath(pts: [number, number][]): string {
  if (pts.length < 2) return ''
  let d = `M${pts[0][0]},${pts[0][1]}`
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(pts.length - 1, i + 2)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += ` C${c1x},${c1y} ${c2x},${c2y} ${p2[0]},${p2[1]}`
  }
  return d
}

/**
 * One insights card: header (title + trend badge + legend) wrapping an
 * SVG comparison chart — current year solid in brand red with a gradient
 * area, prior year as a dashed grey benchmark. The red line draws itself
 * when the parent Reveal enters the viewport (see .line-draw rules in
 * index.css); vertices pop in behind it and the end-value label fades in
 * last.
 */
export function InsightChart({
  title,
  badge,
  current,
  prior,
  min,
  max,
  yTicks,
  endLabel,
  gradId,
  ariaLabel,
  activeIdx,
  unitSuffix = '',
  kpiLabel,
  kpiValue,
  kpiSuffix = '',
}: {
  title: string
  badge: string
  current: number[]
  prior: number[]
  min: number
  max: number
  yTicks: number[]
  endLabel: string
  /** unique gradient id — two charts share one document */
  gradId: string
  ariaLabel: string
  activeIdx: number
  unitSuffix?: string
  kpiLabel: string
  kpiValue: number
  kpiSuffix?: string
}) {
  const pts = plotPoints(current, min, max)
  const priorPts = plotPoints(prior, min, max)
  const last = pts[pts.length - 1]
  const scanPt = pts[activeIdx] ?? last
  const lineD = smoothPath(pts)
  const areaD = `${lineD} L${last[0]},${PLOT.bottom} L${pts[0][0]},${PLOT.bottom} Z`
  const curVal = current[activeIdx] ?? current[current.length - 1]
  const prevVal = prior[activeIdx] ?? prior[prior.length - 1]

  return (
    <div className="tech-card lift relative flex h-full flex-col overflow-hidden rounded-2xl border border-line/80 bg-gradient-to-br from-white via-white to-[#f6f8fc] p-4 shadow-[0_14px_34px_-18px_rgba(15,23,42,0.18)] sm:p-6">
      {/* HUD top-left corner L-bracket */}
      <span
        className="pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t border-brand/45"
        aria-hidden
      />
      {/* Signature bottom-right diagonal metallic wedge */}
      <span
        className="pointer-events-none absolute bottom-0 right-0 h-5 w-12 bg-gradient-to-r from-[#b3141b] to-[#ef3b3f] opacity-85"
        style={{ clipPath: 'polygon(26% 100%, 52% 28%, 100% 0, 100% 100%)' }}
        aria-hidden
      />

      {/* letterhead strip: document logo left, trend badge right */}
      <div className="relative flex items-center justify-between gap-3">
        <img
          src={letterhead}
          alt="Metal-Pro Industrial Products and Services"
          className="h-6 w-auto"
        />
        <span className="whitespace-nowrap rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          {badge}
        </span>
      </div>
      <div className="relative mt-3 flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-extrabold tracking-tight text-ink">{title}</h3>
        <div className="flex items-center gap-3 text-[11px] font-semibold text-steel">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3.5 rounded-full bg-[#b3141b]" />
            2026
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-0 w-3.5 border-t-2 border-dashed border-[#9ca3af]" />
            2025
          </span>
        </div>
      </div>

      {/* Live telemetry counters */}
      <div className="relative mt-3.5 grid grid-cols-2 gap-3 rounded-xl border border-line/60 bg-[#f6f8fc]/90 px-3.5 py-2.5">
        <div>
          <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
            {kpiLabel}
          </div>
          <div className="mt-0.5 font-mono text-xl font-extrabold tracking-tight text-ink">
            <CountUp
              value={kpiValue}
              duration={1100}
              format={(n) => `${Math.round(n)}${kpiSuffix}`}
            />
          </div>
        </div>
        <div className="border-l border-line/60 pl-3">
          <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
            <span>{MONTH_NAMES[activeIdx]} 2026</span>
            <span className="inline-flex items-center gap-1 text-emerald-700">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
              Live
            </span>
          </div>
          <div className="mt-0.5 flex items-baseline gap-2 font-mono">
            <span className="text-xl font-extrabold tracking-tight text-brand transition-all duration-300 tabular-nums">
              {curVal}
              {unitSuffix}
            </span>
            <span className="text-[11px] font-semibold text-steel tabular-nums">
              vs {prevVal}
              {unitSuffix} (2025)
            </span>
          </div>
        </div>
      </div>

      <div className="relative mt-3">
        <svg viewBox="0 0 480 204" className="w-full" role="img" aria-label={ariaLabel}>
          <defs>
            <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#b3141b" stopOpacity="0.20" />
              <stop offset="100%" stopColor="#b3141b" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* horizontal gridlines + y labels */}
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={PLOT.left}
                x2={PLOT.right}
                y1={yFor(t, min, max)}
                y2={yFor(t, min, max)}
                stroke="#e7e7ea"
                strokeWidth="1"
              />
              <text
                x={PLOT.left - 8}
                y={yFor(t, min, max)}
                textAnchor="end"
                dominantBaseline="middle"
                fontSize={10}
                fill="#6d6e71"
              >
                {t}
              </text>
            </g>
          ))}

          {/* live sweeping vertical guide */}
          <line
            x1={scanPt[0]}
            x2={scanPt[0]}
            y1={PLOT.top}
            y2={PLOT.bottom}
            stroke="#b3141b"
            strokeWidth="1"
            strokeDasharray="3 3"
            opacity="0.35"
            className="transition-all duration-500"
          />

          {/* month labels */}
          {pts.map(([x], i) => (
            <text
              key={i}
              x={x}
              y={192}
              textAnchor="middle"
              fontSize={9.5}
              fontWeight={i === activeIdx ? 700 : 400}
              fill={i === activeIdx ? '#b3141b' : '#6d6e71'}
            >
              {MONTHS[i]}
            </text>
          ))}

          {/* gradient area under the current year */}
          <path d={areaD} fill={`url(#${gradId})`} className="chart-area" />

          {/* prior-year benchmark: dashed grey, fades in */}
          <path
            d={smoothPath(priorPts)}
            fill="none"
            stroke="#9ca3af"
            strokeWidth="2"
            strokeDasharray="6 6"
            strokeLinecap="round"
            className="chart-fade"
          />

          {/* current year: smooth brand-red line that draws itself */}
          <path
            d={lineD}
            pathLength={100}
            fill="none"
            stroke="#b3141b"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="line-draw"
          />
          {pts.map(([x, y], i) => (
            <circle
              key={i}
              cx={x}
              cy={y}
              r={i === activeIdx ? '5' : '3.5'}
              fill="#b3141b"
              stroke="#ffffff"
              strokeWidth={i === activeIdx ? '2' : '1.5'}
              className="chart-dot transition-all duration-300"
              style={{ animationDelay: `${0.25 + i * 0.115}s` }}
            />
          ))}

          {/* active telemetry halo */}
          <circle
            cx={scanPt[0]}
            cy={scanPt[1]}
            r="9"
            fill="none"
            stroke="#b3141b"
            strokeWidth="1.5"
            opacity="0.45"
            className="transition-all duration-500"
          />

          {/* end value */}
          <text
            x={last[0] - 8}
            y={last[1] - 10}
            textAnchor="end"
            fontSize={13}
            fontWeight={700}
            fill="#b3141b"
            className="chart-end"
          >
            {endLabel}
          </text>
        </svg>
      </div>

      <div className="relative mt-auto flex items-center justify-between border-t border-line/55 pt-2.5 pr-8 font-mono text-[10px] font-semibold text-steel">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
          2026 Actual vs 2025 Benchmark
        </span>
        <span className="uppercase tracking-wider text-ink/60">Live Sweep</span>
      </div>
    </div>
  )
}

type InsightCardConfig = Omit<Parameters<typeof InsightChart>[0], 'activeIdx'> & {
  shortLabel: string
}

/** One card per module the suite runs — illustrative landing-page KPIs. */
const INSIGHT_CARDS: InsightCardConfig[] = [
  {
    shortLabel: 'Awards',
    title: 'Projects awarded per month',
    badge: '▲ +61% YoY',
    current: AWARDS_SERIES,
    prior: AWARDS_PRIOR,
    min: 0,
    max: 10,
    yTicks: [0, 5, 10],
    endLabel: '9',
    gradId: 'grad-awards',
    ariaLabel:
      'Line chart comparing projects awarded per month: 2026 rises from 2 to 9 and finishes above the 2025 benchmark of 5',
    kpiLabel: '2026 YTD Awarded',
    kpiValue: 61,
    kpiSuffix: ' jobs',
  },
  {
    shortLabel: 'Quotes',
    title: 'Quotations issued per month',
    badge: '▲ +33% YoY',
    current: QUOTES_SERIES,
    prior: QUOTES_PRIOR,
    min: 0,
    max: 15,
    yTicks: [0, 5, 10, 15],
    endLabel: '12',
    gradId: 'grad-quotes',
    ariaLabel:
      'Line chart comparing quotations issued per month: 2026 climbs from 5 to 12 and stays above the 2025 benchmark that ends at 8',
    kpiLabel: '2026 YTD Quoted',
    kpiValue: 97,
    kpiSuffix: ' quotes',
  },
  {
    shortLabel: 'BOMs',
    title: 'BOM versions released',
    badge: '▲ +56% YoY',
    current: BOM_SERIES,
    prior: BOM_PRIOR,
    min: 0,
    max: 8,
    yTicks: [0, 4, 8],
    endLabel: '6',
    gradId: 'grad-bom',
    ariaLabel:
      'Line chart comparing BOM versions released per month: 2026 grows from 1 to 6, ahead of the 2025 benchmark that ends at 3',
    kpiLabel: '2026 YTD Released',
    kpiValue: 39,
    kpiSuffix: ' versions',
  },
  {
    shortLabel: 'COC',
    title: 'Certificates issued (COC)',
    badge: '▲ +43% YoY',
    current: COC_SERIES,
    prior: COC_PRIOR,
    min: 0,
    max: 6,
    yTicks: [0, 3, 6],
    endLabel: '4',
    gradId: 'grad-coc',
    ariaLabel:
      'Line chart comparing certificates of completion issued per month: 2026 rises from 1 to 4, above the 2025 benchmark that ends at 3',
    kpiLabel: '2026 YTD Issued',
    kpiValue: 30,
    kpiSuffix: ' COCs',
  },
  {
    shortLabel: 'WAC',
    title: 'Work acceptances signed (WAC)',
    badge: '▲ +47% YoY',
    current: WAC_SERIES,
    prior: WAC_PRIOR,
    min: 0,
    max: 6,
    yTicks: [0, 3, 6],
    endLabel: '4',
    gradId: 'grad-wac',
    ariaLabel:
      'Line chart comparing work acceptance certificates signed per month: 2026 climbs from 0 to 4, ahead of the 2025 benchmark that ends at 2',
    kpiLabel: '2026 YTD Signed',
    kpiValue: 22,
    kpiSuffix: ' WACs',
  },
  {
    shortLabel: 'Billing',
    title: 'Billing turnaround (days)',
    badge: '▼ 7d faster YoY',
    current: TURNAROUND_SERIES,
    prior: TURNAROUND_PRIOR,
    min: 0,
    max: 20,
    yTicks: [0, 10, 20],
    endLabel: '5d',
    gradId: 'grad-turnaround',
    ariaLabel:
      'Line chart comparing average billing turnaround in days: 2026 falls from 14 to 5 days, well below the 2025 benchmark that ends at 12',
    unitSuffix: 'd',
    kpiLabel: 'Current Run Rate',
    kpiValue: 5,
    kpiSuffix: ' days',
  },
]

/** Shortest way around the ring: normalises a slot delta to (−n/2, n/2]. */
function shortestStep(delta: number, n: number): number {
  return (((delta % n) + n + n / 2) % n) - n / 2
}

/** Wrap any degree value into (−180, 180] for the slide fade calculation. */
function normalizeAngle(deg: number): number {
  return (((deg + 180) % 360) + 360) % 360 - 180
}

/**
 * The Insights showcase: six module charts on an auto-rotating 3D ring.
 */
export function InsightsCarousel({ liveMonthIdx }: { liveMonthIdx: number }) {
  const n = INSIGHT_CARDS.length
  const step = 360 / n
  const [count, setCount] = useState(0)
  const [paused, setPaused] = useState(false)
  const index = ((count % n) + n) % n

  useEffect(() => {
    if (paused) return
    const id = window.setInterval(() => setCount((c) => c + 1), 9000)
    return () => window.clearInterval(id)
  }, [paused])

  const go = (dir: number) => setCount((c) => c + dir)
  const jumpTo = (target: number) =>
    setCount((c) => c + shortestStep(target - (((c % n) + n) % n), n))

  return (
    <div
      className="mt-8"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false)
      }}
    >
      {/* Named module quick-selector strip + cycle state */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="tablist"
          aria-label="Insight metric modules"
        >
          {INSIGHT_CARDS.map((cfg, i) => {
            const selected = i === index
            return (
              <button
                key={cfg.gradId}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => jumpTo(i)}
                className={`inline-flex min-h-[24px] items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10.5px] font-bold transition ${
                  selected
                    ? 'border-[#b3141b] bg-[#b3141b] text-white shadow-sm shadow-[#b3141b]/25'
                    : 'border-line/70 bg-white text-steel hover:border-brand/45 hover:text-ink'
                }`}
              >
                <span className={selected ? 'text-white/80' : 'text-steel/60'}>
                  0{i + 1}
                </span>
                <span>{cfg.shortLabel}</span>
              </button>
            )
          })}
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-white px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-steel shadow-2xs">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              paused ? 'bg-amber-500' : 'bg-emerald-500 animate-pulse'
            }`}
          />
          {paused ? 'Paused' : 'Auto-cycling'}
        </span>
      </div>

      <div
        className="insights-stage"
        role="region"
        aria-roledescription="carousel"
        aria-label="Module performance insights"
      >
        <div
          className="insights-ring"
          style={{ transform: `rotateY(${-count * step}deg)` }}
        >
          {INSIGHT_CARDS.map((cfg, i) => {
            const angle = normalizeAngle((i - count) * step)
            const fade = Math.max(0, Math.min(1, (95 - Math.abs(angle)) / 25))
            return (
              <div
                key={cfg.gradId}
                className="insight-slide"
                role="group"
                aria-roledescription="slide"
                aria-label={`Insight ${i + 1} of ${n}: ${cfg.title}`}
                aria-hidden={fade < 0.5}
                style={{
                  transform: `translate(-50%, -50%) rotateY(${i * step}deg) translateZ(var(--insight-radius))`,
                  opacity: fade,
                }}
              >
                <InsightChart {...cfg} activeIdx={liveMonthIdx} />
              </div>
            )
          })}
        </div>
      </div>

      {/* prev / dot indicators / next */}
      <div className="mt-6 flex items-center justify-center gap-4">
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous insight"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-line/70 bg-white text-ink shadow-sm transition hover:border-brand/50 hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
        <div className="flex items-center gap-1.5">
          {INSIGHT_CARDS.map((cfg, i) => (
            <button
              key={cfg.gradId}
              type="button"
              onClick={() => jumpTo(i)}
              aria-label={`Show insight ${i + 1}: ${cfg.title}`}
              aria-current={i === index ? 'true' : undefined}
              className="group flex h-6 w-6 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
            >
              <span
                className={`h-2 rounded-full transition-all duration-300 ${
                  i === index ? 'w-6 bg-[#b3141b]' : 'w-2 bg-line group-hover:bg-steel/60'
                }`}
              />
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => go(1)}
          aria-label="Next insight"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-line/70 bg-white text-ink shadow-sm transition hover:border-brand/50 hover:text-brand focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-4 w-4"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="m9 18 6-6-6-6" />
          </svg>
        </button>
      </div>
    </div>
  )
}
