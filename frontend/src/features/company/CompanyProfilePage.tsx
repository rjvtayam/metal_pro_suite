import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import letterhead from '../../assets/mpro_document_logo.png'
import { Reveal } from '../../shared/lib/motion'
import { Logo } from '../../shared/ui/Logo'
import { useAuth } from '../auth/auth'
import { IconArrow, IconAward, IconCheck, IconDoc, IconShield } from '../landing/LandingIcons'
import {
  CAPABILITY_PILLARS,
  COMPANY_PROFILE_INFO,
  CORE_PILLARS,
  GOVERNANCE_WORKFLOW,
  INDUSTRY_SECTORS,
} from './companyProfileData'

/** Header section anchors; ids match the page's scroll-mt-20 sections. */
const CP_SECTIONS = [
  { id: 'cp-overview', code: '01', label: 'Overview', desc: 'Executive summary' },
  { id: 'cp-capabilities', code: '02', label: 'Capabilities', desc: 'Four trade pillars' },
  { id: 'cp-industries', code: '03', label: 'Sectors', desc: 'Industry coverage' },
  { id: 'cp-governance', code: '04', label: 'Governance', desc: 'Approval workflow' },
  { id: 'cp-contact', code: '05', label: 'Contact', desc: 'Offices & contact' },
] as const

export function CompanyProfilePage() {
  const { user } = useAuth()
  const [selectedCapId, setSelectedCapId] = useState(CAPABILITY_PILLARS[0].id)
  const [copiedDetails, setCopiedDetails] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const [mobileOpen, setMobileOpen] = useState(false)
  const scrollLockUntilRef = useRef(0)

  /* Scrollspy: same trigger line, bottom fallback and click-lock as the suite nav. */
  useEffect(() => {
    const updateActive = () => {
      if (Date.now() < scrollLockUntilRef.current) return
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48
      if (nearBottom) {
        setActiveSection(CP_SECTIONS[CP_SECTIONS.length - 1].id)
        return
      }
      const triggerY = window.innerHeight * 0.35
      let current = ''
      for (const item of CP_SECTIONS) {
        const el = document.getElementById(item.id)
        if (!el) continue
        if (el.getBoundingClientRect().top <= triggerY) current = item.id
      }
      setActiveSection(current)
    }
    updateActive()
    window.addEventListener('scroll', updateActive, { passive: true })
    window.addEventListener('resize', updateActive)
    return () => {
      window.removeEventListener('scroll', updateActive)
      window.removeEventListener('resize', updateActive)
    }
  }, [])

  useEffect(() => {
    if (!mobileOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [mobileOpen])

  function jumpTo(id: string) {
    scrollLockUntilRef.current = Date.now() + 750
    setActiveSection(id)
    setMobileOpen(false)
    document.getElementById(id)?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const activeCap =
    CAPABILITY_PILLARS.find((c) => c.id === selectedCapId) ?? CAPABILITY_PILLARS[0]

  async function handleCopyCredentials() {
    const summary = [
      COMPANY_PROFILE_INFO.legalName,
      `General Manager: ${COMPANY_PROFILE_INFO.generalManager}`,
      `Operations Hub: ${COMPANY_PROFILE_INFO.operationsAddress}`,
      `Registered Office: ${COMPANY_PROFILE_INFO.registeredAddress}`,
      `Telephone: ${COMPANY_PROFILE_INFO.phoneDisplay}`,
      `Email: ${COMPANY_PROFILE_INFO.emailDisplay}`,
      `Service Coverage: ${COMPANY_PROFILE_INFO.coverageZones.join(' · ')}`,
    ].join('\n')

    try {
      await navigator.clipboard.writeText(summary)
      setCopiedDetails(true)
      window.setTimeout(() => setCopiedDetails(false), 2000)
    } catch {
      /* ignore clipboard unavailability */
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#0c0e13] text-ink">
      {/* --------------------------------------------------- sticky header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0e0f12]/95 text-white backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-5 2xl:max-w-7xl">
          <div className="flex items-center gap-3">
            <Link
              to="/"
              className="group flex items-center gap-2 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-white/80 transition hover:border-white/30 hover:text-white"
            >
              <span aria-hidden>←</span>
              <span className="hidden sm:inline">Suite Overview</span>
              <span className="sm:hidden">Overview</span>
            </Link>
            <div className="hidden h-5 w-px bg-white/15 md:block" aria-hidden />
            <div className="hidden md:block">
              <Logo tone="dark" markClass="h-6 w-6" textClass="text-sm" />
            </div>
          </div>

          <nav
            aria-label="Company profile sections"
            className="hidden items-center gap-1 lg:flex"
          >
            {CP_SECTIONS.map((item) => {
              const active = activeSection === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpTo(item.id)}
                  aria-current={active ? 'location' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-medium transition ${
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
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden min-h-[34px] items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/12 sm:inline-flex"
            >
              <IconDoc className="h-3.5 w-3.5 text-[#ff8589]" />
              <span>Print Profile</span>
            </button>
            <Link
              to={user ? '/dashboard' : '/login'}
              aria-label={user ? 'Open dashboard' : 'Client / Staff Sign in'}
              className="inline-flex min-h-[34px] items-center rounded-full bg-[#b3141b] px-4 py-1.5 text-xs font-bold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
            >
              <span className="sm:hidden">{user ? 'Dashboard' : 'Sign in'}</span>
              <span className="hidden sm:inline">
                {user ? 'Open dashboard' : 'Client / Staff Sign in'}
              </span>
            </Link>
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
              <svg
                viewBox="0 0 24 24"
                className="h-4 w-4"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
              >
                {mobileOpen ? (
                  <path strokeLinecap="round" d="M6 6l12 12M18 6 6 18" />
                ) : (
                  <path strokeLinecap="round" d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
      </header>

      {mobileOpen && (
        <>
          <div
            className="fixed inset-0 top-[66px] z-40 bg-black/75 backdrop-blur-xs lg:hidden print:hidden"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <div
            id="company-profile-mobile-menu"
            className="fixed right-3 top-[72px] z-50 w-[64vw] min-w-[228px] max-w-[270px] overflow-hidden rounded-2xl border border-white/15 bg-[#121318] p-3 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.95)] sm:right-5 sm:w-1/2 sm:max-w-[340px] sm:p-4 lg:hidden print:hidden"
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
              {CP_SECTIONS.map((item) => {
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

      {/* -------------------------------------------------- executive hero */}
      <section className="relative overflow-hidden bg-[#0c0e13] py-12 text-white sm:py-20 print:bg-white print:py-6 print:text-ink">
        <div className="hero-grid absolute inset-0 opacity-75 print:hidden" aria-hidden />
        <div
          className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-[#b3141b]/25 blur-[120px] print:hidden"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-[#b3141b]/18 blur-[120px] print:hidden"
          aria-hidden
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/85 print:border-line print:text-brand">
                <span className="h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />
                Official Company Profile · Calamba, Laguna
              </div>

              <h1 className="mt-5 text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl print:text-3xl print:text-ink">
                Precision Steel Fabrication &amp; Industrial Contracting.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg print:text-steel">
                <strong className="font-bold text-white print:text-ink">
                  {COMPANY_PROFILE_INFO.legalName}
                </strong>{' '}
                delivers structural steelwork, custom SS304 fabrications, protective industrial
                coatings, and full on-site erection across Laguna, the CALABARZON manufacturing
                corridor, and Metro Manila.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3 print:hidden">
                <a
                  href="#cp-capabilities"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#b3141b] px-6 py-3 text-sm font-bold text-white shadow-xl shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
                >
                  Explore Capabilities
                  <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-5 py-3 text-sm font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
                >
                  {copiedDetails ? 'Corporate Details Copied ✓' : 'Copy Corporate Details'}
                </button>
              </div>

              {/* Trust indicators */}
              <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { label: 'Core Trades', value: '4 Disciplines' },
                  { label: 'Service Footprint', value: 'CALABARZON & NCR' },
                  { label: 'Project Control', value: 'BOM · COC · WAC' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-3 backdrop-blur-xs print:border-line print:bg-[#fafafb]"
                  >
                    <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                      {stat.label}
                    </div>
                    <div className="mt-1 text-sm font-extrabold text-white print:text-ink">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Corporate letterhead dossier card */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white p-5 text-ink shadow-[0_28px_64px_-20px_rgba(0,0,0,0.75)] sm:rounded-3xl sm:p-7 print:border-line print:shadow-none">
                <div
                  className="pointer-events-none absolute inset-x-0 top-0 h-1.5 bg-gradient-to-r from-[#8d1016] via-[#b3141b] to-[#ef3b3f]"
                  aria-hidden
                />
                <div className="flex items-start justify-between gap-4 border-b border-dashed border-line pb-5 pt-1">
                  <img
                    src={letterhead}
                    alt={COMPANY_PROFILE_INFO.legalName}
                    className="h-12 w-auto sm:h-14"
                  />
                  <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-emerald-700">
                    Active Hub
                  </span>
                </div>

                <dl className="mt-5 space-y-3.5 text-xs">
                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Legal Trade Name
                    </dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-ink">
                      {COMPANY_PROFILE_INFO.legalName}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Operations Hub (Workshop &amp; Fabrication)
                    </dt>
                    <dd className="mt-0.5 leading-relaxed font-medium text-ink">
                      {COMPANY_PROFILE_INFO.operationsAddress}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Registered Office Address
                    </dt>
                    <dd className="mt-0.5 leading-relaxed font-medium text-ink">
                      {COMPANY_PROFILE_INFO.registeredAddress}
                    </dd>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-line/60 pt-3.5 sm:grid-cols-2">
                    <div>
                      <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                        Telefax / Direct Line
                      </dt>
                      <dd className="mt-0.5 font-mono font-bold text-ink">
                        <a
                          href={COMPANY_PROFILE_INFO.phoneHref}
                          className="transition hover:text-brand"
                        >
                          {COMPANY_PROFILE_INFO.phoneDisplay}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                        Corporate Email
                      </dt>
                      <dd className="mt-0.5 truncate font-mono font-bold text-ink">
                        <a
                          href={COMPANY_PROFILE_INFO.emailHref}
                          className="transition hover:text-brand"
                        >
                          {COMPANY_PROFILE_INFO.emailDisplay}
                        </a>
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-light text-brand">
                        <IconAward className="h-4 w-4" />
                      </span>
                      <div>
                        <div className="font-mono text-[9px] font-bold uppercase tracking-wider text-steel">
                          {COMPANY_PROFILE_INFO.managerTitle}
                        </div>
                        <div className="text-xs font-extrabold text-ink">
                          {COMPANY_PROFILE_INFO.generalManager}
                        </div>
                      </div>
                    </div>
                    <span className="font-mono text-[10px] font-semibold text-steel">
                      {COMPANY_PROFILE_INFO.plusCode}
                    </span>
                  </div>
                </dl>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------- leadership, mission & pillars */}
      <section id="cp-overview" className="scroll-mt-20 bg-white py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Corporate Identity &amp; Mandate
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                  Built for Industrial Reliability from Estimate to Warranty
                </h2>
                <p className="mt-4 text-base leading-relaxed text-steel">
                  Operating out of Barandal, Calamba City, Metal-Pro Industrial Products and
                  Services bridges hands-on metalwork craftsmanship with disciplined engineering
                  governance. Whether fabricating heavy structural canopies, hygienic SS304 plant
                  equipment, or protective coating assemblies, every engagement follows a verifiable
                  document trail.
                </p>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-line/70 bg-[#fafafb] p-5">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                      Our Vision
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink">
                      To be the trusted industrial steel fabrication and custom metalwork partner
                      across CALABARZON and Metro Manila—recognized for precision workmanship,
                      on-schedule site erection, and transparent project records.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-line/70 bg-[#fafafb] p-5">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                      Our Mission
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink">
                      To engineer, fabricate, coat, and install durable industrial steel systems
                      backed by disciplined material bills, before/after quality photo records, and
                      straightforward warranty accountability.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                {CORE_PILLARS.map((pillar) => (
                  <div
                    key={pillar.tag}
                    className="tech-card lift relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-white p-5 shadow-[0_10px_28px_-18px_rgba(15,23,42,0.18)]"
                  >
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        {pillar.tag}
                      </div>
                      <h3 className="mt-2 text-base font-extrabold tracking-tight text-ink">
                        {pillar.title}
                      </h3>
                      <p className="mt-2 text-xs leading-relaxed text-steel sm:text-sm">
                        {pillar.copy}
                      </p>
                    </div>
                    <div className="mt-4 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-steel">
                      <IconShield className="h-3.5 w-3.5 text-brand" />
                      <span>Standard Practice</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* -------------------------------------- interactive capabilities */}
      <section
        id="cp-capabilities"
        className="relative scroll-mt-20 overflow-hidden bg-[#121318] py-12 text-white sm:py-20 print:bg-[#f6f7f9] print:text-ink"
      >
        <div className="hero-grid absolute inset-0 opacity-45 print:hidden" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-[#ff5a60] print:text-brand">
                Technical Capabilities
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-4xl print:text-ink">
                Four Specialized Fabrication &amp; Field Disciplines
              </h2>
              <p className="mt-3 text-base leading-relaxed text-white/70 print:text-steel">
                Select any trade discipline below to inspect typical materials, shop deliverables,
                and industrial applications.
              </p>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
            {/* Selector buttons */}
            <div
              className="grid gap-3 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1"
              role="tablist"
              aria-label="Metal-Pro trade capabilities"
            >
              {CAPABILITY_PILLARS.map((cap) => {
                const selected = cap.id === activeCap.id
                return (
                  <button
                    key={cap.id}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    onClick={() => setSelectedCapId(cap.id)}
                    className={`rounded-2xl border p-4 text-left transition ${
                      selected
                        ? 'border-[#ef3b3f]/75 bg-gradient-to-r from-[#b3141b]/25 via-[#b3141b]/12 to-white/[0.04] text-white shadow-lg'
                        : 'border-white/12 bg-white/[0.03] text-white/75 hover:border-white/25 hover:bg-white/[0.06] hover:text-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8589]">
                        {cap.code}
                      </span>
                      <span className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white/80">
                        {cap.tag}
                      </span>
                    </div>
                    <div className="mt-1.5 text-base font-extrabold tracking-tight">
                      {cap.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-white/65 line-clamp-2">
                      {cap.summary}
                    </p>
                  </button>
                )
              })}
            </div>

            {/* Active capability detail card */}
            <div className="lg:col-span-7">
              <div className="tech-card tech-card-dark flex h-full flex-col justify-between rounded-2xl border border-white/15 p-6 shadow-2xl sm:p-8 print:border-line print:bg-white print:text-ink">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4 print:border-line">
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff8589] print:text-brand">
                        {activeCap.code} · {activeCap.tag}
                      </div>
                      <h3 className="mt-1 text-xl font-extrabold text-white sm:text-2xl print:text-ink">
                        {activeCap.title}
                      </h3>
                    </div>
                    <span className="rounded-full border border-emerald-400/35 bg-emerald-400/10 px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300 print:text-emerald-700">
                      Turnkey Ready
                    </span>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-white/80 sm:text-base print:text-steel">
                    {activeCap.summary}
                  </p>

                  <div className="mt-6 grid gap-5 sm:grid-cols-2">
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                        Standard Materials &amp; Grades
                      </div>
                      <ul className="mt-3 space-y-2">
                        {activeCap.materials.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs font-medium text-white/85 sm:text-sm print:text-ink"
                          >
                            <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#ef3b3f]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                        Typical Shop &amp; Site Deliverables
                      </div>
                      <ul className="mt-3 space-y-2">
                        {activeCap.deliverables.map((item) => (
                          <li
                            key={item}
                            className="flex items-start gap-2 text-xs font-medium text-white/85 sm:text-sm print:text-ink"
                          >
                            <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#ef3b3f]" />
                            <span>{item}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>

                <div className="mt-6 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3 print:border-line print:bg-[#fafafb]">
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                    Primary Environment Applications
                  </div>
                  <div className="mt-1 text-xs font-semibold text-white sm:text-sm print:text-ink">
                    {activeCap.applications}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* -------------------------------------- sectors & traceability */}
      <section id="cp-industries" className="scroll-mt-20 bg-[#f1f3f7] py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Sectors &amp; Service Coverage
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                Built for Industrial Parks, Plants &amp; Commercial Facilities
              </h2>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRY_SECTORS.map((sec) => (
              <div
                key={sec.code}
                className="tech-card rounded-2xl border border-line/75 bg-white p-5 shadow-xs"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                  {sec.code}
                </div>
                <h3 className="mt-2 text-base font-extrabold text-ink">{sec.name}</h3>
                <p className="mt-2 text-xs leading-relaxed text-steel sm:text-sm">{sec.focus}</p>
              </div>
            ))}
          </div>

          {/* Service area banner */}
          <div className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-line/75 bg-white px-5 py-4 shadow-xs">
            <div>
              <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-steel">
                Active Dispatch &amp; Mobilization Corridor
              </div>
              <div className="mt-1 text-sm font-bold text-ink">
                {COMPANY_PROFILE_INFO.coverageZones.join(' · ')}
              </div>
            </div>
            <Link
              to="/#location"
              className="inline-flex min-h-[28px] items-center gap-1.5 rounded-full border border-line bg-[#fafafb] px-4 py-1.5 text-xs font-bold text-ink transition hover:border-brand hover:text-brand print:hidden"
            >
              <span>View Interactive Calamba Map</span>
              <IconArrow className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>

      {/* ----------------------------------------- delivery governance */}
      <section id="cp-governance" className="scroll-mt-20 bg-white py-12 text-ink sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Audit-Ready Delivery Governance
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                  From Site Survey to Signed Warranty Certificate
                </h2>
                <p className="mt-3 text-base leading-relaxed text-steel">
                  Unlike informal contractors running scattered spreadsheets, Metal-Pro documents
                  every milestone inside the METAL-PRO Suite paper trail—protecting both client
                  procurement teams and project engineers.
                </p>
              </div>
              <div className="rounded-xl border border-line/70 bg-[#fafafb] px-4 py-2.5 font-mono text-xs font-bold text-ink">
                PRJ → QT → BOM → COC / WAC → AR LEDGER
              </div>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-4 md:grid-cols-5">
            {GOVERNANCE_WORKFLOW.map((item) => (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-2xl border border-line/75 bg-[#fafafb] p-4"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#b3141b] font-mono text-xs font-extrabold text-white">
                      {item.step}
                    </span>
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-steel">
                      {item.docRef}
                    </span>
                  </div>
                  <h3 className="mt-3 text-sm font-extrabold leading-snug text-ink">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-xs leading-relaxed text-steel">{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------------------- contact CTA */}
      <section
        id="cp-contact"
        className="scroll-mt-20 border-t border-white/10 bg-[#141519] py-12 text-white sm:py-16 print:border-t print:border-line print:bg-white print:text-ink"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <div className="relative overflow-hidden rounded-3xl border border-[#8d1016]/45 bg-gradient-to-br from-[#6d0c11] via-[#a31219] to-[#c41921] p-6 text-white shadow-2xl sm:p-10 print:border-line print:bg-none print:text-ink print:shadow-none">
            <div className="hero-grid absolute inset-0 opacity-30 print:hidden" aria-hidden />
            <div className="relative flex flex-col justify-between gap-8 lg:flex-row lg:items-center">
              <div className="max-w-2xl">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/85 print:text-brand">
                  Direct Project &amp; RFQ Inquiries
                </div>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Request a Site Survey or Industrial Quotation
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-white/85 sm:text-base print:text-steel">
                  Connect directly with our Barandal, Calamba fabrication desk ({COMPANY_PROFILE_INFO.operatingHours}).
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 print:hidden">
                <a
                  href={COMPANY_PROFILE_INFO.phoneHref}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-3 text-sm font-bold text-[#9e1118] shadow-lg transition hover:bg-[#fafafb]"
                >
                  <span>Call {COMPANY_PROFILE_INFO.phoneDisplay}</span>
                </a>
                <a
                  href={COMPANY_PROFILE_INFO.emailHref}
                  className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-black/20 px-5 py-3 text-sm font-semibold text-white backdrop-blur-xs transition hover:border-white hover:bg-black/35"
                >
                  <span>Email Admin Desk</span>
                </a>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col justify-between gap-2 border-t border-white/10 pt-6 text-xs text-white/55 sm:flex-row print:border-line print:text-steel">
            <span>© 2026 {COMPANY_PROFILE_INFO.legalName} · Barandal, Calamba City, Laguna</span>
            <span className="font-mono">{COMPANY_PROFILE_INFO.websiteDisplay}</span>
          </div>
        </div>
      </section>
    </div>
  )
}
