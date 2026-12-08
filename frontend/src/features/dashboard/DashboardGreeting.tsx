import { useEffect, useState } from 'react'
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

  const activeProjects = summary?.active_projects_count ?? 0
  const totalProjects = summary?.total_projects_count ?? 0
  const pending = summary?.pending_actions_count ?? 0
  const openArCount = summary?.open_ar_accounts_count ?? 0
  const outstandingLabel = summary ? formatCurrency(summary.outstanding_total) : null

  const syncMeta =
    realtimeStatus === 'live'
      ? { dot: 'bg-emerald-400', ping: 'bg-emerald-400/70', text: 'Live sync' }
      : realtimeStatus === 'connecting'
        ? { dot: 'bg-amber-400', ping: 'bg-amber-400/70', text: 'Reconnecting' }
        : { dot: 'bg-rose-400', ping: '', text: 'Polling 60s' }

  return (
    <section
      aria-label="Dashboard greeting and controls"
      className="anim-fade-up relative overflow-hidden rounded-2xl border border-white/10 bg-[#141519] px-5 py-5 text-white shadow-[0_14px_34px_-18px_rgba(15,15,20,0.68)] sm:px-6"
    >
      <div className="hero-grid absolute inset-0 opacity-65" aria-hidden />
      <div
        className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_88%_12%,rgb(179_20_27/0.32),transparent_56%)]"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-[#ef3b3f]/65 to-transparent"
        aria-hidden
      />

      <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
        {/* ----------------------------------------- left: greeting + status */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white/75">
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

            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-white/60">
              {roleLabel}
            </span>

            <span className="font-mono text-[10px] font-medium uppercase tracking-wider text-white/45">
              {todayLabel}
            </span>

            {dataUpdatedAt > 0 && (
              <span className="font-mono text-[10px] tabular-nums text-white/40">
                · Synced {formatSyncTime(dataUpdatedAt)}
              </span>
            )}
          </div>

          <h2 className="mt-2.5 truncate text-xl font-extrabold tracking-tight text-white sm:text-[22px]">
            {greeting}, <span className="text-white">{firstNameOrFull}</span>
          </h2>

          {loading && !summary ? (
            <div className="skeleton-dark mt-2 h-4 w-72 max-w-full rounded" />
          ) : (
            <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-white/65 sm:text-[13px]">
              <span>
                <strong className="font-semibold tabular-nums text-white">{activeProjects}</strong>{' '}
                active {activeProjects === 1 ? 'project' : 'projects'}
                {totalProjects > activeProjects && (
                  <span className="text-white/45"> ({totalProjects} total)</span>
                )}
              </span>
              <span className="text-white/25" aria-hidden>
                ·
              </span>
              <span>
                {pending > 0 ? (
                  <>
                    <strong className="font-semibold tabular-nums text-amber-300">{pending}</strong>{' '}
                    pending {pending === 1 ? 'item needs' : 'items need'} attention
                  </>
                ) : (
                  <span className="text-emerald-300">All approvals caught up</span>
                )}
              </span>
              {canReadBilling && outstandingLabel && (
                <>
                  <span className="text-white/25" aria-hidden>
                    ·
                  </span>
                  <span>
                    {openArCount > 0 ? (
                      <>
                        <strong className="font-semibold tabular-nums text-white">
                          {outstandingLabel}
                        </strong>{' '}
                        open AR ({openArCount} {openArCount === 1 ? 'account' : 'accounts'})
                      </>
                    ) : (
                      <span className="text-emerald-300">Receivables cleared</span>
                    )}
                  </span>
                </>
              )}
            </p>
          )}
        </div>

        {/* --------------------------- right: date window + segmented switch */}
        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end">
          <span className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-3 py-1.5 font-mono text-[11px] font-semibold text-white/80">
            <Icon d={ICON_CALENDAR} className="h-3.5 w-3.5 text-white/50" />
            {dateRangeLabel}
          </span>

          <div
            role="group"
            aria-label="Time window"
            className="inline-flex items-center rounded-lg border border-white/10 bg-white/[0.04] p-0.5"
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
                      ? 'bg-white text-[#141519] shadow-sm'
                      : 'text-white/60 hover:text-white'
                  }`}
                >
                  {d}D
                </button>
              )
            })}
          </div>

          {pending > 0 && (
            <button
              type="button"
              onClick={onJumpToQueue}
              className="rounded-lg border border-amber-400/30 bg-amber-400/15 px-3 py-1.5 text-xs font-bold text-amber-200 transition hover:bg-amber-400/25"
            >
              {pending} need action
            </button>
          )}

          {canCreateProject && (
            <button
              type="button"
              onClick={onNewProject}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-1.5 text-xs font-bold text-white shadow-sm shadow-black/40 transition hover:bg-brand-dark active:scale-[.98]"
            >
              <Icon d={ICON_PLUS} className="h-3.5 w-3.5" />
              New project
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
