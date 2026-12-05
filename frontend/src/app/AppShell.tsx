import { NavLink, Outlet } from 'react-router-dom'
import type { ReactNode } from 'react'
import { useAuth } from '../features/auth/auth'

const NAV: { label: string; items: { to: string; label: string; end?: boolean }[] }[] = [
  { label: '', items: [{ to: '/dashboard', label: 'Dashboard', end: true }] },
  {
    label: 'Records',
    items: [{ to: '/clients', label: 'Clients' }, { to: '/projects', label: 'Projects' }],
  },
  {
    label: 'Certificates',
    items: [{ to: '/certificates/coc', label: 'Certificate of Completion' }],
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
  'Certificate of Completion': (
    <>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5" />
    </>
  ),
}

export function AppShell() {
  const { user, logout } = useAuth()

  return (
    <div className="flex min-h-svh">
      {/* ------------------------------------------------------- sidebar */}
      <aside className="anim-slide-right sticky top-0 flex h-svh w-56 shrink-0 flex-col overflow-y-auto border-r border-line/70 bg-white">
        <NavLink to="/dashboard" className="group block border-b border-line/70 px-4 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand text-sm font-black text-white shadow-md shadow-brand/25 transition group-hover:rotate-[-6deg] group-hover:shadow-brand/40">
              MP
            </span>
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
          {NAV.map((group, gi) => (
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
                      {item.label}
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
      </aside>

      {/* --------------------------------------------------------- main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="anim-fade sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line/70 bg-white/85 px-6 backdrop-blur">
          <span className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-steel">
            <span className="relative flex h-2 w-2">
              <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            METAL PRO SUITE
          </span>
          <div className="flex items-center gap-3">
            <span className="text-right text-xs leading-tight text-steel">
              <span className="block font-semibold text-ink">{user?.full_name}</span>
              <span className="block capitalize">
                {(user?.role ?? '').replace('_', ' ')}
              </span>
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#141519] text-xs font-bold text-white">
              {(user?.full_name ?? '?').slice(0, 1).toUpperCase()}
            </span>
          </div>
        </header>
        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
