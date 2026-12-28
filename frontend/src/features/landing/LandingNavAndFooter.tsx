import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/auth'
import { Reveal } from '../../shared/lib/motion'
import { Logo } from '../../shared/ui/Logo'
import { NAV_ITEMS, type SectionId } from './landingData'
import { IconArrow } from './LandingIcons'

export function Nav({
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

export function Footer() {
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
              <div className="mt-5 flex flex-wrap items-center gap-2.5">
                <Link
                  to="/company-profile"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[34px] items-center gap-2 rounded-full border border-[#ef3b3f]/45 bg-[#b3141b] px-4 py-1.5 text-xs font-bold text-white shadow-md shadow-[#b3141b]/25 transition hover:border-[#ff7b80] hover:bg-[#d0181f]"
                >
                  <span>Company Profile</span>
                  <IconArrow className="h-3.5 w-3.5 -rotate-45" />
                </Link>
                <a
                  href="#location"
                  className="inline-flex min-h-[34px] items-center rounded-full border border-white/15 bg-white/[0.04] px-4 py-1.5 text-xs font-semibold text-white/75 transition hover:border-white/35 hover:text-white"
                >
                  Calamba HQ Map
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
