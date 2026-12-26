import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import repairDroidUrl from '../../assets/Glossy Yellow Accented Repair Droid.png'
import mascotUrl from '../../assets/METALPRO Mascot 1.png'
import {
  useForgotPasswordApiV1AuthForgotPasswordPost,
  useResetPasswordApiV1AuthResetPasswordPost,
} from '../../shared/api/generated/endpoints'
import { ApiError } from '../../shared/lib/api'
import { Field } from '../../shared/ui/form-controls'
import { Logo } from '../../shared/ui/Logo'
import { useAuth } from './auth'

type AuthMode = 'signin' | 'forgot' | 'reset'

const REMEMBERED_EMAIL_KEY = 'mps.remembered_email'

const AUTH_INPUT_CLASS =
  'w-full rounded-xl border border-line/80 bg-[#f8f9fb] py-2.5 pl-10 pr-3.5 text-sm text-ink outline-none transition placeholder:text-steel/60 focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15'

const ICON_MAIL = (
  <>
    <rect x="3" y="5" width="18" height="14" rx="2" />
    <path d="m3 7 9 6 9-6" />
  </>
)

const ICON_LOCK = (
  <>
    <rect x="4" y="11" width="16" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </>
)

const ICON_KEY = (
  <>
    <circle cx="8" cy="15" r="4" />
    <path d="M11 12 20 3M17 6l3 3M14 9l2 2" />
  </>
)

function InputIcon({ d }: { d: ReactNode }) {
  return (
    <span
      className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-steel/75 transition-colors group-focus-within:text-brand"
      aria-hidden
    >
      <svg
        viewBox="0 0 24 24"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {d}
      </svg>
    </span>
  )
}

/** Displays a closed eye while the password is hidden, opening when revealed. */
function EyeIcon({ visible }: { visible: boolean }) {
  return visible ? (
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
      <path d="M2 12s3.5-8 10-8 10 8 10 8-3.5 8-10 8-10-8-10-8Z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  ) : (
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
      <path d="M17.94 17.94A10.9 10.9 0 0 1 12 20c-6.5 0-10-8-10-8a20.6 20.6 0 0 1 5.06-6.94" />
      <path d="M9.9 4.24A10.9 10.9 0 0 1 12 4c6.5 0 10 8 10 8a20.6 20.6 0 0 1-2.58 3.94" />
      <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
      <path d="m2 2 20 20" />
    </svg>
  )
}

function IconInput({
  icon,
  className = '',
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { icon: ReactNode }) {
  return (
    <div className="group relative">
      <InputIcon d={icon} />
      <input {...props} className={`${AUTH_INPUT_CLASS} ${className}`} />
    </div>
  )
}

function PasswordInput({
  className = '',
  ...props
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'>) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="group relative">
      <InputIcon d={ICON_LOCK} />
      <input
        {...props}
        type={visible ? 'text' : 'password'}
        className={`${AUTH_INPUT_CLASS} pr-10 ${className}`}
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-pressed={visible}
        className="absolute inset-y-0 right-1.5 my-auto flex h-8 w-8 items-center justify-center rounded-lg border-0 text-steel outline-none ring-0 transition hover:text-ink focus:outline-none focus:ring-0"
      >
        <EyeIcon visible={visible} />
      </button>
    </div>
  )
}

function RepairDroidBadge() {
  return (
    <div
      className="pointer-events-none absolute -top-[58px] right-3 z-20 select-none sm:-top-[88px] sm:right-4"
      aria-hidden
    >
      <img
        src={repairDroidUrl}
        alt=""
        loading="eager"
        className="droid-working h-16 w-auto object-contain drop-shadow-[0_8px_12px_rgba(15,15,20,0.16)] sm:h-24"
      />
    </div>
  )
}

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  const initialResetToken = searchParams.get('reset_token') ?? ''

  const [mode, setMode] = useState<AuthMode>(() => (initialResetToken ? 'reset' : 'signin'))
  const [email, setEmail] = useState(() => localStorage.getItem(REMEMBERED_EMAIL_KEY) ?? '')
  const [rememberEmail, setRememberEmail] = useState(() =>
    Boolean(localStorage.getItem(REMEMBERED_EMAIL_KEY)),
  )
  const [password, setPassword] = useState('')

  const [resetToken, setResetToken] = useState(initialResetToken)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [localError, setLocalError] = useState<string | null>(null)

  const loginMutation = useMutation({
    mutationFn: () => login(email.trim(), password),
    onSuccess: () => {
      if (rememberEmail && email.trim()) {
        localStorage.setItem(REMEMBERED_EMAIL_KEY, email.trim())
      } else {
        localStorage.removeItem(REMEMBERED_EMAIL_KEY)
      }
      queryClient.clear()
      navigate('/dashboard', { replace: true })
    },
  })

  const forgotMutation = useForgotPasswordApiV1AuthForgotPasswordPost({
    mutation: {
      onSuccess: (res) => {
        if (res.status === 200) {
          setNotice(res.data.message)
          setLocalError(null)
        }
      },
    },
  })

  const resetMutation = useResetPasswordApiV1AuthResetPasswordPost({
    mutation: {
      onSuccess: (res) => {
        if (res.status !== 200) return
        setNotice(res.data.message)
        setLocalError(null)
        setResetToken('')
        setNewPassword('')
        setConfirmPassword('')
        setPassword('')
        setSearchParams({})
        setMode('signin')
      },
    },
  })

  if (!loading && user) return <Navigate to="/dashboard" replace />

  function switchMode(next: AuthMode) {
    setMode(next)
    setLocalError(null)
    if (next !== 'signin') setNotice(null)
    loginMutation.reset()
    forgotMutation.reset()
    resetMutation.reset()
  }

  function handleResetSubmit(e: FormEvent) {
    e.preventDefault()
    setLocalError(null)
    if (newPassword !== confirmPassword) {
      setLocalError('New password and confirmation do not match.')
      return
    }
    resetMutation.mutate({
      data: { token: resetToken.trim(), new_password: newPassword },
    })
  }

  return (
    <div className="flex min-h-svh bg-white">
      {/* -------------------------------------------------- animated left brand */}
      <aside className="relative hidden w-[36%] max-w-xl overflow-hidden bg-[#0c0d10] md:flex xl:w-[40%]">
        <div className="hero-grid hero-grid-animated absolute inset-0 opacity-80" aria-hidden />
        <div
          className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_24%_75%,rgb(179_20_27/0.48),transparent_58%)]"
          aria-hidden
        />
        <div
          className="auth-orb-1 pointer-events-none absolute -right-20 top-10 h-72 w-72 rounded-full bg-[#b3141b]/30 blur-3xl"
          aria-hidden
        />
        <div
          className="auth-orb-2 pointer-events-none absolute bottom-12 left-8 h-64 w-64 rounded-full bg-slate-400/10 blur-3xl"
          aria-hidden
        />

        <div className="relative flex h-full w-full flex-col justify-between p-6 lg:p-7 xl:p-10">
          <Link to="/" className="anim-fade-up inline-flex items-center">
            <Logo
              tone="dark"
              markClass="h-10 w-10"
              textClass="text-xl lg:text-2xl"
              tagline="Industrial Products &amp; Services"
              taglineClass="text-[11px] text-white/45"
            />
          </Link>

          <div className="my-auto py-6">
            <span className="anim-fade-up inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/70">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Enterprise Operations Suite
            </span>
            <h1 className="anim-fade-up delay-1 mt-4 max-w-md text-3xl font-extrabold leading-tight text-white xl:text-4xl">
              The whole project,{' '}
              <span className="anim-gradient-pan bg-gradient-to-r from-[#ef3b3f] to-[#ff8589] bg-clip-text text-transparent">
                one thread.
              </span>
            </h1>
            <ul className="mt-7 space-y-3">
              {[
                'Versioned quotations with exact peso math',
                'Released BOMs that supersede prior revisions',
                'COC & WAC certificates with photo annexes',
                'Progress billing, retention & AR ledger tracking',
              ].map((line, i) => (
                <li
                  key={line}
                  className={`anim-fade-up delay-${i + 2} flex items-center gap-3 text-xs text-white/70 lg:text-sm`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#b3141b]/35 text-[#ff9396] ring-1 ring-[#ef3b3f]/30">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-3 w-3"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={3}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3">
            <div className="anim-fade-up delay-5 grid grid-cols-3 gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-sm">
              {[
                ['Argon2id', 'Password hashing'],
                ['Rotating JWT', 'Session security'],
                ['Live SSE', 'Audit & sync'],
              ].map(([title, sub]) => (
                <div key={title}>
                  <div className="font-mono text-[11px] font-bold text-white">{title}</div>
                  <div className="mt-0.5 text-[10px] text-white/45">{sub}</div>
                </div>
              ))}
            </div>

            <div className="anim-fade delay-6 text-xs text-white/35">
              © 2026 Metal-Pro · Industrial Products and Services
            </div>
          </div>
        </div>
      </aside>

      {/* --------------------------- white workspace: mascot + auth form card */}
      <main className="relative flex flex-1 items-center justify-center overflow-hidden bg-white p-3.5 sm:p-8">
        <div
          className="auth-orb-1 pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-[#b3141b]/[0.05] blur-3xl"
          aria-hidden
        />
        <div
          className="auth-orb-2 pointer-events-none absolute -bottom-24 -left-20 h-80 w-80 rounded-full bg-slate-400/[0.08] blur-3xl"
          aria-hidden
        />

        <div className="relative z-10 flex w-full max-w-4xl items-center justify-center gap-1 xl:gap-2">
          {/* Thumbs-up Metal-Pro engineer mascot standing cleanly in the white area beside the form */}
          <div className="anim-fade-up hidden shrink-0 flex-col items-center xl:flex">
            <div className="relative flex items-end justify-center">
              <div
                className="pointer-events-none absolute bottom-1 h-4 w-44 rounded-full bg-black/10 blur-md"
                aria-hidden
              />
              <img
                src={mascotUrl}
                alt="Metal-Pro Engineer Mascot"
                loading="eager"
                className="pointer-events-none relative h-[410px] w-auto select-none object-contain mix-blend-multiply xl:h-[460px]"
              />
            </div>
          </div>

          <div className="mt-12 w-full max-w-md sm:mt-16 md:mt-0 xl:-ml-4">
            {/* Compact header for mobile screens below md */}
            <div className="anim-fade-up mb-11 flex items-center justify-center gap-3 sm:mb-16 md:hidden">
              <Logo
                tone="light"
                markClass="h-9 w-9"
                textClass="text-xl"
                tagline="Industrial Products &amp; Services"
                taglineClass="text-xs text-steel"
              />
            </div>

            <div className="anim-scale-in relative overflow-visible rounded-2xl border border-line/70 bg-white p-5 shadow-[0_24px_60px_-22px_rgba(15,15,20,0.18)] sm:p-8">
              <RepairDroidBadge />

              {/* Header badge */}
              <div className="mb-4 flex items-center">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-label px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] text-steel">
                  <svg
                    viewBox="0 0 24 24"
                    className="h-3 w-3 text-brand"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    {ICON_LOCK}
                  </svg>
                  {mode === 'signin'
                    ? 'Authorized Staff Sign-In'
                    : mode === 'forgot'
                      ? 'Account Recovery'
                      : 'Set New Password'}
                </span>
              </div>

            {notice && (
              <div
                role="status"
                className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-900"
              >
                {notice}
              </div>
            )}

            {/* -------------------------------------------------- mode: sign in */}
            {mode === 'signin' && (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault()
                  loginMutation.mutate()
                }}
              >
                <div>
                  <h2 className="text-xl font-extrabold tracking-tight text-ink sm:text-[22px]">
                    Greetings from Metal Pro System!
                  </h2>
                  <p className="mt-1 text-sm text-steel">
                    Sign in to access METAL-PRO projects, billing &amp; certificates.
                  </p>
                </div>

                <div className="mt-6 space-y-4">
                  <Field label="Work email" required>
                    <IconInput
                      icon={ICON_MAIL}
                      type="email"
                      autoComplete="username"
                      placeholder="name@company.ph"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </Field>

                  <Field label="Password" required>
                    <PasswordInput
                      id="login-password"
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                    />
                  </Field>
                </div>

                {/* Below password input: Remember email + Forgot password? button */}
                <div className="mt-3.5 flex items-center justify-between gap-3">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs text-steel">
                    <input
                      type="checkbox"
                      checked={rememberEmail}
                      onChange={(e) => setRememberEmail(e.target.checked)}
                      className="h-6 w-6 rounded border-line accent-brand"
                    />
                    Remember email
                  </label>

                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="inline-flex min-h-[24px] items-center text-xs font-semibold text-brand transition hover:text-brand-dark hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>

                {loginMutation.error && (
                  <p className="anim-fade-up mt-4 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2.5 text-xs font-medium text-brand">
                    {loginMutation.error instanceof ApiError
                      ? loginMutation.error.message
                      : 'Login failed — check your connection.'}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loginMutation.isPending}
                  className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-brand/20 transition hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {loginMutation.isPending ? (
                    'Signing in…'
                  ) : (
                    <>
                      <span>Sign in to workspace</span>
                      <svg
                        viewBox="0 0 24 24"
                        className="h-4 w-4"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth={2}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        aria-hidden
                      >
                        <path d="M5 12h14M13 6l6 6-6 6" />
                      </svg>
                    </>
                  )}
                </button>

                <div className="mt-5 border-t border-line/50 pt-3.5 text-center text-[11px] text-steel/80">
                  Protected by Argon2id encryption &amp; role-based access control
                </div>
              </form>
            )}

            {/* ------------------------------------------ mode: forgot password */}
            {mode === 'forgot' && (
              <form
                onSubmit={(e: FormEvent) => {
                  e.preventDefault()
                  forgotMutation.mutate({ data: { email: email.trim() } })
                }}
              >
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-ink">
                    Reset your password
                  </h2>
                  <p className="mt-1 text-sm text-steel">
                    Enter your registered work email to receive a 15-minute password recovery link
                    when SMTP is enabled, or paste a token issued by your administrator.
                  </p>
                </div>

                <div className="mt-6 space-y-4">
                  <Field label="Work email" required>
                    <IconInput
                      icon={ICON_MAIL}
                      type="email"
                      autoComplete="username"
                      placeholder="name@company.ph"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </Field>
                </div>

                {forgotMutation.error && (
                  <p className="mt-4 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2.5 text-xs font-medium text-brand">
                    {forgotMutation.error instanceof ApiError
                      ? forgotMutation.error.message
                      : 'Could not submit reset request.'}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={forgotMutation.isPending}
                  className="mt-6 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-brand/20 transition hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {forgotMutation.isPending ? 'Submitting request…' : 'Request password reset'}
                </button>

                <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-4 text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="inline-flex min-h-[24px] items-center font-semibold text-steel transition hover:text-ink"
                  >
                    ← Back to sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="inline-flex min-h-[24px] items-center font-semibold text-brand transition hover:underline"
                  >
                    Have a reset token?
                  </button>
                </div>
              </form>
            )}

            {/* ------------------------------------------- mode: reset password */}
            {mode === 'reset' && (
              <form onSubmit={handleResetSubmit}>
                <div>
                  <h2 className="text-2xl font-extrabold tracking-tight text-ink">
                    Create a new password
                  </h2>
                  <p className="mt-1 text-sm text-steel">
                    Enter your single-use recovery token and choose a password of at least 8
                    characters.
                  </p>
                </div>

                <div className="mt-6 space-y-4">
                  <Field label="Reset token" required>
                    <IconInput
                      icon={ICON_KEY}
                      className="font-mono text-xs"
                      value={resetToken}
                      onChange={(e) => setResetToken(e.target.value)}
                      placeholder="Paste single-use recovery token"
                      required
                      minLength={10}
                    />
                  </Field>

                  <Field label="New password" required>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="Minimum 8 characters"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      required
                      minLength={8}
                    />
                  </Field>

                  <Field label="Confirm password" required>
                    <PasswordInput
                      autoComplete="new-password"
                      placeholder="Re-enter new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      minLength={8}
                    />
                  </Field>
                </div>

                {(localError || resetMutation.error) && (
                  <p className="mt-4 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2.5 text-xs font-medium text-brand">
                    {localError ??
                      (resetMutation.error instanceof ApiError
                        ? resetMutation.error.message
                        : 'Could not update password.')}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={resetMutation.isPending}
                  className="mt-6 w-full rounded-xl bg-brand px-4 py-2.5 text-sm font-bold text-white shadow-md shadow-brand/20 transition hover:bg-brand-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  {resetMutation.isPending ? 'Updating password…' : 'Update password'}
                </button>

                <div className="mt-5 flex items-center justify-between border-t border-line/60 pt-4 text-xs">
                  <button
                    type="button"
                    onClick={() => switchMode('signin')}
                    className="inline-flex min-h-[24px] items-center font-semibold text-steel transition hover:text-ink"
                  >
                    ← Back to sign in
                  </button>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="inline-flex min-h-[24px] items-center font-semibold text-brand transition hover:underline"
                  >
                    Request a new token
                  </button>
                </div>
              </form>
            )}
          </div>

          <p className="anim-fade-up delay-4 mt-5 text-center text-xs">
            <Link
              to="/"
              className="inline-flex min-h-[24px] items-center font-medium text-steel transition hover:text-brand"
            >
              ← Back to METAL-PRO overview
            </Link>
          </p>
        </div>
        </div>
      </main>
    </div>
  )
}
