import { useEffect, useState } from 'react'
import mascotUrl from '../../assets/METALPRO Mascot 1.png'
import type { DashboardSummaryOut } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import type { RealtimeStatus } from '../../shared/lib/realtimeContext'
import { Icon } from '../../shared/ui/Panel'
import type { AuthUser } from '../auth/auth'

export type RangeDays = 7 | 14 | 30

const RANGE_OPTIONS: RangeDays[] = [7, 14, 30]

const ICON_CALENDAR = (
  <>
    <rect x="3" y="5" width="18" height="16" rx="2" />
    <path d="M8 3v4M16 3v4M3 10h18" />
  </>
)

const ICON_PLUS = <path d="M12 5v14M5 12h14" />

function greetingForHour(hour: number): string {
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function formatTodayLabel(now: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(now)
}

function formatClockTime(now: Date): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(now)
}

function formatSyncTime(ts: number): string {
  return new Intl.DateTimeFormat(undefined, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ts))
}

function formatRoleLabel(role: string | undefined): string {
  if (!role) return 'Workspace'
  return role
    .split('_')
    .map((part) => part.slice(0, 1).toUpperCase() + part.slice(1))
    .join(' ')
}

/**
 * Executive greeting & command bar (Row 0): personalized local greeting,
 * real-time operational summary, sync freshness, and time-window controls.
 */
export function DashboardGreeting({
  user,
  summary,
  loading,
  rangeDays,
  onRangeChange,
  dateRangeLabel,
  realtimeStatus,
  dataUpdatedAt,
  canReadBilling,
  canCreateProject,
  onJumpToQueue,
  onNewProject,
}: {
  user: AuthUser | null
  summary: DashboardSummaryOut | undefined
  loading: boolean
  rangeDays: RangeDays
  onRangeChange: (days: RangeDays) => void
  dateRangeLabel: string
  realtimeStatus: RealtimeStatus
  dataUpdatedAt: number
  canReadBilling: boolean
  canCreateProject: boolean
  onJumpToQueue: () => void
  onNewProject: () => void
}) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const greeting = greetingForHour(now.getHours())
  const firstNameOrFull = user?.full_name?.trim() || 'Operator'
  const roleLabel = formatRoleLabel(user?.role)
  const todayLabel = formatTodayLabel(now)
  const clockLabel = formatClockTime(now)

  const activeProjects = summary?.active_projects_count ?? 0
  const totalProjects = summary?.total_projects_count ?? 0
  const pending = summary?.pending_actions_count ?? 0
  const openArCount = summary?.open_ar_accounts_count ?? 0
  const quotesWindow = summary?.quotations_in_window ?? 0
  const certsWindow = summary?.certificates_in_window ?? 0
  const outstandingLabel = summary ? formatCurrency(summary.outstanding_total) : '₱0.00'

  const syncMeta =
    realtimeStatus === 'live'
      ? { dot: 'bg-emerald-400', ping: 'bg-emerald-400/70', text: 'Live sync' }
      : realtimeStatus === 'connecting'
        ? { dot: 'bg-amber-400', ping: 'bg-amber-400/70', text: 'Reconnecting' }
        : { dot: 'bg-rose-400', ping: '', text: 'Polling 60s' }

  return (
    <section
      aria-label="Dashboard greeting and controls"
      className="anim-fade-up relative overflow-hidden rounded-xl border border-white/10 bg-[#111216] px-3.5 py-4 text-white shadow-[0_22px_52px_-22px_rgba(10,12,18,0.85)] sm:rounded-2xl sm:px-8 sm:py-8"
    >
      {/* Architectural backdrop layers */}
      <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
      <div
        className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_88%_8%,rgb(179_20_27/0.40),transparent_56%)]"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_10%_100%,rgb(59_130_246/0.12),transparent_48%)]"
        aria-hidden
      />
      <div
        className="anim-float pointer-events-none absolute -right-12 -top-16 h-52 w-52 rounded-full bg-[#b3141b]/30 blur-3xl"
        aria-hidden
      />

      {/* Precision CAD schematic rings on right backdrop */}
      <svg
        viewBox="0 0 240 240"
        fill="none"
        className="pointer-events-none absolute -right-10 top-1/2 h-64 w-64 -translate-y-1/2 text-white/[0.06]"
        aria-hidden
      >
        <circle cx="120" cy="120" r="102" stroke="currentColor" strokeDasharray="4 6" strokeWidth="1" />
        <circle cx="120" cy="120" r="74" stroke="currentColor" strokeWidth="1" />
        <circle cx="120" cy="120" r="42" stroke="currentColor" strokeDasharray="2 4" strokeWidth="1" />
        <path d="M120 8v224M8 120h224" stroke="currentColor" strokeWidth="0.75" />
      </svg>

      {/* Top & bottom specular edges + corner precision brackets */}
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ef3b3f]/75 to-transparent"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute left-3 top-3 h-3 w-3 rounded-tl border-l border-t border-[#ef3b3f]/65"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute bottom-3 right-3 h-3 w-3 rounded-br border-b border-r border-white/20"
        aria-hidden
      />

      {/* Bottom-right telemetry stripes echoing dark chart cards */}
      <div className="pointer-events-none absolute bottom-2.5 right-6 flex items-center gap-1" aria-hidden>
        <span className="h-1.5 w-3 -skew-x-[24deg] rounded-[1px] bg-[#ef3b3f]/80" />
        <span className="h-1.5 w-3 -skew-x-[24deg] rounded-[1px] bg-white/25" />
        <span className="h-1.5 w-3 -skew-x-[24deg] rounded-[1px] bg-emerald-400/75" />
      </div>

      <div className="relative flex flex-col gap-6">
        {/* --------------------------------------- Tier 1: Status & window controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white/85 backdrop-blur-sm">
              <span className="relative flex h-1.5 w-1.5">
                {syncMeta.ping && (
                  <span
                    className={`anim-ping absolute inline-flex h-full w-full rounded-full ${syncMeta.ping}`}
                  />
                )}
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${syncMeta.dot}`} />
              </span>
              {syncMeta.text}
            </span>

            <span className="rounded-full border border-[#ef3b3f]/35 bg-[#b3141b]/20 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-rose-200">
              {roleLabel}
            </span>

            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-white/55">
              {todayLabel} · {clockLabel}
            </span>

            {dataUpdatedAt > 0 && (
              <span className="font-mono text-[10px] tabular-nums text-white/40">
                · Synced {formatSyncTime(dataUpdatedAt)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 font-mono text-[11px] font-semibold text-white/85">
              <Icon d={ICON_CALENDAR} className="h-3.5 w-3.5 text-white/50" />
              {dateRangeLabel}
            </span>

            <div
              role="group"
              aria-label="Time window"
              className="inline-flex items-center rounded-lg border border-white/10 bg-black/35 p-0.5"
            >
              {RANGE_OPTIONS.map((d) => {
                const active = rangeDays === d
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onRangeChange(d)}
                    aria-pressed={active}
                    className={`rounded-md px-2.5 py-1 font-mono text-[11px] font-bold transition ${
                      active
                        ? 'bg-white text-[#111216] shadow-sm'
                        : 'text-white/60 hover:text-white'
                    }`}
                  >
                    {d}D
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        {/* --------------------------------------- Tier 2: Hero greeting & CTAs */}
        <div className="flex flex-col gap-3 sm:gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="h-3 w-0.5 rounded-full bg-[#ef3b3f]" aria-hidden />
              <span className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-white/50">
                METAL-PRO SUITE · EXECUTIVE COMMAND CENTER
              </span>
            </div>

            <div className="mt-2 flex items-center gap-2.5">
              {/* Wrap instead of truncate: on a phone the full name must stay
                  readable — an ellipsis here hides who is signed in. */}
              <h2 className="min-w-0 break-words text-lg leading-tight font-extrabold tracking-tight text-white sm:text-[30px]">
                {greeting},{' '}
                <span className="bg-gradient-to-r from-white via-white to-rose-200 bg-clip-text text-transparent">
                  {firstNameOrFull}!
                </span>
              </h2>
              <img
                src={mascotUrl}
                alt="Metal-Pro Mascot"
                className="h-8 w-auto shrink-0 select-none object-contain drop-shadow-[0_6px_14px_rgba(0,0,0,0.72)] sm:h-16"
              />
            </div>

            <p className="mt-1.5 max-w-2xl text-xs text-white/65 sm:text-[13px]">
              Real-time project execution, approvals, commercial activity, and collection health for
              the active {rangeDays}-day window.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
            {pending > 0 && (
              <button
                type="button"
                onClick={onJumpToQueue}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-400/35 bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-amber-300" aria-hidden />
                {pending} need action
              </button>
            )}

            {canCreateProject && (
              <button
                type="button"
                onClick={onNewProject}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-bold text-white shadow-[0_10px_24px_-10px_rgba(179,20,27,0.85)] transition hover:bg-brand-dark active:scale-[.98]"
              >
                <Icon d={ICON_PLUS} className="h-3.5 w-3.5" />
                New project
              </button>
            )}
          </div>
        </div>

        {/* --------------------------------------- Tier 3: Live operational rail */}
        {loading && !summary ? (
          <div className="grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-3.5 sm:gap-3 sm:pt-5 lg:grid-cols-4">
            <div className="skeleton-dark h-14 rounded-xl sm:h-16" />
            <div className="skeleton-dark h-14 rounded-xl sm:h-16" />
            <div className="skeleton-dark h-14 rounded-xl sm:h-16" />
            {canReadBilling && <div className="skeleton-dark h-14 rounded-xl sm:h-16" />}
          </div>
        ) : (
          <div
            className={`grid grid-cols-2 gap-2 border-t border-white/[0.08] pt-3.5 sm:gap-3 sm:pt-5 ${
              canReadBilling ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
            }`}
          >
            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 backdrop-blur-sm transition hover:border-white/15 hover:bg-white/[0.05]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Active Pipeline
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-sky-400" aria-hidden />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-sm font-extrabold tabular-nums text-white sm:text-lg">
                  {activeProjects}
                </span>
                <span className="text-xs text-white/60">
                  active {activeProjects === 1 ? 'project' : 'projects'}
                  {totalProjects > activeProjects ? ` · ${totalProjects} total` : ''}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 backdrop-blur-sm transition hover:border-white/15 hover:bg-white/[0.05]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
                  Approval Queue
                </span>
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    pending > 0 ? 'bg-amber-400' : 'bg-emerald-400'
                  }`}
                  aria-hidden
                />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span
                  className={`text-sm font-extrabold tabular-nums sm:text-lg ${
                    pending > 0 ? 'text-amber-300' : 'text-emerald-300'
                  }`}
                >
                  {pending}
                </span>
                <span className="text-xs text-white/60">
                  {pending > 0
                    ? `${pending === 1 ? 'item needs' : 'items need'} attention`
                    : 'All approvals caught up'}
                </span>
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 backdrop-blur-sm transition hover:border-white/15 hover:bg-white/[0.05]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
                  {rangeDays}-Day Output
                </span>
                <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-sm font-extrabold tabular-nums text-white sm:text-lg">
                  {quotesWindow + certsWindow}
                </span>
                <span className="text-xs text-white/60">
                  {quotesWindow} {quotesWindow === 1 ? 'quote' : 'quotes'} · {certsWindow}{' '}
                  {certsWindow === 1 ? 'certificate' : 'certificates'}
                </span>
              </div>
            </div>

            {canReadBilling && (
              <div className="rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3 backdrop-blur-sm transition hover:border-white/15 hover:bg-white/[0.05]">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-white/45">
                    Open Receivables
                  </span>
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      openArCount > 0 ? 'bg-rose-400' : 'bg-emerald-400'
                    }`}
                    aria-hidden
                  />
                </div>
                <div className="mt-1.5 flex items-baseline gap-2">
                  <span className="text-sm font-extrabold tabular-nums text-white sm:text-lg">
                    {outstandingLabel}
                  </span>
                  <span className="text-xs text-white/60">
                    {openArCount > 0
                      ? `${openArCount} open ${openArCount === 1 ? 'account' : 'accounts'}`
                      : 'Cleared'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
