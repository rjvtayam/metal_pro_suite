import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../features/auth/auth'
import { can } from '../features/auth/permissions'
import { BIN_QUERY_KEY, fetchBin } from '../features/bin/bin-query'
import { NotificationMenu } from '../features/notifications/NotificationMenu'
import { RealtimeProvider } from '../shared/lib/realtime'
import { useRealtimeStatus } from '../shared/lib/realtimeContext'
import { LogoMark } from '../shared/ui/Logo'
import { UserAvatar } from '../shared/ui/UserAvatar'

interface NavItem {
  to: string
  label: string
  end?: boolean
  permission?: string
}

const NAV: { label: string; items: NavItem[] }[] = [
  { label: '', items: [{ to: '/dashboard', label: 'Dashboard', end: true }] },
  {
    label: 'Records',
    items: [
      { to: '/clients', label: 'Clients', permission: 'client.read' },
      { to: '/projects', label: 'Projects', permission: 'project.read' },
      { to: '/billing/ledger', label: 'AR Ledger', permission: 'billing.read' },
    ],
  },
  {
    label: 'Certificates',
    items: [
      { to: '/certificates/coc', label: 'Certificate of Completion', permission: 'certificate.read' },
    ],
  },
  {
    label: 'Administration',
    items: [
      { to: '/users', label: 'Users & Roles', permission: '*' },
      { to: '/audit', label: 'Audit Trail', permission: '*' },
    ],
  },
]

const ICONS: Record<string, ReactNode> = {
  Dashboard: (
    <>
      <path d="M3 12h8V3H3v9Zm10 9h8v-9h-8v9ZM3 21h8v-7H3v7ZM13 11h8V3h-8v8Z" />
    </>
  ),
  Clients: (
    <>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 11a3 3 0 1 0 0-6M17.5 20a5.6 5.6 0 0 0-2-4.3" />
    </>
  ),
  Projects: (
    <>
      <path d="M3 7h18v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Zm5 0V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
    </>
  ),
  'AR Ledger': (
    <>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M16.5 14.5h.01" />
    </>
  ),
  'Certificate of Completion': (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5" />
    </>
  ),
  'Users & Roles': (
    <>
      <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  'Audit Trail': (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="m3.5 6 1.2 1.2L7 4.8M3.5 12l1.2 1.2L7 10.8M3.5 18l1.2 1.2L7 16.8" />
    </>
  ),
}

export function AppShell() {
  return (
    <RealtimeProvider>
      <AppShellLayout />
    </RealtimeProvider>
  )
}

function LiveBadge() {
  const status = useRealtimeStatus()
  const config =
    status === 'live'
      ? { dot: 'bg-emerald-500', ping: 'bg-emerald-400', label: 'Live sync', tone: 'text-emerald-700' }
      : status === 'connecting'
        ? { dot: 'bg-amber-500', ping: 'bg-amber-400', label: 'Reconnecting', tone: 'text-amber-700' }
        : { dot: 'bg-brand', ping: '', label: 'Offline', tone: 'text-brand' }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-label/70 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${config.tone}`}
      title="Real-time Server-Sent Events connection state"
    >
      <span className="relative flex h-2 w-2">
        {config.ping && (
          <span className={`anim-ping absolute inline-flex h-full w-full rounded-full ${config.ping}`} />
        )}
        <span className={`relative inline-flex h-2 w-2 rounded-full ${config.dot}`} />
      </span>
      {config.label}
    </span>
  )
}

/**
 * Header utilities: live Bin badge, interactive Notification Bell popover, and
 * Workspace Settings shortcut.
 */
function HeaderUtilities() {
  // Same key + same fetcher as the Bin page: the badge reads the complete,
  // zero-truncated bin out of one shared cache entry (audit C2).
  const { data: bin } = useQuery({
    queryKey: BIN_QUERY_KEY,
    staleTime: 60_000,
    queryFn: fetchBin,
  })
  const count = bin ? Object.values(bin.counts).reduce((s, n) => s + n, 0) : 0

  return (
    <div className="flex items-center gap-1.5">
      <NavLink
        to="/bin"
        title={count > 0 ? `${count} record(s) in the bin` : 'Bin — nothing deleted yet'}
        className={({ isActive }) =>
          `relative flex h-8 w-8 items-center justify-center rounded-lg border transition ${
            isActive
              ? 'border-brand/30 bg-brand-light text-brand'
              : 'border-transparent text-steel hover:border-line hover:bg-label hover:text-brand'
          }`
        }
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <path d="M4 7h16M10 11v6M14 11v6M6 7l1 13a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-13M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
        </svg>
        <span className="sr-only">Bin</span>
        {count > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 font-mono text-[9px] font-bold leading-none text-white">
            {count > 99 ? '99+' : count}
          </span>
        )}
      </NavLink>

      <NotificationMenu />

      <NavLink
        to="/settings"
        title="Workspace settings"
        aria-label="Workspace settings"
        className={({ isActive }) =>
          `flex h-8 w-8 items-center justify-center rounded-lg border transition ${
            isActive
              ? 'border-brand/30 bg-brand-light text-brand'
              : 'border-transparent text-steel hover:border-line hover:bg-label hover:text-brand'
          }`
        }
      >
        <svg
          viewBox="0 0 24 24"
          className="h-4 w-4"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
        >
          <circle cx="12" cy="12" r="3" />
          <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.7 1.7 0 0 0-1.5 1Z" />
        </svg>
      </NavLink>
    </div>
  )
}

function SidebarBody({ onNavigate }: { onNavigate?: () => void }) {
  const { user, logout } = useAuth()
  const role = user?.role ?? null

  const visibleGroups = NAV.map((group) => ({
    ...group,
    items: group.items.filter((item) => !item.permission || can(role, item.permission)),
  })).filter((group) => group.items.length > 0)

  return (
    <>
      <NavLink
        to="/dashboard"
        onClick={onNavigate}
        className="group block border-b border-line/70 px-4 py-4"
      >
        <div className="flex items-center gap-2.5">
          <LogoMark className="h-9 w-9 transition group-hover:rotate-[-6deg]" />
          <span>
            <span className="block text-sm font-extrabold tracking-tight text-ink">
              METAL <span className="text-brand">PRO</span>
            </span>
            <span className="block text-[10px] leading-tight text-steel">
              Industrial Products &amp; Services
            </span>
          </span>
        </div>
      </NavLink>

      <nav className="flex flex-1 flex-col gap-0.5 p-2">
        {visibleGroups.map((group, gi) => (
          <div key={gi} className="contents">
            {group.label && (
              <div className="px-3 pb-1 pt-4 text-[10px] font-semibold uppercase tracking-wider text-steel/70">
                {group.label}
              </div>
            )}
            {group.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition-all duration-200 ${
                    isActive
                      ? 'bg-brand-light font-semibold text-brand shadow-sm ring-1 ring-brand/10 before:absolute before:left-0 before:top-1/2 before:h-5 before:w-1 before:-translate-y-1/2 before:rounded-r-full before:bg-brand before:content-[""]'
                      : 'text-ink hover:translate-x-0.5 hover:bg-label hover:text-brand'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    <svg
                      viewBox="0 0 24 24"
                      className={`h-4 w-4 shrink-0 transition-colors ${
                        isActive ? 'text-brand' : 'text-steel group-hover:text-brand'
                      }`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      {ICONS[item.label]}
                    </svg>
                    <span className="min-w-0">{item.label}</span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="border-t border-line/70 p-3">
        <button
          onClick={logout}
          className="group flex w-full items-center justify-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-semibold text-steel transition hover:border-brand hover:bg-brand-light hover:text-brand active:scale-[.98]"
        >
          <svg
            viewBox="0 0 24 24"
            className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
            fill="none"
            stroke="currentColor"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden
          >
            <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
          </svg>
          Sign out
        </button>
      </div>
    </>
  )
}

function AppShellLayout() {
  const { user } = useAuth()
  const location = useLocation()
  const [navOpen, setNavOpen] = useState(false)
  const [prevPath, setPrevPath] = useState(location.pathname)

  // Close the drawer when the route changes. Adjusting state during render is
  // React's documented pattern for "derived from a prop change" and avoids the
  // extra commit a useEffect setState would cause.
  if (location.pathname !== prevPath) {
    setPrevPath(location.pathname)
    setNavOpen(false)
  }

  // Lock body scroll while the drawer is open (it is an overlay below `lg`).
  useEffect(() => {
    document.body.style.overflow = navOpen ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [navOpen])

  // Escape closes the drawer; focus returns to the toggle that opened it.
  useEffect(() => {
    if (!navOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNavOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [navOpen])

  return (
    <div className="flex min-h-svh">
      {/* ------------------------------------------- desktop rail (>= lg) */}
      <aside className="anim-slide-right sticky top-0 hidden h-svh w-48 shrink-0 flex-col overflow-y-auto border-r border-line/70 bg-white lg:flex xl:w-56">
        <SidebarBody />
      </aside>

      {/* ---------------------------------- mobile drawer (below lg only) */}
      {navOpen && (
        <>
          <div
            className="fixed inset-0 z-40 bg-ink/40 backdrop-blur-[1px] lg:hidden"
            onClick={() => setNavOpen(false)}
            aria-hidden
          />
          <aside
            id="app-nav-drawer"
            className="fixed inset-y-0 left-0 z-50 flex h-svh w-56 max-w-[82vw] flex-col overflow-y-auto border-r border-line/70 bg-white shadow-2xl lg:hidden"
          >
            <SidebarBody onNavigate={() => setNavOpen(false)} />
          </aside>
        </>
      )}

      {/* --------------------------------------------------------- main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="anim-fade sticky top-0 z-30 flex h-12 items-center justify-between gap-2 border-b border-line/70 bg-white/85 px-2.5 backdrop-blur sm:h-14 sm:px-4 lg:px-6 2xl:px-8">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={() => setNavOpen((v) => !v)}
              aria-label={navOpen ? 'Close navigation' : 'Open navigation'}
              aria-expanded={navOpen}
              aria-controls="app-nav-drawer"
              className="-ml-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-line/70 text-steel transition hover:border-brand hover:bg-brand-light hover:text-brand lg:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                className="h-5 w-5"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                {navOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
            <span className="hidden truncate text-xs font-semibold uppercase tracking-wider text-steel sm:inline">
              METAL PRO SUITE
            </span>
            <span className="hidden md:inline-flex">
              <LiveBadge />
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
            <HeaderUtilities />
            <NavLink
              to="/settings"
              title="Account & workspace settings"
              className="flex items-center gap-2 rounded-lg px-1.5 py-1 transition hover:bg-label/70 sm:gap-2.5"
            >
              <span className="hidden text-right text-xs leading-tight text-steel sm:block">
                <span className="block font-semibold text-ink">{user?.full_name}</span>
                <span className="block capitalize">
                  {(user?.role ?? '').replace('_', ' ')}
                </span>
              </span>
              <UserAvatar name={user?.full_name} avatarUrl={user?.avatar_url} size="sm" />
            </NavLink>
          </div>
        </header>
        <main className="flex-1 p-2.5 sm:p-4 lg:p-6 2xl:px-8">
          <div className="mx-auto w-full max-w-[1600px]">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  )
}
