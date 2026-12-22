/**
 * Application error boundary (audit F7 — UPGRADE_PLAN Phase 5).
 *
 * A thrown render used to unwind the entire React tree into a blank white
 * screen: no feedback, no recovery, no logs in front of the user. This
 * boundary catches render errors below it and swaps in a recoverable card;
 * `RouteErrorFallback` does the same for router-level failures through the
 * route's `errorElement`.
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'
import { isRouteErrorResponse, useRouteError } from 'react-router-dom'

import { Button } from '../shared/ui/form-controls'

interface BoundaryState {
  error: Error | null
}

/** Human-readable message for any thrown value. */
function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string' && error) return error
  return 'An unexpected error occurred.'
}

/** The branded fallback card — shared by the boundary and route errors. */
export function ErrorFallback({ error, title }: { error: unknown; title?: string }) {
  return (
    <div
      role="alert"
      className="flex min-h-[60vh] items-center justify-center px-4 py-10"
    >
      <div className="tech-card w-full max-w-lg rounded-2xl border border-line/60 bg-white p-6 text-center shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <span
          className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-brand-light"
          aria-hidden
        >
          <span className="h-2.5 w-2.5 rounded-full bg-brand" />
        </span>
        <h1 className="font-mono text-xs font-bold uppercase tracking-[0.14em] text-brand">
          {title ?? 'Something went wrong'}
        </h1>
        <p className="mt-2 break-words text-sm font-medium text-ink">{errorText(error)}</p>
        <p className="mt-1.5 text-xs text-steel">
          The rest of the app is still running — reload to try this screen again.
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button onClick={() => window.location.reload()}>Reload</Button>
          <Button variant="secondary" onClick={() => window.location.assign('/dashboard')}>
            Go to dashboard
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Catches render errors anywhere in the tree (mounted in main.tsx). */
export class AppErrorBoundary extends Component<{ children: ReactNode }, BoundaryState> {
  state: BoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    // Full stack for support; the user only ever sees the fallback card.
    console.error('Unhandled UI error:', error, info.componentStack)
  }

  render() {
    if (this.state.error) return <ErrorFallback error={this.state.error} />
    return this.props.children
  }
}

/** Route-level `errorElement` — loader/render failures inside the router. */
export function RouteErrorFallback() {
  const error = useRouteError()
  const title = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : 'This page failed to load'
  return <ErrorFallback error={error} title={title} />
}
