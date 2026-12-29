import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import letterhead from '../../assets/mpro_document_logo.png'
import { Reveal } from '../../shared/lib/motion'
import { Logo } from '../../shared/ui/Logo'
import { IconArrow, IconAward, IconCheck, IconDoc, IconShield } from '../landing/LandingIcons'
import {
  CAPABILITY_PILLARS,
  COMPANY_PROFILE_INFO,
  CORE_PILLARS,
  EXECUTION_PHASES,
  FABRICATED_WORKS,
  INDUSTRY_SECTORS,
  QA_HSE_STANDARDS,
  SHOP_CAPABILITIES,
  type FabricatedWorkExample,
} from './companyProfileData'

const PROFILE_SECTIONS = [
  ['#cp-overview', 'Overview'],
  ['#cp-works', 'Fabricated Works'],
  ['#cp-capabilities', 'Trade Scope'],
  ['#cp-workshop', 'Shop & Safety'],
  ['#cp-process', 'Execution'],
  ['#cp-contact', 'Location & RFQ'],
] as const

function BlueprintDiagram({ kind }: { kind: FabricatedWorkExample['id'] }) {
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }

  return (
    <svg viewBox="0 0 180 86" className="h-20 w-full text-[#ef3b3f]" aria-hidden>
      <defs>
        <pattern id={`bp-grid-${kind}`} width="12" height="12" patternUnits="userSpaceOnUse">
          <path d="M12 0H0V12" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="180" height="86" rx="8" fill="#0e1015" />
      <rect width="180" height="86" rx="8" fill={`url(#bp-grid-${kind})`} />

      {kind === 'canopy' && (
        <g {...stroke} className="text-white/85">
          <path d="M22 68V26l124-10v10L22 38" stroke="#ef3b3f" strokeWidth={2} />
          <path d="M22 26l18 10 18-11 18 10 18-11 18 10 18-11 16 7" stroke="rgba(255,255,255,0.75)" />
          <path d="M22 38v30M18 68h14" stroke="rgba(255,255,255,0.9)" strokeWidth={2.2} />
          <path d="M146 26v24M140 50h12" strokeDasharray="3 3" stroke="rgba(255,255,255,0.45)" />
          <path d="M14 72h152" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}

      {kind === 'mezzanine' && (
        <g {...stroke} className="text-white/85">
          <path d="M18 70h144" stroke="rgba(255,255,255,0.28)" />
          <path d="M30 70V40h84v30M72 40v30" stroke="rgba(255,255,255,0.85)" strokeWidth={2} />
          <path d="M28 40h88" stroke="#ef3b3f" strokeWidth={2.4} />
          <path d="M32 26v14M52 26v14M72 26v14M92 26v14M112 26v14M30 26h84M30 33h84" stroke="rgba(255,255,255,0.7)" />
          <path d="M114 40l30 30M124 40l26 26" stroke="#ef3b3f" />
        </g>
      )}

      {kind === 'ss304' && (
        <g {...stroke}>
          <rect x="28" y="24" width="124" height="10" rx="2" stroke="#ef3b3f" strokeWidth={2} />
          <path d="M36 34v34M144 34v34M36 56h108" stroke="rgba(255,255,255,0.85)" strokeWidth={1.9} />
          <rect x="52" y="14" width="28" height="10" rx="1.5" stroke="rgba(255,255,255,0.65)" />
          <path d="M100 34v12h36V34" stroke="rgba(255,255,255,0.65)" />
          <path d="M20 72h140" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}

      {kind === 'racks' && (
        <g {...stroke}>
          <path d="M26 70V18M76 70V18M126 70V18" stroke="rgba(255,255,255,0.85)" strokeWidth={2} />
          <path d="M18 30h140M18 48h140" stroke="#ef3b3f" strokeWidth={2.2} />
          <circle cx="48" cy="24" r="4" stroke="rgba(255,255,255,0.75)" />
          <circle cx="96" cy="24" r="4" stroke="rgba(255,255,255,0.75)" />
          <circle cx="62" cy="42" r="3.5" stroke="rgba(255,255,255,0.75)" />
          <path d="M148 70V52a5 5 0 0 1 10 0v18" stroke="#ef3b3f" strokeWidth={2} />
          <path d="M16 72h150" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}
    </svg>
  )
}

export function CompanyProfilePage() {
  const [selectedCapId, setSelectedCapId] = useState(CAPABILITY_PILLARS[0].id)
  const [copiedDetails, setCopiedDetails] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const scrollLockUntilRef = useRef(0)

  /* Scrollspy: same trigger line, bottom fallback and click-lock as the suite nav. */
  useEffect(() => {
    const updateActive = () => {
      if (Date.now() < scrollLockUntilRef.current) return
      const nearBottom =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 48
      if (nearBottom) {
        setActiveSection(PROFILE_SECTIONS[PROFILE_SECTIONS.length - 1][0])
        return
      }
      const triggerY = window.innerHeight * 0.35
      let current = ''
      for (const [href] of PROFILE_SECTIONS) {
        const el = document.getElementById(href.slice(1))
        if (!el) continue
        if (el.getBoundingClientRect().top <= triggerY) current = href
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

  /* Keep the active pill centered in the mobile strip so it stays visible. */
  useEffect(() => {
    if (!activeSection) return
    const strip = document.getElementById('cp-section-strip')
    const pill = strip?.querySelector(`a[href="${activeSection}"]`)
    pill?.scrollIntoView?.({ block: 'nearest', inline: 'center' })
  }, [activeSection])

  function jumpTo(href: string) {
    scrollLockUntilRef.current = Date.now() + 750
    setActiveSection(href)
    const el = document.getElementById(href.slice(1))
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
  }

  const activeCap =
    CAPABILITY_PILLARS.find((c) => c.id === selectedCapId) ?? CAPABILITY_PILLARS[0]

  const mapEmbedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    `${(COMPANY_PROFILE_INFO.lng - 0.015).toFixed(5)},${(COMPANY_PROFILE_INFO.lat - 0.01).toFixed(5)},${(COMPANY_PROFILE_INFO.lng + 0.015).toFixed(5)},${(COMPANY_PROFILE_INFO.lat + 0.01).toFixed(5)}`,
  )}&layer=mapnik&marker=${COMPANY_PROFILE_INFO.lat}%2C${COMPANY_PROFILE_INFO.lng}`

  const directionsUrl = `https://www.openstreetmap.org/directions?to=${COMPANY_PROFILE_INFO.lat}%2C${COMPANY_PROFILE_INFO.lng}`

  async function handleCopyCredentials() {
    const summary = [
      COMPANY_PROFILE_INFO.legalName,
      `General Manager: ${COMPANY_PROFILE_INFO.generalManager}`,
      `Fabrication Shop: ${COMPANY_PROFILE_INFO.operationsAddress}`,
      `Registered Office: ${COMPANY_PROFILE_INFO.registeredAddress}`,
      `Telefax / Direct: ${COMPANY_PROFILE_INFO.phoneDisplay}`,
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
    <div className="min-h-screen overflow-x-clip bg-[#0c0e13] text-ink print:bg-white">
      {/* --------------------------------------------------- sticky header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0e0f12]/95 text-white backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-5 2xl:max-w-7xl">
          <div className="flex min-w-0 items-center gap-3">
            <Logo
              tone="dark"
              markClass="h-7 w-7"
              textClass="text-sm sm:text-base"
              tagline="Industrial Fabrication &amp; Contracting"
              taglineClass="hidden sm:block"
            />
          </div>

          <nav
            aria-label="Company profile sections"
            className="hidden items-center gap-1 lg:flex"
          >
            {PROFILE_SECTIONS.map(([href, label]) => {
              const active = activeSection === href
              return (
                <a
                  key={href}
                  href={href}
                  onClick={(e) => {
                    e.preventDefault()
                    jumpTo(href)
                  }}
                  aria-current={active ? 'location' : undefined}
                  className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                    active
                      ? 'bg-white/12 text-white ring-1 ring-white/20'
                      : 'text-white/75 hover:bg-white/[0.08] hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    {active && <span className="h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />}
                    {label}
                  </span>
                </a>
              )
            })}
          </nav>

          <div className="flex shrink-0 items-center gap-2">
            <Link
              to="/"
              className="hidden items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/70 transition hover:border-white/30 hover:text-white sm:inline-flex"
            >
              <span aria-hidden>←</span>
              <span>Portal</span>
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/12"
            >
              <IconDoc className="h-3.5 w-3.5 text-[#ff8589]" />
              <span>Print Profile</span>
            </button>
            <a
              href="#cp-contact"
              className="inline-flex min-h-[34px] items-center rounded-full bg-[#b3141b] px-4 py-1.5 text-xs font-bold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
            >
              Request Quote
            </a>
          </div>
        </div>

        {/* Mobile / Tablet section pill bar */}
        <div className="border-t border-white/10 bg-[#0b0c10] lg:hidden">
          <div
            id="cp-section-strip"
            className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto px-4 py-2 no-scrollbar"
          >
            {PROFILE_SECTIONS.map(([href, label]) => {
              const active = activeSection === href
              return (
                <a
                  key={href}
                  href={href}
                  onClick={(e) => {
                    e.preventDefault()
                    jumpTo(href)
                  }}
                  aria-current={active ? 'location' : undefined}
                  className={`shrink-0 rounded-full border px-3 py-1 font-mono text-[10.5px] font-semibold transition ${
                    active
                      ? 'border-[#ef3b3f]/70 bg-[#b3141b]/35 text-white'
                      : 'border-white/12 bg-white/[0.04] text-white/80 hover:border-[#ef3b3f]/60 hover:text-white'
                  }`}
                >
                  {label}
                </a>
              )
            })}
          </div>
        </div>
      </header>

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
                Corporate Profile · Barandal, Calamba, Laguna
              </div>

              <h1 className="mt-5 text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl print:text-3xl print:text-ink">
                Industrial Steel Fabrication, Custom SS304 &amp; Site Erection.
              </h1>

              <p className="mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg print:text-steel">
                <strong className="font-bold text-white print:text-ink">
                  {COMPANY_PROFILE_INFO.legalName}
                </strong>{' '}
                engineers, fabricates, coats, and installs heavy structural steelwork and custom
                stainless steel systems for manufacturing plants, industrial parks, logistics bays,
                and commercial facilities across CALABARZON and Metro Manila.
              </p>

              <div className="mt-7 flex flex-wrap items-center gap-3 print:hidden">
                <a
                  href="#cp-works"
                  className="group inline-flex items-center gap-2 rounded-full bg-[#b3141b] px-6 py-3 text-sm font-bold text-white shadow-xl shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
                >
                  Inspect Fabricated Works
                  <IconArrow className="h-4 w-4 transition-transform group-hover:translate-x-1" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyCredentials()}
                  className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/[0.05] px-5 py-3 text-sm font-semibold text-white transition hover:border-white/40 hover:bg-white/10"
                >
                  {copiedDetails ? 'Vendor Details Copied ✓' : 'Copy Vendor Dossier'}
                </button>
              </div>

              <div className="mt-9 grid grid-cols-2 gap-3 sm:grid-cols-3">
                {[
                  { label: 'Core Trades', value: 'Steel · SS304 · Coating' },
                  { label: 'Dispatch Base', value: 'Calamba, Laguna' },
                  { label: 'Field Coverage', value: 'CALABARZON & NCR' },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-xl border border-white/12 bg-white/[0.04] px-3.5 py-3 backdrop-blur-xs print:border-line print:bg-[#fafafb]"
                  >
                    <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                      {stat.label}
                    </div>
                    <div className="mt-1 text-xs font-extrabold text-white sm:text-sm print:text-ink">
                      {stat.value}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Official Corporate & Vendor Dossier Card */}
            <div className="lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white p-5 text-ink shadow-[0_28px_64px_-20px_rgba(0,0,0,0.75)] sm:rounded-3xl sm:p-7 print:break-inside-avoid print:border-line print:shadow-none">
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
                    Fabrication Hub
                  </span>
                </div>

                <dl className="mt-5 space-y-3.5 text-xs">
                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Registered Trade Name
                    </dt>
                    <dd className="mt-0.5 text-sm font-extrabold text-ink">
                      {COMPANY_PROFILE_INFO.legalName}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Fabrication Shop &amp; Yard
                    </dt>
                    <dd className="mt-0.5 leading-relaxed font-medium text-ink">
                      {COMPANY_PROFILE_INFO.operationsAddress}
                    </dd>
                  </div>

                  <div>
                    <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                      Corporate Office Address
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
                        RFQ &amp; Admin Email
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

      {/* ---------------------------------- corporate overview & mandate */}
      <section id="cp-overview" className="scroll-mt-24 bg-white py-12 text-ink sm:py-20 print:py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-12">
              <div className="lg:col-span-6">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  About Metal-Pro
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                  Built for Heavy Industry from Raw Steel to Final Handover
                </h2>
                <p className="mt-4 text-base leading-relaxed text-steel">
                  Based in Barandal, Calamba City, <strong className="text-ink">Metal-Pro Industrial Products and Services</strong> serves plant engineers, facility managers, and general contractors who require dependable metal fabrication without jobsite delays or guesswork.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-steel sm:text-base">
                  Every project is scoped on-site, fabricated in our dedicated Laguna workshop with verified material thickness and weld continuity, coated against corrosion, and erected safely by experienced field teams.
                </p>

                <div className="mt-6 grid gap-4 sm:grid-cols-2">
                  <div className="rounded-2xl border border-line/70 bg-[#fafafb] p-5 print:break-inside-avoid">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                      Our Vision
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink">
                      To be the premier industrial steel and custom SS304 fabrication partner across CALABARZON and Metro Manila—known for precision shop work, safe erection, and lasting finishes.
                    </p>
                  </div>
                  <div className="rounded-2xl border border-line/70 bg-[#fafafb] p-5 print:break-inside-avoid">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                      Our Mission
                    </div>
                    <p className="mt-2 text-sm leading-relaxed text-ink">
                      To deliver turnkey steel structures, protective coating systems, and cleanroom metalwork backed by transparent pricing, on-time installation, and written warranty coverage.
                    </p>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2 lg:col-span-6">
                {CORE_PILLARS.map((pillar) => (
                  <div
                    key={pillar.tag}
                    className="tech-card lift relative flex flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-white p-5 shadow-[0_10px_28px_-18px_rgba(15,23,42,0.18)] print:break-inside-avoid print:shadow-none"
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
                      <span>Contractor Standard</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* ------------------------------- representative fabricated works */}
      <section
        id="cp-works"
        className="scroll-mt-24 border-t border-slate-200/80 bg-[#f1f3f7] py-12 text-ink sm:py-20 print:bg-white print:py-8"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Representative Fabricated Works
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                  What We Build &amp; Install for Industrial Facilities
                </h2>
                <p className="mt-3 text-base leading-relaxed text-steel">
                  From heavy structural overhangs to sanitary stainless steel plant fixtures, every assembly is engineered to the operating load and site constraints.
                </p>
              </div>
              <div className="font-mono text-[11px] font-bold uppercase tracking-wider text-steel">
                Custom Shop Drawings &amp; Field Fit
              </div>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FABRICATED_WORKS.map((work) => (
              <div
                key={work.id}
                className="tech-card lift flex flex-col justify-between rounded-2xl border border-line/75 bg-white p-4 shadow-xs print:break-inside-avoid print:shadow-none"
              >
                <div>
                  <BlueprintDiagram kind={work.id} />
                  <div className="mt-3.5 flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-brand">
                      {work.code}
                    </span>
                    <span className="rounded border border-line/70 bg-[#fafafb] px-2 py-0.5 font-mono text-[9.5px] font-semibold text-steel">
                      {work.category}
                    </span>
                  </div>
                  <h3 className="mt-2 text-base font-extrabold leading-snug text-ink">
                    {work.title}
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-steel">
                    {work.specSummary}
                  </p>
                </div>

                <dl className="mt-4 space-y-1.5 border-t border-line/60 pt-3 text-[11px]">
                  {work.specs.map((sp) => (
                    <div key={sp.label} className="flex items-center justify-between gap-2">
                      <dt className="font-mono uppercase text-steel">{sp.label}</dt>
                      <dd className="text-right font-semibold text-ink">{sp.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* -------------------------------------- interactive capabilities */}
      <section
        id="cp-capabilities"
        className="relative scroll-mt-24 overflow-hidden bg-[#121318] py-12 text-white sm:py-20 print:bg-white print:py-8 print:text-ink"
      >
        <div className="hero-grid absolute inset-0 opacity-45 print:hidden" aria-hidden />
        <div className="relative mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-[#ff5a60] print:text-brand">
                Core Trade Scope
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight text-white sm:text-4xl print:text-ink">
                Four Specialized Fabrication &amp; Field Disciplines
              </h2>
              <p className="mt-3 text-base leading-relaxed text-white/70 print:text-steel">
                Select any trade discipline below to inspect typical materials, shop deliverables, and plant applications.
              </p>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-6 lg:grid-cols-12">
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
                        ? 'border-[#ef3b3f]/75 bg-gradient-to-r from-[#b3141b]/25 via-[#b3141b]/12 to-white/[0.04] text-white shadow-lg print:border-brand print:bg-brand-light/40 print:text-ink'
                        : 'border-white/12 bg-white/[0.03] text-white/75 hover:border-white/25 hover:bg-white/[0.06] hover:text-white print:border-line print:bg-white print:text-ink'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8589] print:text-brand">
                        {cap.code}
                      </span>
                      <span className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white/80 print:border-line print:text-steel">
                        {cap.tag}
                      </span>
                    </div>
                    <div className="mt-1.5 text-base font-extrabold tracking-tight">
                      {cap.title}
                    </div>
                    <p className="mt-1 text-xs leading-relaxed text-white/65 line-clamp-2 print:text-steel">
                      {cap.summary}
                    </p>
                  </button>
                )
              })}
            </div>

            <div className="lg:col-span-7">
              <div className="tech-card tech-card-dark flex h-full flex-col justify-between rounded-2xl border border-white/15 p-6 shadow-2xl sm:p-8 print:break-inside-avoid print:border-line print:bg-white print:text-ink print:shadow-none">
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
                        Materials &amp; Steel Grades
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
                        Shop &amp; Site Deliverables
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
                    Target Facility Applications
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

      {/* --------------------------- workshop strength, qa/qc & site safety */}
      <section id="cp-workshop" className="scroll-mt-24 bg-white py-12 text-ink sm:py-20 print:py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <div className="grid gap-8 lg:grid-cols-12">
            {/* Shop capabilities */}
            <div className="lg:col-span-6">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Barandal Fabrication Yard
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-3xl">
                Shop-Floor Capabilities &amp; Quality Control
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-steel sm:text-base">
                Located in Calamba Hills Village 1, our fabrication workshop separates cutting, welding, trial fit-up, and industrial coating prep so structures arrive field-ready.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {SHOP_CAPABILITIES.map((item) => (
                  <div
                    key={item.code}
                    className="rounded-2xl border border-line/75 bg-[#fafafb] p-4 print:break-inside-avoid"
                  >
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-brand">
                      {item.code}
                    </div>
                    <h3 className="mt-1.5 text-sm font-extrabold text-ink">{item.title}</h3>
                    <p className="mt-1.5 text-xs leading-relaxed text-steel">{item.detail}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* QA / HSE & Vendor Accreditation */}
            <div className="lg:col-span-6">
              <div className="rounded-2xl border border-line/80 bg-[#141519] p-6 text-white shadow-xl sm:p-7 print:break-inside-avoid print:border-line print:bg-[#fafafb] print:text-ink print:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4 print:border-line">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff8589] print:text-brand">
                      QA/QC · Plant Safety · Accreditation
                    </div>
                    <h3 className="mt-1 text-xl font-extrabold">
                      Quality &amp; Site Safety Commitment
                    </h3>
                  </div>
                  <IconShield className="h-6 w-6 text-[#ef3b3f]" />
                </div>

                <ul className="mt-5 space-y-3.5">
                  {QA_HSE_STANDARDS.map((std) => (
                    <li key={std.label} className="flex items-start gap-3">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#b3141b]/30 text-[#ff8b8f] ring-1 ring-[#ef3b3f]/40">
                        <IconCheck className="h-3 w-3" />
                      </span>
                      <div>
                        <div className="text-xs font-bold text-white sm:text-sm print:text-ink">
                          {std.label}
                        </div>
                        <p className="mt-0.5 text-xs leading-relaxed text-white/70 print:text-steel">
                          {std.text}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 border-t border-white/10 pt-4 print:border-line">
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/50 print:text-steel">
                    Vendor Procurement Readiness
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {COMPANY_PROFILE_INFO.vendorHighlights.map((vh) => (
                      <span
                        key={vh}
                        className="rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-white/85 print:border-line print:bg-white print:text-ink"
                      >
                        {vh}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ----------------------------------------- sectors & execution flow */}
      <section
        id="cp-process"
        className="scroll-mt-24 border-t border-slate-200/80 bg-[#f1f3f7] py-12 text-ink sm:py-20 print:bg-white print:py-8"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Project Execution &amp; Industries Served
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                Five Disciplined Phases from Site Survey to Warranty
              </h2>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-4 md:grid-cols-5">
            {EXECUTION_PHASES.map((item) => (
              <div
                key={item.step}
                className="flex flex-col justify-between rounded-2xl border border-line/75 bg-white p-4 shadow-xs print:break-inside-avoid print:shadow-none"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#b3141b] font-mono text-xs font-extrabold text-white">
                      {item.step}
                    </span>
                    <span className="font-mono text-[9px] font-bold uppercase tracking-wider text-steel">
                      {item.phaseTag}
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

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRY_SECTORS.map((sec) => (
              <div
                key={sec.code}
                className="rounded-2xl border border-line/75 bg-white p-5 shadow-xs print:break-inside-avoid print:shadow-none"
              >
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                  {sec.code}
                </div>
                <h3 className="mt-2 text-base font-extrabold text-ink">{sec.name}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-steel sm:text-sm">{sec.focus}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* --------------------------------------- location & direct rfq */}
      <section
        id="cp-contact"
        className="scroll-mt-24 border-t border-white/10 bg-[#141519] py-12 text-white sm:py-16 print:border-t print:border-line print:bg-white print:py-8 print:text-ink"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Embedded Workshop Map */}
            <div className="flex flex-col overflow-hidden rounded-2xl border border-white/15 bg-[#0e1015] lg:col-span-6 print:hidden">
              <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 text-xs">
                <div>
                  <div className="font-bold text-white">Barandal Fabrication Workshop</div>
                  <div className="font-mono text-[10px] text-white/55">
                    {COMPANY_PROFILE_INFO.plusCode} · {COMPANY_PROFILE_INFO.lat.toFixed(5)}° N,{' '}
                    {COMPANY_PROFILE_INFO.lng.toFixed(5)}° E
                  </div>
                </div>
                <a
                  href={directionsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex min-h-[28px] items-center rounded-full border border-white/20 bg-white/[0.06] px-3 py-1 font-mono text-[10px] font-bold uppercase text-white transition hover:border-[#ef3b3f] hover:bg-[#b3141b]"
                >
                  Directions ↗
                </a>
              </div>
              <div className="min-h-[260px] w-full flex-1 bg-[#191b22]">
                <iframe
                  title="Metal-Pro Barandal Fabrication Workshop Map"
                  src={mapEmbedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-full w-full border-0"
                />
              </div>
            </div>

            {/* Direct RFQ Card */}
            <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#8d1016]/45 bg-gradient-to-br from-[#6d0c11] via-[#a31219] to-[#c41921] p-6 text-white shadow-2xl sm:p-8 lg:col-span-6 print:col-span-12 print:border-line print:bg-none print:text-ink print:shadow-none">
              <div className="hero-grid absolute inset-0 opacity-30 print:hidden" aria-hidden />
              <div className="relative">
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/85 print:text-brand">
                  Direct Project &amp; RFQ Inquiries
                </div>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight sm:text-3xl">
                  Request an On-Site Survey or Fabrication Quote
                </h2>
                <p className="mt-2.5 text-sm leading-relaxed text-white/85 print:text-steel">
                  Send engineering drawings, site measurements, or scope inquiries directly to our Barandal estimating desk ({COMPANY_PROFILE_INFO.operatingHours}).
                </p>

                <div className="mt-5 space-y-1.5 font-mono text-xs text-white/90 print:text-ink">
                  <div>
                    <strong className="font-bold">Shop:</strong> {COMPANY_PROFILE_INFO.operationsAddress}
                  </div>
                  <div>
                    <strong className="font-bold">Coverage:</strong>{' '}
                    {COMPANY_PROFILE_INFO.coverageZones.join(' · ')}
                  </div>
                </div>
              </div>

              <div className="relative mt-6 flex flex-wrap items-center gap-3 print:hidden">
                <a
                  href={COMPANY_PROFILE_INFO.phoneHref}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#9e1118] shadow-lg transition hover:bg-[#fafafb] sm:text-sm"
                >
                  Call {COMPANY_PROFILE_INFO.phoneDisplay}
                </a>
                <a
                  href={COMPANY_PROFILE_INFO.emailHref}
                  className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-black/20 px-5 py-2.5 text-xs font-semibold text-white backdrop-blur-xs transition hover:border-white hover:bg-black/35 sm:text-sm"
                >
                  Email {COMPANY_PROFILE_INFO.emailDisplay}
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
