import { useQueryClient } from '@tanstack/react-query'
import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import {
  useCreateUserApiV1UsersPost,
  useEndUserServiceApiV1UsersUserIdEndServicePost,
  useGetMailSettingsApiV1AdminMailSettingsGet,
  useIssueResetLinkApiV1UsersUserIdResetLinkPost,
  useListUsersApiV1UsersGet,
  useReinstateUserServiceApiV1UsersUserIdReinstatePost,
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

const ROLES: UserRole[] = [
  'admin',
  'sales_estimator',
  'engineer',
  'project_manager',
  'finance',
  'fabricator',
]

const END_REASONS = [
  'Resignation',
  'End of Contract',
  'Retirement',
  'Role Transition',
  'Administrative Offboarding',
]

const ROLE_DESCRIPTIONS: Array<{ role: UserRole; label: string; scope: string }> = [
  { role: 'admin', label: 'Admin', scope: 'Full system access, Users & Roles, Audit Trail, Bin & approvals' },
  { role: 'sales_estimator', label: 'Sales Estimator', scope: 'Clients, Projects, Quotations (create/issue), BOM & Certificates' },
  { role: 'engineer', label: 'Engineer', scope: 'Read projects/clients/quotes, Author BOMs & Technical Certificates' },
  { role: 'project_manager', label: 'Project Manager', scope: 'Projects write, Issue Certificates, Prepare/Issue Billings' },
  { role: 'finance', label: 'Finance', scope: 'Full Billing lifecycle (draft, issue, approve) & Payment recording' },
  {
    role: 'fabricator',
    label: 'Fabricator',
    scope: 'Workshop & field fabricator — read-only access across Projects, Quotes, BOMs, Certificates & Ledger',
  },
]

const ICON_SHIELD = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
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
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'ended'>('all')
  const [actionError, setActionError] = useState<string | null>(null)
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
  const smtpEnabled = mailRes?.status === 200 && mailRes.data.enabled && Boolean(mailRes.data.host)

  const { data: res, isLoading } = useListUsersApiV1UsersGet(
    { include_inactive: true },
    { query: { queryKey: ['users', 'list'] } },
  )
  const users: UserOut[] = res?.status === 200 ? res.data : []

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] })
    void queryClient.invalidateQueries({ queryKey: ['auth', 'me'] })
  }

  const create = useCreateUserApiV1UsersPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 201) return
        setShowForm(false)
        setActionError(null)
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
          setActionError(null)
          refresh()
        }
      },
      onError: (e) => setActionError(msg(e)),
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
          setActionError(null)
          refresh()
        }
      },
      onError: (e) => setActionError(msg(e)),
    },
  })

  const reinstate = useReinstateUserServiceApiV1UsersUserIdReinstatePost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) {
          setActionError(null)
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

  const activeCount = users.filter((u) => u.is_active && !u.service_ended_at).length
  const endedCount = users.filter((u) => Boolean(u.service_ended_at) || !u.is_active).length
  const needle = searchQuery.trim().toLowerCase()
  const filteredUsers = users.filter((u) => {
    const isEnded = Boolean(u.service_ended_at) || !u.is_active
    if (statusFilter === 'active' && isEnded) return false
    if (statusFilter === 'ended' && !isEnded) return false
    if (!needle) return true
    return (
      u.full_name.toLowerCase().includes(needle) ||
      u.email.toLowerCase().includes(needle) ||
      u.role.toLowerCase().includes(needle)
    )
  })

  const columns: Column<UserOut>[] = [
    {
      key: 'name',
      header: 'User',
      sortValue: (u) => u.full_name,
      render: (u) => (
        <div className="flex items-center gap-3">
          <UserAvatar
            name={u.full_name}
            avatarUrl={u.avatar_url}
            size="md"
            ended={Boolean(u.service_ended_at) || !u.is_active}
          />
          <div className="min-w-0">
            <span className="block truncate font-medium text-ink">{u.full_name}</span>
            <span className="block truncate font-mono text-xs text-steel">{u.email}</span>
            <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px]">
              <button
                type="button"
                disabled={update.isPending}
                onClick={() => {
                  setActionError(null)
                  setEditUserTarget(u)
                }}
                className="font-medium text-ink hover:text-brand hover:underline"
              >
                Edit profile
              </button>
              <button
                type="button"
                disabled={uploadRowPhoto.isPending || update.isPending}
                onClick={() => {
                  setPhotoTargetUser(u)
                  rowFileRef.current?.click()
                }}
                className="font-medium text-brand hover:underline"
              >
                {u.avatar_url ? 'Change photo' : 'Upload photo'}
              </button>
              {u.avatar_url && (
                <button
                  type="button"
                  disabled={update.isPending}
                  onClick={() =>
                    update.mutate({
                      userId: u.id,
                      data: { avatar_media_id: null },
                    })
                  }
                  className="text-steel hover:text-ink hover:underline"
                >
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => (
        <div className="flex items-center gap-2">
          <select
            className={`${inputClass} w-auto py-1 text-xs capitalize disabled:cursor-not-allowed disabled:opacity-65`}
            value={u.role}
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
                {r.replace('_', ' ')}
              </option>
            ))}
          </select>
          {u.id === currentUser.id && (
            <span className="rounded bg-label px-1.5 py-0.5 font-mono text-[10px] font-semibold text-steel">
              Self
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'state',
      header: 'Status',
      sortValue: (u) => (u.service_ended_at ? 'ended' : u.is_active ? 'active' : 'inactive'),
      render: (u) =>
        u.service_ended_at ? (
          <div>
            <Badge tone="red">End of Service</Badge>
            <div className="mt-1 text-[11px] text-steel">
              Ended {formatDate(u.service_ended_at)}
              {u.service_end_reason ? ` · ${u.service_end_reason}` : ''}
            </div>
          </div>
        ) : (
          <Badge tone={u.is_active ? 'green' : 'grey'}>
            {u.is_active ? 'Active' : 'Inactive'}
          </Badge>
        ),
    },
    {
      key: 'login',
      header: 'Last login',
      sortValue: (u) => u.last_login ?? '',
      render: (u) => <span className="text-steel">{formatDate(u.last_login)}</span>,
    },
    {
      key: 'actions',
      header: '',
      className: 'text-right',
      render: (u) =>
        u.id === currentUser.id ? (
          <span className="text-xs text-steel">Current session</span>
        ) : (
          <div className="flex flex-wrap justify-end gap-2">
            {u.is_active && !u.service_ended_at && (
              <>
                {smtpEnabled && (
                  <Button
                    variant="secondary"
                    disabled={issueReset.isPending}
                    onClick={async () => {
                      const resLink = await issueReset.mutateAsync({
                        userId: u.id,
                        params: { send_email: true },
                      })
                      if (resLink.status === 200) {
                        const url = `${window.location.origin}/login?reset_token=${resLink.data.reset_token}`
                        setActionError(null)
                        setIssuedLink({
                          email: u.email,
                          url,
                          expiresInMin: resLink.data.expires_in_min,
                          emailSent: Boolean(resLink.data.email_sent),
                          copied: false,
                        })
                      }
                    }}
                  >
                    Email reset
                  </Button>
                )}
                <Button
                  variant="secondary"
                  disabled={issueReset.isPending}
                  onClick={async () => {
                    const resLink = await issueReset.mutateAsync({ userId: u.id })
                    if (resLink.status === 200) {
                      const url = `${window.location.origin}/login?reset_token=${resLink.data.reset_token}`
                      setActionError(null)
                      setIssuedLink({
                        email: u.email,
                        url,
                        expiresInMin: resLink.data.expires_in_min,
                        emailSent: false,
                        copied: false,
                      })
                    }
                  }}
                >
                  Reset link
                </Button>
              </>
            )}
            {u.is_active && !u.service_ended_at ? (
              <Button
                variant="danger"
                disabled={endService.isPending}
                onClick={() => {
                  setActionError(null)
                  setEndServiceTarget(u)
                }}
              >
                End service
              </Button>
            ) : (
              <Button
                variant="secondary"
                disabled={reinstate.isPending}
                onClick={() => reinstate.mutate({ userId: u.id })}
              >
                {reinstate.isPending ? 'Reinstating…' : 'Reinstate'}
              </Button>
            )}
          </div>
        ),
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
        subtitle="Manage staff accounts, profile pictures, RBAC roles, and audit-preserving End-of-Service records."
        stats={[
          { label: 'Total', value: isLoading ? '—' : users.length },
          { label: 'Active', value: isLoading ? '—' : activeCount },
          { label: 'End of Service', value: isLoading ? '—' : endedCount },
        ]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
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
        <div className="tech-card anim-fade-up mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
          <PanelHead
            icon={ICON_SHIELD}
            title="RBAC role permissions reference"
            subtitle="Self-demotion is blocked to prevent losing access to Users & Roles and Audit Trail"
            right={<Chip>6 Roles</Chip>}
          />
          <div className="mt-3.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {ROLE_DESCRIPTIONS.map((item) => (
              <div
                key={item.role}
                className="rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5"
              >
                <div className="font-mono text-xs font-bold uppercase tracking-wider text-ink">
                  {item.label}
                </div>
                <p className="mt-1 text-xs text-steel">{item.scope}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {showForm && (
        <UserCreateForm
          submitting={create.isPending}
          error={msg(create.error)}
          smtpEnabled={smtpEnabled}
          onSubmit={(payload) => create.mutate({ data: payload })}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_SHIELD}
          title="Staff directory"
          subtitle="Accounts are never deleted — ended accounts retain full document & audit attribution"
          right={<Chip>{users.length} accounts</Chip>}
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
        {actionError && <p className="mt-3 text-sm text-brand">{actionError}</p>}
        <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            <FilterChip active={statusFilter === 'all'} count={users.length} onClick={() => setStatusFilter('all')}>
              All
            </FilterChip>
            <FilterChip active={statusFilter === 'active'} count={activeCount} onClick={() => setStatusFilter('active')}>
              Active
            </FilterChip>
            <FilterChip active={statusFilter === 'ended'} count={endedCount} onClick={() => setStatusFilter('ended')}>
              End of Service
            </FilterChip>
          </div>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter by name, email, or role…"
            className={`${inputClass} w-full max-w-xs py-1.5 text-xs`}
          />
        </div>
        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={filteredUsers}
            rowKey={(u) => u.id}
            loading={isLoading}
            emptyMessage="No users match your filter."
          />
        </div>
      </div>

      {editUserTarget && (
        <EditStaffModal
          key={editUserTarget.id}
          target={editUserTarget}
          submitting={update.isPending}
          error={actionError}
          onCancel={() => setEditUserTarget(null)}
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
          target={endServiceTarget}
          submitting={endService.isPending}
          error={actionError}
          onCancel={() => setEndServiceTarget(null)}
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
  smtpEnabled,
  onSubmit,
  onCancel,
}: {
  submitting: boolean
  error: string | null
  smtpEnabled: boolean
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
      send_welcome_email: smtpEnabled && sendWelcomeEmail,
      ...(avatar ? { avatar_media_id: avatar.id } : {}),
    })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="tech-card anim-rise mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]"
    >
      <PanelHead icon={ICON_SHIELD} title="Create staff account" />

      {/* Staff profile photo upload */}
      <div className="mt-4 flex flex-wrap items-center gap-4 rounded-xl border border-line/60 bg-[#fafafb] p-3.5">
        <UserAvatar
          name={fullName || email || 'New User'}
          avatarUrl={avatar?.url}
          size="lg"
        />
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
              <Button
                type="button"
                variant="secondary"
                onClick={() => setAvatar(null)}
              >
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
          <input
            type="password"
            className={inputClass}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
          />
        </Field>
        <Field label="Role" required>
          <select
            className={inputClass}
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {r.replace('_', ' ')}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <label className="mt-3.5 flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5 text-xs">
        <div>
          <span className="font-bold text-ink">
            Send welcome onboarding &amp; password setup email
          </span>
          <p className="text-steel">
            {smtpEnabled
              ? 'Emails a single-use password setup link straight to the email inbox entered above.'
              : 'SMTP is currently disabled — configure it in Settings → Email & SMTP to send automatically.'}
          </p>
        </div>
        <input
          type="checkbox"
          checked={smtpEnabled ? sendWelcomeEmail : false}
          disabled={!smtpEnabled}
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
  submitting,
  error,
  onCancel,
  onSave,
}: {
  target: UserOut
  submitting: boolean
  error: string | null
  onCancel: () => void
  onSave: (payload: { full_name?: string; email?: string }) => void
}) {
  const [fullName, setFullName] = useState(target.full_name)
  const [email, setEmail] = useState(target.email)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    onSave({
      full_name: fullName.trim(),
      email: email.trim().toLowerCase(),
    })
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Edit staff profile"
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-line/80 bg-white p-5 shadow-2xl"
      >
        <div className="flex items-center gap-3 border-b border-line/60 pb-3.5">
          <UserAvatar name={target.full_name} avatarUrl={target.avatar_url} size="md" />
          <div className="min-w-0">
            <h3 className="truncate text-base font-extrabold text-ink">Edit Staff Profile</h3>
            <p className="truncate font-mono text-xs text-steel">
              Update display name or assign a real deliverable work email
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-3">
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
        </div>

        {error && <p className="mt-3 text-xs font-medium text-brand">{error}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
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
