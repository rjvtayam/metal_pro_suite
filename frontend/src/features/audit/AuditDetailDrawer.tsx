import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { AuditLogOut } from '../../shared/api/generated/model'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button } from '../../shared/ui/form-controls'
import {
  actionTone,
  extractEntityReference,
  formatActionLabel,
  formatEntityLabel,
  parseAuditDiff,
  targetActionLabel,
} from './audit-formatters'

interface AuditDetailDrawerProps {
  entry: AuditLogOut | null
  onClose: () => void
}

/**
 * Right-side slide-over inspection drawer rendering human-readable audit context,
 * field-by-field diffs, record navigation, and an optional collapsed technical view.
 */
export function AuditDetailDrawer({ entry, onClose }: AuditDetailDrawerProps) {
  const navigate = useNavigate()
  const [showRaw, setShowRaw] = useState(false)
  const [copiedId, setCopiedId] = useState(false)

  useEffect(() => {
    if (!entry) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [entry, onClose])

  if (!entry) return null

  const { changes, attributes } = parseAuditDiff(entry.diff)
  const reference = extractEntityReference(entry)
  const actorDisplay = entry.actor_name ?? 'Automated System'
  const actorSubtitle = entry.actor_email ?? 'Internal system task'
  const recordLinkLabel = targetActionLabel(entry.target_path, entry.entity)

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(entry.entity_id ?? entry.id)
      setCopiedId(true)
      setTimeout(() => setCopiedId(false), 1800)
    } catch {
      /* ignore clipboard unavailability */
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Audit entry details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside className="anim-fade flex h-full w-full flex-col border-l border-line/80 bg-white shadow-2xl sm:max-w-lg">
        {/* Header */}
        <div className="flex items-start justify-between gap-2.5 border-b border-line/60 bg-[#fafafb] px-3.5 py-3 sm:gap-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={actionTone(entry.action)}>{formatActionLabel(entry.action)}</Badge>
              <span className="rounded-md border border-line/70 bg-white px-2 py-0.5 text-[11px] font-semibold text-ink">
                {formatEntityLabel(entry.entity)}
              </span>
              {reference && (
                <span className="font-mono text-xs font-semibold text-steel">{reference}</span>
              )}
            </div>
            <p className="mt-1.5 text-xs text-steel">
              {new Date(entry.created_at).toLocaleString('en-PH', {
                dateStyle: 'medium',
                timeStyle: 'short',
              })}
            </p>
          </div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-4 overflow-y-auto px-3.5 py-3.5 sm:space-y-5 sm:px-5 sm:py-5">
          {/* Who & Where cards */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line/60 bg-[#fafafb] p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-steel">
                Performed By
              </div>
              <div className="mt-2 flex items-center gap-2.5">
                <UserAvatar name={actorDisplay} size="sm" />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold text-ink">{actorDisplay}</div>
                  <div className="truncate text-[11px] text-steel">{actorSubtitle}</div>
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-line/60 bg-[#fafafb] p-3.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-steel">
                Record &amp; Origin
              </div>
              <div className="mt-2 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink">
                    {reference ?? formatEntityLabel(entry.entity)}
                  </span>
                  <button
                    type="button"
                    onClick={copyId}
                    className="inline-flex min-h-[24px] items-center text-[11px] font-semibold text-brand transition hover:underline"
                  >
                    {copiedId ? 'Copied' : 'Copy ID'}
                  </button>
                </div>
                <div className="text-[11px] text-steel">
                  Source IP: {entry.ip ?? 'Internal'}
                </div>
              </div>
            </div>
          </div>

          {/* Field Transitions */}
          {changes.length > 0 && (
            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-steel">
                Field Changes
              </h4>
              <div className="overflow-hidden rounded-xl border border-line/60">
                <table className="w-full border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-line/60 bg-label/70 text-left text-[10px] font-bold uppercase tracking-wider text-steel">
                      <th className="px-3 py-2">Field</th>
                      <th className="px-3 py-2">Previous</th>
                      <th className="px-3 py-2">Updated</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {changes.map((c) => (
                      <tr key={c.field}>
                        <td className="px-3 py-2 font-semibold text-ink">{c.field}</td>
                        <td className="px-3 py-2 text-steel">{c.from}</td>
                        <td className="px-3 py-2 font-semibold text-emerald-700">{c.to}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* Readable Event Attributes */}
          <div>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-steel">
              Event Details
            </h4>
            {attributes.length === 0 && changes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line/80 bg-[#fafafb] px-4 py-4 text-xs text-steel">
                No extra field details were attached to this event.
              </div>
            ) : attributes.length > 0 ? (
              <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {attributes.map((attr) => (
                  <div
                    key={attr.label}
                    className="rounded-xl border border-line/60 bg-white px-3.5 py-2.5"
                  >
                    <dt className="text-[10px] font-bold uppercase tracking-wider text-steel">
                      {attr.label}
                    </dt>
                    <dd className="mt-0.5 break-words text-xs font-semibold text-ink">
                      {attr.value}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : null}
          </div>

          {/* Optional Technical Disclosure — collapsed by default */}
          <div className="border-t border-line/60 pt-3">
            <button
              type="button"
              onClick={() => setShowRaw((v) => !v)}
              aria-expanded={showRaw}
              className="text-xs font-semibold text-steel transition hover:text-ink"
            >
              {showRaw ? 'Hide technical details' : 'Show technical details'}
            </button>
            {showRaw && (
              <div className="mt-2.5 space-y-2">
                <div className="font-mono text-[11px] text-steel">
                  Event ID: {entry.id}
                  {entry.entity_id ? ` · Target ID: ${entry.entity_id}` : ''} · Action key:{' '}
                  {entry.action}
                </div>
                <pre className="max-h-52 overflow-auto rounded-xl bg-[#141519] p-3 font-mono text-xs text-emerald-200">
                  {entry.diff ? JSON.stringify(entry.diff, null, 2) : '{}'}
                </pre>
              </div>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex items-center justify-between border-t border-line/60 bg-[#fafafb] px-3.5 py-2.5 sm:px-5 sm:py-3">
          <span className="text-[11px] text-steel">Append-only compliance record</span>
          {entry.target_path && (
            <Button
              onClick={() => {
                const path = entry.target_path
                onClose()
                if (path) navigate(path)
              }}
            >
              {recordLinkLabel}
            </Button>
          )}
        </div>
      </aside>
    </div>
  )
}
