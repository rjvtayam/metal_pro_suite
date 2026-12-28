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
    code: '01 · QUOTES',
    tag: 'CORE',
    spec: '12% VAT · Frozen at issue',
    title: 'Quotation engine',
    copy: 'Draft, issue, revise and negotiate. Totals freeze at issue; variations roll into the contract — never into the baseline.',
    icon: IconDoc,
  },
  {
    code: '02 · BOM',
    tag: 'ENG',
    spec: 'Auto-superseding revisions',
    title: 'Versioned BOMs',
    copy: 'v1, v2, v3 per project and type. Releasing a new version automatically supersedes the old one — one source of truth.',
    icon: IconLayers,
  },
  {
    code: '03 · CLOSEOUT',
    tag: 'QA',
    spec: '3-page photo annex + WAC',
    title: 'Completion certificates',
    copy: 'Three-page COCs with before/after photo scope tables and a signed Work Acceptance & Warranty certificate.',
    icon: IconAward,
  },
  {
    code: '04 · LEDGER',
    tag: 'AR',
    spec: '19-column AR snapshots',
    title: 'Unified billing',
    copy: 'Downpayment, progress, final and retention release on one ledger with line-matched previous/to-date snapshots.',
    icon: IconWallet,
  },
  {
    code: '05 · ACCESS',
    tag: 'RBAC',
    spec: '6-role API enforcement',
    title: 'Role-based control',
    copy: 'Six roles from estimator to finance. Issue, approve and payment actions are enforced by the API, not just the UI.',
    icon: IconShield,
  },
  {
    code: '06 · PRECISION',
    tag: 'MATH',
    spec: 'Decimal HALF_UP exact',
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
  { id: 'purpose', code: '01', label: 'Purpose', desc: 'Single system of record' },
  { id: 'workflow', code: '02', label: 'Workflow', desc: '5-stage inquiry to cash' },
  { id: 'features', code: '03', label: 'Features', desc: '6 modules & RBAC matrix' },
  { id: 'about', code: '04', label: 'Company', desc: 'Letterhead & capabilities' },
  { id: 'location', code: '05', label: 'Location', desc: 'Calamba live OpenStreetMap' },
  { id: 'insights', code: '06', label: 'Insights', desc: 'Live YOY trend lines' },
] as const

const ROLES_OVERVIEW = [
  {
    name: 'Admin',
    stage: 'FULL GOVERNANCE',
    scope: 'Unrestricted access across workspaces, staff accounts, RBAC assignments, and compliance audit logs.',
    badge: 'All Modules · Audit',
  },
  {
    name: 'Sales Estimator',
    stage: 'PRE-AWARD',
    scope: 'Create clients and projects, author multi-revision quotations, issue client proposals, and initiate drafts.',
    badge: 'Clients · QT Issue',
  },
  {
    name: 'Engineer',
    stage: 'TECHNICAL',
    scope: 'Author and maintain estimating and fabrication Bills of Materials plus technical photo documentation.',
    badge: 'BOM v1..vN · Docs',
  },
  {
    name: 'Project Manager',
    stage: 'EXECUTION',
    scope: 'Advance job stages, issue completion & warranty certificates, and coordinate billing milestones.',
    badge: 'COC / WAC Issue',
  },
  {
    name: 'Finance',
    stage: 'TREASURY',
    scope: 'Review, issue, and approve progress/final billings, record payments, and monitor AR retention balances.',
    badge: 'Billing Approve · AR',
  },
  {
    name: 'Fabricator',
    stage: 'SHOP FLOOR',
    scope: 'Read-only access to released fabrication BOMs, project scopes, and approved job records.',
    badge: 'Read-Only Spec',
  },
] as const

const TRADE_CAPABILITIES = [
  'Structural Steel Fabrication',
  'SS304 Custom Metalwork',
  'Protective Coating Systems',
  'Site Delivery & Erection',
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
  scrollProgress,
  onSelectSection,
}: {
  activeSection: SectionId
  scrollProgress: number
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

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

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
          ? 'border-b border-white/10 bg-[#0e0f12]/95 shadow-lg shadow-black/25 backdrop-blur-md'
          : 'border-b border-transparent bg-transparent'
      }`}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-5 2xl:max-w-7xl">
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
          <div className="hidden items-center gap-1 lg:flex">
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
              className="rounded-full bg-[#b3141b] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/50 active:scale-[.97] sm:px-5 sm:text-sm"
            >
              Open dashboard
            </Link>
          ) : (
            <Link
              to="/login"
              className="rounded-full bg-[#b3141b] px-4 py-2 text-xs font-semibold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/50 active:scale-[.97] sm:px-5 sm:text-sm"
            >
              Sign in
            </Link>
          )}

          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label="Toggle navigation sections"
            aria-expanded={mobileOpen}
            className={`flex h-9 w-9 items-center justify-center rounded-xl border transition lg:hidden ${
              mobileOpen
                ? 'border-[#ef3b3f]/60 bg-[#b3141b]/20 text-white'
                : 'border-white/15 bg-white/[0.06] text-white/85 hover:border-white/30 hover:bg-white/15'
            }`}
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

      {/* Scroll reading progress bar */}
      <div className="pointer-events-none h-[2px] w-full bg-white/[0.04]" aria-hidden>
        <div
          className="h-full bg-gradient-to-r from-[#b3141b] via-[#ef3b3f] to-[#ff7b80] transition-[width] duration-150"
          style={{ width: `${scrollProgress}%` }}
        />
      </div>

      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 top-[66px] z-40 bg-black/75 backdrop-blur-xs lg:hidden"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div
            id="landing-mobile-menu"
            className="fixed right-3 top-[72px] z-50 w-[64vw] min-w-[228px] max-w-[270px] overflow-hidden rounded-2xl border border-white/15 bg-[#121318] p-3 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] sm:right-5 sm:w-1/2 sm:max-w-[340px] sm:p-4 lg:hidden"
          >
            <div
              className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent"
              aria-hidden
            />
            <div
              className="pointer-events-none absolute left-2 top-2 h-2 w-2 rounded-tl border-l border-t border-[#ef3b3f]/65"
              aria-hidden
            />

            <div className="mb-2.5 flex items-center justify-between gap-2 pl-1">
              <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/45">
                Section Directory
              </span>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[9px] font-semibold uppercase tracking-wider text-white/65">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Calamba
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              {NAV_ITEMS.map((item) => {
                const active = activeSection === item.id
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => jumpTo(item.id)}
                    aria-current={active ? 'location' : undefined}
                    className={`group relative flex items-center justify-between gap-2.5 overflow-hidden rounded-xl border px-2.5 py-2 text-left transition sm:px-3 ${
                      active
                        ? 'border-[#ef3b3f]/60 bg-gradient-to-r from-[#b3141b]/20 via-[#b3141b]/10 to-white/[0.04] text-white shadow-sm'
                        : 'border-white/10 bg-white/[0.03] text-white/80 hover:border-white/25 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    {active && (
                      <span
                        className="absolute inset-y-1.5 left-0 w-[3px] rounded-r-full bg-[#ef3b3f]"
                        aria-hidden
                      />
                    )}
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border font-mono text-[9.5px] font-extrabold ${
                          active
                            ? 'border-[#ef3b3f]/50 bg-[#b3141b] text-white'
                            : 'border-white/10 bg-white/[0.04] text-white/55 group-hover:border-white/25 group-hover:text-white'
                        }`}
                      >
                        {item.code}
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold tracking-tight">
                          {item.label}
                        </div>
                        <div className="truncate font-mono text-[9.5px] text-white/45">
                          {item.desc}
                        </div>
                      </div>
                    </div>
                    <IconArrow
                      className={`h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                        active ? 'text-[#ff7b80]' : 'text-white/35 group-hover:text-white/80'
                      }`}
                    />
                  </button>
                )
              })}
            </div>

            <div className="mt-3 flex flex-col gap-2 border-t border-white/10 pt-3">
              <Link
                to={user ? '/dashboard' : '/login'}
                onClick={() => setMobileOpen(false)}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#b3141b] px-4 py-2 text-xs font-bold text-white shadow-md shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
              >
                {user ? 'Open dashboard' : 'Sign in to workspace'}
                <IconArrow className="h-3.5 w-3.5" />
              </Link>
              <a
                href="tel:+63495665506"
                className="inline-flex min-h-[24px] items-center justify-center gap-1.5 font-mono text-[10.5px] font-semibold text-white/55 transition hover:text-white"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />
                Tel. (049566) 5506
              </a>
            </div>
          </div>
        </>
      )}
    </nav>
  )
}

/* ------------------------------------------------------------ hero mockup */

function HeroTelemetryCard({
  eyebrow,
  status,
  statusTone,
  code,
  meta,
  accent,
  positionClass,
}: {
  eyebrow: string
  status: string
  statusTone: string
  code: string
  meta?: string
  accent: React.ReactNode
  positionClass: string
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br from-[#191b22]/95 via-[#14161c]/95 to-[#1d1418]/90 px-3.5 py-2.5 shadow-[0_18px_38px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl ${positionClass}`}
    >
      <div
        className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute left-1.5 top-1.5 h-2 w-2 rounded-tl-[2px] border-l border-t border-white/35"
        aria-hidden
      />
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/45">
          {eyebrow}
        </span>
        <span
          className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold uppercase tracking-wider ${statusTone}`}
        >
          {status}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        {accent}
        <span className="font-mono text-xs font-bold tracking-tight text-white">{code}</span>
        {meta && (
          <span className="ml-auto pl-2 font-mono text-[11px] font-bold text-[#ff8589]">{meta}</span>
        )}
      </div>
    </div>
  )
}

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
      <div className="sweep anim-rise delay-2 absolute left-0 top-[74px] w-[83%] overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#191b22]/90 via-[#15171d]/85 to-[#231418]/80 p-5 shadow-[0_24px_54px_-16px_rgba(0,0,0,0.78)] backdrop-blur-xl">
        <div
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t border-[#ef3b3f]/65"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute bottom-2.5 right-2.5 h-2.5 w-2.5 rounded-br border-b border-r border-white/20"
          aria-hidden
        />
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">
              02 · Quotation
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-white">QT-2026-0001-R1</span>
              <span className="rounded border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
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
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/45">
            Total incl. 12% VAT
          </span>
          <span className="font-mono text-base font-bold text-white">₱•,•••.••</span>
        </div>
      </div>

      {/* 4 unified HUD telemetry satellite cards positioned cleanly around the main sheet */}
      <HeroTelemetryCard
        eyebrow="01 · Inquiry"
        status="Open"
        statusTone="border-sky-400/35 bg-sky-400/10 text-sky-300"
        code="INQ-2026-0042"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-sky-400/30 bg-sky-400/10">
            <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
          </span>
        }
        positionClass="anim-float delay-8 absolute left-0 top-0"
      />

      <HeroTelemetryCard
        eyebrow="05 · Billing"
        status="Approved"
        statusTone="border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
        code="PB-2026-0001-01"
        meta="₱•,•••.••"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#ef3b3f]/40 bg-[#b3141b]/25 font-mono text-[10px] font-bold text-[#ff8b8f]">
            ₱
          </span>
        }
        positionClass="anim-float delay-4 absolute right-0 top-2"
      />

      <HeroTelemetryCard
        eyebrow="03 · Fabrication"
        status="Released"
        statusTone="border-[#ef3b3f]/40 bg-[#b3141b]/20 text-[#ff8b8f]"
        code="BOM-2026-0001"
        accent={
          <span className="flex h-5 shrink-0 items-center justify-center rounded-md border border-[#ef3b3f]/40 bg-[#b3141b]/25 px-1.5 font-mono text-[9.5px] font-extrabold text-[#ff8b8f]">
            V2
          </span>
        }
        positionClass="anim-float delay-6 absolute bottom-[52px] right-0"
      />

      <HeroTelemetryCard
        eyebrow="04 · Closeout"
        status="Signed"
        statusTone="border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
        code="COC-2026-0001"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#b3141b] text-white shadow-sm shadow-[#b3141b]/40">
            <IconCheck className="h-3.5 w-3.5" />
          </span>
        }
        positionClass="anim-float-tilt absolute bottom-2 left-2"
      />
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

/* ----------------------------------------------------- insights carousel */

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

/* -------------------------------------------------------------- sections */

export function LandingPage() {
  const { user } = useAuth()
  const [activeSection, setActiveSection] = useState<SectionId>('')
  const [purposeFocus, setPurposeFocus] = useState<'legacy' | 'suite'>('suite')
  const [activeStepIdx, setActiveStepIdx] = useState(0)
  const [activeFeatureIdx, setActiveFeatureIdx] = useState(0)
  const [activeRoleIdx, setActiveRoleIdx] = useState(0)
  const [scrollProgress, setScrollProgress] = useState(0)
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
  const activeRole = ROLES_OVERVIEW[activeRoleIdx] ?? ROLES_OVERVIEW[0]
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
      const scrollable = document.documentElement.scrollHeight - window.innerHeight
      setScrollProgress(
        scrollable > 0 ? Math.min(100, Math.max(0, Math.round((window.scrollY / scrollable) * 100))) : 0,
      )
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
      <Nav
        activeSection={activeSection}
        scrollProgress={scrollProgress}
        onSelectSection={handleSelectSection}
      />

      {/* ------------------------------------------------------------ hero */}
      <header className="relative overflow-hidden">
        <div className="hero-grid absolute inset-0" aria-hidden />
        <div className="absolute -left-24 top-32 h-80 w-80 rounded-full bg-[#b3141b]/20 blur-[110px]" aria-hidden />
        <div
          className="absolute right-1/4 top-1/2 h-64 w-64 rounded-full bg-white/[0.05] blur-[90px]"
          aria-hidden
        />

        <div className="relative mx-auto grid max-w-6xl items-center gap-8 px-4 pb-16 pt-24 sm:gap-14 sm:px-5 sm:pb-24 sm:pt-32 lg:grid-cols-[1.05fr_1fr] lg:pb-20 lg:pt-28 xl:pb-28 xl:pt-36 2xl:max-w-7xl">
          <div>
            <div className="anim-fade-up delay-1 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.2em] text-white/70">
              <span className="relative flex h-2 w-2">
                <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-[#ef3b3f]" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-[#ef3b3f]" />
              </span>
              Project suite · Calamba, Laguna
            </div>

            <h1 className="anim-fade-up delay-2 mt-4 text-3xl font-extrabold leading-[1.08] tracking-tight sm:mt-6 sm:text-5xl lg:text-[3.6rem]">
              Quote. Build.
              <br />
              Certify.{' '}
              <span className="bg-gradient-to-r from-[#ef3b3f] via-[#ff7b80] to-[#ef3b3f] bg-clip-text text-transparent anim-gradient-pan">
                Collect.
              </span>
            </h1>

            <p className="anim-fade-up delay-3 mt-3.5 max-w-xl text-sm leading-relaxed text-white/60 sm:mt-5 sm:text-lg">
              METAL-PRO unifies quotations, bills of materials, completion certificates and
              progress billing — with exact peso math, versioned documents and role-based
              control from inquiry to collection.
            </p>

            <div className="anim-fade-up delay-4 mt-6 flex flex-wrap items-center gap-3 sm:mt-8 sm:gap-4">
              <Link
                to={user ? '/dashboard' : '/login'}
                className="group inline-flex items-center gap-2 rounded-full bg-[#b3141b] px-5 py-2.5 text-xs font-bold text-white shadow-xl shadow-[#b3141b]/35 transition hover:bg-[#d0181f] hover:shadow-[#b3141b]/55 active:scale-[.97] sm:px-7 sm:py-3.5 sm:text-sm"
              >
                {user ? 'Open dashboard' : 'Sign in to the suite'}
                <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </Link>
              <a
                href="#workflow"
                onClick={() => handleSelectSection('workflow')}
                className="inline-flex items-center gap-2 rounded-full border border-white/20 px-5 py-2.5 text-xs font-semibold text-white/80 transition hover:border-white/45 hover:text-white sm:px-7 sm:py-3.5 sm:text-sm"
              >
                See how it works
              </a>
            </div>

            <div className="anim-fade-up delay-5 mt-7 flex flex-wrap gap-x-5 gap-y-2 border-t border-white/10 pt-4 text-xs text-white/50 sm:mt-10 sm:gap-x-8 sm:gap-y-3 sm:pt-6 sm:text-sm">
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

            {/* Compact mobile pipeline showcase where full 460×430 Mockup is hidden */}
            <div className="anim-fade-up delay-5 mt-6 overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#191b22]/95 via-[#14161c]/95 to-[#221318]/90 p-3.5 shadow-xl shadow-black/45 md:hidden">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/50">
                  Live Project Thread
                </span>
                <span className="rounded border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9px] font-bold uppercase text-emerald-300">
                  QT-2026-0001-R1
                </span>
              </div>
              <div className="mt-2.5 grid grid-cols-5 gap-1.5">
                {[
                  ['01', 'INQ', 'bg-sky-400'],
                  ['02', 'QT', 'bg-[#ef3b3f]'],
                  ['03', 'BOM', 'bg-amber-400'],
                  ['04', 'COC', 'bg-emerald-400'],
                  ['05', 'PB', 'bg-[#ff7b80]'],
                ].map(([n, code, dot]) => (
                  <div
                    key={code}
                    className="flex flex-col items-center rounded-lg border border-white/10 bg-white/[0.04] py-1.5"
                  >
                    <div className="flex items-center gap-1">
                      <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
                      <span className="font-mono text-[8.5px] text-white/45">{n}</span>
                    </div>
                    <span className="mt-0.5 font-mono text-[10px] font-extrabold text-white">
                      {code}
                    </span>
                  </div>
                ))}
              </div>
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
      <section id="purpose" className="scroll-mt-20 bg-white py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="mx-auto max-w-3xl text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Our purpose
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl">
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
            <div className="inline-flex rounded-full border border-slate-200 bg-[#eaedf4] p-1 shadow-inner">
              {(
                [
                  ['legacy', 'Legacy Spreadsheets'],
                  ['suite', 'METAL-PRO Suite'],
                ] as const
              ).map(([key, label]) => {
                const selected = purposeFocus === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setPurposeFocus(key)}
                    aria-pressed={selected}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-xs font-bold transition ${
                      selected
                        ? 'bg-[#141519] text-white shadow-sm'
                        : 'text-steel hover:text-ink'
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        selected ? 'bg-[#ef3b3f]' : 'bg-steel/35'
                      }`}
                    />
                    {label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <Reveal delay={60} className="h-full">
              <button
                type="button"
                onClick={() => setPurposeFocus('legacy')}
                aria-pressed={purposeFocus === 'legacy'}
                className={`tech-card group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border p-4 text-left transition sm:p-7 ${
                  purposeFocus === 'legacy'
                    ? 'border-brand/60 bg-white ring-2 ring-brand/15 shadow-lg shadow-brand/10'
                    : 'border-line/70 bg-[#fafafb]/85 opacity-85 hover:opacity-100'
                }`}
              >
                <span
                  className="pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t border-ink/20"
                  aria-hidden
                />
                <span
                  className="pointer-events-none absolute bottom-0 right-0 h-5 w-12 bg-gradient-to-r from-slate-300/75 to-slate-400/75 opacity-60"
                  style={{ clipPath: 'polygon(26% 100%, 52% 28%, 100% 0, 100% 100%)' }}
                  aria-hidden
                />
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-line/70 bg-white text-brand shadow-xs">
                      <IconX className="h-5 w-5" />
                    </span>
                    <div>
                      <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel/75">
                        01 · Legacy Spreadsheets
                      </div>
                      <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-ink">
                        Without a system of record
                      </h3>
                    </div>
                  </div>
                  {purposeFocus === 'legacy' ? (
                    <span className="rounded-full border border-brand/25 bg-brand-light px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-brand">
                      Focused
                    </span>
                  ) : (
                    <span className="rounded-full border border-line/70 bg-label/70 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-steel">
                      Risky
                    </span>
                  )}
                </div>
                <ul className="mt-5 space-y-2.5">
                  {PAINS.map((t, i) => (
                    <li key={t}>
                      <Reveal
                        delay={140 + i * 70}
                        className="flex items-start gap-3 rounded-xl border border-line/50 bg-[#fafafb] px-3 py-2.5 text-sm leading-relaxed text-steel"
                      >
                        <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-brand/25 bg-brand-light text-brand">
                          <IconX className="h-3.5 w-3.5" />
                        </span>
                        <span>{t}</span>
                      </Reveal>
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-5">
                  <div className="flex items-center justify-between gap-2 border-t border-line/55 pt-3 pr-8 font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
                    <span>Exposed Risks: Drift · Re-entry · Conflict</span>
                  </div>
                </div>
              </button>
            </Reveal>

            <Reveal delay={140} className="h-full">
              <button
                type="button"
                onClick={() => setPurposeFocus('suite')}
                aria-pressed={purposeFocus === 'suite'}
                className={`tech-card tech-card-dark relative flex h-full w-full flex-col overflow-hidden rounded-2xl p-4 text-left text-white transition sm:p-7 ${
                  purposeFocus === 'suite'
                    ? 'ring-2 ring-[#ef3b3f] shadow-xl shadow-[#b3141b]/20'
                    : 'opacity-85 hover:opacity-100'
                }`}
              >
                <span
                  className="pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t border-[#ef3b3f]/65"
                  aria-hidden
                />
                <span
                  className="pointer-events-none absolute bottom-0 right-0 h-5 w-12 bg-gradient-to-r from-[#b3141b] to-[#ef3b3f] opacity-90"
                  style={{ clipPath: 'polygon(26% 100%, 52% 28%, 100% 0, 100% 100%)' }}
                  aria-hidden
                />
                <div
                  className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#b3141b]/30 blur-3xl"
                  aria-hidden
                />
                <div className="relative flex flex-1 flex-col">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#b3141b] text-white shadow-md shadow-[#b3141b]/40">
                        <IconCheck className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-[#ff8b8f]">
                          02 · System of Record
                        </div>
                        <h3 className="text-sm font-extrabold uppercase tracking-[0.12em] text-white">
                          With METAL-PRO Suite
                        </h3>
                      </div>
                    </div>
                    {purposeFocus === 'suite' && (
                      <span className="rounded-full border border-emerald-400/30 bg-emerald-400/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                        Active
                      </span>
                    )}
                  </div>
                  <ul className="mt-5 space-y-2.5">
                    {ANSWERS.map((t, i) => (
                      <li key={t}>
                        <Reveal
                          delay={220 + i * 70}
                          className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 text-sm leading-relaxed text-white/80"
                        >
                          <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-emerald-400/30 bg-emerald-400/15 text-emerald-300">
                            <IconCheck className="h-3.5 w-3.5" />
                          </span>
                          <span>{t}</span>
                        </Reveal>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-auto pt-5">
                    <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-3 pr-8 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300/90">
                      <span>Built-in Safeguard: Exact Math · Full Audit Trail</span>
                    </div>
                  </div>
                </div>
              </button>
            </Reveal>
          </div>
        </div>
      </section>

      {/* -------------------------------------------------------- workflow */}
      <section id="workflow" className="scroll-mt-20 border-y border-slate-200/80 bg-[#eaedf4] py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="mx-auto max-w-2xl text-center">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                The workflow
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl">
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
            <div className="mt-7 grid items-center gap-4 rounded-2xl border border-line/70 bg-white p-4 shadow-sm sm:mt-10 sm:gap-6 sm:p-6 md:grid-cols-[1.25fr_auto]">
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
      <section id="features" className="scroll-mt-20 bg-white py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Built for the trade
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl">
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

          <div className="mt-10 grid gap-4 sm:mt-12 sm:grid-cols-2 sm:gap-5 lg:grid-cols-3">
            {FEATURES.map((f, i) => {
              const Icon = f.icon
              const active = activeFeatureIdx === i
              return (
                <Reveal key={f.title} delay={(i % 3) * 90} className="h-full">
                  <button
                    type="button"
                    onClick={() => setActiveFeatureIdx(i)}
                    aria-pressed={active}
                    className={`tech-card lift group relative flex h-full w-full flex-col overflow-hidden rounded-2xl border bg-gradient-to-br from-white via-white to-[#f5f7fb] p-4 text-left transition sm:p-6 ${
                      active
                        ? 'border-brand/70 shadow-[0_18px_38px_-18px_rgba(179,20,27,0.34)] ring-2 ring-brand/15'
                        : 'border-line/70 shadow-[0_4px_14px_-8px_rgba(15,23,42,0.12)] hover:border-brand/45'
                    }`}
                  >
                    {/* HUD top-left corner L-bracket */}
                    <span
                      className={`pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t transition-colors ${
                        active ? 'border-brand/70' : 'border-ink/15 group-hover:border-brand/45'
                      }`}
                      aria-hidden
                    />
                    {/* Signature diagonal corner sheen */}
                    <span
                      className={`pointer-events-none absolute bottom-0 right-0 h-5 w-12 transition-opacity ${
                        active
                          ? 'bg-gradient-to-r from-[#b3141b] to-[#ef3b3f] opacity-90'
                          : 'bg-gradient-to-r from-slate-300/70 to-slate-400/70 opacity-45 group-hover:from-[#b3141b]/75 group-hover:to-[#ef3b3f]/75 group-hover:opacity-80'
                      }`}
                      style={{ clipPath: 'polygon(26% 100%, 52% 28%, 100% 0, 100% 100%)' }}
                      aria-hidden
                    />

                    <div className="relative flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <div
                          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition duration-300 ${
                            active
                              ? 'scale-105 border-brand bg-brand text-white shadow-md shadow-brand/25'
                              : 'border-brand/25 bg-[#fff2f3] text-brand group-hover:scale-105 group-hover:border-brand group-hover:bg-brand group-hover:text-white'
                          }`}
                        >
                          <Icon className="h-5 w-5" />
                        </div>
                        <span className="h-5 w-px shrink-0 bg-line/70" aria-hidden />
                        <span className="truncate font-mono text-[10px] font-extrabold uppercase tracking-[0.14em] text-steel">
                          {f.code}
                        </span>
                      </div>

                      {active ? (
                        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-brand/25 bg-brand-light px-2.5 py-0.5 font-mono text-[9.5px] font-extrabold uppercase tracking-wider text-brand">
                          <span className="h-1.5 w-1.5 rounded-full bg-brand" />
                          Selected
                        </span>
                      ) : (
                        <span className="shrink-0 rounded-full border border-line/70 bg-label/70 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-steel transition group-hover:border-brand/30 group-hover:text-brand">
                          {f.tag}
                        </span>
                      )}
                    </div>

                    <h3
                      className={`relative mt-4 text-base font-extrabold tracking-tight ${
                        active ? 'text-brand' : 'text-ink'
                      }`}
                    >
                      {f.title}
                    </h3>
                    <p className="relative mt-1.5 text-sm leading-relaxed text-steel">{f.copy}</p>

                    <div className="relative mt-auto pt-4">
                      <div className="flex items-center justify-between gap-2 border-t border-line/55 pt-2.5 pr-7 font-mono text-[10.5px] font-semibold text-ink/75">
                        <span className="flex min-w-0 items-center gap-1.5 truncate">
                          <span
                            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                              active ? 'bg-brand' : 'bg-steel/45 group-hover:bg-brand'
                            }`}
                          />
                          <span className="truncate">{f.spec}</span>
                        </span>
                        <IconArrow
                          className={`h-3.5 w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5 ${
                            active ? 'text-brand' : 'text-steel/60 group-hover:text-brand'
                          }`}
                        />
                      </div>
                    </div>
                  </button>
                </Reveal>
              )
            })}
          </div>
          {/* 6 Enforced RBAC Roles interactive governance matrix */}
          <Reveal delay={140}>
            <div className="tech-card tech-card-dark mt-6 rounded-2xl border border-white/10 p-4 text-white shadow-xl sm:mt-8 sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff7b80]">
                    Server-Enforced RBAC Matrix
                  </div>
                  <h3 className="mt-1 text-base font-extrabold tracking-tight text-white sm:text-lg">
                    Six distinct roles · every API route &amp; button guarded
                  </h3>
                </div>
                <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
                  {activeRole.badge}
                </span>
              </div>

              <div className="mt-4 flex flex-wrap gap-1.5 sm:gap-2">
                {ROLES_OVERVIEW.map((r, idx) => {
                  const selected = idx === activeRoleIdx
                  return (
                    <button
                      key={r.name}
                      type="button"
                      onClick={() => setActiveRoleIdx(idx)}
                      aria-pressed={selected}
                      className={`inline-flex min-h-[24px] items-center gap-2 rounded-lg border px-3 py-1.5 font-mono text-[11px] font-bold transition ${
                        selected
                          ? 'border-[#ef3b3f] bg-[#b3141b] text-white shadow-sm shadow-[#b3141b]/40'
                          : 'border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${selected ? 'bg-white' : 'bg-[#ef3b3f]/75'}`}
                      />
                      {r.name}
                    </button>
                  )
                })}
              </div>

              <div className="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                    {activeRole.stage} AUTHORITY
                  </div>
                  <p className="mt-0.5 text-xs leading-relaxed text-white/80 sm:text-sm">
                    {activeRole.scope}
                  </p>
                </div>
                <span className="shrink-0 self-start rounded-md border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] font-bold text-white/80 sm:self-auto">
                  {activeRole.name}
                </span>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------------------------------------ about */}
      <section id="about" className="relative scroll-mt-20 overflow-hidden bg-[#121318] py-12 text-white sm:py-20">
        <div className="hero-grid absolute inset-0 opacity-50" aria-hidden />
        <div
          className="pointer-events-none absolute -right-24 top-12 h-80 w-80 rounded-full bg-[#b3141b]/20 blur-[110px]"
          aria-hidden
        />
        <div className="relative mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-[1.1fr_1fr] 2xl:max-w-7xl">
          <div>
            <Reveal>
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-[#ff5a60]">
                The company
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:mt-3 sm:text-4xl">
                Metal-Pro Industrial Products and Services
              </h2>
            </Reveal>
            <Reveal delay={90}>
              <p className="mt-4 text-base leading-relaxed text-white/70">
                A Calamba-based industrial contractor handling steel fabrication and
                installation, protective coating systems, and delivery &amp; erection for
                commercial and industrial clients.
              </p>
              <p className="mt-3 text-base leading-relaxed text-white/70">
                This suite is that work&rsquo;s paper trail made software — the same quotations,
                certificates and billings the company issues every day, produced, versioned and
                signed on one record instead of scattered files.
              </p>
            </Reveal>
            <Reveal delay={180}>
              <div className="mt-6 flex items-center gap-3 rounded-xl border border-white/12 bg-white/[0.05] px-4 py-3 backdrop-blur-sm">
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#b3141b]/25 text-[#ff7b80] ring-1 ring-[#ef3b3f]/30">
                  <IconAward className="h-4 w-4" />
                </span>
                <div>
                  <div className="text-sm font-bold text-white">Elmer E. Donato</div>
                  <div className="text-xs text-white/60">General Manager, Metal-Pro</div>
                </div>
              </div>
            </Reveal>
            <Reveal delay={260}>
              <div className="mt-5 flex flex-wrap gap-2 text-xs">
                {TRADE_CAPABILITIES.map((cap) => (
                  <span
                    key={cap}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-3 py-1.5 font-semibold text-white/85"
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />
                    {cap}
                  </span>
                ))}
              </div>
            </Reveal>
          </div>

          <Reveal delay={140}>
            <div className="lift rounded-2xl border border-white/15 bg-white p-4 text-ink shadow-[0_28px_60px_-20px_rgba(0,0,0,0.65)] sm:rounded-3xl sm:p-7">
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
      <section id="insights" className="scroll-mt-20 border-t border-slate-200/80 bg-gradient-to-b from-[#edf0f6] to-[#e6eaf2] py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Performance insights
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl">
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
      <section className="relative overflow-hidden bg-[#141519] py-10 sm:py-16">
        <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
        <div className="absolute -top-20 left-1/3 h-56 w-56 rounded-full bg-[#b3141b]/25 blur-[90px]" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-5 2xl:max-w-7xl">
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
                <div className="tech-card tech-card-dark flex h-full min-h-[120px] flex-col justify-between rounded-2xl border border-white/12 p-3.5 text-left shadow-lg shadow-black/25 sm:min-h-[168px] sm:p-6">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-white/45 sm:text-[10px] sm:tracking-[0.18em]">
                      {fact.tag}
                    </span>
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#ef3b3f]" />
                  </div>
                  <div className="my-1.5 text-2xl font-extrabold tracking-tight text-white sm:my-3 sm:text-[2.75rem]">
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
      <section className="bg-[#eaedf4] py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="relative overflow-hidden rounded-2xl border border-[#8d1016]/40 bg-gradient-to-br from-[#6d0c11] via-[#a31219] to-[#c41921] p-5 text-white shadow-2xl shadow-[#8d1016]/30 sm:rounded-3xl sm:p-11 lg:p-12">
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
                  <h2 className="mt-3 text-2xl font-extrabold leading-tight tracking-tight sm:mt-4 sm:text-4xl">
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

      {scrollProgress > 12 && (
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          className="anim-fade fixed bottom-5 right-5 z-40 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-[#141519]/90 px-3.5 py-2 font-mono text-[11px] font-bold uppercase tracking-wider text-white shadow-xl shadow-black/40 backdrop-blur transition hover:border-[#ef3b3f] hover:bg-[#b3141b]"
        >
          ↑ Top
        </button>
      )}
    </div>
  )
}

function Footer() {
  const { user } = useAuth()

  return (
    <footer className="border-t border-white/10 bg-[#0e0f12] py-12 text-white/45">
      <div className="mx-auto max-w-6xl px-5 2xl:max-w-7xl">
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
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-white/60">
                <span>Barandal, Calamba, Laguna</span>
                <span>·</span>
                <a href="tel:+63495665506" className="transition hover:text-white">
                  Tel. (049566) 5506
                </a>
              </div>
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
                  <li>
                    <a href="#insights" className="inline-flex min-h-[24px] items-center transition hover:text-white">
                      Insights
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
                    <Link
                      to="/company-profile"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[24px] items-center gap-1 transition hover:text-white"
                    >
                      Company Profile <span aria-hidden>↗</span>
                    </Link>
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
