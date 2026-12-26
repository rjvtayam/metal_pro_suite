import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  useClearAllNotificationsApiV1NotificationsClearAllPost,
  useDeleteNotificationsApiV1NotificationsDeletePost,
  useListNotificationsApiV1NotificationsGet,
  useMarkAllNotificationsReadApiV1NotificationsReadAllPost,
  useMarkNotificationReadApiV1NotificationsMarkReadPost,
  useMarkNotificationsReadBatchApiV1NotificationsMarkReadBatchPost,
} from '../../shared/api/generated/endpoints'
import type { NotificationItemOut } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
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
 * Keeps checkboxes hidden in default view and provides a Selection Mode icon
 * with Check all (read + unread) and auto Check read presets plus single/bulk delete.
 */
export function NotificationMenu() {
  const { user } = useAuth()
  const { prefs } = usePreferences(user?.id)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [tab, setTab] = useState<FilterTab>('all')
  const [selectionMode, setSelectionMode] = useState(false)
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(() => new Set())
  const [confirmClearAll, setConfirmClearAll] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const wrapRef = useRef<HTMLDivElement | null>(null)
  const selectAllRef = useRef<HTMLInputElement | null>(null)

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

  const refreshFeed = () => {
    void queryClient.invalidateQueries({ queryKey: ['notifications'] })
    void queryClient.invalidateQueries({ queryKey: ['/api/v1/notifications'] })
  }

  const exitSelection = () => {
    setSelectionMode(false)
    setSelectedKeys(new Set())
  }

  const handleMutationError = (err: unknown) => {
    const message =
      err instanceof ApiError
        ? err.message
        : err instanceof Error
          ? err.message
          : 'Unable to update notifications. Please try again.'
    setActionError(message)
  }

  const markSingle = useMarkNotificationReadApiV1NotificationsMarkReadPost({
    mutation: {
      onSuccess: () => {
        setActionError(null)
        refreshFeed()
      },
      onError: handleMutationError,
    },
  })

  const markAll = useMarkAllNotificationsReadApiV1NotificationsReadAllPost({
    mutation: {
      onSuccess: () => {
        setActionError(null)
        setSelectedKeys(new Set())
        refreshFeed()
      },
      onError: handleMutationError,
    },
  })

  const markBatch = useMarkNotificationsReadBatchApiV1NotificationsMarkReadBatchPost({
    mutation: {
      onSuccess: () => {
        setActionError(null)
        exitSelection()
        refreshFeed()
      },
      onError: handleMutationError,
    },
  })

  const deleteMany = useDeleteNotificationsApiV1NotificationsDeletePost({
    mutation: {
      onSuccess: (resp, vars) => {
        setActionError(null)
        const removed = new Set(vars.data.keys)
        setSelectedKeys((prev) => {
          const next = new Set(prev)
          for (const k of removed) next.delete(k)
          return next
        })
        if (resp.status === 200 && resp.data.total_count === 0) {
          setSelectionMode(false)
        }
        refreshFeed()
      },
      onError: handleMutationError,
    },
  })

  const clearAll = useClearAllNotificationsApiV1NotificationsClearAllPost({
    mutation: {
      onSuccess: () => {
        setActionError(null)
        exitSelection()
        setConfirmClearAll(false)
        refreshFeed()
      },
      onError: handleMutationError,
    },
  })

  const visibleItems = allItems.filter((item) => {
    if (tab === 'unread') return !item.is_read
    if (tab === 'priority') return item.severity === 'urgent' || item.severity === 'warning'
    return true
  })

  const activeSelectedItems = visibleItems.filter((item) => selectedKeys.has(item.key))
  const activeSelectedKeys = activeSelectedItems.map((item) => item.key)
  const selectedUnreadCount = activeSelectedItems.filter((item) => !item.is_read).length
  const readVisibleItems = visibleItems.filter((item) => item.is_read)
  const allVisibleSelected =
    visibleItems.length > 0 && activeSelectedKeys.length === visibleItems.length
  const someVisibleSelected = activeSelectedKeys.length > 0 && !allVisibleSelected

  const busy =
    markAll.isPending || markBatch.isPending || deleteMany.isPending || clearAll.isPending

  useEffect(() => {
    if (selectAllRef.current) {
      selectAllRef.current.indeterminate = someVisibleSelected
    }
  }, [someVisibleSelected])

  const closeMenu = () => {
    setOpen(false)
    setConfirmClearAll(false)
    setActionError(null)
    exitSelection()
  }

  useEffect(() => {
    if (!open) return
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        closeMenu()
      }
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMenu()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [open])

  function handleSelectItem(item: NotificationItemOut) {
    if (selectionMode) {
      toggleKey(item.key)
      return
    }
    closeMenu()
    if (!item.is_read) {
      markSingle.mutate({ data: { key: item.key } })
    }
    navigate(item.target_path)
  }

  function toggleKey(key: string) {
    setConfirmClearAll(false)
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  function toggleCheckAll() {
    setConfirmClearAll(false)
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      if (allVisibleSelected) {
        for (const item of visibleItems) next.delete(item.key)
      } else {
        for (const item of visibleItems) next.add(item.key)
      }
      return next
    })
  }

  function checkReadItems() {
    setConfirmClearAll(false)
    setSelectedKeys((prev) => {
      const next = new Set(prev)
      for (const item of readVisibleItems) next.add(item.key)
      return next
    })
  }

  function toggleSelectionMode() {
    setConfirmClearAll(false)
    if (selectionMode) {
      exitSelection()
    } else {
      setSelectionMode(true)
    }
  }

  return (
    <div ref={wrapRef} className="relative">
      <button
        type="button"
        onClick={() => (open ? closeMenu() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : 'Notifications (all caught up)'
        }
        title={unreadCount > 0 ? `${unreadCount} unread notification(s)` : 'Notifications'}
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
          className="anim-fade fixed inset-x-2.5 top-[52px] z-50 w-auto overflow-hidden rounded-2xl border border-line/80 bg-white shadow-2xl shadow-black/15 sm:inset-x-auto sm:absolute sm:right-0 sm:top-10 sm:w-[410px]"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 border-b border-line/60 bg-[#fafafb] px-3 py-2 sm:px-4 sm:py-3">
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
            <div className="flex items-center gap-3">
              <button
                type="button"
                disabled={unreadCount === 0 || busy}
                onClick={() => markAll.mutate()}
                className="inline-flex min-h-[24px] items-center text-[11px] font-semibold text-brand transition hover:underline disabled:cursor-not-allowed disabled:opacity-40"
              >
                {markAll.isPending ? 'Marking…' : 'Mark all read'}
              </button>
              {allItems.length > 0 && (
                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={toggleSelectionMode}
                    aria-pressed={selectionMode}
                    aria-label="Select notifications"
                    title={
                      selectionMode
                        ? 'Exit selection mode'
                        : 'Select notifications to mark read or delete'
                    }
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded border transition disabled:opacity-40 ${
                      selectionMode
                        ? 'border-[#141519] bg-[#141519] text-white'
                        : 'border-line/80 bg-white text-steel hover:border-ink/40 hover:text-ink'
                    }`}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      className="h-3 w-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <rect x="3" y="3" width="18" height="18" rx="3" />
                      <path d="m8.5 12 2.5 2.5 4.5-5" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setConfirmClearAll((prev) => !prev)}
                    className="text-[11px] font-semibold text-steel transition hover:text-brand disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    Clear all
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Inline error banner */}
          {actionError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 border-b border-brand/25 bg-brand-light/45 px-4 py-2 text-[11px] font-medium text-brand"
            >
              <span>{actionError}</span>
              <button
                type="button"
                onClick={() => setActionError(null)}
                className="shrink-0 font-semibold hover:underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Inline Clear All confirmation */}
          {confirmClearAll && (
            <div className="flex items-center justify-between gap-2 border-b border-brand/20 bg-brand-light/40 px-4 py-2 text-[11px]">
              <span className="font-semibold text-ink">
                Remove all {allItems.length} notification(s) from your bell?
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearAll.isPending}
                  onClick={() => clearAll.mutate({ data: { read_only: false } })}
                  className="rounded-md bg-brand px-2 py-0.5 font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                >
                  {clearAll.isPending ? 'Clearing…' : 'Confirm'}
                </button>
                <button
                  type="button"
                  disabled={clearAll.isPending}
                  onClick={() => setConfirmClearAll(false)}
                  className="rounded-md border border-line bg-white px-2 py-0.5 font-medium text-ink transition hover:bg-label"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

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
                onClick={() => {
                  setTab(key)
                  setConfirmClearAll(false)
                }}
                aria-pressed={tab === key}
                className={`rounded-full inline-flex min-h-[24px] items-center px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                  tab === key
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:bg-label hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Contextual Selection Mode Toolbar — hidden until the Select icon is toggled */}
          {selectionMode && visibleItems.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/50 bg-[#fafafb] px-3 py-1.5 text-[11px]">
              <div className="flex items-center gap-2">
                <label className="flex cursor-pointer items-center gap-1.5 font-semibold text-ink select-none">
                  <input
                    ref={selectAllRef}
                    type="checkbox"
                    checked={allVisibleSelected}
                    onChange={toggleCheckAll}
                    aria-label="Check all notifications"
                    className="h-3.5 w-3.5 cursor-pointer rounded border-line accent-brand"
                  />
                  <span>
                    {activeSelectedKeys.length > 0
                      ? `${activeSelectedKeys.length} selected`
                      : 'Check all'}
                  </span>
                </label>
                {readVisibleItems.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={checkReadItems}
                    className="rounded-md border border-line bg-white px-2 py-0.5 text-[10px] font-semibold text-steel transition hover:border-ink/40 hover:text-ink disabled:opacity-40"
                  >
                    Check read ({readVisibleItems.length})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                {selectedUnreadCount > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => markBatch.mutate({ data: { keys: activeSelectedKeys } })}
                    className="rounded-md border border-line bg-white px-2 py-0.5 text-[10px] font-semibold text-ink transition hover:bg-label disabled:opacity-40"
                  >
                    Mark read
                  </button>
                )}
                {activeSelectedKeys.length > 0 && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => deleteMany.mutate({ data: { keys: activeSelectedKeys } })}
                    className="rounded-md bg-brand px-2 py-0.5 text-[10px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
                  >
                    {deleteMany.isPending
                      ? 'Deleting…'
                      : `Delete (${activeSelectedKeys.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={exitSelection}
                  className="px-1 text-[10px] font-semibold text-steel hover:text-ink"
                >
                  Done
                </button>
              </div>
            </div>
          )}

          {/* Feed list */}
          <div className="max-h-[340px] divide-y divide-line/45 overflow-y-auto">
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
                const checked = selectionMode && selectedKeys.has(item.key)
                return (
                  <div
                    key={item.key}
                    className={`group flex items-start gap-2 px-3 py-2 transition sm:gap-2.5 sm:px-3.5 sm:py-2.5 ${
                      checked
                        ? 'bg-brand-light/40'
                        : !item.is_read
                          ? 'bg-brand-light/20 hover:bg-label/65'
                          : 'bg-white hover:bg-label/65'
                    }`}
                  >
                    {selectionMode && (
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleKey(item.key)}
                        aria-label={`Select ${item.title}`}
                        className="mt-2 h-3.5 w-3.5 shrink-0 cursor-pointer rounded border-line accent-brand"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => handleSelectItem(item)}
                      className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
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
                    {!selectionMode && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => deleteMany.mutate({ data: { keys: [item.key] } })}
                        aria-label={`Delete ${item.title}`}
                        title="Delete notification"
                        className="mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-steel/70 transition hover:bg-rose-50 hover:text-brand focus:opacity-100 disabled:opacity-40 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
                      >
                        <svg
                          viewBox="0 0 24 24"
                          className="h-3.5 w-3.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={1.8}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden
                        >
                          <path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14" />
                        </svg>
                      </button>
                    )}
                  </div>
                )
              })
            )}
          </div>

          {/* Footer link */}
          <div className="flex items-center justify-between border-t border-line/60 bg-[#fafafb] px-3 py-2 text-[11px] sm:px-4 sm:py-2.5">
            <button
              type="button"
              onClick={() => {
                closeMenu()
                navigate('/settings')
              }}
              className="inline-flex min-h-[24px] items-center font-medium text-steel transition hover:text-ink"
            >
              Alert preferences
            </button>
            <button
              type="button"
              onClick={() => {
                closeMenu()
                navigate(can(user?.role, '*') ? '/audit' : '/dashboard')
              }}
              className="inline-flex min-h-[24px] items-center font-semibold text-brand transition hover:underline"
            >
              {can(user?.role, '*') ? 'View Audit Trail →' : 'Go to Dashboard →'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
