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
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { CountUp, Reveal } from '../../shared/lib/motion'
import { Logo } from '../../shared/ui/Logo'
import letterhead from '../../assets/mpro_document_logo.png'
import mechanicRobotGif from '../../assets/Robot Mechanic Impact Sequence.gif'
import pickaxeRobotGif from '../../assets/Robot Pickaxe Impact Sequence.gif'
import { LocationMapSection } from './LocationMapSection'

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
    prefix: 'PRJ-YYYY-NNNN',
    owner: 'Sales Estimator / PM',
    safeguard: 'Links master client TIN & site coordinates cleanly from day one.',
    icon: IconDoc,
  },
  {
    n: '02',
    title: 'Quotation',
    copy: 'Versioned revisions with exact peso math, VAT and an approve-or-reject paper trail.',
    prefix: 'QT-YYYY-NNNN-R1',
    owner: 'Sales Estimator',
    safeguard: 'Totals freeze on issue; client acceptance sets the baseline contract amount.',
    icon: IconDoc,
  },
  {
    n: '03',
    title: 'BOM',
    copy: 'Estimating and fabrication bills of materials — release one, supersede the rest.',
    prefix: 'BOM v1 · v2 · v3',
    owner: 'Engineer',
    safeguard: 'Only one active released BOM exists per type — stale sheets auto-supersede.',
    icon: IconLayers,
  },
  {
    n: '04',
    title: 'Certificates',
    copy: 'COC and WAC with photo annexes, customer snapshots and print-ready PDFs.',
    prefix: 'COC / WAC',
    owner: 'Project Manager / QA',
    safeguard: 'Before/after photos, warranties and client sign-off lock permanently on sign.',
    icon: IconAward,
  },
  {
    n: '05',
    title: 'Billing',
    copy: 'Progress billing, retention and payments against the frozen contract line-by-line.',
    prefix: 'PB / DP / FB / RR',
    owner: 'Finance / PM',
    safeguard: 'Line-by-line previous/to-date snapshots prevent overbilling above contract.',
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

const FACTS: {
  tag: string
  value: number
  suffix: string
  label: string
  format: (n: number) => string
}[] = [
  {
    tag: '01 · ACCESS',
    value: 6,
    suffix: '',
    label: 'Roles with enforced permissions',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '02 · EXPORTS',
    value: 3,
    suffix: '',
    label: 'Print-ready PDF formats',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '03 · SCHEMA',
    value: 19,
    suffix: '',
    label: 'Relational tables, fully traced',
    format: (n) => String(Math.round(n)),
  },
  {
    tag: '04 · LEDGER',
    value: 100,
    suffix: '%',
    label: 'Exact-decimal money handling',
    format: (n) => `${Math.round(n)}`,
  },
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
  {
    no: 'COC-2026-0001',
    status: 'Signed',
    tone: 'bg-emerald-50 text-emerald-700',
    detail: '3-page Certificate of Completion with before & after site photos.',
  },
  {
    no: 'WAC-2026-0001',
    status: 'Signed',
    tone: 'bg-emerald-50 text-emerald-700',
    detail: 'Work Acceptance & Warranty certificate signed by owner QA.',
  },
  {
    no: 'PB-2026-0001-01',
    status: 'Approved',
    tone: 'bg-brand-light text-brand',
    detail: '19-column Progress Billing frozen with line-matched previous/to-date totals.',
  },
]

const NAV_ITEMS = [
  { id: 'purpose', label: 'Purpose' },
  { id: 'workflow', label: 'Workflow' },
  { id: 'features', label: 'Features' },
  { id: 'about', label: 'Company' },
  { id: 'location', label: 'Location' },
  { id: 'insights', label: 'Insights' },
] as const

type SectionId = (typeof NAV_ITEMS)[number]['id'] | ''

/* ------------------------------------------------------ insights charts */

const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D']
const MONTH_NAMES = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

/** Illustrative 12-month series shown on the landing page (2026 vs 2025). */
const AWARDS_SERIES = [2, 3, 2, 4, 5, 4, 6, 5, 7, 6, 8, 9]
const AWARDS_PRIOR = [1, 2, 2, 2, 3, 3, 4, 3, 4, 5, 4, 5]
const TURNAROUND_SERIES = [14, 13, 12, 12, 10, 9, 9, 8, 7, 7, 6, 5]
const TURNAROUND_PRIOR = [17, 17, 16, 16, 15, 15, 14, 14, 13, 13, 12, 12]
const QUOTES_SERIES = [5, 6, 5, 7, 8, 7, 9, 8, 10, 9, 11, 12]
const QUOTES_PRIOR = [4, 4, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8]
const BOM_SERIES = [1, 2, 1, 3, 2, 3, 4, 3, 5, 4, 5, 6]
const BOM_PRIOR = [1, 1, 2, 1, 2, 2, 2, 3, 2, 3, 3, 3]
const COC_SERIES = [1, 1, 2, 2, 2, 3, 2, 3, 3, 3, 4, 4]
const COC_PRIOR = [1, 1, 1, 1, 2, 1, 2, 2, 2, 2, 2, 3]
const WAC_SERIES = [0, 1, 1, 1, 2, 1, 2, 2, 2, 3, 3, 4]
const WAC_PRIOR = [0, 1, 1, 1, 1, 1, 1, 2, 1, 2, 2, 2]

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

function Nav({
  activeSection,
  onSelectSection,
}: {
  activeSection: SectionId
  onSelectSection: (id: SectionId) => void
}) {
  const { user } = useAuth()
  const [scrolled, setScrolled] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  function jumpTo(id: SectionId) {
    onSelectSection(id)
    setMobileOpen(false)
    if (!id) {
      window.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const el = document.getElementById(id)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <nav
      className={`anim-fade fixed inset-x-0 top-0 z-50 transition-all duration-300 ${
        scrolled || mobileOpen
          ? 'border-b border-white/10 bg-[#0e0f12]/90 shadow-lg shadow-black/20 backdrop-blur-md'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <button
          type="button"
          onClick={() => jumpTo('')}
          className="group flex items-center text-left focus:outline-none"
        >
          <Logo
            tone="dark"
            markClass="h-8 w-8"
            textClass="text-lg"
            tagline="Industrial Products &amp; Services"
            taglineClass="hidden text-[11px] text-white/45 transition group-hover:text-white/70 sm:block"
          />
        </button>

        <div className="flex items-center gap-2 lg:gap-3">
          <div className="hidden items-center gap-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpTo(item.id)}
                  aria-current={active ? 'location' : undefined}
                  className={`relative rounded-full px-3 py-1.5 text-sm font-medium transition ${
                    active
                      ? 'bg-white/12 font-semibold text-white ring-1 ring-white/20'
                      : 'text-white/65 hover:bg-white/[0.06] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />}
                    {item.label}
                  </span>
                </button>
              )
            })}
          </div>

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

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation sections"
            aria-expanded={mobileOpen}
            className="flex h-9 w-9 items-center justify-center rounded-full border border-white/15 bg-white/[0.05] text-white/80 transition hover:bg-white/15 md:hidden"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2}>
              {mobileOpen ? (
                <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
              ) : (
                <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
              )}
            </svg>
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="border-t border-white/10 bg-[#0e0f12]/95 px-5 py-3 md:hidden">
          <div className="flex flex-wrap gap-2">
            {NAV_ITEMS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpTo(item.id)}
                  aria-current={active ? 'location' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-[#b3141b] text-white'
                      : 'border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </div>
        </div>
      )}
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
            {/* Status rides beside the document number rather than in the
                header's right slot: the floating progress-billing chip
                overlaps that corner at every width (the mockup is a fixed
                460×430 composition), which used to swallow the badge. The
                badge keeps the code's line height so the card never grows
                into the BOM chip below it. */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-white">QT-2026-0001-R1</span>
              <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Accepted
              </span>
            </div>
          </div>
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

      {/* floating: inquiry chip — opens the 5-stage thread
          (inquiry → quotation → BOM → certificates → billing). Sits in the
          top-left pocket above the quotation card so it never collides with
          the progress-billing chip pinned to the top-right corner; kept to a
          single row so it clears the card's top edge by ~20px. */}
      <div className="anim-float delay-8 absolute left-0 top-0 rounded-xl border border-white/12 bg-[#17181d]/90 px-4 py-2.5 shadow-xl shadow-black/40 backdrop-blur">
        <div className="flex items-center gap-2">
          <span className="h-2 w-2 shrink-0 rounded-full bg-sky-400" />
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-white/40">
            Inquiry
          </span>
          <span className="font-mono text-xs font-bold text-white">INQ-2026-0042</span>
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
    <div className="lift h-full rounded-2xl border border-line/70 bg-white p-6 shadow-sm">
      {/* letterhead strip: document logo left, trend badge right */}
      <div className="flex items-center justify-between gap-3">
        <img
          src={letterhead}
          alt="Metal-Pro Industrial Products and Services"
          className="h-6 w-auto"
        />
        <span className="whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700">
          {badge}
        </span>
      </div>
      <h3 className="mt-3 text-sm font-bold tracking-tight text-ink">{title}</h3>
      <div className="mt-1 flex items-center gap-3 text-[11px] font-semibold text-steel">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded-full bg-[#b3141b]" />
          2026
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0 w-4 border-t-2 border-dashed border-[#9ca3af]" />
          2025
        </span>
      </div>

      {/* Live telemetry counters */}
      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5">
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
    </div>
  )
}

/* ----------------------------------------------------- insights carousel */

type InsightCardConfig = Omit<Parameters<typeof InsightChart>[0], 'activeIdx'>

/** One card per module the suite runs — illustrative landing-page KPIs. */
const INSIGHT_CARDS: InsightCardConfig[] = [
  {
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
 * The ring advances one slot every few seconds (paused while hovered or
 * focused, never started under prefers-reduced-motion); arrows and dots
 * step it manually. Slides fade out past ~70° so only front-facing cards
 * are painted — the chart draw-in animations still trigger off the single
 * parent Reveal.
 */
function InsightsCarousel({ liveMonthIdx }: { liveMonthIdx: number }) {
  const n = INSIGHT_CARDS.length
  const step = 360 / n
  // Unbounded counter (not index % n) so every move is one short 60° spin
  // instead of a long sweep backwards when wrapping around.
  const [count, setCount] = useState(0)
  const [paused, setPaused] = useState(false)
  const index = ((count % n) + n) % n

  useEffect(() => {
    if (paused) return
    // Always cycles at a slow, unhurried cadence — hover/focus pauses it,
    // and under prefers-reduced-motion the global CSS collapses the spin to an
    // instant cut instead of a sweep.
    const id = window.setInterval(() => setCount((c) => c + 1), 9000)
    return () => window.clearInterval(id)
  }, [paused])

  const go = (dir: number) => setCount((c) => c + dir)
  const jumpTo = (target: number) =>
    setCount((c) => c + shortestStep(target - (((c % n) + n) % n), n))

  return (
    <div
      className="mt-10"
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPaused(false)
      }}
    >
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

/* -------------------------------------------------------------- sections */

export function LandingPage() {
  const { user } = useAuth()
  const [activeSection, setActiveSection] = useState<SectionId>('')
  const [purposeFocus, setPurposeFocus] = useState<'legacy' | 'suite'>('suite')
  const [activeStepIdx, setActiveStepIdx] = useState(0)
  const [activeFeatureIdx, setActiveFeatureIdx] = useState(0)
  const [activeDocNo, setActiveDocNo] = useState(ISSUED_DOCS[0].no)
  const [liveMonthIdx, setLiveMonthIdx] = useState(MONTHS.length - 1)
  const [manilaClock, setManilaClock] = useState(() =>
    new Intl.DateTimeFormat('en-PH', {
      timeZone: 'Asia/Manila',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    }).format(new Date()),
  )
  const scrollLockUntilRef = useRef(0)
  const activeStep = STEPS[activeStepIdx] ?? STEPS[0]
  const activeDoc = ISSUED_DOCS.find((d) => d.no === activeDocNo) ?? ISSUED_DOCS[0]

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setManilaClock(
        new Intl.DateTimeFormat('en-PH', {
          timeZone: 'Asia/Manila',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: true,
        }).format(new Date()),
      )
    }, 1000)
    const sweepTimer = window.setInterval(() => {
      setLiveMonthIdx((prev) => (prev + 1) % MONTHS.length)
    }, 1800)
    return () => {
      window.clearInterval(clockTimer)
      window.clearInterval(sweepTimer)
    }
  }, [])

  function handleSelectSection(id: SectionId) {
    scrollLockUntilRef.current = Date.now() + 750
    setActiveSection(id)
  }

  useEffect(() => {
    const updateActive = () => {
      if (Date.now() < scrollLockUntilRef.current) return
      if (window.scrollY < 160) {
        setActiveSection('')
        return
      }
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48
      if (nearBottom) {
        setActiveSection(NAV_ITEMS[NAV_ITEMS.length - 1].id)
        return
      }
      const triggerY = window.innerHeight * 0.35
      let current: SectionId = ''
      for (const item of NAV_ITEMS) {
        const el = document.getElementById(item.id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= triggerY) {
          current = item.id
        }
      }
      setActiveSection(current)
    }
    updateActive()
    window.addEventListener('scroll', updateActive, { passive: true })
    return () => window.removeEventListener('scroll', updateActive)
  }, [])

  return (
    <div className="min-h-svh bg-[#0e0f12] text-white antialiased">
      <Nav activeSection={activeSection} onSelectSection={handleSelectSection} />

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
                onClick={() => handleSelectSection('workflow')}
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

          <div className="mt-8 flex justify-center">
            <div className="inline-flex rounded-full border border-line/70 bg-[#fafafb] p-1">
              {(
                [
                  ['legacy', 'Legacy Spreadsheets'],
                  ['suite', 'METAL-PRO Suite'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPurposeFocus(key)}
                  aria-pressed={purposeFocus === key}
                  className={`rounded-full px-4 py-1.5 text-xs font-bold transition ${
                    purposeFocus === key
                      ? 'bg-brand text-white shadow-sm'
                      : 'text-steel hover:text-ink'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <Reveal delay={60} className="h-full">
              <button
                type="button"
                onClick={() => setPurposeFocus('legacy')}
                aria-pressed={purposeFocus === 'legacy'}
                className={`h-full w-full rounded-2xl border p-7 text-left transition ${
                  purposeFocus === 'legacy'
                    ? 'border-brand/50 bg-[#fafafb] ring-2 ring-brand/15'
                    : 'border-line/70 bg-[#fafafb]/70 opacity-75 hover:opacity-100'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/[0.05] text-steel">
                      <IconX className="h-5 w-5" />
                    </span>
                    <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-steel">
                      Without a system of record
                    </h3>
                  </div>
                  {purposeFocus === 'legacy' && (
                    <span className="rounded-full bg-brand-light px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-brand">
                      Focused
                    </span>
                  )}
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
              </button>
            </Reveal>

            <Reveal delay={140} className="h-full">
              <button
                type="button"
                onClick={() => setPurposeFocus('suite')}
                aria-pressed={purposeFocus === 'suite'}
                className={`relative h-full w-full overflow-hidden rounded-2xl bg-[#141519] p-7 text-left text-white transition ${
                  purposeFocus === 'suite'
                    ? 'ring-2 ring-[#ef3b3f] shadow-xl shadow-[#b3141b]/15'
                    : 'opacity-80 hover:opacity-100'
                }`}
              >
                <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
                <div
                  className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#b3141b]/30 blur-3xl"
                  aria-hidden
                />
                <div className="relative">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#b3141b] text-white">
                        <IconCheck className="h-5 w-5" />
                      </span>
                      <h3 className="text-sm font-bold uppercase tracking-[0.16em] text-white/70">
                        With METAL-PRO Suite
                      </h3>
                    </div>
                    {purposeFocus === 'suite' && (
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                        Active
                      </span>
                    )}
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
              </button>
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

            <div className="grid gap-6 md:grid-cols-5 md:gap-4">
              {STEPS.map((step, i) => {
                const Icon = step.icon
                const active = activeStepIdx === i
                return (
                  <Reveal key={step.n} delay={i * 90}>
                    <button
                      type="button"
                      onClick={() => setActiveStepIdx(i)}
                      aria-pressed={active}
                      /* Phone: disc-left timeline with a dashed thread running
                         into the next step (the stacked centered blocks used
                         to read as a ladder). md+: the original centered row. */
                      className="group relative flex w-full items-start gap-4 text-left focus:outline-none md:flex-col md:items-center md:gap-0 md:text-center"
                    >
                      {i < STEPS.length - 1 && (
                        /* top-12 = below the 48px disc; h-full lands exactly on
                           the next disc's center (gap-6 24px + 24px radius) */
                        <span
                          aria-hidden
                          className="absolute left-[23px] top-12 h-full border-l-2 border-dashed border-[#b3141b]/55 md:hidden"
                        />
                      )}
                      <div
                        className={`relative z-10 flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 shadow-lg transition duration-300 group-hover:-translate-y-1 md:h-14 md:w-14 ${
                          active
                            ? 'border-brand bg-brand text-white shadow-brand/35 ring-4 ring-brand/15'
                            : 'border-brand/40 bg-[#141519] text-[#ff5a60] shadow-brand/10 group-hover:border-brand group-hover:shadow-brand/25'
                        }`}
                      >
                        <Icon className="h-6 w-6" />
                      </div>
                      <div className="min-w-0 md:mt-4">
                        <div
                          className={`text-[11px] font-bold tracking-[0.2em] ${
                            active ? 'text-brand' : 'text-brand/70'
                          }`}
                        >
                          {step.n}
                        </div>
                        <h3
                          className={`mt-1 text-base font-bold ${active ? 'text-brand' : 'text-ink'}`}
                        >
                          {step.title}
                        </h3>
                        <p className="mt-2 text-sm leading-relaxed text-steel">{step.copy}</p>
                      </div>
                    </button>
                  </Reveal>
                )
              })}
            </div>
          </div>

          {/* Interactive stage detail bar paired seamlessly with the pickaxe robot GIF */}
          <Reveal delay={160}>
            <div className="mt-10 grid items-center gap-6 rounded-2xl border border-line/70 bg-white p-6 shadow-sm md:grid-cols-[1.25fr_auto]">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-brand px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
                    Stage {activeStep.n}
                  </span>
                  <span className="rounded-full bg-label px-2.5 py-0.5 font-mono text-[10px] font-bold text-ink">
                    {activeStep.prefix}
                  </span>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-steel">
                    Owner: {activeStep.owner}
                  </span>
                </div>
                <h3 className="mt-3 text-xl font-extrabold tracking-tight text-ink">
                  {activeStep.title} control gate
                </h3>
                <p className="mt-1.5 text-sm leading-relaxed text-steel">
                  {activeStep.safeguard}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {STEPS.map((s, idx) => (
                    <button
                      key={s.n}
                      type="button"
                      onClick={() => setActiveStepIdx(idx)}
                      className={`rounded-full inline-flex min-h-[24px] items-center px-3 py-1 font-mono text-[10px] font-bold uppercase transition ${
                        activeStepIdx === idx
                          ? 'bg-[#141519] text-white'
                          : 'bg-label text-steel hover:text-ink'
                      }`}
                    >
                      {s.n} {s.title}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-center rounded-xl bg-white p-2">
                <img
                  src={pickaxeRobotGif}
                  alt="Field build and execution robot animation"
                  className="h-36 w-auto select-none object-contain mix-blend-multiply sm:h-40"
                />
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* -------------------------------------------------------- features */}
      <section id="features" className="scroll-mt-20 bg-white py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Built for the trade
                </div>
                <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  Everything the office needs — nothing it doesn&rsquo;t
                </h2>
              </div>
              <div className="flex items-center gap-4 self-start rounded-2xl border border-line/70 bg-white px-4 py-2.5 shadow-sm md:self-auto">
                <img
                  src={mechanicRobotGif}
                  alt="Engineering verification mechanic robot animation"
                  className="h-20 w-auto shrink-0 select-none object-contain mix-blend-multiply"
                />
                <div className="max-w-[200px]">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-brand">
                    Workshop-grade QA
                  </div>
                  <p className="mt-0.5 text-xs leading-snug text-steel">
                    Server-enforced RBAC, HALF_UP money precision, and immutable PDF audits.
                  </p>
                </div>
              </div>
            </div>
          </Reveal>

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => {
              const Icon = f.icon
              const active = activeFeatureIdx === i
              return (
                <Reveal key={f.title} delay={(i % 3) * 90} className="h-full">
                  <button
                    type="button"
                    onClick={() => setActiveFeatureIdx(i)}
                    aria-pressed={active}
                    className={`lift group flex h-full w-full flex-col rounded-2xl border p-6 text-left transition ${
                      active
                        ? 'border-brand bg-white shadow-lg shadow-brand/10 ring-2 ring-brand/15'
                        : 'border-line/70 bg-[#fafafb] hover:border-brand/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div
                        className={`flex h-11 w-11 items-center justify-center rounded-xl transition duration-300 ${
                          active
                            ? 'scale-105 bg-brand text-white'
                            : 'bg-brand-light text-brand group-hover:scale-110 group-hover:bg-brand group-hover:text-white'
                        }`}
                      >
                        <Icon className="h-5.5 w-5.5" />
                      </div>
                      {active && (
                        <span className="rounded-full bg-brand-light px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-brand">
                          Selected
                        </span>
                      )}
                    </div>
                    <h3 className={`mt-4 text-base font-bold ${active ? 'text-brand' : 'text-ink'}`}>
                      {f.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-steel">{f.copy}</p>
                  </button>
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
                <div className="mt-4 space-y-2.5">
                  {ISSUED_DOCS.map((d, i) => {
                    const active = d.no === activeDocNo
                    return (
                      <Reveal key={d.no} delay={240 + i * 80}>
                        <button
                          type="button"
                          onClick={() => setActiveDocNo(d.no)}
                          aria-pressed={active}
                          className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-left transition ${
                            active
                              ? 'border-brand bg-brand-light/40 ring-1 ring-brand/20'
                              : 'border-line/60 bg-[#fafafb] hover:border-brand/40'
                          }`}
                        >
                          <span className="font-mono text-xs font-bold text-ink">{d.no}</span>
                          <span
                            className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${d.tone}`}
                          >
                            {d.status}
                          </span>
                        </button>
                      </Reveal>
                    )
                  })}
                </div>
                <p className="mt-3 rounded-lg bg-[#fafafb] px-3 py-2 text-xs text-steel">
                  <strong className="font-mono text-ink">{activeDoc.no}:</strong> {activeDoc.detail}
                </p>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ---------------------------------------------------------- location */}
      <LocationMapSection />

      {/* -------------------------------------------------------- insights */}
      <section id="insights" className="scroll-mt-20 bg-[#f4f4f6] py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Performance insights
                </div>
                <h2 className="mt-3 text-3xl font-extrabold tracking-tight sm:text-4xl">
                  The trend line from inquiry to collection
                </h2>
                <p className="mt-3 text-base leading-relaxed text-steel">
                  Quotes, BOMs, certificates and billings all write to one ledger — so
                  progress reads as a live curve the whole office can monitor, not a
                  static report.
                </p>
              </div>
              <div className="inline-flex items-center gap-2.5 self-start rounded-full border border-line/70 bg-white px-4 py-2 font-mono text-xs font-semibold text-ink shadow-sm md:self-auto">
                <span className="relative flex h-2 w-2">
                  <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                </span>
                <span className="text-emerald-700">LIVE DISPLAY</span>
                <span className="text-line">·</span>
                <span className="tabular-nums text-steel">{manilaClock} PHT</span>
              </div>
            </div>
          </Reveal>

          <Reveal delay={60}>
            <InsightsCarousel liveMonthIdx={liveMonthIdx} />
          </Reveal>
        </div>
      </section>

      {/* ----------------------------------------------------------- facts */}
      <section className="relative overflow-hidden bg-[#141519] py-16">
        <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
        <div className="absolute -top-20 left-1/3 h-56 w-56 rounded-full bg-[#b3141b]/25 blur-[90px]" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="flex flex-col items-center justify-center gap-2 text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-[#ff5a60]">
                The suite, in numbers
              </div>
            </div>
          </Reveal>
          {/* Phone: 2×2 compact grid (the 4 stacked full-width rows read as a
              wall). Padding, value size and min-height all step down below
              sm so the pair fits a 360–390px screen without crowding. */}
          <div className="mt-10 grid auto-rows-fr grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {FACTS.map((fact, i) => (
              <Reveal key={fact.label} delay={i * 80} className="h-full">
                <div className="tech-card tech-card-dark flex h-full min-h-[150px] flex-col justify-between rounded-2xl border border-white/12 p-4 text-left shadow-lg shadow-black/25 sm:min-h-[168px] sm:p-6">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white/45 sm:text-[10px] sm:tracking-[0.18em]">
                      {fact.tag}
                    </span>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ef3b3f]" />
                  </div>
                  <div className="my-2 text-3xl font-extrabold tracking-tight text-white sm:my-3 sm:text-[2.75rem]">
                    <CountUp
                      value={fact.value}
                      duration={1100}
                      delay={150 + i * 110}
                      format={(n) => fact.format(n) + fact.suffix}
                    />
                  </div>
                  <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/60">
                    {fact.label}
                  </div>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------- CTA */}
      <section className="bg-white py-20 text-ink">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal>
            <div className="relative overflow-hidden rounded-3xl border border-[#8d1016]/40 bg-gradient-to-br from-[#6d0c11] via-[#a31219] to-[#c41921] p-8 text-white shadow-2xl shadow-[#8d1016]/30 sm:p-11 lg:p-12">
              <div className="hero-grid absolute inset-0 opacity-35" aria-hidden />
              <div
                className="absolute -right-24 -top-24 h-72 w-72 rounded-full bg-white/12 blur-3xl"
                aria-hidden
              />
              <div
                className="absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-black/25 blur-3xl"
                aria-hidden
              />

              <div className="relative grid items-center gap-8 lg:grid-cols-[1.2fr_0.9fr]">
                <div>
                  <div className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/95">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Metal-Pro Suite · Barandal, Calamba
                  </div>
                  <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
                    Ready to run your next project?
                  </h2>
                  <p className="mt-3 max-w-xl text-sm leading-relaxed text-white/85 sm:text-base">
                    Sign in to open the project workspace — unify quotations, released BOMs,
                    completion certificates, and progress billing in one auditable ledger.
                  </p>
                  <div className="mt-7 flex flex-wrap items-center gap-3.5">
                    <Link
                      to={user ? '/dashboard' : '/login'}
                      className="group inline-flex items-center gap-2 rounded-full bg-white px-7 py-3.5 text-sm font-bold text-[#9e1118] shadow-xl shadow-black/20 transition hover:bg-[#fafafb] active:scale-[.97]"
                    >
                      {user ? 'Open dashboard' : 'Sign in to workspace'}
                      <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                    </Link>
                    <a
                      href="#workflow"
                      onClick={() => handleSelectSection('workflow')}
                      className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-black/15 px-7 py-3.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:border-white hover:bg-black/25"
                    >
                      Review the workflow
                    </a>
                  </div>
                </div>

                <div className="rounded-2xl border border-white/15 bg-[#0e0f12]/55 p-5 shadow-inner backdrop-blur-md">
                  <div className="flex items-center justify-between border-b border-white/10 pb-3">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/60">
                      Suite Governance
                    </span>
                    <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                      Audit Ready
                    </span>
                  </div>
                  <dl className="mt-3.5 space-y-2.5 text-xs">
                    {[
                      ['Project lifecycle', 'Inquiry → QT → BOM → COC → Billing'],
                      ['Ledger precision', 'Decimal HALF_UP (no floats)'],
                      ['Access control', '6 RBAC roles · server-enforced'],
                      ['Print-ready PDFs', 'Quotations, COC/WAC & PB forms'],
                    ].map(([k, v]) => (
                      <div
                        key={k}
                        className="flex items-center justify-between gap-4 rounded-lg bg-white/[0.04] px-3 py-2"
                      >
                        <dt className="font-mono text-[11px] text-white/55">{k}</dt>
                        <dd className="text-right font-semibold text-white/95">{v}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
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
              <Logo
                tone="dark"
                markClass="h-7 w-7"
                textClass="text-sm"
              />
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
                    <a href="#purpose" className="inline-flex min-h-[24px] items-center transition hover:text-white">
                      Purpose
                    </a>
                  </li>
                  <li>
                    <a href="#workflow" className="inline-flex min-h-[24px] items-center transition hover:text-white">
                      Workflow
                    </a>
                  </li>
                  <li>
                    <a href="#features" className="inline-flex min-h-[24px] items-center transition hover:text-white">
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
                    <a href="#about" className="inline-flex min-h-[24px] items-center transition hover:text-white">
                      About Metal-Pro
                    </a>
                  </li>
                  <li>
                    <a href="#location" className="inline-flex min-h-[24px] items-center transition hover:text-white">
                      Location &amp; map
                    </a>
                  </li>
                  <li>
                    <Link to={user ? '/dashboard' : '/login'} className="inline-flex min-h-[24px] items-center transition hover:text-white">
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
