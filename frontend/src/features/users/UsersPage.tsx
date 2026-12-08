import { useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import {
  useCreateUserApiV1UsersPost,
  useIssueResetLinkApiV1UsersUserIdResetLinkPost,
  useListUsersApiV1UsersGet,
  useUpdateUserApiV1UsersUserIdPatch,
} from '../../shared/api/generated/endpoints'
import type { UserOut, UserRole } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'
import { formatDate } from '../../shared/lib/formatters'
import { DataTable, type Column } from '../../shared/ui/DataTable'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'

const ROLES: UserRole[] = [
  'admin',
  'sales_estimator',
  'engineer',
  'project_manager',
  'finance',
  'viewer',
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

export function UsersPage() {
  const { user: currentUser } = useAuth()
  const queryClient = useQueryClient()
  const [showForm, setShowForm] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [issuedLink, setIssuedLink] = useState<{
    email: string
    url: string
    expiresInMin: number
    copied: boolean
  } | null>(null)

  const { data: res, isLoading } = useListUsersApiV1UsersGet(
    { include_inactive: true },
    { query: { queryKey: ['users', 'list'] } },
  )
  const users: UserOut[] = res?.status === 200 ? res.data : []

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['users'] })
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

  const activeCount = users.filter((u) => u.is_active).length

  const columns: Column<UserOut>[] = [
    {
      key: 'name',
      header: 'User',
      sortValue: (u) => u.full_name,
      render: (u) => (
        <span>
          <span className="block font-medium text-ink">{u.full_name}</span>
          <span className="block font-mono text-xs text-steel">{u.email}</span>
        </span>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      sortValue: (u) => u.role,
      render: (u) => (
        <select
          className={`${inputClass} w-auto py-1 text-xs capitalize`}
          value={u.role}
          disabled={update.isPending}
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
      ),
    },
    {
      key: 'state',
      header: 'Status',
      sortValue: (u) => (u.is_active ? 'active' : 'inactive'),
      render: (u) => (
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
          <div className="flex justify-end gap-2">
            {u.is_active && (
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
                      copied: false,
                    })
                  }
                }}
              >
                Reset link
              </Button>
            )}
            <Button
              variant={u.is_active ? 'danger' : 'secondary'}
              disabled={update.isPending}
              onClick={() =>
                update.mutate({
                  userId: u.id,
                  data: { is_active: !u.is_active },
                })
              }
            >
              {u.is_active ? 'Deactivate' : 'Reactivate'}
            </Button>
          </div>
        ),
    },
  ]

  return (
    <div>
      <PageBanner
        icon={ICON_SHIELD}
        title="Users & Access Control"
        subtitle="Manage staff accounts and RBAC roles enforced across the API and UI."
        stats={[
          { label: 'Total', value: isLoading ? '—' : users.length },
          { label: 'Active', value: isLoading ? '—' : activeCount },
          { label: 'Inactive', value: isLoading ? '—' : users.length - activeCount },
        ]}
        actions={
          <Button onClick={() => setShowForm((s) => !s)}>
            {showForm ? 'Cancel' : '+ New user'}
          </Button>
        }
      />

      {showForm && (
        <UserCreateForm
          submitting={create.isPending}
          error={msg(create.error)}
          onSubmit={(payload) => create.mutate({ data: payload })}
          onCancel={() => setShowForm(false)}
        />
      )}

      <div className="tech-card anim-fade-up delay-2 mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <PanelHead
          icon={ICON_SHIELD}
          title="Staff directory"
          right={<Chip>{users.length} accounts</Chip>}
        />
        {issuedLink && (
          <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold">
                Single-use reset link for {issuedLink.email} (expires in{' '}
                {issuedLink.expiresInMin} min):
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
        <div className="mt-3.5">
          <DataTable
            columns={columns}
            rows={users}
            rowKey={(u) => u.id}
            loading={isLoading}
            emptyMessage="No users found."
          />
        </div>
      </div>
    </div>
  )
}

function UserCreateForm({
  submitting,
  error,
  onSubmit,
  onCancel,
}: {
  submitting: boolean
  error: string | null
  onSubmit: (payload: {
    email: string
    password: string
    full_name: string
    role: UserRole
  }) => void
  onCancel: () => void
}) {
  const [fullName, setFullName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [role, setRole] = useState<UserRole>('viewer')

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    onSubmit({ full_name: fullName.trim(), email: email.trim(), password, role })
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="tech-card anim-rise mt-4 rounded-2xl border border-line/60 bg-white p-5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]"
    >
      <PanelHead icon={ICON_SHIELD} title="Create staff account" />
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
      {error && <p className="mt-2 text-sm text-brand">{error}</p>}
      <div className="mt-4 flex gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? 'Creating…' : 'Create user'}
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  )
}
