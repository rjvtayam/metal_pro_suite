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
import letterhead from '../../assets/mpro_document_logo.png'
import mechanicRobotGif from '../../assets/Robot Mechanic Impact Sequence.gif'
import pickaxeRobotGif from '../../assets/Robot Pickaxe Impact Sequence.gif'
import { Mockup } from './HeroMockup'
import { InsightsCarousel } from './InsightsCarousel'
import { IconArrow, IconAward, IconCheck, IconX } from './LandingIcons'
import { Footer, Nav } from './LandingNavAndFooter'
import { LocationMapSection } from './LocationMapSection'
import {
  ANSWERS,
  FACTS,
  FEATURES,
  ISSUED_DOCS,
  MONTHS,
  NAV_ITEMS,
  PAINS,
  ROLES_OVERVIEW,
  STEPS,
  TRADE_CAPABILITIES,
  type SectionId,
} from './landingData'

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
              <div className="mt-6">
                <Link
                  to="/company-profile"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="group inline-flex min-h-[36px] items-center gap-2 rounded-full border border-white/25 bg-white/[0.06] px-5 py-2 text-xs font-bold text-white transition hover:border-[#ef3b3f] hover:bg-[#b3141b]"
                >
                  <span>Open Full Company Profile</span>
                  <IconArrow className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                </Link>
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


