import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import letterhead from '../../assets/mpro_document_logo.png'
import { CountUp, Reveal } from '../../shared/lib/motion'
import { Logo } from '../../shared/ui/Logo'
import { IconArrow, IconAward, IconCheck, IconShield, IconX } from '../landing/LandingIcons'
import {
  CapabilitySealSvg,
  IconBeam,
  IconBuilding,
  IconCamera,
  IconCleanroom,
  IconClock,
  IconCompass,
  IconCopy,
  IconCraneRig,
  IconFactory,
  IconHorizon,
  IconMail,
  IconPhone,
  IconPin,
  IconPrinter,
  IconRuler,
  IconScale,
  IconSpark,
  IconSprayShield,
  IconSteelSheet,
  IconTarget,
  IconTruckDock,
} from './CompanyProfileIcons'
import {
  CAPABILITY_PILLARS,
  COMPANY_CREDO,
  COMPANY_PROFILE_INFO,
  CORE_PILLARS,
  EXECUTION_PHASES,
  FABRICATED_WORKS,
  HERO_SHOWCASE,
  INDUSTRY_SECTORS,
  QA_HSE_STANDARDS,
  SHOP_CAPABILITIES,
  WORKSHOP_GALLERY,
  type PlateDiagramKind,
} from './companyProfileData'
import { CompanyProfilePrintDocument } from './CompanyProfilePrintDocument'
import { BlueprintDiagram, ShowcaseImageFrame } from './ShowcaseImageFrame'

const PROFILE_SECTIONS = [
  ['#cp-overview', 'Overview'],
  ['#cp-works', 'Fabricated Works'],
  ['#cp-gallery', 'Facility Gallery'],
  ['#cp-capabilities', 'Trade Scope'],
  ['#cp-workshop', 'Shop & Safety'],
  ['#cp-process', 'Execution'],
  ['#cp-contact', 'Location & RFQ'],
] as const

interface LightboxPlate {
  title: string
  plateCode: string
  caption: string
  imageSrc: string | null
  diagram: PlateDiagramKind
  tag: string
}

type WorkFilter = 'ALL' | 'Structural & Bays' | 'Cleanroom & SS304' | 'Utility & Racks'

const WORK_FILTERS: Array<{ id: WorkFilter; label: string }> = [
  { id: 'ALL', label: 'All Works' },
  { id: 'Structural & Bays', label: 'Structural & Bays' },
  { id: 'Cleanroom & SS304', label: 'Cleanroom & SS304' },
  { id: 'Utility & Racks', label: 'Utility & Racks' },
]

function matchesWorkFilter(workId: string, filter: WorkFilter): boolean {
  if (filter === 'ALL') return true
  if (filter === 'Structural & Bays') return workId === 'canopy' || workId === 'mezzanine'
  if (filter === 'Cleanroom & SS304') return workId === 'ss304'
  return workId === 'racks'
}

function TradeIcon({ id, className = 'h-5 w-5' }: { id: string; className?: string }) {
  switch (id) {
    case 'structural-steel':
      return <IconBeam className={className} />
    case 'stainless-metalwork':
      return <IconSteelSheet className={className} />
    case 'protective-coatings':
      return <IconSprayShield className={className} />
    default:
      return <IconCraneRig className={className} />
  }
}

function PillarIcon({ tag, className = 'h-5 w-5' }: { tag: string; className?: string }) {
  if (tag.includes('PRECISION')) return <IconRuler className={className} />
  if (tag.includes('WORKMANSHIP')) return <IconSpark className={className} />
  if (tag.includes('SAFETY')) return <IconShield className={className} />
  return <IconAward className={className} />
}

function SectorIcon({ code, className = 'h-5 w-5' }: { code: string; className?: string }) {
  if (code.includes('01')) return <IconFactory className={className} />
  if (code.includes('02')) return <IconTruckDock className={className} />
  if (code.includes('03')) return <IconCleanroom className={className} />
  return <IconBuilding className={className} />
}

function ShopOpIcon({ code, className = 'h-4.5 w-4.5' }: { code: string; className?: string }) {
  if (code.includes('01')) return <IconRuler className={className} />
  if (code.includes('02')) return <IconSpark className={className} />
  if (code.includes('03')) return <IconTarget className={className} />
  return <IconSprayShield className={className} />
}

function PhaseIcon({ step, className = 'h-4 w-4' }: { step: string; className?: string }) {
  if (step === '01') return <IconPin className={className} />
  if (step === '02') return <IconCompass className={className} />
  if (step === '03') return <IconSpark className={className} />
  if (step === '04') return <IconSprayShield className={className} />
  return <IconAward className={className} />
}

export function CompanyProfilePage() {
  const [selectedCapId, setSelectedCapId] = useState(CAPABILITY_PILLARS[0].id)
  const [workFilter, setWorkFilter] = useState<WorkFilter>('ALL')
  const [copiedDetails, setCopiedDetails] = useState(false)
  const [activeSection, setActiveSection] = useState('')
  const [showTopBtn, setShowTopBtn] = useState(false)
  const [lightbox, setLightbox] = useState<LightboxPlate | null>(null)
  const [mapLoaded, setMapLoaded] = useState(false)
  const [mapTimedOut, setMapTimedOut] = useState(false)

  // Quick RFQ Brief Builder state
  const [rfqTrade, setRfqTrade] = useState<string>(CAPABILITY_PILLARS[0].title)
  const [rfqZone, setRfqZone] = useState<string>(COMPANY_PROFILE_INFO.coverageZones[0])
  const [rfqNotes, setRfqNotes] = useState('')
  const [copiedRfq, setCopiedRfq] = useState(false)

  const scrollLockUntilRef = useRef(0)

  /* Browser tab title specific to the Company Profile standalone view */
  useEffect(() => {
    const prevTitle = document.title
    document.title = `Company Profile — ${COMPANY_PROFILE_INFO.legalName}`
    return () => {
      document.title = prevTitle
    }
  }, [])

  /* Escape key closes active gallery lightbox */
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightbox(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [lightbox])

  /* Map embed timeout fallback */
  useEffect(() => {
    if (mapLoaded) return
    const timer = window.setTimeout(() => setMapTimedOut(true), 6000)
    return () => window.clearTimeout(timer)
  }, [mapLoaded])

  /* Scrollspy + Back-to-Top visibility */
  useEffect(() => {
    const updateActive = () => {
      setShowTopBtn(window.scrollY > 480)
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
  const visibleWorks = FABRICATED_WORKS.filter((w) => matchesWorkFilter(w.id, workFilter))

  const mapEmbedUrl = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(
    `${(COMPANY_PROFILE_INFO.lng - 0.015).toFixed(5)},${(COMPANY_PROFILE_INFO.lat - 0.01).toFixed(5)},${(COMPANY_PROFILE_INFO.lng + 0.015).toFixed(5)},${(COMPANY_PROFILE_INFO.lat + 0.01).toFixed(5)}`,
  )}&layer=mapnik&marker=${COMPANY_PROFILE_INFO.lat}%2C${COMPANY_PROFILE_INFO.lng}`

  const directionsUrl = `https://www.openstreetmap.org/directions?to=${COMPANY_PROFILE_INFO.lat}%2C${COMPANY_PROFILE_INFO.lng}`

  const rfqSubject = `RFQ Inquiry: ${rfqTrade} (${rfqZone})`
  const rfqBodyText = [
    `Hello ${COMPANY_PROFILE_INFO.legalName} Estimating Team,`,
    '',
    'Please coordinate a site survey / fabrication quotation for the following scope:',
    `- Trade Discipline: ${rfqTrade}`,
    `- Site Location / Corridor: ${rfqZone}`,
    `- Scope Notes: ${rfqNotes.trim() || '[Please attach dimensions, steel specs, or target schedule]'}`,
    '',
    'Sent via Metal-Pro Company Profile',
  ].join('\n')

  const rfqMailtoHref = `${COMPANY_PROFILE_INFO.emailHref}?subject=${encodeURIComponent(
    rfqSubject,
  )}&body=${encodeURIComponent(rfqBodyText)}`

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

  async function handleCopyRfqBrief() {
    try {
      await navigator.clipboard.writeText(`${rfqSubject}\n\n${rfqBodyText}`)
      setCopiedRfq(true)
      window.setTimeout(() => setCopiedRfq(false), 2000)
    } catch {
      /* ignore clipboard unavailability */
    }
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#0c0e13] text-ink print:bg-white">
      <CompanyProfilePrintDocument />
      <div className="print:hidden">
        {/* --------------------------------------------------- sticky header */}
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0e0f12]/95 text-white backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-5 xl:gap-2 2xl:max-w-7xl">
          <Link
            to="/"
            aria-label="METAL-PRO — go to home page"
            className="flex min-w-0 items-center gap-3"
          >
            <Logo
              tone="dark"
              markClass="h-7 w-7"
              textClass="text-sm sm:text-base"
              tagline="Industrial Fabrication &amp; Contracting"
              taglineClass="hidden sm:block xl:hidden"
            />
          </Link>

          <nav
            aria-label="Company profile sections"
            className="hidden items-center gap-1 xl:flex"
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
                  className={`rounded-full whitespace-nowrap px-3 py-1.5 text-xs font-semibold transition xl:px-2 2xl:px-3 ${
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
              className="hidden items-center gap-1 rounded-full border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-white/70 transition hover:border-white/30 hover:text-white sm:inline-flex xl:hidden 2xl:inline-flex"
            >
              <span aria-hidden>←</span>
              <span>Portal</span>
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex min-h-[34px] items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:border-white/40 hover:bg-white/12"
            >
              <IconPrinter className="h-3.5 w-3.5 text-[#ff8589]" />
              <span>Print Profile</span>
            </button>
            <a
              href="#cp-contact"
              onClick={(e) => {
                e.preventDefault()
                jumpTo('#cp-contact')
              }}
              className="inline-flex min-h-[34px] items-center rounded-full bg-[#b3141b] px-4 py-1.5 text-xs font-bold text-white shadow-lg shadow-[#b3141b]/30 transition hover:bg-[#d0181f]"
            >
              Request Quote
            </a>
          </div>
        </div>

        {/* Mobile / Tablet section pill bar */}
        <div className="border-t border-white/10 bg-[#0b0c10] xl:hidden">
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
        <div className="hero-grid hero-grid-animated absolute inset-0 opacity-75 print:hidden" aria-hidden />
        <div
          className="pointer-events-none absolute -left-24 top-10 h-80 w-80 rounded-full bg-[#b3141b]/28 blur-[120px] print:hidden"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -right-24 bottom-0 h-80 w-80 rounded-full bg-[#b3141b]/20 blur-[120px] print:hidden"
          aria-hidden
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <div className="grid items-start gap-8 lg:grid-cols-12 lg:gap-10">
            <div className="lg:col-span-7">
              <div className="anim-fade-up inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3.5 py-1.5 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/85 print:border-line print:text-brand">
                <span className="anim-ping h-1.5 w-1.5 rounded-full bg-[#ef3b3f]" />
                Corporate Profile · Barandal, Calamba, Laguna
              </div>

              <h1 className="anim-fade-up delay-1 mt-5 text-3xl font-extrabold leading-[1.08] tracking-tight text-white sm:text-5xl print:text-3xl print:text-ink">
                Industrial Steel Fabrication, Custom SS304 &amp; Site Erection.
              </h1>

              <p className="anim-fade-up delay-2 mt-5 max-w-2xl text-base leading-relaxed text-white/75 sm:text-lg print:text-steel">
                <strong className="font-bold text-white print:text-ink">
                  {COMPANY_PROFILE_INFO.legalName}
                </strong>{' '}
                engineers, fabricates, coats, and installs heavy structural steelwork and custom
                stainless steel systems for manufacturing plants, industrial parks, logistics bays,
                and commercial facilities across CALABARZON and Metro Manila.
              </p>

              <div className="anim-fade-up delay-3 mt-7 flex flex-wrap items-center gap-3 print:hidden">
                <a
                  href="#cp-works"
                  onClick={(e) => {
                    e.preventDefault()
                    jumpTo('#cp-works')
                  }}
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
                  <IconCopy className="h-4 w-4 text-[#ff8589]" />
                  <span>{copiedDetails ? 'Vendor Details Copied ✓' : 'Copy Vendor Dossier'}</span>
                </button>
              </div>

              {/* Hero Executive Image Plate + Rotating Capability Seal */}
              <div className="anim-fade-up delay-4 relative mt-7">
                <ShowcaseImageFrame
                  imageSrc={HERO_SHOWCASE.imageSrc}
                  alt={HERO_SHOWCASE.title}
                  plateCode={HERO_SHOWCASE.plateCode}
                  caption={HERO_SHOWCASE.caption}
                  diagram={HERO_SHOWCASE.diagram}
                  aspectClass="aspect-[16/9]"
                  eager
                  onPreview={() =>
                    setLightbox({
                      title: HERO_SHOWCASE.title,
                      plateCode: HERO_SHOWCASE.plateCode,
                      caption: HERO_SHOWCASE.caption,
                      imageSrc: HERO_SHOWCASE.imageSrc,
                      diagram: HERO_SHOWCASE.diagram,
                      tag: 'Barandal HQ Workshop',
                    })
                  }
                />
                <CapabilitySealSvg className="pointer-events-none absolute -bottom-5 right-4 hidden md:flex" />
              </div>
            </div>

            {/* Official Corporate & Vendor Dossier Card */}
            <div className="anim-fade-up delay-2 lg:col-span-5">
              <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white p-5 text-ink shadow-[0_28px_64px_-20px_rgba(0,0,0,0.75)] sm:rounded-3xl sm:p-7 print:break-inside-avoid print:border-line print:shadow-none">
                <div
                  className="sweep-thin pointer-events-none absolute inset-x-0 top-0 h-1.5 overflow-hidden bg-gradient-to-r from-[#8d1016] via-[#b3141b] to-[#ef3b3f]"
                  aria-hidden
                />
                <div className="flex items-start justify-between gap-4 border-b border-dashed border-line pb-5 pt-1">
                  <img
                    src={letterhead}
                    alt={COMPANY_PROFILE_INFO.legalName}
                    className="h-12 w-auto sm:h-14"
                  />
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-emerald-700">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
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

                  <div className="flex items-start gap-2.5">
                    <IconPin className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
                    <div>
                      <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                        Fabrication Shop &amp; Yard
                      </dt>
                      <dd className="mt-0.5 leading-relaxed font-medium text-ink">
                        {COMPANY_PROFILE_INFO.operationsAddress}
                      </dd>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <IconBuilding className="mt-0.5 h-4 w-4 shrink-0 text-steel" />
                    <div>
                      <dt className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-steel">
                        Corporate Office Address
                      </dt>
                      <dd className="mt-0.5 leading-relaxed font-medium text-ink">
                        {COMPANY_PROFILE_INFO.registeredAddress}
                      </dd>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3 border-t border-line/60 pt-3.5 sm:grid-cols-2">
                    <div className="flex items-start gap-2">
                      <IconPhone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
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
                    </div>
                    <div className="flex min-w-0 items-start gap-2">
                      <IconMail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand" />
                      <div className="min-w-0">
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
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-steel">
                      <IconClock className="h-3 w-3 text-brand" />
                      <span>{COMPANY_PROFILE_INFO.plusCode}</span>
                    </span>
                  </div>
                </dl>

                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-line/60 pt-4 text-center">
                  {[
                    ['4 Trades', 'Steel · SS304 · Coat'],
                    ['Barandal HQ', 'Calamba, Laguna'],
                    ['NCR + South', 'Dispatch Corridor'],
                  ].map(([title, sub]) => (
                    <div key={title} className="rounded-xl bg-[#fafafb] px-2 py-2">
                      <div className="text-xs font-extrabold text-ink">{title}</div>
                      <div className="mt-0.5 font-mono text-[9px] text-steel">{sub}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Industrial Coverage & Accreditation Strip (Hero-to-Overview Bridge) */}
          <div
            aria-label="Industrial metrics and active service corridors"
            className="mt-10 rounded-2xl border border-white/12 bg-[#14161d]/90 p-5 shadow-xl backdrop-blur-md sm:mt-12 sm:p-6"
          >
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
                <div>
                  <div className="text-2xl font-extrabold tracking-tight text-white">
                    <CountUp value={4} format={(n) => `${Math.round(n)}`} />
                  </div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    Core Trade Disciplines
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold tracking-tight text-white">
                    <CountUp value={5} format={(n) => `${Math.round(n)}`} delay={120} />
                  </div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    Controlled Phases
                  </div>
                </div>
                <div>
                  <div className="text-2xl font-extrabold tracking-tight text-[#ff6b70]">
                    <CountUp value={100} format={(n) => `${Math.round(n)}%`} delay={220} />
                  </div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    QA &amp; Photo Closeout
                  </div>
                </div>
                <div>
                  <div className="text-lg font-extrabold tracking-tight text-white sm:text-xl">
                    Calamba HQ
                  </div>
                  <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/60">
                    Barandal Shop Floor
                  </div>
                </div>
              </div>

              <div className="border-t border-white/10 pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
                <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-[#ff8589]">
                  Active Industrial Dispatch Corridors
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {COMPANY_PROFILE_INFO.coverageZones.map((zone) => (
                    <span
                      key={zone}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-white/85"
                    >
                      <span className="h-1 w-1 rounded-full bg-[#ef3b3f]" />
                      {zone}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------------- corporate overview & mandate */}
      <section id="cp-overview" className="scroll-mt-24 bg-white py-12 text-ink sm:py-20 print:py-8">
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="grid gap-8 lg:grid-cols-12 lg:items-stretch">
              <div className="flex flex-col justify-between lg:col-span-6">
                <div>
                  <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                    About Metal-Pro
                  </div>
                  <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                    Built for Heavy Industry from Raw Steel to Final Handover
                  </h2>

                  {/* Official Our Services corporate mandate block */}
                  <div className="lift relative mt-5 overflow-hidden rounded-2xl border border-line/75 bg-[#fafafb] p-5 sm:p-6 print:break-inside-avoid">
                    <span
                      className="pointer-events-none absolute inset-y-4 left-0 w-1 rounded-r-full bg-[#b3141b]"
                      aria-hidden
                    />
                    <div className="flex items-center justify-between gap-2 pl-2">
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-brand-light text-brand">
                          <IconCompass className="h-3.5 w-3.5" />
                        </span>
                        {COMPANY_CREDO.services.title}
                      </span>
                      <span className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-steel">
                        {COMPANY_CREDO.services.code}
                      </span>
                    </div>
                    <p className="mt-2.5 pl-2 text-sm leading-relaxed text-ink sm:text-[15px]">
                      {COMPANY_CREDO.services.text}
                    </p>
                  </div>

                  <p className="mt-4 text-sm leading-relaxed text-steel sm:text-base">
                    Operating from our Barandal, Calamba fabrication shop,{' '}
                    <strong className="text-ink">{COMPANY_PROFILE_INFO.legalName}</strong> pairs
                    verified material thickness and weld continuity with protective industrial
                    coatings and disciplined on-site erection crews.
                  </p>
                </div>

                <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-line/65 bg-white px-4 py-3 shadow-2xs print:break-inside-avoid">
                  <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand">
                      <IconAward className="h-4 w-4" />
                    </span>
                    <div>
                      <div className="text-xs font-extrabold text-ink">
                        {COMPANY_PROFILE_INFO.generalManager}
                      </div>
                      <div className="font-mono text-[10px] text-steel">
                        {COMPANY_PROFILE_INFO.managerTitle} · Barandal, Calamba HQ
                      </div>
                    </div>
                  </div>
                  <span className="hidden rounded-full border border-line/70 bg-[#fafafb] px-2.5 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-steel sm:inline-block">
                    Direct Supervision
                  </span>
                </div>
              </div>

              <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:col-span-6">
                {CORE_PILLARS.map((pillar) => (
                  <div
                    key={pillar.tag}
                    className="tech-card lift relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-white p-5 shadow-[0_10px_28px_-18px_rgba(15,23,42,0.18)] print:break-inside-avoid print:shadow-none"
                  >
                    <span
                      className="pointer-events-none absolute left-2.5 top-2.5 h-2 w-2 rounded-tl border-l border-t border-brand/40"
                      aria-hidden
                    />
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                          {pillar.tag}
                        </span>
                        <span className="flex h-8 w-8 items-center justify-center rounded-xl border border-brand/15 bg-brand-light/70 text-brand">
                          <PillarIcon tag={pillar.tag} className="h-4 w-4" />
                        </span>
                      </div>
                      <h3 className="mt-2.5 text-base font-extrabold tracking-tight text-ink">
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

            {/* Philosophy · Mission · Vision 3-card executive triad */}
            <div className="mt-8 grid auto-rows-fr gap-4 md:grid-cols-3">
              <Reveal delay={40}>
                <div className="tech-card lift relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-gradient-to-br from-white via-white to-[#f8f9fc] p-6 shadow-[0_12px_30px_-18px_rgba(15,23,42,0.16)] print:break-inside-avoid print:shadow-none">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#b3141b]"
                    aria-hidden
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        <IconScale className="h-4 w-4" />
                        {COMPANY_CREDO.philosophy.title}
                      </span>
                      <span className="rounded-md bg-[#f1f3f7] px-2 py-0.5 font-mono text-[9.5px] font-bold text-steel">
                        01
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed font-medium text-ink sm:text-[15px]">
                      {COMPANY_CREDO.philosophy.text}
                    </p>
                  </div>
                  <div className="mt-5 border-t border-line/50 pt-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-steel">
                    Integrity &amp; Planning
                  </div>
                </div>
              </Reveal>

              <Reveal delay={110}>
                <div className="tech-card lift relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-gradient-to-br from-white via-white to-[#f8f9fc] p-6 shadow-[0_12px_30px_-18px_rgba(15,23,42,0.16)] print:break-inside-avoid print:shadow-none">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#141519]"
                    aria-hidden
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        <IconTarget className="h-4 w-4" />
                        {COMPANY_CREDO.mission.title}
                      </span>
                      <span className="rounded-md bg-[#141519] px-2 py-0.5 font-mono text-[9.5px] font-bold text-white">
                        02
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed font-medium text-ink sm:text-[15px]">
                      {COMPANY_CREDO.mission.lead}
                      <em className="italic font-semibold text-brand">
                        {COMPANY_CREDO.mission.highlight}
                      </em>
                      {COMPANY_CREDO.mission.tail}
                    </p>
                  </div>
                  <div className="mt-5 border-t border-line/50 pt-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-steel">
                    Communication &amp; Delivery
                  </div>
                </div>
              </Reveal>

              <Reveal delay={180}>
                <div className="tech-card lift relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-line/75 bg-gradient-to-br from-white via-white to-[#f8f9fc] p-6 shadow-[0_12px_30px_-18px_rgba(15,23,42,0.16)] print:break-inside-avoid print:shadow-none">
                  <div
                    className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-[#b3141b]"
                    aria-hidden
                  />
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        <IconHorizon className="h-4 w-4" />
                        {COMPANY_CREDO.vision.title}
                      </span>
                      <span className="rounded-md bg-[#f1f3f7] px-2 py-0.5 font-mono text-[9.5px] font-bold text-steel">
                        03
                      </span>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed font-medium text-ink sm:text-[15px]">
                      {COMPANY_CREDO.vision.text}
                    </p>
                  </div>
                  <div className="mt-5 border-t border-line/50 pt-2.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-steel">
                    Regional Industrial Leadership
                  </div>
                </div>
              </Reveal>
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
                  From heavy structural overhangs to sanitary stainless steel plant fixtures, every
                  assembly is engineered to the operating load and site constraints.
                </p>
              </div>
              <div
                role="group"
                aria-label="Filter fabricated works by discipline"
                className="flex flex-wrap items-center gap-1.5"
              >
                {WORK_FILTERS.map((flt) => {
                  const active = workFilter === flt.id
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setWorkFilter(flt.id)}
                      className={`rounded-full border px-3 py-1.5 font-mono text-[10.5px] font-bold transition ${
                        active
                          ? 'border-[#b3141b] bg-[#b3141b] text-white shadow-sm'
                          : 'border-line bg-white text-steel hover:border-brand/50 hover:text-ink'
                      }`}
                    >
                      {flt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          </Reveal>

          <div
            className={`mt-8 grid gap-4 ${
              visibleWorks.length === 1
                ? 'max-w-md sm:grid-cols-1'
                : visibleWorks.length === 2
                  ? 'sm:grid-cols-2 lg:grid-cols-2'
                  : 'sm:grid-cols-2 lg:grid-cols-4'
            }`}
          >
            {visibleWorks.map((work) => (
              <div
                key={work.id}
                className="tech-card lift anim-fade flex flex-col justify-between rounded-2xl border border-line/75 bg-white p-4 shadow-xs print:break-inside-avoid print:shadow-none"
              >
                <div>
                  <ShowcaseImageFrame
                    imageSrc={work.imageSrc}
                    alt={work.title}
                    plateCode={work.plateCode}
                    caption={work.category}
                    diagram={work.id}
                    aspectClass="aspect-[16/10]"
                    onPreview={() =>
                      setLightbox({
                        title: work.title,
                        plateCode: work.plateCode,
                        caption: work.specSummary,
                        imageSrc: work.imageSrc,
                        diagram: work.id,
                        tag: work.category,
                      })
                    }
                  />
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
                  <p className="mt-1.5 text-xs leading-relaxed text-steel">{work.specSummary}</p>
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

      {/* --------------------------- workshop & field visual gallery */}
      <section
        id="cp-gallery"
        className="scroll-mt-24 border-t border-slate-200/80 bg-white py-12 text-ink sm:py-20 print:py-8"
      >
        <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
          <Reveal>
            <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
              <div className="max-w-2xl">
                <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                  Workshop &amp; Site Operations Gallery
                </div>
                <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:text-4xl">
                  Inside the Barandal Shop &amp; Active Field Erection
                </h2>
                <p className="mt-3 text-base leading-relaxed text-steel">
                  Dedicated bays separate heavy structural fabrication, clean SS304 metalwork, and
                  industrial epoxy finishing prior to CALABARZON &amp; NCR site dispatch.
                </p>
              </div>
              <div className="inline-flex items-center gap-2 rounded-full border border-line/70 bg-[#fafafb] px-3.5 py-1.5 font-mono text-[10.5px] font-bold uppercase tracking-wider text-steel">
                <IconCamera className="h-3.5 w-3.5 text-brand" />
                <span>Calamba Facility Visuals</span>
              </div>
            </div>
          </Reveal>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {WORKSHOP_GALLERY.map((item) => (
              <div
                key={item.slotKey}
                className="lift flex flex-col justify-between rounded-2xl border border-line/75 bg-[#fafafb] p-3.5 print:break-inside-avoid"
              >
                <ShowcaseImageFrame
                  imageSrc={item.imageSrc}
                  alt={item.title}
                  plateCode={item.plateCode}
                  caption={item.locationTag}
                  diagram={item.diagram}
                  aspectClass="aspect-[4/3]"
                  onPreview={() =>
                    setLightbox({
                      title: item.title,
                      plateCode: item.plateCode,
                      caption: item.caption,
                      imageSrc: item.imageSrc,
                      diagram: item.diagram,
                      tag: item.locationTag,
                    })
                  }
                />
                <div className="mt-3 px-0.5">
                  <div className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-brand">
                    {item.locationTag}
                  </div>
                  <h3 className="mt-1 text-sm font-extrabold text-ink">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-steel">{item.caption}</p>
                </div>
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
        <div className="hero-grid hero-grid-animated absolute inset-0 opacity-45 print:hidden" aria-hidden />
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
                Select any trade discipline below to inspect typical materials, shop deliverables, and
                plant applications.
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
                    <div className="flex items-start gap-3">
                      <span
                        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition ${
                          selected
                            ? 'border-[#ef3b3f]/60 bg-[#b3141b] text-white'
                            : 'border-white/12 bg-white/[0.05] text-[#ff8589]'
                        }`}
                      >
                        <TradeIcon id={cap.id} className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8589] print:text-brand">
                            {cap.code}
                          </span>
                          <span className="rounded border border-white/15 bg-white/[0.06] px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white/80 print:border-line print:text-steel">
                            {cap.tag}
                          </span>
                        </div>
                        <div className="mt-1 text-base font-extrabold tracking-tight">
                          {cap.title}
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-white/65 print:text-steel">
                          {cap.summary}
                        </p>
                      </div>
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="lg:col-span-7">
              <div
                key={activeCap.id}
                className="tech-card tech-card-dark anim-fade relative flex h-full flex-col justify-between overflow-hidden rounded-2xl border border-white/15 p-6 shadow-2xl sm:p-8 print:break-inside-avoid print:border-line print:bg-white print:text-ink print:shadow-none"
              >
                <div
                  className="sweep-thin pointer-events-none absolute inset-x-0 top-0 h-1 overflow-hidden bg-gradient-to-r from-[#8d1016] via-[#ef3b3f] to-[#8d1016]"
                  aria-hidden
                />
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-4 print:border-line">
                    <div className="flex items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#ef3b3f]/40 bg-[#b3141b]/25 text-[#ff8589]">
                        <TradeIcon id={activeCap.id} className="h-5 w-5" />
                      </span>
                      <div>
                        <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff8589] print:text-brand">
                          {activeCap.code} · {activeCap.tag}
                        </div>
                        <h3 className="mt-0.5 text-xl font-extrabold text-white sm:text-2xl print:text-ink">
                          {activeCap.title}
                        </h3>
                      </div>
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
                Located in Calamba Hills Village 1, our fabrication workshop separates cutting,
                welding, trial fit-up, and industrial coating prep so structures arrive field-ready.
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-2">
                {SHOP_CAPABILITIES.map((item) => (
                  <div
                    key={item.code}
                    className="tech-card lift rounded-2xl border border-line/75 bg-[#fafafb] p-4 print:break-inside-avoid"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-brand">
                        {item.code}
                      </span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-light text-brand">
                        <ShopOpIcon code={item.code} className="h-4 w-4" />
                      </span>
                    </div>
                    <h3 className="mt-2 text-sm font-extrabold text-ink">{item.title}</h3>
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

          <div className="relative mt-8 grid gap-4 md:grid-cols-5">
            {/* Animated dashed connector line behind steps on desktop */}
            <svg
              className="pointer-events-none absolute left-10 right-10 top-7 hidden h-4 w-[calc(100%-5rem)] text-brand/35 md:block"
              preserveAspectRatio="none"
              aria-hidden
            >
              <line
                x1="0"
                y1="8"
                x2="100%"
                y2="8"
                stroke="currentColor"
                strokeWidth="2"
                className="flow-dash"
              />
            </svg>

            {EXECUTION_PHASES.map((item, idx) => (
              <Reveal key={item.step} delay={idx * 60}>
                <div className="tech-card lift relative flex h-full flex-col justify-between rounded-2xl border border-line/75 bg-white p-4 shadow-xs print:break-inside-avoid print:shadow-none">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#b3141b] font-mono text-xs font-extrabold text-white shadow-sm shadow-[#b3141b]/30">
                        {item.step}
                      </span>
                      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#f1f3f7] text-brand">
                        <PhaseIcon step={item.step} className="h-3.5 w-3.5" />
                      </span>
                    </div>
                    <div className="mt-2.5 font-mono text-[9px] font-bold uppercase tracking-wider text-steel">
                      {item.phaseTag}
                    </div>
                    <h3 className="mt-1 text-sm font-extrabold leading-snug text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-steel">{item.detail}</p>
                  </div>
                </div>
              </Reveal>
            ))}
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {INDUSTRY_SECTORS.map((sec) => (
              <div
                key={sec.code}
                className="tech-card lift rounded-2xl border border-line/75 bg-white p-5 shadow-xs print:break-inside-avoid print:shadow-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                    {sec.code}
                  </span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-brand-light text-brand">
                    <SectorIcon code={sec.code} className="h-4.5 w-4.5" />
                  </span>
                </div>
                <h3 className="mt-2.5 text-base font-extrabold text-ink">{sec.name}</h3>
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
            {/* Embedded Workshop Map with Loading & Fallback Overlay */}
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

              <div className="relative min-h-[280px] w-full flex-1 overflow-hidden bg-[#191b22]">
                {!mapLoaded && (
                  <div className="hero-grid absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <div className="rounded-xl border border-white/15 bg-[#121318]/95 px-5 py-4 shadow-md backdrop-blur-xs">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-[#ff8589]">
                        {mapTimedOut ? 'Map embed unavailable' : 'Loading Workshop Map…'}
                      </div>
                      <div className="mt-1 text-sm font-bold text-white">
                        Calamba Hills Village 1 · Barandal
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-white/60">
                        {COMPANY_PROFILE_INFO.plusCode}
                      </div>
                      {mapTimedOut && (
                        <a
                          href={directionsUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-3 inline-flex min-h-[28px] items-center rounded-full bg-[#b3141b] px-4 py-1 text-xs font-semibold text-white transition hover:bg-[#d0181f]"
                        >
                          Open Interactive Directions ↗
                        </a>
                      )}
                    </div>
                  </div>
                )}
                <iframe
                  title="Metal-Pro Barandal Fabrication Workshop Map"
                  src={mapEmbedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  onLoad={() => {
                    setMapLoaded(true)
                    setMapTimedOut(false)
                  }}
                  onError={() => setMapTimedOut(true)}
                  className={`relative z-10 h-full w-full border-0 transition-opacity duration-300 ${
                    mapLoaded ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                />
              </div>
            </div>

            {/* Direct RFQ Brief Builder Card */}
            <div className="relative flex flex-col justify-between overflow-hidden rounded-2xl border border-[#8d1016]/45 bg-gradient-to-br from-[#6d0c11] via-[#a31219] to-[#c41921] p-6 text-white shadow-2xl sm:p-7 lg:col-span-6 print:col-span-12 print:border-line print:bg-none print:text-ink print:shadow-none">
              <div className="hero-grid absolute inset-0 opacity-30 print:hidden" aria-hidden />
              <div className="relative">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/85 print:text-brand">
                    Quick RFQ &amp; Site Survey Desk
                  </span>
                  <span className="font-mono text-[10px] text-white/80 print:text-steel">
                    Mon–Sat · 8AM–5PM
                  </span>
                </div>
                <h2 className="mt-2 text-2xl font-extrabold tracking-tight">
                  Prepare a Fabrication Inquiry
                </h2>

                <div className="mt-4 grid gap-3 sm:grid-cols-2 print:hidden">
                  <label className="block">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/80">
                      Trade Discipline
                    </span>
                    <select
                      aria-label="Select RFQ trade discipline"
                      value={rfqTrade}
                      onChange={(e) => setRfqTrade(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/25 bg-black/25 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-white"
                    >
                      {CAPABILITY_PILLARS.map((c) => (
                        <option key={c.id} value={c.title} className="text-ink">
                          {c.title}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block">
                    <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/80">
                      Project Location
                    </span>
                    <select
                      aria-label="Select RFQ project location"
                      value={rfqZone}
                      onChange={(e) => setRfqZone(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-white/25 bg-black/25 px-3 py-2 text-xs font-semibold text-white outline-none focus:border-white"
                    >
                      {COMPANY_PROFILE_INFO.coverageZones.map((zone) => (
                        <option key={zone} value={zone} className="text-ink">
                          {zone}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <label className="mt-3 block print:hidden">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/80">
                    Scope / Dimensions Note (Optional)
                  </span>
                  <textarea
                    rows={2}
                    value={rfqNotes}
                    onChange={(e) => setRfqNotes(e.target.value)}
                    placeholder="e.g., 12m loading bay canopy in Carmelray, epoxy finish, target next month…"
                    className="mt-1 w-full rounded-xl border border-white/25 bg-black/25 px-3 py-2 text-xs text-white placeholder:text-white/50 outline-none focus:border-white"
                  />
                </label>

                <div className="mt-4 space-y-1 font-mono text-[11px] text-white/90 print:text-ink">
                  <div>
                    <strong className="font-bold">Shop:</strong> {COMPANY_PROFILE_INFO.operationsAddress}
                  </div>
                  <div>
                    <strong className="font-bold">Direct:</strong>{' '}
                    {COMPANY_PROFILE_INFO.phoneDisplay} · {COMPANY_PROFILE_INFO.emailDisplay}
                  </div>
                </div>
              </div>

              <div className="relative mt-5 flex flex-wrap items-center gap-2.5 print:hidden">
                <a
                  href={rfqMailtoHref}
                  className="inline-flex items-center gap-2 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-[#9e1118] shadow-lg transition hover:bg-[#fafafb]"
                >
                  Send RFQ Email ↗
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyRfqBrief()}
                  className="inline-flex items-center gap-2 rounded-full border border-white/35 bg-black/25 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white hover:bg-black/40"
                >
                  {copiedRfq ? 'RFQ Brief Copied ✓' : 'Copy RFQ Brief'}
                </button>
                <a
                  href={COMPANY_PROFILE_INFO.phoneHref}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/30 bg-black/15 px-4 py-2.5 text-xs font-semibold text-white transition hover:border-white"
                >
                  Call {COMPANY_PROFILE_INFO.phoneDisplay}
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

      {/* -------------------------------------- Floating Back-to-Top button */}
      {showTopBtn && (
        <button
          type="button"
          onClick={() => {
            setActiveSection('')
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
          aria-label="Scroll to top"
          className="fixed bottom-5 right-5 z-30 inline-flex min-h-[38px] items-center gap-1 rounded-full border border-white/20 bg-[#141519]/90 px-4 py-2 font-mono text-[11px] font-bold text-white shadow-xl backdrop-blur-md transition hover:border-[#ef3b3f] hover:bg-[#b3141b] print:hidden"
        >
          ↑ Top
        </button>
      )}

      {/* -------------------------------------- Visual Plate Lightbox Modal */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightbox.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setLightbox(null)
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-xs print:hidden"
        >
          <div className="relative w-full max-w-2xl overflow-hidden rounded-2xl border border-white/15 bg-[#121318] text-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
              <div>
                <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff8589]">
                  {lightbox.plateCode} · {lightbox.tag}
                </div>
                <h3 className="mt-0.5 text-base font-extrabold">{lightbox.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                aria-label="Close visual preview"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/[0.06] text-white/80 transition hover:border-white/40 hover:text-white"
              >
                <IconX className="h-4 w-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-xl border border-white/12 bg-[#0c0e13]">
                {lightbox.imageSrc ? (
                  <img
                    src={lightbox.imageSrc}
                    alt={lightbox.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <BlueprintDiagram kind={lightbox.diagram} className="h-full w-full" />
                )}
              </div>
              <p className="mt-3 text-xs leading-relaxed text-white/75 sm:text-sm">
                {lightbox.caption}
              </p>
            </div>
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
