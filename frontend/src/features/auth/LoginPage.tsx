import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { ApiError } from '../../shared/lib/api'
import { Button, Field, inputClass } from '../../shared/ui/form-controls'
import { Logo } from '../../shared/ui/Logo'
import { useAuth } from './auth'

/**
 * Dev-only demo hint. The value lives in frontend/.env.local (gitignored) —
 * never in source, and never shown in a production build.
 */
const DEMO_PASSWORD = import.meta.env.VITE_DEMO_PASSWORD as string | undefined

export function LoginPage() {
  const { user, loading, login } = useAuth()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  const mutation = useMutation({
    mutationFn: () => login(email, password),
    onSuccess: () => {
      queryClient.clear() // no stale data from a previous session
      navigate('/dashboard', { replace: true })
    },
  })

  // Already signed in (e.g. reload on /login) — go to the dashboard.
  if (!loading && user) return <Navigate to="/dashboard" replace />

  return (
    <div className="flex min-h-svh bg-[#e9e9ec]">
      {/* -------------------------------------------------- brand panel */}
      <aside className="relative hidden w-[46%] max-w-xl overflow-hidden bg-[#0e0f12] lg:block">
        <div className="hero-grid absolute inset-0" aria-hidden />
        <div
          className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_20%_80%,rgb(179_20_27/0.45),transparent_55%)]"
          aria-hidden
        />
        <div
          className="anim-float absolute -right-16 top-16 h-64 w-64 rounded-full bg-[#b3141b]/30 blur-3xl"
          aria-hidden
        />
        <svg
          viewBox="0 0 200 200"
          className="anim-spin-slow absolute -bottom-24 -left-24 h-80 w-80 opacity-30"
          aria-hidden
        >
          <circle
            cx="100"
            cy="100"
            r="92"
            fill="none"
            stroke="#b3141b"
            strokeWidth="1.2"
            strokeDasharray="4 10"
          />
        </svg>

        <div className="relative flex h-full flex-col justify-between p-10">
          <Link to="/" className="anim-fade-up flex items-center">
            <Logo
              tone="dark"
              markClass="h-11 w-11"
              textClass="text-2xl"
              tagline="Industrial Products &amp; Services"
              taglineClass="text-xs text-white/45"
            />
          </Link>

          <div>
            <h1 className="anim-fade-up delay-1 max-w-md text-3xl font-extrabold leading-tight text-white xl:text-4xl">
              The whole project,{' '}
              <span className="bg-gradient-to-r from-[#ef3b3f] to-[#ff7b80] bg-clip-text text-transparent anim-gradient-pan">
                one thread.
              </span>
            </h1>
            <ul className="mt-8 space-y-3.5">
              {[
                'Versioned quotations with exact peso math',
                'Released BOMs that supersede the rest',
                'COC & WAC certificates with photo annexes',
                'Progress billing, retention and payments',
              ].map((line, i) => (
                <li
                  key={line}
                  className={`anim-fade-up delay-${i + 2} flex items-center gap-3 text-sm text-white/65`}
                >
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#b3141b]/30 text-[#ff8b8f]">
                    <svg viewBox="0 0 24 24" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
                      <path d="m5 13 4 4L19 7" />
                    </svg>
                  </span>
                  {line}
                </li>
              ))}
            </ul>
          </div>

          <div className="anim-fade delay-6 text-xs text-white/35">
            © 2026 Metal-Pro · Industrial Products and Services
          </div>
        </div>
      </aside>

      {/* --------------------------------------------------- form panel */}
      <main className="flex flex-1 items-center justify-center p-5">
        <div className="w-full max-w-sm">
          <div className="anim-fade-up mb-7 lg:hidden">
            <Link to="/" className="flex items-center">
              <Logo
                tone="light"
                stacked
                markClass="h-9 w-9"
                textClass="text-xl"
                tagline="Industrial Products &amp; Services"
                taglineClass="text-xs text-steel"
              />
            </Link>
          </div>

          <form
            className="anim-scale-in rounded-2xl border border-line/70 bg-white p-7 shadow-[0_18px_40px_-24px_rgba(15,15,20,0.35)]"
            onSubmit={(e: FormEvent) => {
              e.preventDefault()
              mutation.mutate()
            }}
          >
            <div className="anim-fade-up delay-1">
              <h2 className="text-xl font-bold tracking-tight text-ink">Welcome back</h2>
              <p className="mt-1 text-sm text-steel">
                Sign in to the METAL-PRO suite.
              </p>
            </div>

            <div className="anim-fade-up delay-2 mt-5 space-y-3">
              <Field label="Email" required>
                <input
                  className={inputClass}
                  type="email"
                  autoComplete="username"
                  placeholder="admin@metalpro.ph"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </Field>
              <Field label="Password" required>
                <input
                  className={inputClass}
                  type="password"
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </Field>
            </div>

            {mutation.error && (
              <p className="anim-fade-up mt-4 rounded-lg border border-brand/30 bg-brand-light px-3 py-2 text-sm text-brand">
                {mutation.error instanceof ApiError
                  ? mutation.error.message
                  : 'Login failed — check your connection.'}
              </p>
            )}

            <div className="anim-fade-up delay-3 mt-5 [&>button]:w-full">
              <Button type="submit" disabled={mutation.isPending}>
                {mutation.isPending ? 'Signing in…' : 'Sign in'}
              </Button>
            </div>

            <p className="anim-fade-up delay-4 mt-5 border-t border-line/60 pt-4 text-center text-xs text-steel">
              Demo: <span className="font-mono font-semibold text-ink">admin@metalpro.ph</span>
              {import.meta.env.DEV && DEMO_PASSWORD && (
                <>
                  {' '}
                  ·{' '}
                  <span className="font-mono font-semibold text-ink">{DEMO_PASSWORD}</span>
                </>
              )}
            </p>
          </form>

          <p className="anim-fade-up delay-5 mt-5 text-center text-xs">
            <Link to="/" className="text-steel transition hover:text-brand">
              ← Back to home
            </Link>
          </p>
        </div>
      </main>
    </div>
  )
}
