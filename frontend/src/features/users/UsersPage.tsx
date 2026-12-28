import { useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  useCreateUserApiV1UsersPost,
  useEndUserServiceApiV1UsersUserIdEndServicePost,
  useGetMailSettingsApiV1AdminMailSettingsGet,
  useIssueResetLinkApiV1UsersUserIdResetLinkPost,
  useListUsersApiV1UsersGet,
  useReinstateUserServiceApiV1UsersUserIdReinstatePost,
  useResendWelcomeApiV1UsersUserIdResendWelcomePost,
  useUpdateUserApiV1UsersUserIdPatch,
  useUploadMediaApiV1MediaPost,
} from '../../shared/api/generated/endpoints'
import type { UserOut, UserRole } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { formatDate } from '../../shared/lib/formatters'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, FilterChip, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { PHOTO_ACCEPT, photoFileError } from '../projects/project-photo'
import { RoleMatrixPanel } from './RoleMatrixPanel'
import { UserDetailDrawer } from './UserDetailDrawer'
import {
  ROLES,
  ROLE_DESCRIPTIONS,
  ROLE_LABELS,
  exportUsersCsv,
  generateTempPassword,
  roleLabel,
  userAccountState,
} from './role-catalog'

const END_REASONS = [
  'Resignation',
  'End of Contract',
  'Retirement',
  'Role Transition',
  'Administrative Offboarding',
]

const COMPACT_FILTER_CLASS =
  'h-8 rounded border border-line bg-white px-2.5 text-xs text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand/30'

const ICON_SHIELD = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>
)

const ICON_DOWNLOAD = (
  <>
    <path d="M12 3v12m0 0-4-4m4 4 4-4" />
    <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
  </>
)

function msg(err: unknown): string | null {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  return null
}

function localTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function UsersPage() {
  const { user: currentUser } = useAuth()
  const queryClient = useQueryClient()
  const rowFileRef = useRef<HTMLInputElement | null>(null)
  const [photoTargetUser, setPhotoTargetUser] = useState<UserOut | null>(null)
  const [showForm, setShowForm] = useState(false)
  const [showRoleMatrix, setShowRoleMatrix] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended' | 'ended'>('all')
  const [roleFilter, setRoleFilter] = useState<'' | UserRole>('')
  const [actionError, setActionError] = useState<string | null>(null)
  const [actionNotice, setActionNotice] = useState<string | null>(null)
  const [modalError, setModalError] = useState<string | null>(null)
  const [detailUserId, setDetailUserId] = useState<string | null>(null)
  const [editUserTarget, setEditUserTarget] = useState<UserOut | null>(null)
  const [endServiceTarget, setEndServiceTarget] = useState<UserOut | null>(null)
  const [issuedLink, setIssuedLink] = useState<{
    email: string
    url: string
    expiresInMin: number
    emailSent: boolean
    copied: boolean
  } | null>(null)

  const { data: mailRes } = useGetMailSettingsApiV1AdminMailSettingsGet({
    query: {
      queryKey: ['admin', 'mail-settings'],
      enabled: currentUser?.role === 'admin',
    },
  })
  const mailReady =
    mailRes?.status === 200 &&
    (Boolean(mailRes.data.resend_configured) ||
      (mailRes.data.enabled && Boolean(mailRes.data.host)))

  const { data: res, isLoading, error: listError } = useListUsersApiV1UsersGet(
    { include_inactive: true },
    { query: { queryKey: ['users', 'list'] } },
  )
  const users: UserOut[] = res?.status === 200 ? res.data : []

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] })
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
    void queryClient.invalidateQueries({ queryKey: ['audit-logs'] })
  }

  const create = useCreateUserApiV1UsersPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        setShowForm(false)
        setActionError(null)
        setActionNotice(`Created staff account for ${r.data.full_name} (${r.data.email}).`)
        refresh()
      },
      onError: (e) => setActionError(msg(e)),
    },
  })

  const update = useUpdateUserApiV1UsersUserIdPatch({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setEditUserTarget(null)
          setModalError(null)
          setActionError(null)
          refresh()
        }
      },
      onError: (e) => {
        const message = msg(e)
        if (editUserTarget) setModalError(message)
        else setActionError(message)
      },
    },
  })

  const uploadRowPhoto = useUploadMediaApiV1MediaPost({
    mutation: {
      onError: (e) => setActionError(msg(e) ?? 'Unable to upload staff photo.'),
    },
  })

  const endService = useEndUserServiceApiV1UsersUserIdEndServicePost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setEndServiceTarget(null)
          setModalError(null)
          setActionError(null)
          setActionNotice(`Ended account service for ${r.data.full_name}.`)
          refresh()
        }
      },
      onError: (e) => setModalError(msg(e)),
    },
  })

  const reinstate = useReinstateUserServiceApiV1UsersUserIdReinstatePost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setActionError(null)
          setActionNotice(`Reinstated ${r.data.full_name}.`)
          refresh()
        }
      },
      onError: (e) => setActionError(msg(e)),
    },
  })

  const issueReset = useIssueResetLinkApiV1UsersUserIdResetLinkPost({
    mutation: {
      onError: (e) => setActionError(msg(e)),
    },
  })

  const resendWelcome = useResendWelcomeApiV1UsersUserIdResendWelcomePost({
    mutation: {
      onSuccess: (r, vars) => {
        if (r.status === 200) {
          const target = users.find((u) => u.id === vars.userId)
          setActionError(null)
          setActionNotice(
            `Welcome onboarding email queued for ${target?.email ?? 'the staff member'}.`,
          )
          refresh()
        }
      },
      onError: (e) => setActionError(msg(e)),
    },
  })

  if (currentUser?.role !== 'admin') {
    return (
      <div className="rounded-xl border border-line bg-white p-6 text-sm text-brand">
        Administrator role is required to manage users.
      </div>
    )
  }

  async function handleRowPhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    const target = photoTargetUser
    e.target.value = ''
    setPhotoTargetUser(null)
    if (!file || !target) return
    const err = photoFileError(file)
    if (err) {
      setActionError(err)
      return
    }
    setActionError(null)
    const uploaded = await uploadRowPhoto.mutateAsync({ data: { file } })
    if (uploaded.status === 201) {
      update.mutate({
        userId: target.id,
        data: { avatar_media_id: uploaded.data.id },
      })
    }
  }

  async function triggerResetLink(target: UserOut, sendEmail: boolean) {
    const resLink = await issueReset.mutateAsync({
      userId: target.id,
      params: sendEmail ? { send_email: true } : undefined,
    })
    if (resLink.status === 200) {
      const url = `${window.location.origin}/login?reset_token=${resLink.data.reset_token}`
      setActionError(null)
      setActionNotice(null)
      setIssuedLink({
        email: target.email,
        url,
        expiresInMin: resLink.data.expires_in_min,
        emailSent: Boolean(resLink.data.email_sent),
        copied: false,
      })
    }
  }

  const activeCount = users.filter((u) => userAccountState(u) === 'active').length
  const suspendedCount = users.filter((u) => userAccountState(u) === 'suspended').length
  const endedCount = users.filter((u) => userAccountState(u) === 'ended').length

  const needle = searchQuery.trim().toLowerCase()
  const filteredUsers = users.filter((u) => {
    const state = userAccountState(u)
    if (statusFilter !== 'all' && state !== statusFilter) return false
    if (roleFilter && u.role !== roleFilter) return false
    if (!needle) return true
    return (
      u.full_name.toLowerCase().includes(needle) ||
      u.email.toLowerCase().includes(needle) ||
      roleLabel(u.role).toLowerCase().includes(needle)
    )
  })

  const detailUser = detailUserId ? users.find((u) => u.id === detailUserId) ?? null : null
  const anyBusy =
    update.isPending ||
    uploadRowPhoto.isPending ||
    endService.isPending ||
    reinstate.isPending ||
    issueReset.isPending ||
    resendWelcome.isPending

  const columns: Column<UserOut>[] = [
    {
      key: 'name',
      header: 'User',
      sortValue: (u) => u.full_name,
      render: (u) => {
        const state = userAccountState(u)
        return (
          <div className="flex items-center gap-3">
            <UserAvatar
              name={u.full_name}
              avatarUrl={u.avatar_url}
              size="md"
              ended={state !== 'active'}
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-semibold text-ink">{u.full_name}</span>
                {u.id === currentUser.id && (
                  <span className="rounded bg-label px-1.5 py-0.5 font-mono text-[10px] font-bold text-steel">
                    Self
                  </span>
                )}
              </div>
              <span className="block truncate font-mono text-xs text-steel">{u.email}</span>
            </div>
          </div>
        )
      },
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => (
        <div onClick={(e) => e.stopPropagation()}>
          <select
            className="h-8 rounded border border-line bg-white px-2 text-xs font-medium text-ink outline-none focus:border-brand disabled:cursor-not-allowed disabled:opacity-60"
            value={u.role}
            aria-label={`Role for ${u.full_name}`}
            disabled={update.isPending || Boolean(u.service_ended_at) || u.id === currentUser.id}
            title={
              u.id === currentUser.id
                ? 'Cannot change your own active administrator role'
                : 'Change staff role'
            }
            onChange={(e) =>
              update.mutate({
                userId: u.id,
                data: { role: e.target.value as UserRole },
              })
            }
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </div>
      ),
    },
    {
      key: 'state',
      header: 'Status',
      sortValue: (u) => userAccountState(u),
      render: (u) => {
        const state = userAccountState(u)
        if (state === 'ended') {
          return (
            <div>
              <Badge tone="red">End of Service</Badge>
              <div className="mt-1 text-[11px] text-steel">
                Ended {formatDate(u.service_ended_at)}
                {u.service_end_reason ? ` · ${u.service_end_reason}` : ''}
              </div>
            </div>
          )
        }
        if (state === 'suspended') {
          return <Badge tone="amber">Suspended</Badge>
        }
        return <Badge tone="green">Active</Badge>
      },
    },
    {
      key: 'login',
      header: 'Last login',
      sortValue: (u) => u.last_login ?? '',
      render: (u) => <span className="text-xs text-steel">{formatDate(u.last_login)}</span>,
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right',
      render: (u) => {
        const state = userAccountState(u)
        return (
          <div
            className="flex items-center justify-end gap-2"
            onClick={(e) => e.stopPropagation()}
          >
            {u.id !== currentUser.id && state === 'active' && (
              <Button
                variant="danger"
                disabled={endService.isPending}
                onClick={() => {
                  setActionError(null)
                  setModalError(null)
                  setEndServiceTarget(u)
                }}
              >
                End service
              </Button>
            )}
            {u.id !== currentUser.id && state === 'suspended' && (
              <Button
                variant="secondary"
                disabled={update.isPending}
                onClick={() =>
                  update.mutate({
                    userId: u.id,
                    data: { is_active: true },
                  })
                }
              >
                Reactivate
              </Button>
            )}
            {u.id !== currentUser.id && state === 'ended' && (
              <Button
                variant="secondary"
                disabled={reinstate.isPending}
                onClick={() => reinstate.mutate({ userId: u.id })}
              >
                {reinstate.isPending ? 'Reinstating…' : 'Reinstate'}
              </Button>
            )}
            <button
              type="button"
              onClick={() => setDetailUserId(u.id)}
              aria-label={`Manage ${u.full_name}`}
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-steel transition hover:bg-label hover:text-brand"
            >
              <span>Details</span>
              <span aria-hidden>›</span>
            </button>
          </div>
        )
      },
    },
  ]

  return (
    <div>
      <input
        ref={rowFileRef}
        type="file"
        accept={PHOTO_ACCEPT}
        onChange={(e) => void handleRowPhotoPick(e)}
        className="sr-only"
      />

      <PageBanner
        icon={ICON_SHIELD}
        title="Users & Access Control"
        subtitle="Manage staff accounts, RBAC role matrix, onboarding, and audit-preserving End-of-Service records."
        stats={[
          { label: 'Total', value: isLoading ? '—' : users.length },
          { label: 'Active', value: isLoading ? '—' : activeCount },
          { label: 'End of Service', value: isLoading ? '—' : endedCount },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {filteredUsers.length > 0 && (
              <Button variant="secondary" onClick={() => exportUsersCsv(filteredUsers)}>
                <span className="inline-flex items-center gap-1.5">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3.5 w-3.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {ICON_DOWNLOAD}
                  </svg>
                  Export CSV
                </span>
              </Button>
            )}
            <Button variant="secondary" onClick={() => setShowRoleMatrix((s) => !s)}>
              {showRoleMatrix ? 'Hide RBAC Guide' : 'RBAC Roles'}
            </Button>
            <Button onClick={() => setShowForm((s) => !s)}>
              {showForm ? 'Cancel' : '+ New user'}
            </Button>
          </div>
        }
      />

      {showRoleMatrix && (
        <RoleMatrixPanel
          users={users}
          selectedRole={roleFilter}
          onSelectRole={(r) => setRoleFilter(r)}
        />
      )}

      {showForm && (
        <UserCreateForm
          submitting={create.isPending}
          error={msg(create.error)}
          mailReady={mailReady}
          onSubmit={(payload) => create.mutate({ data: payload })}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="tech-card anim-fade-up delay-2 mt-3 rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:mt-4 sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_SHIELD}
          title="Staff directory"
          subtitle="Click any row to manage profile, password recovery, role access, and recent activity"
          right={<Chip>{filteredUsers.length} of {users.length} accounts</Chip>}
        />

        {issuedLink && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                {issuedLink.emailSent
                  ? `Password reset email sent to ${issuedLink.email} (expires in ${issuedLink.expiresInMin} min):`
                  : `Single-use reset link for ${issuedLink.email} (expires in ${issuedLink.expiresInMin} min):`}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  onClick={() => {
                    void navigator.clipboard.writeText(issuedLink.url)
                    setIssuedLink((prev) => (prev ? { ...prev, copied: true } : prev))
                  }}
                >
                  {issuedLink.copied ? 'Copied' : 'Copy link'}
                </Button>
                <button
                  type="button"
                  onClick={() => setIssuedLink(null)}
                  className="text-xs font-semibold text-steel hover:text-ink"
                >
                  Dismiss
                </button>
              </div>
            </div>
            <div className="mt-1.5 break-all rounded border border-emerald-200 bg-white px-2.5 py-1.5 font-mono text-[11px] text-ink">
              {issuedLink.url}
            </div>
          </div>
        )}

        {actionNotice && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="font-semibold text-emerald-800 hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {actionError && (
          <div className="mt-3 flex items-center justify-between rounded-xl border border-brand/30 bg-brand-light/40 px-3.5 py-2.5 text-xs font-medium text-brand">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="font-semibold hover:underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filter bar */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
            <div className="relative w-full sm:w-auto">
              <svg
                viewBox="0 0 24 24"
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-steel"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden
              >
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-3.5-3.5" />
              </svg>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search staff…"
                aria-label="Search staff directory"
                className={`${COMPACT_FILTER_CLASS} w-full pl-7 sm:w-44`}
              />
            </div>

            <select
              value={roleFilter}
              onChange={(e) => setRoleFilter(e.target.value as '' | UserRole)}
              aria-label="Filter by role"
              className={`${COMPACT_FILTER_CLASS} w-full sm:w-44`}
            >
              <option value="">All roles</option>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap gap-1.5">
            <FilterChip
              active={statusFilter === 'all'}
              count={users.length}
              onClick={() => setStatusFilter('all')}
            >
              All
            </FilterChip>
            <FilterChip
              active={statusFilter === 'active'}
              count={activeCount}
              onClick={() => setStatusFilter('active')}
            >
              Active
            </FilterChip>
            {(suspendedCount > 0 || statusFilter === 'suspended') && (
              <FilterChip
                active={statusFilter === 'suspended'}
                count={suspendedCount}
                onClick={() => setStatusFilter('suspended')}
              >
                Suspended
              </FilterChip>
            )}
            <FilterChip
              active={statusFilter === 'ended'}
              count={endedCount}
              onClick={() => setStatusFilter('ended')}
            >
              End of Service
            </FilterChip>
          </div>
        </div>

        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={filteredUsers}
            rowKey={(u) => u.id}
            loading={isLoading}
            error={listError}
            onRowClick={(u) => setDetailUserId(u.id)}
            emptyMessage="No users match your filter."
          />
        </div>
      </div>

      <UserDetailDrawer
        target={detailUser}
        isSelf={detailUser?.id === currentUser.id}
        smtpEnabled={mailReady}
        busy={anyBusy}
        onClose={() => setDetailUserId(null)}
        onEdit={(u) => {
          setModalError(null)
          setEditUserTarget(u)
        }}
        onUploadPhoto={(u) => {
          setPhotoTargetUser(u)
          rowFileRef.current?.click()
        }}
        onRemovePhoto={(u) =>
          update.mutate({ userId: u.id, data: { avatar_media_id: null } })
        }
        onToggleSuspend={(u, active) =>
          update.mutate({ userId: u.id, data: { is_active: active } })
        }
        onSendResetEmail={(u) => void triggerResetLink(u, true)}
        onCopyResetLink={(u) => void triggerResetLink(u, false)}
        onResendWelcome={(u) => resendWelcome.mutate({ userId: u.id })}
        onEndService={(u) => {
          setModalError(null)
          setEndServiceTarget(u)
        }}
        onReinstate={(u) => reinstate.mutate({ userId: u.id })}
      />

      {editUserTarget && (
        <EditStaffModal
          key={editUserTarget.id}
          target={editUserTarget}
          isSelf={editUserTarget.id === currentUser.id}
          submitting={update.isPending || uploadRowPhoto.isPending}
          error={modalError}
          onCancel={() => {
            setModalError(null)
            setEditUserTarget(null)
          }}
          onSave={(payload) =>
            update.mutate({
              userId: editUserTarget.id,
              data: payload,
            })
          }
        />
      )}

      {endServiceTarget && (
        <EndServiceModal
          key={endServiceTarget.id}
          target={endServiceTarget}
          submitting={endService.isPending}
          error={modalError}
          onCancel={() => {
            setModalError(null)
            setEndServiceTarget(null)
          }}
          onConfirm={(payload) =>
            endService.mutate({
              userId: endServiceTarget.id,
              data: payload,
            })
          }
        />
      )}
    </div>
  )
}

function UserCreateForm({
  submitting,
  error,
  mailReady,
  onSubmit,
  onCancel,
}: {
  submitting: boolean
  error: string | null
  mailReady: boolean
  onSubmit: (payload: {
    email: string
    password: string
    full_name: string
    role: UserRole
    avatar_media_id?: string | null
    send_welcome_email?: boolean
  }) => void
  onCancel: () => void
}) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [role, setRole] = useState<UserRole>('fabricator')
  const [sendWelcomeEmail, setSendWelcomeEmail] = useState(true)
  const [avatar, setAvatar] = useState<{ id: string; url: string | null } | null>(null)
  const [photoError, setPhotoError] = useState<string | null>(null)

  const uploadMedia = useUploadMediaApiV1MediaPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 201) {
          setAvatar({ id: r.data.id, url: r.data.url ?? null })
          setPhotoError(null)
        }
      },
      onError: (e) => setPhotoError(msg(e) ?? 'Failed to upload image.'),
    },
  })

  function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const err = photoFileError(file)
    if (err) {
      setPhotoError(err)
      return
    }
    setPhotoError(null)
    uploadMedia.mutate({ data: { file } })
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit({
      full_name: fullName.trim(),
      email: email.trim(),
      password,
      role,
      send_welcome_email: mailReady && sendWelcomeEmail,
      ...(avatar ? { avatar_media_id: avatar.id } : {}),
    })
  }

  const selectedRoleScope = ROLE_DESCRIPTIONS.find((r) => r.role === role)?.scope

  return (
    <form
      onSubmit={handleSubmit}
      className="tech-card anim-rise mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]"
    >
      <PanelHead icon={ICON_SHIELD} title="Create staff account" />

      {/* Staff profile photo upload */}
      <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-line/60 bg-[#fafafb] p-3.5">
        <UserAvatar name={fullName || email || 'New User'} avatarUrl={avatar?.url} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="text-xs font-bold uppercase tracking-wider text-ink">
            Profile Picture (Optional)
          </div>
          <p className="mt-0.5 text-xs text-steel">
            Upload a staff portrait (JPG, PNG, WEBP, GIF). Displayed across the header and directory.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_ACCEPT}
              onChange={handlePhotoPick}
              className="sr-only"
            />
            <Button
              type="button"
              variant="secondary"
              disabled={uploadMedia.isPending}
              onClick={() => fileRef.current?.click()}
            >
              {uploadMedia.isPending
                ? 'Uploading…'
                : avatar
                  ? 'Change image'
                  : 'Upload image'}
            </Button>
            {avatar && (
              <Button type="button" variant="secondary" onClick={() => setAvatar(null)}>
                Remove
              </Button>
            )}
          </div>
          {photoError && <p className="mt-1.5 text-xs font-medium text-brand">{photoError}</p>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
        <Field label="Full name" required>
          <input
            className={inputClass}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
            minLength={2}
          />
        </Field>
        <Field label="Email" required>
          <input
            type="email"
            className={inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@company.com"
            required
          />
        </Field>
        <Field label="Temporary password" required>
          <div className="flex items-center gap-1.5">
            <input
              type={showPassword ? 'text' : 'password'}
              className={inputClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
            />
            <button
              type="button"
              onClick={() => setShowPassword((v) => !v)}
              className="shrink-0 rounded border border-line bg-white px-2 py-1.5 text-[11px] font-semibold text-steel hover:text-ink"
            >
              {showPassword ? 'Hide' : 'Show'}
            </button>
            <button
              type="button"
              onClick={() => {
                setPassword(generateTempPassword())
                setShowPassword(true)
              }}
              className="shrink-0 rounded border border-line bg-white px-2 py-1.5 text-[11px] font-semibold text-brand hover:bg-brand-light/40"
            >
              Generate
            </button>
          </div>
        </Field>
        <Field label="Role" required>
          <select
            className={inputClass}
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </Field>
      </div>

      {selectedRoleScope && (
        <p className="mt-2 text-xs text-steel">
          <strong className="text-ink">{ROLE_LABELS[role]} scope:</strong> {selectedRoleScope}
        </p>
      )}

      <label className="mt-3.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5 text-xs">
        <div>
          <span className="font-bold text-ink">
            Send welcome onboarding &amp; password setup email
          </span>
          <p className="text-steel">
            {mailReady
              ? 'Emails a single-use password setup link straight to the email inbox entered above.'
              : 'Email delivery is currently disabled — configure Resend API or SMTP in Settings to send automatically.'}
          </p>
        </div>
        <input
          type="checkbox"
          checked={mailReady ? sendWelcomeEmail : false}
          disabled={!mailReady}
          onChange={(e) => setSendWelcomeEmail(e.target.checked)}
          className="h-4 w-4 accent-[#b3141b] disabled:opacity-50"
        />
      </label>

      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
      <div className="mt-4 flex gap-2">
        <Button type="submit" disabled={submitting || uploadMedia.isPending}>
          {submitting ? 'Creating…' : 'Create user'}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

function EditStaffModal({
  target,
  isSelf,
  submitting,
  error,
  onCancel,
  onSave,
}: {
  target: UserOut
  isSelf: boolean
  submitting: boolean
  error: string | null
  onCancel: () => void
  onSave: (payload: {
    full_name?: string
    email?: string
    role?: UserRole
    is_active?: boolean
    avatar_media_id?: string | null
  }) => void
}) {
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [fullName, setFullName] = useState(target.full_name)
  const [email, setEmail] = useState(target.email)
  const [role, setRole] = useState<UserRole>(target.role as UserRole)
  const [isActive, setIsActive] = useState(target.is_active)
  const [avatarPreview, setAvatarPreview] = useState<string | null | undefined>(target.avatar_url)
  const [avatarMediaId, setAvatarMediaId] = useState<string | null | undefined>(undefined)
  const [photoError, setPhotoError] = useState<string | null>(null)

  const uploadMedia = useUploadMediaApiV1MediaPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 201) {
          setAvatarMediaId(r.data.id)
          setAvatarPreview(r.data.url ?? null)
          setPhotoError(null)
        }
      },
      onError: (e) => setPhotoError(msg(e) ?? 'Failed to upload image.'),
    },
  })

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel, submitting])

  function handlePhotoPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const err = photoFileError(file)
    if (err) {
      setPhotoError(err)
      return
    }
    setPhotoError(null)
    uploadMedia.mutate({ data: { file } })
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    onSave({
      full_name: fullName.trim(),
      email: email.trim().toLowerCase(),
      ...(!isSelf && !target.service_ended_at ? { role, is_active: isActive } : {}),
      ...(avatarMediaId !== undefined ? { avatar_media_id: avatarMediaId } : {}),
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Edit staff profile"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onCancel()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-line/80 bg-white p-5 shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line/60 pb-3.5">
          <UserAvatar name={fullName || target.full_name} avatarUrl={avatarPreview} size="md" />
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-base font-extrabold text-ink">Edit Staff Profile</h3>
            <p className="truncate text-xs text-steel">
              Update identity, photo, role access, and account status
            </p>
          </div>
        </div>

        {/* Photo controls */}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/60 bg-[#fafafb] px-3 py-2 text-xs">
          <span className="font-semibold text-ink">Profile photo</span>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept={PHOTO_ACCEPT}
              onChange={handlePhotoPick}
              className="sr-only"
            />
            <Button
              type="button"
              variant="secondary"
              disabled={uploadMedia.isPending || submitting}
              onClick={() => fileRef.current?.click()}
            >
              {uploadMedia.isPending
                ? 'Uploading…'
                : avatarPreview
                  ? 'Change photo'
                  : 'Upload photo'}
            </Button>
            {avatarPreview && (
              <Button
                type="button"
                variant="secondary"
                disabled={submitting}
                onClick={() => {
                  setAvatarMediaId(null)
                  setAvatarPreview(null)
                }}
              >
                Remove
              </Button>
            )}
          </div>
        </div>
        {photoError && <p className="mt-1.5 text-xs font-medium text-brand">{photoError}</p>}

        <div className="mt-3.5 space-y-3">
          <Field label="Full name" required>
            <input
              className={inputClass}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              minLength={2}
              required
            />
          </Field>
          <Field label="Work email" required>
            <input
              type="email"
              className={inputClass}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
            />
          </Field>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="Role">
              <select
                className={inputClass}
                value={role}
                disabled={isSelf || Boolean(target.service_ended_at)}
                onChange={(e) => setRole(e.target.value as UserRole)}
              >
                {ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Account status">
              <select
                className={inputClass}
                value={isActive ? 'active' : 'suspended'}
                disabled={isSelf || Boolean(target.service_ended_at)}
                onChange={(e) => setIsActive(e.target.value === 'active')}
              >
                <option value="active">Active</option>
                <option value="suspended">Suspended</option>
              </select>
            </Field>
          </div>
        </div>

        {error && <p className="mt-3 text-xs font-medium text-brand">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || uploadMedia.isPending}>
            {submitting ? 'Saving…' : 'Save changes'}
          </Button>
        </div>
      </form>
    </div>
  )
}

function EndServiceModal({
  target,
  submitting,
  error,
  onCancel,
  onConfirm,
}: {
  target: UserOut
  submitting: boolean
  error: string | null
  onCancel: () => void
  onConfirm: (payload: { reason: string; effective_at?: string | null }) => void
}) {
  const [preset, setPreset] = useState(END_REASONS[0])
  const [notes, setNotes] = useState('')
  const [effectiveDate, setEffectiveDate] = useState(localTodayIso)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onCancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [onCancel, submitting])

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const composed = notes.trim().length > 0 ? `${preset}: ${notes.trim()}` : preset
    onConfirm({
      reason: composed,
      effective_at: effectiveDate ? new Date(`${effectiveDate}T12:00:00`).toISOString() : null,
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="End account service"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onCancel()
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-line/80 bg-white p-5 shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line/60 pb-3.5">
          <UserAvatar name={target.full_name} avatarUrl={target.avatar_url} size="md" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-extrabold text-ink">End Account Service</h3>
            <p className="truncate font-mono text-xs text-steel">
              {target.full_name} · {target.email}
            </p>
          </div>
        </div>

        <div className="mt-3.5 rounded-xl border border-amber-200 bg-amber-50/80 px-3.5 py-2.5 text-xs text-amber-950">
          This account will <strong>not be deleted</strong>. Login and active tokens are revoked immediately while all quotations, BOMs, certificates, billings, and audit logs remain preserved.
        </div>

        <div className="mt-4 space-y-3">
          <Field label="Reason" required>
            <select
              className={inputClass}
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
            >
              {END_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </Field>

          <Field label="Effective Date">
            <input
              type="date"
              className={inputClass}
              value={effectiveDate}
              onChange={(e) => setEffectiveDate(e.target.value)}
            />
          </Field>

          <Field label="Handover / Remarks (optional)">
            <input
              className={inputClass}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Contract completion reference or remarks"
              maxLength={240}
            />
          </Field>
        </div>

        {error && <p className="mt-3 text-xs font-medium text-brand">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" variant="danger" disabled={submitting}>
            {submitting ? 'Ending service…' : 'Confirm End of Service'}
          </Button>
        </div>
      </form>
    </div>
  )
}
