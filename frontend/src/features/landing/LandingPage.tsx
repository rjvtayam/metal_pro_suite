/**
 * Public landing page at `/` — the first thing anyone sees.
 *
 * Dark, brand-forward one-pager with light mid-sections: fixed scroll-aware
 * nav, hero with an animated product mockup, the purpose statement (why the
 * suite exists), the inquiry→billing workflow strip, feature grid, an
 * about-the-company block on the real letterhead, counting facts, CTA and
 * footer. Every section animates in on scroll via the shared Reveal helper;
 * motion is pure CSS (index.css keyframes) — no animation library.
 *
 * Auth-aware: signed-out visitors get "Sign in"; signed-in users get
 * "Open dashboard".
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { CountUp, Reveal } from '../../shared/lib/motion'
import letterhead from '../../assets/letterhead.jpg'

/* ------------------------------------------------------------------ icons */

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

function IconDoc(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  )
}
function IconLayers(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5M3 17l9 5 9-5" />
    </svg>
  )
}
function IconAward(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5" />
    </svg>
  )
}
function IconWallet(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M16.5 14.5h.01" />
    </svg>
  )
}
function IconShield(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}
function IconCalc(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" />
    </svg>
  )
}
function IconArrow(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}
function IconCheck(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="m5 13 4 4L19 7" />
    </svg>
  )
}
function IconX(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}
function IconPin(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11Z" />
      <circle cx="12" cy="10" r="2.5" />
    </svg>
  )
}

/* ------------------------------------------------------------------ data */

const STEPS = [
  {
    n: '01',
    title: 'Inquiry',
    copy: 'Capture the client, site and job details — the anchor for everything that follows.',
    icon: IconDoc,
  },
  {
    n: '02',
    title: 'Quotation',
    copy: 'Versioned revisions with exact peso math, VAT and an approve-or-reject paper trail.',
    icon: IconDoc,
  },
  {
    n: '03',
    title: 'BOM',
    copy: 'Estimating and fabrication bills of materials — release one, supersede the rest.',
    icon: IconLayers,
  },
  {
    n: '04',
    title: 'Certificates',
    copy: 'COC and WAC with photo annexes, customer snapshots and print-ready PDFs.',
    icon: IconAward,
  },
  {
    n: '05',
    title: 'Billing',
    copy: 'Progress billing, retention and payments against the frozen contract line-by-line.',
    icon: IconWallet,
  },
]

const FEATURES = [
  {
    title: 'Quotation engine',
    copy: 'Draft, issue, revise and negotiate. Totals freeze at issue; variations roll into the contract — never into the baseline.',
    icon: IconDoc,
  },
  {
    title: 'Versioned BOMs',
    copy: 'v1, v2, v3 per project and type. Releasing a new version automatically supersedes the old one — one source of truth.',
    icon: IconLayers,
  },
  {
    title: 'Completion certificates',
    copy: 'Three-page COCs with before/after photo scope tables and a signed Work Acceptance & Warranty certificate.',
    icon: IconAward,
  },
  {
    title: 'Unified billing',
    copy: 'Downpayment, progress, final and retention release on one ledger with line-matched previous/to-date snapshots.',
    icon: IconWallet,
  },
  {
    title: 'Role-based control',
    copy: 'Six roles from estimator to finance. Issue, approve and payment actions are enforced by the API, not just the UI.',
    icon: IconShield,
  },
  {
    title: 'Exact money math',
    copy: 'Decimal end to end — HALF_UP to two places. No floating point, ever. What you see is what the ledger holds.',
    icon: IconCalc,
  },
]

const FACTS: { value: number; suffix: string; label: string; format: (n: number) => string }[] = [
  { value: 6, suffix: '', label: 'Roles with enforced permissions', format: (n) => String(Math.round(n)) },
  { value: 3, suffix: '', label: 'Print-ready PDF formats', format: (n) => String(Math.round(n)) },
  { value: 19, suffix: '', label: 'Relational tables, fully traced', format: (n) => String(Math.round(n)) },
  { value: 100, suffix: '%', label: 'Exact-decimal money handling', format: (n) => `${Math.round(n)}` },
]

const PAINS = [
  'Quotation revisions retyped into fresh spreadsheets — the approved version is anyone’s guess.',
  'COCs and warranties rebuilt by hand in Word for every completed job.',
  'Progress billings figured in Excel, then reconciled to the contract after the fact.',
  'Material lists drifting away from the quotation they were priced from.',
]

const ANSWERS = [
  'Every revision numbered, approved and frozen — the baseline is unmistakable.',
  'Certificates generated from the project record, with photo annexes, on company letterhead.',
  'Billings line-matched to the frozen contract — overbilling blocked before it issues.',
  'One auditable trail: who issued, approved and signed what, and when.',
]

const ISSUED_DOCS = [
  { no: 'COC-2026-0001', status: 'Signed', tone: 'bg-emerald-50 text-emerald-700' },
  { no: 'WAC-2026-0001', status: 'Signed', tone: 'bg-emerald-50 text-emerald-700' },
  { no: 'PB-2026-0001-01', status: 'Approved', tone: 'bg-brand-light text-brand' },
]

/* ------------------------------------------------------ insights charts */

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']

/** Illustrative 12-month series shown on the landing page (2026 vs 2025). */
const AWARDS_SERIES = [2, 3, 2, 4, 5, 4, 6, 5, 7, 6, 8, 9]
const AWARDS_PRIOR = [1, 2, 2, 2, 3, 3, 4, 3, 4, 5, 4, 5]
const TURNAROUND_SERIES = [14, 13, 12, 12, 10, 9, 9, 8, 7, 7, 6, 5]
const TURNAROUND_PRIOR = [17, 17, 16, 16, 15, 15, 14, 14, 13, 13, 12, 12]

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

/* -------------------------------------------------------------- nav bar */

function Nav() {
  const { user } = useAuth()
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <nav
      className={`anim-fade fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled
          ? 'border-b border-white/10 bg-[#0e0f12]/85 shadow-lg shadow-black/20 backdrop-blur-md'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Link to="/" className="group flex items-baseline gap-2">
          <span className="text-lg font-extrabold tracking-tight text-white">
            METAL <span className="text-[#ef3b3f]">PRO</span>
          </span>
          <span className="hidden text-[11px] text-white/45 transition group-hover:text-white/70 sm:inline">
            Industrial Products &amp; Services
          </span>
        </Link>

        <div className="flex items-center gap-6">
          <a
            href="#purpose"
            className="hidden text-sm text-white/60 transition hover:text-white md:block"
          >
            Purpose
          </a>
          <a
            href="#workflow"
            className="hidden text-sm text-white/60 transition hover:text-white md:block"
          >
            Workflow
          </a>
          <a
            href="#features"
            className="hidden text-sm text-white/60 transition hover:text-white md:block"
          >
            Features
          </a>
          <a
            href="#about"
            className="hidden text-sm text-white/60 transition hover:text-white md:block"
          >
            Company
          </a>
          {user ? (
            <Link
              to="/dashboard"
              className="rounded-full bg-[#b3141b] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/50 active:scale-[.97]"
            >
              Open dashboard
            </Link>
          ) : (
            <Link
              to="/login"
              className="rounded-full bg-[#b3141b] px-5 py-2 text-sm font-semibold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/50 active:scale-[.97]"
            >
              Sign in
            </Link>
          )}
        </div>
      </div>
    </nav>
  )
}

/* ------------------------------------------------------------ hero mockup */

function Mockup() {
  return (
    <div className="relative mx-auto h-[430px] w-full max-w-[460px]">
      {/* ambient red glow */}
      <div className="absolute -right-10 -top-10 h-72 w-72 rounded-full bg-[#b3141b]/35 blur-[90px]" />
      {/* rotating dashed ring */}
      <svg
        viewBox="0 0 200 200"
        className="anim-spin-slow absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 opacity-40"
        aria-hidden
      >
        <circle
          cx="100"
          cy="100"
          r="92"
          fill="none"
          stroke="#b3141b"
          strokeWidth="1.2"
          strokeDasharray="4 10"
        />
      </svg>

      {/* main quotation card */}
      <div className="sweep anim-rise delay-2 absolute left-0 top-14 w-[86%] overflow-hidden rounded-2xl border border-white/12 bg-white/[0.06] p-5 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.22em] text-white/45">
              Quotation
            </div>
            <div className="font-mono text-sm font-bold text-white">QT-2026-0001-R1</div>
          </div>
          <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
            Accepted
          </span>
        </div>
        <div className="mt-4 space-y-2.5">
          {[
            { w: '82%', label: 'Fabricate & install canopy', amt: '₱•••.••' },
            { w: '64%', label: 'Structural steel paint system', amt: '₱•••.••' },
            { w: '73%', label: 'Delivery & erection (Calamba)', amt: '₱•••.••' },
          ].map((line, i) => (
            <div key={line.label} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-white/75">{line.label}</div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`anim-grow-x delay-${3 + i} h-full rounded-full bg-gradient-to-r from-[#b3141b] to-[#ef3b3f]`}
                    style={{ width: line.w }}
                  />
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-white/90">{line.amt}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <span className="text-[11px] uppercase tracking-wider text-white/45">
            Total incl. 12% VAT
          </span>
          <span className="font-mono text-base font-bold text-white">₱•,•••.••</span>
        </div>
      </div>

      {/* floating: billing chip */}
      <div className="anim-float delay-4 absolute right-0 top-4 rounded-xl border border-white/12 bg-[#17181d]/90 px-4 py-3 shadow-xl shadow-black/40 backdrop-blur">
        <div className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">
          Progress billing
        </div>
        <div className="mt-1 flex items-center gap-2">
          <span className="font-mono text-xs font-bold text-white">PB-2026-0001-01</span>
          <span className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
            Approved
          </span>
        </div>
        <div className="mt-1 font-mono text-sm font-bold text-[#ff7b80]">₱•,•••.••</div>
      </div>

      {/* floating: COC chip */}
      <div className="anim-float-tilt absolute bottom-8 left-2 rounded-xl border border-white/12 bg-[#17181d]/90 px-4 py-3 shadow-xl shadow-black/40 backdrop-blur">
        <div className="flex items-center gap-2.5">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#b3141b] text-white">
            <IconCheck className="h-4 w-4" />
          </span>
          <div>
            <div className="font-mono text-xs font-bold text-white">COC-2026-0001</div>
            <div className="text-[10px] uppercase tracking-wider text-white/45">
              Signed &amp; sealed
            </div>
          </div>
        </div>
      </div>

      {/* floating: BOM chip */}
      <div className="anim-float delay-6 absolute bottom-24 right-4 rounded-xl border border-white/12 bg-[#17181d]/90 px-4 py-2.5 shadow-xl shadow-black/40 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="rounded bg-[#b3141b]/25 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#ff8b8f]">
            v2
          </span>
          <span className="text-xs font-semibold text-white/85">Fabrication BOM released</span>
        </div>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------ line chart */

/**
 * One insights card: header (title + trend badge + legend) wrapping an
 * SVG comparison chart — current year solid in brand red with a gradient
 * area, prior year as a dashed grey benchmark. The red line draws itself
 * when the parent Reveal enters the viewport (see .line-draw rules in
 * index.css); vertices pop in behind it and the end-value label fades in
 * last.
 */
function InsightChart({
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
}) {
  const pts = plotPoints(current, min, max)
  const priorPts = plotPoints(prior, min, max)
  const last = pts[pts.length - 1]
  const lineD = smoothPath(pts)
  const areaD = `${lineD} L${last[0]},${PLOT.bottom} L${pts[0][0]},${PLOT.bottom} Z`

  return (
    <div className="lift h-full rounded-2xl border border-line/70 bg-[#fafafb] p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-bold tracking-tight text-ink">{title}</h3>
        <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          {badge}
        </span>
      </div>

      {/* series legend */}
      <div className="mt-2.5 flex items-center gap-4 text-[11px] font-semibold text-steel">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full bg-[#b3141b]" />
          2026
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[#9ca3af]" />
          2025
        </span>
      </div>

      <div className="mt-3">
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

          {/* month labels */}
          {pts.map(([x], i) => (
            <text key={i} x={x} y={192} textAnchor="middle" fontSize={9.5} fill="#6d6e71">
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
              r="3.5"
              fill="#b3141b"
              stroke="#ffffff"
              strokeWidth="1.5"
              className="chart-dot"
              style={{ animationDelay: `${0.25 + i * 0.115}s` }}
            />
          ))}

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
    </div>
  )
}

/* -------------------------------------------------------------- sections */

export function LandingPage() {
  const { user } = useAuth()

  return (
    <div className="min-h-svh bg-[#0e0f12] text-white antialiased">
      <Nav />

      {/* ------------------------------------------------------------ hero */}
      <header className="relative overflow-hidden">
        <div className="hero-grid absolute inset-0" aria-hidden />
        <div className="absolute -left-24 top-32 h-80 w-80 rounded-full bg-[#b3141b]/20 blur-[110px]" aria-hidden />
        <div
          className="absolute right-1/4 top-1/2 h-64 w-64 rounded-full bg-white/[0.05] blur-[90px]"
          aria-hidden
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-5 pb-24 pt-32 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-40">
          <div>
            <div className="anim-fade-up delay-1 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
              <span className="relative flex h-2 w-2">
                <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-[#ef3b3f]" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#ef3b3f]" />
              </span>
              Project suite · Calamba, Laguna
            </div>

            <h1 className="anim-fade-up delay-2 mt-6 text-4xl font-extrabold leading-[1.06] tracking-tight sm:text-5xl lg:text-[3.6rem]">
              Quote. Build.
              <br />
              Certify.{' '}
              <span className="bg-gradient-to-r from-[#ef3b3f] via-[#ff7b80] to-[#ef3b3f] bg-clip-text text-transparent anim-gradient-pan">
                Collect.
              </span>
            </h1>

            <p className="anim-fade-up delay-3 mt-5 max-w-xl text-base leading-relaxed text-white/60 sm:text-lg">
              METAL-PRO unifies quotations, bills of materials, completion certificates and
              progress billing — with exact peso math, versioned documents and role-based
              control from inquiry to collection.
            </p>

            <div className="anim-fade-up delay-4 mt-8 flex flex-wrap items-center gap-4">
              <Link
                to={user ? '/dashboard' : '/login'}
                className="group inline-flex items-center gap-2 rounded-full bg-[#b3141b] px-7 py-3.5 text-sm font-bold text-white shadow-xl shadow-[#b3141b]/35 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/55 active:scale-[.97]"
              >
                {user ? 'Open dashboard' : 'Sign in to the suite'}
                <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <a
                href="#workflow"
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-7 py-3.5 text-sm font-semibold text-white/80 transition hover:border-white/45 hover:text-white"
              >
                See how it works
              </a>
            </div>

            <div className="anim-fade-up delay-5 mt-10 flex flex-wrap gap-x-8 gap-y-3 border-t border-white/10 pt-6 text-sm text-white/50">
              <span>
                <strong className="mr-1.5 font-bold text-white">3</strong> print-ready formats
              </span>
              <span>
                <strong className="mr-1.5 font-bold text-white">6</strong> enforced roles
              </span>
              <span>
                <strong className="mr-1.5 font-bold text-white">0</strong> floating-point money
              </span>
            </div>
          </div>

          <div className="anim-fade delay-3 hidden md:block">
            <Mockup />
          </div>
        </div>

        {/* wave edge into the light section */}
        <svg
          viewBox="0 0 1440 64"
          preserveAspectRatio="none"
          className="absolute bottom-0 h-12 w-full text-white"
          aria-hidden
        >
          <path
            d="M0 64V28C240 4 480 4 720 28s480 24 720 0v36Z"
            fill="currentColor"
          />
        </svg>
      </header>

      {/* ---------------------------------------------------------- purpose */}
      <section id="purpose" className="scroll-mt-20 bg-white py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Our purpose
              </div>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                One record for the whole job — inquiry to collection
              </h2>
              <p className="mt-4 text-base leading-relaxed text-steel">
                Metal-Pro issues real documents every day: quotations clients approve, bills of
                materials crews build from, certificates owners accept, billings accountants
                collect on. When those live in scattered spreadsheets and templates, the numbers
                drift and the versions conflict. The METAL-PRO Suite exists to hold all of it in
                one auditable place.
              </p>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-6 lg:grid-cols-2">
            <Reveal delay={60} className="h-full">
              <div className="h-full rounded-2xl border border-line/70 bg-[#fafafb] p-7">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.05] text-steel">
                    <IconX className="h-5 w-5" />
                  </span>
                  <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-steel">
                    Without a system of record
                  </h3>
                </div>
                <ul className="mt-6 space-y-4">
                  {PAINS.map((t, i) => (
                    <li key={t}>
                      <Reveal
                        delay={140 + i * 70}
                        className="flex gap-3 text-sm leading-relaxed text-steel"
                      >
                        <IconX className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                        <span>{t}</span>
                      </Reveal>
                    </li>
                  ))}
                </ul>
              </div>
            </Reveal>

            <Reveal delay={140} className="h-full">
              <div className="relative h-full overflow-hidden rounded-2xl bg-[#141519] p-7 text-white">
                <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
                <div
                  className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#b3141b]/30 blur-3xl"
                  aria-hidden
                />
                <div className="relative">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#b3141b] text-white">
                      <IconCheck className="h-5 w-5" />
                    </span>
                    <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-white/70">
                      With METAL-PRO Suite
                    </h3>
                  </div>
                  <ul className="mt-6 space-y-4">
                    {ANSWERS.map((t, i) => (
                      <li key={t}>
                        <Reveal
                          delay={220 + i * 70}
                          className="flex gap-3 text-sm leading-relaxed text-white/75"
                        >
                          <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                          <span>{t}</span>
                        </Reveal>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- workflow */}
      <section id="workflow" className="scroll-mt-20 bg-[#f4f4f6] py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="mx-auto max-w-2xl text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                The workflow
              </div>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                One continuous thread, inquiry to cash
              </h2>
              <p className="mt-4 text-base leading-relaxed text-steel">
                Every module hangs off the project — no re-entry, no lost revisions, one
                auditable trail.
              </p>
            </div>
          </Reveal>

          <div className="relative mt-16">
            {/* dashed connector behind the step discs (desktop) */}
            <svg
              className="absolute left-[10%] right-[10%] top-7 hidden h-2 w-[80%] md:block"
              preserveAspectRatio="none"
              aria-hidden
            >
              <line
                x1="0"
                y1="4"
                x2="100%"
                y2="4"
                stroke="#b3141b"
                strokeWidth="2"
                className="flow-dash"
                opacity="0.55"
              />
            </svg>

            <div className="grid gap-10 md:grid-cols-5 md:gap-6">
              {STEPS.map((step, i) => {
                const Icon = step.icon
                return (
                  <Reveal key={step.n} delay={i * 90}>
                    <div className="group flex flex-col items-center text-center">
                      <div className="relative z-10 flex h-14 w-14 items-center justify-center rounded-full border-2 border-brand/40 bg-[#141519] text-[#ff5a60] shadow-lg shadow-brand/10 transition duration-300 group-hover:-translate-y-1 group-hover:border-brand group-hover:shadow-xl group-hover:shadow-brand/25">
                        <Icon className="h-6 w-6" />
                      </div>
                      <div className="mt-4 text-[11px] font-bold tracking-[0.2em] text-brand/70">
                        {step.n}
                      </div>
                      <h3 className="mt-1 text-base font-bold">{step.title}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-steel">{step.copy}</p>
                    </div>
                  </Reveal>
                )
              })}
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- features */}
      <section id="features" className="scroll-mt-20 bg-white py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Built for the trade
              </div>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Everything the office needs — nothing it doesn&rsquo;t
              </h2>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => {
              const Icon = f.icon
              return (
                <Reveal key={f.title} delay={(i % 3) * 90}>
                  <div className="lift group h-full rounded-2xl border border-line/70 bg-[#fafafb] p-6 hover:border-brand/40">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-light text-brand transition duration-300 group-hover:scale-110 group-hover:bg-brand group-hover:text-white">
                      <Icon className="h-5.5 w-5.5" />
                    </div>
                    <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-steel">{f.copy}</p>
                  </div>
                </Reveal>
              )
            })}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ about */}
      <section id="about" className="scroll-mt-20 bg-[#f4f4f6] py-20 text-ink">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1.1fr_1fr]">
          <div>
            <Reveal>
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                The company
              </div>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                Metal-Pro Industrial Products and Services
              </h2>
            </Reveal>
            <Reveal delay={90}>
              <p className="mt-4 text-base leading-relaxed text-steel">
                A Calamba-based industrial contractor handling steel fabrication and
                installation, protective coating systems, and delivery &amp; erection for
                commercial and industrial clients.
              </p>
              <p className="mt-3 text-base leading-relaxed text-steel">
                This suite is that work&rsquo;s paper trail made software — the same quotations,
                certificates and billings the company issues every day, produced, versioned and
                signed on one record instead of scattered files.
              </p>
            </Reveal>
            <Reveal delay={180}>
              <div className="mt-6 flex items-center gap-3 rounded-xl border border-line/70 bg-white px-4 py-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-light text-brand">
                  <IconAward className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-bold text-ink">Elmer E. Donato</div>
                  <div className="text-xs text-steel">General Manager, Metal-Pro</div>
                </div>
              </div>
            </Reveal>
            <Reveal delay={260}>
              <div className="mt-5 flex flex-wrap gap-3 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-white px-3.5 py-1.5 font-semibold text-steel">
                  <IconPin className="h-3.5 w-3.5 text-brand" />
                  Calamba, Laguna
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-white px-3.5 py-1.5 font-semibold text-steel">
                  <IconArrow className="h-3.5 w-3.5 text-brand" />
                  Quotation → Certificate → Billing
                </span>
              </div>
            </Reveal>
          </div>

          <Reveal delay={140}>
            <div className="lift rounded-3xl border border-line/70 bg-white p-7 shadow-2xl shadow-black/5">
              <img
                src={letterhead}
                alt="Metal-Pro Industrial Products and Services"
                className="h-14 w-auto"
              />
              <div className="mt-6 border-t border-dashed border-line pt-5">
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-steel">
                  Documents issued on this letterhead
                </div>
                <div className="mt-4 space-y-3">
                  {ISSUED_DOCS.map((d, i) => (
                    <Reveal key={d.no} delay={240 + i * 80}>
                      <div className="flex items-center justify-between rounded-lg border border-line/60 bg-[#fafafb] px-3.5 py-2.5">
                        <span className="font-mono text-xs font-bold text-ink">{d.no}</span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${d.tone}`}
                        >
                          {d.status}
                        </span>
                      </div>
                    </Reveal>
                  ))}
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* -------------------------------------------------------- insights */}
      <section id="insights" className="scroll-mt-20 bg-white py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="mx-auto max-w-2xl text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Performance insights
              </div>
              <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                The trend line from inquiry to collection
              </h2>
              <p className="mt-4 text-base leading-relaxed text-steel">
                Quotations, certificates and billings all write to one ledger — so progress
                reads as a curve the whole office can watch, not a report someone has to
                build.
              </p>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-6 lg:grid-cols-2">
            <Reveal delay={60}>
              <InsightChart
                title="Projects awarded per month"
                badge="▲ +61% YoY"
                current={AWARDS_SERIES}
                prior={AWARDS_PRIOR}
                min={0}
                max={10}
                yTicks={[0, 5, 10]}
                endLabel="9"
                gradId="grad-awards"
                ariaLabel="Line chart comparing projects awarded per month: 2026 rises from 2 to 9 and finishes above the 2025 benchmark of 5"
              />
            </Reveal>
            <Reveal delay={160}>
              <InsightChart
                title="Billing turnaround (days)"
                badge="▼ 7d faster YoY"
                current={TURNAROUND_SERIES}
                prior={TURNAROUND_PRIOR}
                min={0}
                max={20}
                yTicks={[0, 10, 20]}
                endLabel="5d"
                gradId="grad-turnaround"
                ariaLabel="Line chart comparing average billing turnaround in days: 2026 falls from 14 to 5 days, well below the 2025 benchmark that ends at 12"
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* ----------------------------------------------------------- facts */}
      <section className="relative overflow-hidden bg-[#141519] py-16">
        <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
        <div className="absolute -top-20 left-1/3 h-56 w-56 rounded-full bg-[#b3141b]/25 blur-[90px]" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="text-center text-xs font-bold uppercase tracking-[0.24em] text-[#ff5a60]">
              The suite, in numbers
            </div>
          </Reveal>
          <div className="mt-10 grid grid-cols-2 gap-10 lg:grid-cols-4">
            {FACTS.map((fact, i) => (
              <Reveal key={fact.label} delay={i * 80}>
                <div className="text-center">
                  <div className="text-4xl font-extrabold tracking-tight text-white sm:text-5xl">
                    <CountUp
                      value={fact.value}
                      delay={200 + i * 100}
                      format={(n) => fact.format(n) + fact.suffix}
                    />
                  </div>
                  <div className="mt-2 text-xs font-semibold uppercase tracking-[0.16em] text-white/45">
                    {fact.label}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- CTA */}
      <section className="bg-[#f4f4f6] py-20 text-ink">
        <div className="mx-auto max-w-4xl px-5">
          <Reveal>
            <div className="anim-gradient-pan relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#b3141b] via-[#d0181f] to-[#8d1016] px-8 py-14 text-center text-white shadow-2xl shadow-brand/30">
              <div
                className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-white/10 blur-2xl"
                aria-hidden
              />
              <Reveal>
                <h2 className="relative text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Ready to run your next project?
                </h2>
              </Reveal>
              <Reveal delay={90}>
                <p className="relative mx-auto mt-4 max-w-xl text-white/80">
                  Sign in to open the workspace — quotations, BOMs, certificates and billing for
                  every awarded job.
                </p>
              </Reveal>
              <Reveal delay={180}>
                <div className="relative mt-8 flex flex-wrap justify-center gap-4">
                  <Link
                    to={user ? '/dashboard' : '/login'}
                    className="rounded-full bg-white px-8 py-3.5 text-sm font-bold text-brand shadow-lg transition hover:bg-white/90 active:scale-[.97]"
                  >
                    {user ? 'Open dashboard' : 'Sign in'}
                  </Link>
                  <a
                    href="#workflow"
                    className="rounded-full border border-white/40 px-8 py-3.5 text-sm font-semibold text-white transition hover:border-white hover:bg-white/10"
                  >
                    Review the workflow
                  </a>
                </div>
              </Reveal>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------------------------------------------------- footer */}
      <Footer />
    </div>
  )
}

function Footer() {
  const { user } = useAuth()

  return (
    <footer className="border-t border-white/10 bg-[#0e0f12] py-12 text-white/45">
      <div className="mx-auto max-w-6xl px-5">
        <div className="flex flex-col justify-between gap-10 md:flex-row">
          <Reveal>
            <div className="max-w-sm">
              <div className="text-sm font-extrabold tracking-tight text-white">
                METAL <span className="text-[#ef3b3f]">PRO</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed">
                The project suite of Metal-Pro Industrial Products and Services — quotations,
                bills of materials, certificates and billing held in one auditable record.
              </p>
            </div>
          </Reveal>
          <Reveal delay={90}>
            <div className="flex gap-12">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">
                  Suite
                </div>
                <ul className="mt-3 space-y-2 text-xs">
                  <li>
                    <a href="#purpose" className="transition hover:text-white">
                      Purpose
                    </a>
                  </li>
                  <li>
                    <a href="#workflow" className="transition hover:text-white">
                      Workflow
                    </a>
                  </li>
                  <li>
                    <a href="#features" className="transition hover:text-white">
                      Features
                    </a>
                  </li>
                </ul>
              </div>
              <div>
                <div className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/70">
                  Company
                </div>
                <ul className="mt-3 space-y-2 text-xs">
                  <li>
                    <a href="#about" className="transition hover:text-white">
                      About Metal-Pro
                    </a>
                  </li>
                  <li>
                    <Link to={user ? '/dashboard' : '/login'} className="transition hover:text-white">
                      {user ? 'Open dashboard' : 'Sign in'}
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </Reveal>
        </div>
        <Reveal delay={160}>
          <div className="mt-10 flex flex-col justify-between gap-2 border-t border-white/10 pt-6 text-xs sm:flex-row">
            <span>© 2026 Metal-Pro Industrial Products and Services · Calamba, Laguna</span>
            <span className="text-white/60">Quote. Build. Certify. Collect.</span>
          </div>
        </Reveal>
      </div>
    </footer>
  )
}
