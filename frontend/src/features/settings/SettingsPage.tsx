import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQueryClient } from '@tanstack/react-query'
import {
  useChangePasswordApiV1AuthChangePasswordPost,
  useDeleteMyAvatarApiV1AuthMeAvatarDelete,
  useEndMyServiceApiV1AuthMeEndServicePost,
  useGetMailSettingsApiV1AdminMailSettingsGet,
  useTestMailSettingsApiV1AdminMailSettingsTestPost,
  useTestResendTransportApiV1AdminMailSettingsTestResendPost,
  useUpdateMailSettingsApiV1AdminMailSettingsPut,
  useUpdateMeApiV1AuthMePatch,
  useUploadMyAvatarApiV1AuthMeAvatarPost,
} from '../../shared/api/generated/endpoints'
import type { CocOrientation, SmtpSettingsOut } from '../../shared/api/generated/model'

type SmtpSecurity = SmtpSettingsOut['security']
import { ApiError } from '../../shared/lib/api'
import { formatDate } from '../../shared/lib/formatters'
import {
  usePreferences,
  type ComparisonGrain,
  type RangeDays,
} from '../../shared/lib/preferences'
import { useRealtimeStatus } from '../../shared/lib/realtimeContext'
import { PageBanner } from '../../shared/ui/PageBanner'
import { Chip, PanelHead } from '../../shared/ui/Panel'
import { Badge } from '../../shared/ui/StatusBadge'
import { UserAvatar } from '../../shared/ui/UserAvatar'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { useAuth } from '../auth/auth'
import { can } from '../auth/permissions'
import { PHOTO_ACCEPT, photoFileError } from '../projects/project-photo'

type SettingsTab = 'account' | 'security' | 'preferences' | 'mail' | 'system'

const ICON_SETTINGS = (
  <>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 0 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 0 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 0 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 0 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.2a1.7 1.7 0 0 0-1.5 1Z" />
  </>
)

const ICON_USER = (
  <>
    <circle cx="12" cy="8" r="4" />
    <path d="M4 20a8 8 0 0 1 16 0" />
  </>
)

const ICON_SHIELD = (
  <>
    <path d="M12 3 5 6v5.5c0 4.2 2.9 7.9 7 9.5 4.1-1.6 7-5.3 7-9.5V6l-7-3Z" />
    <path d="m9 12 2 2 4-4" />
  </>
)

const ICON_SLIDERS = (
  <>
    <path d="M4 7h16M4 17h16M8 4v6M16 14v6" />
  </>
)

const ICON_CPU = (
  <>
    <rect x="6" y="6" width="12" height="12" rx="2" />
    <path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4" />
  </>
)

export function SettingsPage() {
  const { user, logout } = useAuth()
  const role = user?.role ?? null
  const isAdmin = can(role, '*')
  const realtimeStatus = useRealtimeStatus()
  const { prefs, updatePrefs, resetPrefs } = usePreferences(user?.id)
  const [activeTab, setActiveTab] = useState<SettingsTab>('account')

  const roleLabel = (user?.role ?? 'workspace')
    .split('_')
    .map((p) => p.slice(0, 1).toUpperCase() + p.slice(1))
    .join(' ')

  return (
    <div className="space-y-4">
      <PageBanner
        icon={ICON_SETTINGS}
        title="Workspace Settings"
        subtitle="Manage your staff profile, account password, dashboard time-window defaults, and live system telemetry."
        stats={[
          { label: 'Role', value: roleLabel },
          {
            label: 'Sync',
            value:
              realtimeStatus === 'live'
                ? 'Live SSE'
                : realtimeStatus === 'connecting'
                  ? 'Connecting'
                  : 'Offline',
          },
          { label: 'Default window', value: `${prefs.defaultRangeDays}D` },
          { label: 'Security', value: 'Argon2id' },
        ]}
      />

      {/* Tab strip */}
      <nav
        aria-label="Settings sections"
        className="flex flex-wrap items-center gap-1 rounded-2xl border border-line/60 bg-white p-1.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)]"
      >
        {(
          [
            ['account', 'Account & Profile'],
            ['security', 'Security & Password'],
            ['preferences', 'Workspace Preferences'],
            ...(isAdmin ? ([['mail', 'Email & SMTP']] as const) : []),
            ['system', 'System & Diagnostics'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActiveTab(key)}
            aria-pressed={activeTab === key}
            className={`rounded-xl px-3.5 py-2 text-xs font-bold transition sm:text-[13px] ${
              activeTab === key
                ? 'bg-[#141519] text-white shadow-sm'
                : 'text-steel hover:bg-label hover:text-ink'
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {activeTab === 'account' && (
        <AccountSection
          key={user?.id ?? 'account'}
          email={user?.email ?? ''}
          initialName={user?.full_name ?? ''}
          avatarUrl={user?.avatar_url}
          createdAt={user?.created_at}
          roleLabel={roleLabel}
          userId={user?.id ?? ''}
          isAdmin={isAdmin}
          onSignOut={logout}
        />
      )}

      {activeTab === 'security' && <SecuritySection onSignOut={logout} />}

      {activeTab === 'preferences' && (
        <PreferencesSection
          defaultRangeDays={prefs.defaultRangeDays}
          defaultComparisonGrain={prefs.defaultComparisonGrain}
          defaultCocOrientation={prefs.defaultCocOrientation}
          realtimeToasts={prefs.realtimeToasts}
          compactTables={prefs.compactTables}
          onChange={updatePrefs}
          onReset={resetPrefs}
        />
      )}

      {activeTab === 'mail' && isAdmin && (
        <MailSettingsSection defaultRecipient={user?.email ?? ''} />
      )}

      {activeTab === 'system' && (
        <SystemSection
          realtimeStatus={realtimeStatus}
          isAdmin={isAdmin}
        />
      )}
    </div>
  )
}

function AccountSection({
  email,
  initialName,
  avatarUrl,
  createdAt,
  roleLabel,
  userId,
  isAdmin,
  onSignOut,
}: {
  email: string
  initialName: string
  avatarUrl?: string | null
  createdAt?: string | null
  roleLabel: string
  userId: string
  isAdmin: boolean
  onSignOut: () => void
}) {
  const queryClient = useQueryClient()
  const fileRef = useRef<HTMLInputElement | null>(null)
  const [fullName, setFullName] = useState(initialName)
  const [workEmail, setWorkEmail] = useState(email)
  const [savedMsg, setSavedMsg] = useState<string | null>(null)
  const [avatarError, setAvatarError] = useState<string | null>(null)
  const [showEndService, setShowEndService] = useState(false)
  const [endReasonPreset, setEndReasonPreset] = useState('Resignation')
  const [endReasonNote, setEndReasonNote] = useState('')
  const [endPassword, setEndPassword] = useState('')
  const [endError, setEndError] = useState<string | null>(null)

  const updateMe = useUpdateMeApiV1AuthMePatch({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        queryClient.setQueryData(['auth', 'me'], res.data)
        void queryClient.invalidateQueries({ queryKey: ['users'] })
        setSavedMsg('Profile name updated across your workspace.')
      },
    },
  })

  const uploadAvatar = useUploadMyAvatarApiV1AuthMeAvatarPost({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        queryClient.setQueryData(['auth', 'me'], res.data)
        void queryClient.invalidateQueries({ queryKey: ['users'] })
        setAvatarError(null)
        setSavedMsg('Profile picture updated.')
      },
      onError: (err) => {
        setAvatarError(err instanceof ApiError ? err.message : 'Unable to upload profile picture.')
      },
    },
  })

  const deleteAvatar = useDeleteMyAvatarApiV1AuthMeAvatarDelete({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        queryClient.setQueryData(['auth', 'me'], res.data)
        void queryClient.invalidateQueries({ queryKey: ['users'] })
        setAvatarError(null)
        setSavedMsg('Profile picture removed.')
      },
      onError: (err) => {
        setAvatarError(err instanceof ApiError ? err.message : 'Unable to remove profile picture.')
      },
    },
  })

  const endOwnService = useEndMyServiceApiV1AuthMeEndServicePost({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        onSignOut()
      },
      onError: (err) => {
        setEndError(err instanceof ApiError ? err.message : 'Unable to end account service.')
      },
    },
  })

  const cleaned = fullName.trim()
  const cleanedEmail = workEmail.trim().toLowerCase()
  const nameUnchanged = cleaned === initialName.trim()
  const emailUnchanged = cleanedEmail === email.trim().toLowerCase()
  const unchanged = nameUnchanged && (!isAdmin || emailUnchanged)
  const valid = cleaned.length >= 2 && (!isAdmin || cleanedEmail.includes('@')) && !unchanged

  function handleAvatarPick(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const err = photoFileError(file)
    if (err) {
      setAvatarError(err)
      return
    }
    setAvatarError(null)
    setSavedMsg(null)
    uploadAvatar.mutate({ data: { file } })
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!valid) return
    setSavedMsg(null)
    updateMe.mutate({
      data: {
        full_name: cleaned,
        ...(isAdmin && !emailUnchanged ? { email: cleanedEmail } : {}),
      },
    })
  }

  function handleEndServiceSubmit(e: FormEvent) {
    e.preventDefault()
    const composed =
      endReasonNote.trim().length > 0
        ? `${endReasonPreset}: ${endReasonNote.trim()}`
        : endReasonPreset
    if (composed.length < 3) {
      setEndError('Please enter a reason for ending service.')
      return
    }
    if (endPassword.length < 8) {
      setEndError('Enter your current password to confirm.')
      return
    }
    setEndError(null)
    endOwnService.mutate({
      data: { password: endPassword, reason: composed },
    })
  }

  return (
    <div className="space-y-4">
      <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_USER}
          title="Staff Profile"
          subtitle="Your display photo and name appear on workspace navigation, documents, and audit activity"
          right={<Chip>{roleLabel}</Chip>}
        />

        {/* Profile picture bar */}
        <div className="mt-5 flex flex-wrap items-center gap-4 rounded-xl border border-line/60 bg-[#fafafb] p-4">
          <UserAvatar name={fullName || initialName} avatarUrl={avatarUrl} size="xl" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-ink">{fullName || initialName || 'Staff Member'}</div>
            <p className="mt-0.5 text-xs text-steel">
              JPG, PNG, WEBP, or GIF up to 20 MB. Stored securely with signed access URLs.
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept={PHOTO_ACCEPT}
                onChange={handleAvatarPick}
                className="sr-only"
              />
              <Button
                type="button"
                variant="secondary"
                disabled={uploadAvatar.isPending}
                onClick={() => fileRef.current?.click()}
              >
                {uploadAvatar.isPending
                  ? 'Uploading…'
                  : avatarUrl
                    ? 'Change picture'
                    : 'Upload picture'}
              </Button>
              {avatarUrl && (
                <Button
                  type="button"
                  variant="secondary"
                  disabled={deleteAvatar.isPending}
                  onClick={() => {
                    setSavedMsg(null)
                    deleteAvatar.mutate()
                  }}
                >
                  {deleteAvatar.isPending ? 'Removing…' : 'Remove picture'}
                </Button>
              )}
            </div>
            {avatarError && <p className="mt-2 text-xs font-medium text-brand">{avatarError}</p>}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 max-w-xl space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Work email" required={isAdmin}>
              <input
                type="email"
                className={isAdmin ? inputClass : `${inputClass} bg-label/60 text-steel`}
                value={isAdmin ? workEmail : email}
                onChange={(e) => {
                  setWorkEmail(e.target.value)
                  setSavedMsg(null)
                }}
                disabled={!isAdmin}
              />
              {!isAdmin && (
                <p className="mt-1 text-[11px] text-steel">
                  Ask an administrator to update your registered email address.
                </p>
              )}
            </Field>
            <Field label="Assigned role">
              <input className={`${inputClass} bg-label/60 text-steel`} value={roleLabel} disabled />
            </Field>
          </div>

          <Field label="Display full name" required>
            <input
              className={inputClass}
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value)
                setSavedMsg(null)
              }}
              placeholder="Your full name"
            />
          </Field>

          <div className="rounded-xl border border-line/50 bg-label/35 px-3.5 py-2 font-mono text-[11px] text-steel">
            Account ID: <span className="font-semibold text-ink">{userId || '—'}</span>
          </div>

          {updateMe.error instanceof ApiError && (
            <p className="text-sm font-medium text-brand">{updateMe.error.message}</p>
          )}
          {savedMsg && <p className="text-sm font-medium text-emerald-700">{savedMsg}</p>}

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={!valid || updateMe.isPending}>
              {updateMe.isPending ? 'Saving…' : 'Save profile'}
            </Button>
          </div>
        </form>
      </div>

      {/* Service Standing & Account End-of-Service (Non-Deletion) */}
      <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_SHIELD}
          title="Service Standing & Offboarding"
          subtitle="Staff accounts are never deleted — ending service revokes login while preserving all project & audit history"
          right={<Badge tone="green">Active Service</Badge>}
        />

        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5 text-xs">
          <div className="space-y-1">
            <div className="font-semibold text-ink">
              Member since:{' '}
              <span className="font-mono font-bold text-ink">
                {createdAt ? formatDate(createdAt) : 'Active record'}
              </span>
            </div>
            <p className="text-steel">
              Historical quotations, BOMs, certificates, billings, and audit logs remain safely attributed to your staff record.
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            onClick={() => {
              setShowEndService((s) => !s)
              setEndError(null)
            }}
          >
            {showEndService ? 'Close' : 'End my account service'}
          </Button>
        </div>

        {showEndService && (
          <form
            onSubmit={handleEndServiceSubmit}
            className="mt-4 max-w-xl space-y-3 rounded-xl border border-amber-300/70 bg-amber-50/50 p-4"
          >
            <p className="text-xs font-medium text-amber-950">
              Ending account service immediately signs you out and locks future logins. An Administrator can reinstate access later if needed; no records are ever deleted.
            </p>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Reason" required>
                <select
                  className={inputClass}
                  value={endReasonPreset}
                  onChange={(e) => setEndReasonPreset(e.target.value)}
                >
                  <option value="Resignation">Resignation</option>
                  <option value="End of Contract">End of Contract</option>
                  <option value="Retirement">Retirement</option>
                  <option value="Role Transition">Role Transition</option>
                  <option value="Other">Other</option>
                </select>
              </Field>
              <Field label="Current password" required>
                <input
                  type="password"
                  className={inputClass}
                  value={endPassword}
                  onChange={(e) => setEndPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="Confirm your password"
                  required
                  minLength={8}
                />
              </Field>
            </div>

            <Field label="Additional notes (optional)">
              <input
                className={inputClass}
                value={endReasonNote}
                onChange={(e) => setEndReasonNote(e.target.value)}
                placeholder="Handover note or departure reference"
                maxLength={240}
              />
            </Field>

            {endError && <p className="text-xs font-medium text-brand">{endError}</p>}

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <Button type="submit" variant="danger" disabled={endOwnService.isPending}>
                {endOwnService.isPending ? 'Ending service…' : 'Confirm end of service'}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowEndService(false)}
              >
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

function SecuritySection({ onSignOut }: { onSignOut: () => void }) {
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const changePwd = useChangePasswordApiV1AuthChangePasswordPost({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        setCurrentPassword('')
        setNewPassword('')
        setConfirmPassword('')
        setLocalError(null)
        setStatusMsg(res.data.message)
      },
    },
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setStatusMsg(null)
    setLocalError(null)
    if (newPassword.length < 8) {
      setLocalError('New password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setLocalError('New password and confirmation do not match.')
      return
    }
    changePwd.mutate({
      data: {
        current_password: currentPassword,
        new_password: newPassword,
      },
    })
  }

  return (
    <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      <PanelHead
        icon={ICON_SHIELD}
        title="Password & Access Security"
        subtitle="Update your Argon2id password or close your active browser session"
        right={<Chip>Self-service</Chip>}
      />

      <form onSubmit={handleSubmit} className="mt-5 max-w-xl space-y-4">
        <Field label="Current password" required>
          <input
            type="password"
            className={inputClass}
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            autoComplete="current-password"
            placeholder="Enter current password"
          />
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="New password (min. 8 chars)" required>
            <input
              type="password"
              className={inputClass}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="••••••••"
            />
          </Field>
          <Field label="Confirm new password" required>
            <input
              type="password"
              className={inputClass}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              placeholder="••••••••"
            />
          </Field>
        </div>

        {(localError || (changePwd.error instanceof ApiError && changePwd.error.message)) && (
          <p className="text-sm font-medium text-brand">
            {localError ?? (changePwd.error instanceof ApiError ? changePwd.error.message : '')}
          </p>
        )}
        {statusMsg && <p className="text-sm font-medium text-emerald-700">{statusMsg}</p>}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <Button
            type="submit"
            disabled={!currentPassword || !newPassword || !confirmPassword || changePwd.isPending}
          >
            {changePwd.isPending ? 'Updating…' : 'Update password'}
          </Button>
          <Button type="button" variant="secondary" onClick={onSignOut}>
            Sign out of session
          </Button>
        </div>
      </form>
    </div>
  )
}

function PreferencesSection({
  defaultRangeDays,
  defaultComparisonGrain,
  defaultCocOrientation,
  realtimeToasts,
  compactTables,
  onChange,
  onReset,
}: {
  defaultRangeDays: RangeDays
  defaultComparisonGrain: ComparisonGrain
  defaultCocOrientation: CocOrientation
  realtimeToasts: boolean
  compactTables: boolean
  onChange: (patch: {
    defaultRangeDays?: RangeDays
    defaultComparisonGrain?: ComparisonGrain
    defaultCocOrientation?: CocOrientation
    realtimeToasts?: boolean
    compactTables?: boolean
  }) => void
  onReset: () => void
}) {
  return (
    <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      <PanelHead
        icon={ICON_SLIDERS}
        title="Workspace & Notification Preferences"
        subtitle="Saved locally per staff account on this browser"
        right={
          <Button variant="secondary" onClick={onReset}>
            Reset defaults
          </Button>
        }
      />

      <div className="mt-5 grid max-w-2xl gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Default Dashboard time window</div>
            <p className="text-xs text-steel">
              Controls the initial Document Flow and Cashflow window when opening the Dashboard.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line/70 bg-white p-0.5">
            {([7, 14, 30] as const).map((days) => (
              <button
                key={days}
                type="button"
                onClick={() => onChange({ defaultRangeDays: days })}
                aria-pressed={defaultRangeDays === days}
                className={`rounded-md px-3 py-1 font-mono text-xs font-bold transition ${
                  defaultRangeDays === days
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:text-ink'
                }`}
              >
                {days}D
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Default Period Comparison</div>
            <p className="text-xs text-steel">
              Initial comparison interval (Weekly WoW, Monthly MoM, or Yearly YoY) on Dashboard.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line/70 bg-white p-0.5">
            {(['week', 'month', 'year'] as const).map((grain) => (
              <button
                key={grain}
                type="button"
                onClick={() => onChange({ defaultComparisonGrain: grain })}
                aria-pressed={defaultComparisonGrain === grain}
                className={`rounded-md px-3 py-1 font-mono text-xs font-bold uppercase transition ${
                  defaultComparisonGrain === grain
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:text-ink'
                }`}
              >
                {grain}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Default COC Document Layout</div>
            <p className="text-xs text-steel">
              Default orientation when previewing, printing, or exporting Certificates of Completion.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line/70 bg-white p-0.5">
            {(['portrait', 'landscape'] as const).map((orientation) => (
              <button
                key={orientation}
                type="button"
                onClick={() => onChange({ defaultCocOrientation: orientation })}
                aria-pressed={defaultCocOrientation === orientation}
                className={`rounded-md px-3 py-1 font-mono text-xs font-bold uppercase transition ${
                  defaultCocOrientation === orientation
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:text-ink'
                }`}
              >
                {orientation}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Highlight priority alerts on Bell</div>
            <p className="text-xs text-steel">
              Display unread badges for awaiting approvals, signatures, and expiring warranties.
            </p>
          </div>
          <input
            type="checkbox"
            checked={realtimeToasts}
            onChange={(e) => onChange({ realtimeToasts: e.target.checked })}
            className="h-4 w-4 accent-[#b3141b]"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Default COC Document Layout</div>
            <p className="text-xs text-steel">
              Default orientation when previewing, printing, or exporting Certificates of Completion.
            </p>
          </div>
          <div className="inline-flex rounded-lg border border-line/70 bg-white p-0.5">
            {(['portrait', 'landscape'] as const).map((orientation) => (
              <button
                key={orientation}
                type="button"
                onClick={() => onChange({ defaultCocOrientation: orientation })}
                aria-pressed={defaultCocOrientation === orientation}
                className={`rounded-md px-3 py-1 font-mono text-xs font-bold uppercase transition ${
                  defaultCocOrientation === orientation
                    ? 'bg-[#141519] text-white'
                    : 'text-steel hover:text-ink'
                }`}
              >
                {orientation}
              </button>
            ))}
          </div>
        </div>

        <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3.5">
          <div>
            <div className="text-sm font-bold text-ink">Prefer compact table density</div>
            <p className="text-xs text-steel">
              Tighter spacing on large quotation, BOM, and ledger registers where supported.
            </p>
          </div>
          <input
            type="checkbox"
            checked={compactTables}
            onChange={(e) => onChange({ compactTables: e.target.checked })}
            className="h-4 w-4 accent-[#b3141b]"
          />
        </label>
      </div>
    </div>
  )
}

function SystemSection({
  realtimeStatus,
  isAdmin,
}: {
  realtimeStatus: 'live' | 'connecting' | 'offline'
  isAdmin: boolean
}) {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Manila'
  return (
    <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
      <PanelHead
        icon={ICON_CPU}
        title="System & Telemetry Diagnostics"
        subtitle="Real-time event connection status and administrative workspace shortcuts"
        right={<Chip>{realtimeStatus.toUpperCase()}</Chip>}
      />

      <dl className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3">
          <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
            SSE Event Stream
          </dt>
          <dd className="mt-1 text-sm font-bold text-ink capitalize">{realtimeStatus}</dd>
        </div>
        <div className="rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3">
          <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
            Browser Timezone
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-ink">{tz}</dd>
        </div>
        <div className="rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3">
          <dt className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
            Suite Edition
          </dt>
          <dd className="mt-1 font-mono text-sm font-semibold text-ink">METAL-PRO v1</dd>
        </div>
      </dl>

      <div className="mt-5 flex flex-wrap gap-2.5 border-t border-line/50 pt-4 text-xs">
        <Link
          to="/dashboard"
          className="rounded-lg border border-line bg-white px-3.5 py-2 font-semibold text-ink transition hover:border-brand hover:text-brand"
        >
          Dashboard
        </Link>
        <Link
          to="/bin"
          className="rounded-lg border border-line bg-white px-3.5 py-2 font-semibold text-ink transition hover:border-brand hover:text-brand"
        >
          Recycle Bin
        </Link>
        {isAdmin && (
          <>
            <Link
              to="/users"
              className="rounded-lg border border-line bg-white px-3.5 py-2 font-semibold text-ink transition hover:border-brand hover:text-brand"
            >
              Users &amp; Roles
            </Link>
            <Link
              to="/audit"
              className="rounded-lg border border-line bg-white px-3.5 py-2 font-semibold text-ink transition hover:border-brand hover:text-brand"
            >
              Audit Trail
            </Link>
          </>
        )}
      </div>
    </div>
  )
}

const ICON_MAIL = (
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </>
)

function MailSettingsSection({ defaultRecipient }: { defaultRecipient: string }) {
  const { data: res, isLoading } = useGetMailSettingsApiV1AdminMailSettingsGet({
    query: { queryKey: ['admin', 'mail-settings'] },
  })
  const initial = res?.status === 200 ? res.data : undefined

  if (isLoading || !initial) {
    return (
      <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <div className="skeleton h-40 w-full rounded-xl" />
      </div>
    )
  }

  return (
    <MailSettingsForm
      key={`${initial.source}-${initial.updated_at ?? 'env'}`}
      initial={initial}
      defaultRecipient={defaultRecipient}
    />
  )
}

function MailSettingsForm({
  initial,
  defaultRecipient,
}: {
  initial: SmtpSettingsOut
  defaultRecipient: string
}) {
  const queryClient = useQueryClient()
  const [enabled, setEnabled] = useState(initial.enabled)
  const [host, setHost] = useState(initial.host)
  const [port, setPort] = useState(String(initial.port))
  const [security, setSecurity] = useState<SmtpSecurity>(initial.security)
  const [username, setUsername] = useState(initial.username)
  const [password, setPassword] = useState('')
  const [fromEmail, setFromEmail] = useState(initial.from_email)
  const [fromName, setFromName] = useState(initial.from_name)
  const [frontendBaseUrl, setFrontendBaseUrl] = useState(
    initial.frontend_base_url || window.location.origin,
  )
  const [testRecipient, setTestRecipient] = useState(defaultRecipient)
  const [saveMsg, setSaveMsg] = useState<string | null>(null)
  const [saveErr, setSaveErr] = useState<string | null>(null)
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null)

  const saveMutation = useUpdateMailSettingsApiV1AdminMailSettingsPut({
    mutation: {
      onSuccess: (r) => {
        if (r.status !== 200) return
        setPassword('')
        setSaveErr(null)
        setSaveMsg('SMTP configuration saved securely.')
        void queryClient.invalidateQueries({ queryKey: ['admin', 'mail-settings'] })
      },
      onError: (err) => {
        setSaveMsg(null)
        setSaveErr(err instanceof ApiError ? err.message : 'Unable to save SMTP configuration.')
      },
    },
  })

  const testMutation = useTestMailSettingsApiV1AdminMailSettingsTestPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) setTestResult(r.data)
      },
      onError: (err) => {
        setTestResult({
          ok: false,
          message: err instanceof ApiError ? err.message : 'Failed to send test email.',
        })
      },
    },
  })

  const resendTestMutation = useTestResendTransportApiV1AdminMailSettingsTestResendPost({
    mutation: {
      onSuccess: (r) => {
        if (r.status === 200) setTestResult(r.data)
      },
      onError: (err) => {
        setTestResult({
          ok: false,
          message: err instanceof ApiError ? err.message : 'Failed to send Resend test email.',
        })
      },
    },
  })

  function applyPreset(presetHost: string, presetPort: number, presetSec: SmtpSecurity) {
    setHost(presetHost)
    setPort(String(presetPort))
    setSecurity(presetSec)
    setEnabled(true)
    setSaveMsg(null)
  }

  function handleSave(e: FormEvent) {
    e.preventDefault()
    const parsedPort = Number(port)
    if (!Number.isInteger(parsedPort) || parsedPort < 1 || parsedPort > 65535) {
      setSaveErr('SMTP port must be between 1 and 65535.')
      return
    }
    setSaveErr(null)
    setSaveMsg(null)
    saveMutation.mutate({
      data: {
        enabled,
        host: host.trim(),
        port: parsedPort,
        security,
        username: username.trim(),
        ...(password.trim().length > 0 ? { password } : {}),
        from_email: fromEmail.trim(),
        from_name: fromName.trim(),
        frontend_base_url: frontendBaseUrl.trim(),
      },
    })
  }

  return (
    <div className="space-y-4">
      <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_MAIL}
          title="Outbound Email Delivery"
          subtitle="Send password reset links, welcome onboarding links, and security alerts via Resend API or SMTP"
          right={
            <div className="flex flex-wrap items-center gap-1.5">
              {initial.resend_configured && <Badge tone="green">Resend API Active</Badge>}
              <Badge tone={initial.enabled ? 'green' : 'grey'}>
                {initial.enabled ? 'SMTP Active' : 'SMTP Off'}
              </Badge>
            </div>
          }
        />

        {initial.resend_configured && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50/80 px-4 py-3 text-xs text-emerald-900">
            <strong>Resend HTTP API is active</strong> (sender:{' '}
            <span className="font-mono">{initial.email_from || initial.from_email}</span>). All
            welcome onboarding links, password resets, and security alerts send automatically over
            port 443 — compatible with Render Free where outbound SMTP ports are blocked.
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-line/60 bg-[#fafafb] px-3.5 py-2.5 text-xs">
          <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-steel">
            Quick presets:
          </span>
          <Button
            type="button"
            variant="secondary"
            onClick={() => applyPreset('smtp.gmail.com', 587, 'starttls')}
          >
            Gmail (STARTTLS :587)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => applyPreset('smtp.office365.com', 587, 'starttls')}
          >
            Microsoft 365 (:587)
          </Button>
          <Button
            type="button"
            variant="secondary"
            onClick={() => applyPreset('smtp.resend.com', 465, 'ssl')}
          >
            Resend (SSL :465)
          </Button>
        </div>

        <form onSubmit={handleSave} className="mt-5 max-w-2xl space-y-4">
          <label className="flex cursor-pointer items-center justify-between gap-4 rounded-xl border border-line/60 bg-[#fafafb] px-4 py-3">
            <div>
              <div className="text-sm font-bold text-ink">Enable SMTP delivery</div>
              <p className="text-xs text-steel">
                Emails Password Reset links, New Staff Setup links, and Password Changed alerts.
              </p>
            </div>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                setEnabled(e.target.checked)
                setSaveMsg(null)
              }}
              className="h-4 w-4 accent-[#b3141b]"
            />
          </label>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Field label="SMTP Host" required={enabled}>
              <input
                className={inputClass}
                value={host}
                onChange={(e) => setHost(e.target.value)}
                placeholder="smtp.gmail.com"
              />
            </Field>
            <Field label="Port" required>
              <input
                type="number"
                min={1}
                max={65535}
                className={inputClass}
                value={port}
                onChange={(e) => setPort(e.target.value)}
              />
            </Field>
            <Field label="Encryption" required>
              <select
                className={inputClass}
                value={security}
                onChange={(e) => setSecurity(e.target.value as SmtpSecurity)}
              >
                <option value="starttls">STARTTLS (587)</option>
                <option value="ssl">SSL / TLS (465)</option>
                <option value="none">Plaintext (dev only)</option>
              </select>
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="SMTP Username">
              <input
                className={inputClass}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="you@gmail.com"
                autoComplete="off"
              />
            </Field>
            <Field label="SMTP Password / App Password">
              <input
                type="password"
                className={inputClass}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={
                  initial.has_password
                    ? 'Encrypted secret saved (leave blank to keep)'
                    : 'Enter App Password'
                }
                autoComplete="new-password"
              />
            </Field>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="From Email" required>
              <input
                type="email"
                className={inputClass}
                value={fromEmail}
                onChange={(e) => setFromEmail(e.target.value)}
                placeholder="noreply@company.com"
                required
              />
            </Field>
            <Field label="From Display Name" required>
              <input
                className={inputClass}
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="METAL-PRO Suite"
                required
              />
            </Field>
          </div>

          <Field label="Workspace Frontend URL (for email links)" required>
            <input
              type="url"
              className={inputClass}
              value={frontendBaseUrl}
              onChange={(e) => setFrontendBaseUrl(e.target.value)}
              placeholder={window.location.origin}
              required
            />
          </Field>

          {saveErr && <p className="text-sm font-medium text-brand">{saveErr}</p>}
          {saveMsg && <p className="text-sm font-medium text-emerald-700">{saveMsg}</p>}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving…' : 'Save SMTP settings'}
            </Button>
            <span className="font-mono text-[11px] text-steel">
              Source: {initial.source.toUpperCase()}
              {initial.has_password ? ' · Credentials encrypted at rest' : ''}
            </span>
          </div>
        </form>
      </div>

      {/* Send Test Email */}
      <div className="tech-card rounded-xl border border-line/60 bg-white p-3.5 shadow-[0_1px_3px_rgba(15,15,20,0.06)] sm:rounded-2xl sm:p-5">
        <PanelHead
          icon={ICON_MAIL}
          title="Verify Live Email Delivery"
          subtitle="Test Resend HTTP API (recommended for Render Free) or saved SMTP settings before onboarding staff"
        />

        <form
          onSubmit={(e: FormEvent) => {
            e.preventDefault()
            setTestResult(null)
            const target = testRecipient.trim()
            if (initial.resend_configured) {
              resendTestMutation.mutate({ data: { recipient: target } })
            } else {
              testMutation.mutate({ data: { recipient: target } })
            }
          }}
          className="mt-4 flex max-w-2xl flex-wrap items-end gap-3"
        >
          <div className="min-w-[240px] flex-1">
            <Field label="Test recipient inbox" required>
              <input
                type="email"
                className={inputClass}
                value={testRecipient}
                onChange={(e) => setTestRecipient(e.target.value)}
                placeholder="real.inbox@gmail.com"
                required
              />
            </Field>
          </div>
          <Button
            type="submit"
            variant="secondary"
            disabled={testMutation.isPending || resendTestMutation.isPending}
          >
            {testMutation.isPending || resendTestMutation.isPending
              ? 'Sending test…'
              : initial.resend_configured
                ? 'Send Resend test'
                : 'Send SMTP test'}
          </Button>
          {initial.resend_configured && initial.enabled && (
            <Button
              type="button"
              variant="secondary"
              disabled={testMutation.isPending || resendTestMutation.isPending}
              onClick={() => {
                setTestResult(null)
                testMutation.mutate({ data: { recipient: testRecipient.trim() } })
              }}
            >
              Send SMTP test
            </Button>
          )}
        </form>

        {testResult && (
          <div
            className={`mt-3 rounded-xl border px-3.5 py-2.5 text-xs font-medium ${
              testResult.ok
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {testResult.message}
          </div>
        )}
      </div>
    </div>
  )
}
