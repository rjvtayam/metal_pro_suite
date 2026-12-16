import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  useListNotificationsApiV1NotificationsGet,
  useMarkAllNotificationsReadApiV1NotificationsReadAllPost,
  useMarkNotificationReadApiV1NotificationsMarkReadPost,
} from '../../shared/api/generated/endpoints'
import type { NotificationItemOut } from '../../shared/api/generated/model'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { usePreferences } from '../../shared/lib/preferences'

type FilterTab = 'all' | 'unread' | 'priority'

const CATEGORY_STYLE: Record<string, { label: string; badge: string }> = {
  billing: { label: 'BIL', badge: 'bg-amber-50 text-amber-700 border-amber-200' },
  payment: { label: 'PAY', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  quotation: { label: 'QUO', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
  bom: { label: 'BOM', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  certificate: { label: 'CRT', badge: 'bg-purple-50 text-purple-700 border-purple-200' },
  project: { label: 'PRJ', badge: 'bg-slate-100 text-slate-700 border-slate-200' },
  client: { label: 'CLI', badge: 'bg-sky-50 text-sky-700 border-sky-200' },
  bin: { label: 'BIN', badge: 'bg-rose-50 text-rose-700 border-rose-200' },
  admin: { label: 'SYS', badge: 'bg-zinc-100 text-zinc-700 border-zinc-200' },
}

function formatRelativeTime(iso: string): string {
  const ts = new Date(iso).getTime()
  if (Number.isNaN(ts)) return '—'
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000))
  if (diffSec < 60) return 'Just now'
  const diffMin = Math.floor(diffSec / 60)
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHr = Math.floor(diffMin / 60)
  if (diffHr < 24) return `${diffHr}h ago`
  const diffDay = Math.floor(diffHr / 24)
  if (diffDay < 14) return `${diffDay}d ago`
  return new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })
}

/**
 * Interactive Notification Center popover anchored to the AppShell header bell.
 * Refreshes live via SSE event invalidations (`['notifications']`).
 */
export function NotificationMenu() {
  const { user } = useAuth()
  const { prefs } = usePreferences(user?.id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<FilterTab>('all')
  const wrapRef = useRef<HTMLDivElement | null>(null)

  const { data: res, isLoading } = useListNotificationsApiV1NotificationsGet(
    { limit: 40 },
    {
      query: {
        queryKey: ['notifications'],
        staleTime: 30_000,
      },
    },
  )

  const payload = res?.status === 200 ? res.data : undefined
  const allItems: NotificationItemOut[] = payload?.items ?? []
  const unreadCount = payload?.unread_count ?? 0
  const urgentCount = payload?.urgent_count ?? 0

  const markSingle = useMarkNotificationReadApiV1NotificationsMarkReadPost({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      },
    },
  })

  const markAll = useMarkAllNotificationsReadApiV1NotificationsReadAllPost({
    mutation: {
      onSuccess: () => {
        void queryClient.invalidateQueries({ queryKey: ['notifications'] })
      },
    },
  })

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  const visibleItems = allItems.filter((item) => {
    if (tab === 'unread') return !item.is_read
    if (tab === 'priority') return item.severity === 'urgent' || item.severity === 'warning'
    return true
  })

  function handleSelectItem(item: NotificationItemOut) {
    setOpen(false)
    if (!item.is_read) {
      markSingle.mutate({ data: { key: item.key } })
    }
    navigate(item.target_path)
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications (all caught up)'
        }
        title={
          unreadCount > 0 ? `${unreadCount} unread notification(s)` : 'Notifications'
        }
        className={`relative flex h-8 w-8 items-center justify-center rounded-lg border transition ${
          open
            ? 'border-brand/30 bg-brand-light text-brand'
            : 'border-transparent text-steel hover:border-line hover:bg-label hover:text-brand'
        }`}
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
          <path d="M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0" />
        </svg>
        {unreadCount > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 font-mono text-[9px] font-bold leading-none text-white shadow-sm">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications feed"
          className="anim-fade absolute right-0 top-10 z-50 w-80 overflow-hidden rounded-2xl border border-line/80 bg-white shadow-2xl shadow-black/15 sm:w-[390px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-line/60 bg-[#fafafb] px-4 py-3">
            <div className="flex items-center gap-2">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-ink">
                Notifications
              </h3>
              {unreadCount > 0 && (
                <span className="rounded-full bg-brand-light px-2 py-0.5 font-mono text-[10px] font-bold text-brand">
                  {unreadCount} new
                </span>
              )}
              {prefs.realtimeToasts && urgentCount > 0 && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-mono text-[10px] font-bold text-amber-700">
                  {urgentCount} priority
                </span>
              )}
            </div>
            <button
              type="button"
              disabled={unreadCount === 0 || markAll.isPending}
              onClick={() => markAll.mutate()}
              className="text-[11px] font-semibold text-brand transition hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              {markAll.isPending ? 'Marking…' : 'Mark all read'}
            </button>
          </div>

          {/* Filter pills */}
          <div className="flex items-center gap-1 border-b border-line/50 bg-white px-3 py-2">
            {(
              [
                ['all', `All (${allItems.length})`],
                ['unread', `Unread (${unreadCount})`],
                [
                  'priority',
                  `Priority (${allItems.filter((i) => i.severity === 'urgent' || i.severity === 'warning').length})`,
                ],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                aria-pressed={tab === key}
                className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                  tab === key
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:bg-label hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Feed list */}
          <div className="max-h-[360px] overflow-y-auto divide-y divide-line/45">
            {isLoading ? (
              <div className="space-y-2.5 p-4">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="skeleton h-12 rounded-xl" />
                ))}
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-xs font-semibold text-ink">
                  {tab === 'unread' ? 'All notifications read' : 'No matching notifications'}
                </p>
                <p className="mt-1 text-[11px] text-steel">
                  Activity across projects, quotes, certificates, and billing will appear here live.
                </p>
              </div>
            ) : (
              visibleItems.map((item) => {
                const cat = CATEGORY_STYLE[item.category] ?? CATEGORY_STYLE.project
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => handleSelectItem(item)}
                    className={`flex w-full items-start gap-3 px-4 py-3 text-left transition hover:bg-label/65 ${
                      !item.is_read ? 'bg-brand-light/25' : 'bg-white'
                    }`}
                  >
                    <span
                      className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border font-mono text-[9px] font-extrabold ${cat.badge}`}
                    >
                      {cat.label}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span
                          className={`truncate text-xs ${
                            !item.is_read ? 'font-bold text-ink' : 'font-semibold text-ink/85'
                          }`}
                        >
                          {item.title}
                        </span>
                        <span className="shrink-0 font-mono text-[10px] text-steel">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-steel">{item.message}</p>
                    </div>
                    {!item.is_read && (
                      <span
                        className="mt-2 h-2 w-2 shrink-0 rounded-full bg-brand"
                        aria-label="Unread"
                      />
                    )}
                  </button>
                )
              })
            )}
          </div>

          {/* Footer link */}
          <div className="flex items-center justify-between border-t border-line/60 bg-[#fafafb] px-4 py-2.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                navigate('/settings')
              }}
              className="font-medium text-steel transition hover:text-ink"
            >
              Alert preferences
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                navigate(can(user?.role, '*') ? '/audit' : '/dashboard')
              }}
              className="font-semibold text-brand transition hover:underline"
            >
              {can(user?.role, '*') ? 'View Audit Trail →' : 'Go to Dashboard →'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
