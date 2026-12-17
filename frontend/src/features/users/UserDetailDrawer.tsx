import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useListAuditLogsApiV1AuditLogsGet } from '../../shared/api/generated/endpoints'
import type { UserOut, UserRole } from '../../shared/api/generated/model'
import { formatDate } from '../../shared/lib/formatters'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button } from '../../shared/ui/form-controls'
import {
  actionTone,
  formatActionLabel,
  formatReadableSummary,
} from '../audit/audit-formatters'
import { PERMISSION_MODULES, roleLabel, userAccountState } from './role-catalog'

interface UserDetailDrawerProps {
  target: UserOut | null
  isSelf: boolean
  smtpEnabled: boolean
  busy: boolean
  onClose: () => void
  onEdit: (u: UserOut) => void
  onUploadPhoto: (u: UserOut) => void
  onRemovePhoto: (u: UserOut) => void
  onToggleSuspend: (u: UserOut, active: boolean) => void
  onSendResetEmail: (u: UserOut) => void
  onCopyResetLink: (u: UserOut) => void
  onResendWelcome: (u: UserOut) => void
  onEndService: (u: UserOut) => void
  onReinstate: (u: UserOut) => void
}

/**
 * Right-side slide-over inspection drawer for a staff account:
 * photo management, security/onboarding actions, role permissions summary,
 * End-of-Service provenance, and recent Audit Trail activity.
 */
export function UserDetailDrawer({
  target,
  isSelf,
  smtpEnabled,
  busy,
  onClose,
  onEdit,
  onUploadPhoto,
  onRemovePhoto,
  onToggleSuspend,
  onSendResetEmail,
  onCopyResetLink,
  onResendWelcome,
  onEndService,
  onReinstate,
}: UserDetailDrawerProps) {
  const navigate = useNavigate()

  useEffect(() => {
    if (!target) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [target, onClose])

  const { data: logsRes, isLoading: logsLoading } = useListAuditLogsApiV1AuditLogsGet(
    { actor_id: target?.id, limit: 6 },
    {
      query: {
        queryKey: ['audit-logs', 'user-drawer', target?.id],
        enabled: Boolean(target?.id),
      },
    },
  )

  if (!target) return null

  const state = userAccountState(target)
  const logs = logsRes?.status === 200 ? logsRes.data : []
  const grantedModules = PERMISSION_MODULES.map((m) => ({
    module: m.module,
    level: m.resolve(target.role as UserRole),
  })).filter((x) => x.level !== 'None')

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Staff account details"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <aside className="anim-fade flex h-full w-full max-w-lg flex-col border-l border-line/80 bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-line/60 bg-[#fafafb] px-5 py-4">
          <div className="flex min-w-0 items-center gap-3">
            <UserAvatar
              name={target.full_name}
              avatarUrl={target.avatar_url}
              size="lg"
              ended={state !== 'active'}
            />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="truncate text-base font-extrabold text-ink">{target.full_name}</h3>
                {isSelf && (
                  <span className="rounded bg-label px-1.5 py-0.5 font-mono text-[10px] font-bold text-steel">
                    Current user
                  </span>
                )}
              </div>
              <p className="truncate font-mono text-xs text-steel">{target.email}</p>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <Badge tone="blue">{roleLabel(target.role)}</Badge>
                {state === 'ended' ? (
                  <Badge tone="red">End of Service</Badge>
                ) : state === 'active' ? (
                  <Badge tone="green">Active</Badge>
                ) : (
                  <Badge tone="amber">Suspended</Badge>
                )}
              </div>
            </div>
          </div>
          <Button variant="secondary" onClick={onClose}>
            Close
          </Button>
        </div>

        {/* Scrollable body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Avatar & Profile Quick Actions */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5 text-xs">
            <div className="space-y-0.5 text-steel">
              <div>
                Joined: <span className="font-semibold text-ink">{formatDate(target.created_at)}</span>
              </div>
              <div>
                Last login:{' '}
                <span className="font-semibold text-ink">{formatDate(target.last_login)}</span>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <Button variant="secondary" disabled={busy} onClick={() => onEdit(target)}>
                Edit profile &amp; role
              </Button>
              <Button variant="secondary" disabled={busy} onClick={() => onUploadPhoto(target)}>
                {target.avatar_url ? 'Change photo' : 'Upload photo'}
              </Button>
              {target.avatar_url && (
                <Button variant="secondary" disabled={busy} onClick={() => onRemovePhoto(target)}>
                  Remove photo
                </Button>
              )}
            </div>
          </div>

          {/* End-of-Service Attribution Card */}
          {state === 'ended' && (
            <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-950">
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-800">
                End-of-Service Record
              </div>
              <div className="mt-1.5 space-y-1">
                <div>
                  Effective: <strong>{formatDate(target.service_ended_at)}</strong>
                </div>
                {target.service_end_reason && (
                  <div>
                    Reason: <strong>{target.service_end_reason}</strong>
                  </div>
                )}
                {target.ended_by_name && (
                  <div>
                    Processed by: <strong>{target.ended_by_name}</strong>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Security & Account Lifecycle */}
          {!isSelf && (
            <div>
              <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-steel">
                Security &amp; Account Lifecycle
              </h4>
              <div className="flex flex-wrap gap-2 rounded-xl border border-line/60 bg-white p-3.5">
                {state === 'active' && (
                  <>
                    {smtpEnabled && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => onSendResetEmail(target)}
                      >
                        Email reset link
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => onCopyResetLink(target)}
                    >
                      Copy reset link
                    </Button>
                    {smtpEnabled && (
                      <Button
                        variant="secondary"
                        disabled={busy}
                        onClick={() => onResendWelcome(target)}
                      >
                        Resend welcome email
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => onToggleSuspend(target, false)}
                    >
                      Suspend account
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() => onEndService(target)}
                    >
                      End service
                    </Button>
                  </>
                )}

                {state === 'suspended' && (
                  <>
                    <Button
                      variant="secondary"
                      disabled={busy}
                      onClick={() => onToggleSuspend(target, true)}
                    >
                      Reactivate account
                    </Button>
                    <Button
                      variant="danger"
                      disabled={busy}
                      onClick={() => onEndService(target)}
                    >
                      End service
                    </Button>
                  </>
                )}

                {state === 'ended' && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => onReinstate(target)}
                  >
                    Reinstate account
                  </Button>
                )}
              </div>
            </div>
          )}

          {/* Role Capabilities */}
          <div>
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-steel">
              Role Capabilities ({roleLabel(target.role)})
            </h4>
            <div className="flex flex-wrap gap-1.5">
              {grantedModules.map((g) => (
                <span
                  key={g.module}
                  className="inline-flex items-center gap-1 rounded-lg border border-line/60 bg-[#fafafb] px-2.5 py-1 text-[11px]"
                >
                  <span className="font-semibold text-ink">{g.module}</span>
                  <span className="font-mono text-[10px] font-bold text-steel">· {g.level}</span>
                </span>
              ))}
            </div>
          </div>

          {/* Recent Audit Activity */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-[11px] font-bold uppercase tracking-wider text-steel">
                Recent Staff Activity
              </h4>
              <button
                type="button"
                onClick={() => {
                  onClose()
                  navigate('/audit')
                }}
                className="text-[11px] font-semibold text-brand hover:underline"
              >
                Open Audit Trail →
              </button>
            </div>
            {logsLoading ? (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="skeleton h-10 rounded-xl" />
                ))}
              </div>
            ) : logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-line/80 bg-[#fafafb] px-4 py-4 text-xs text-steel">
                No recorded activity by this user yet.
              </div>
            ) : (
              <div className="divide-y divide-line/50 rounded-xl border border-line/60">
                {logs.map((log) => (
                  <div key={log.id} className="px-3.5 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <Badge tone={actionTone(log.action)}>{formatActionLabel(log.action)}</Badge>
                      <span className="text-[11px] text-steel">
                        {new Date(log.created_at).toLocaleString('en-PH', {
                          month: 'short',
                          day: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-steel">
                      {formatReadableSummary(log)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  )
}
