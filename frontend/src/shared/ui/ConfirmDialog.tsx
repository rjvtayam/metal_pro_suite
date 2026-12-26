import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button } from './form-controls'

/**
 * Shared confirmation modal — the styled replacement for `window.confirm` on
 * destructive record actions (docs/SOFT_DELETE_PLAN.md §4.4).
 *
 * - Escape and backdrop click cancel, but never while `busy` (a mutation is
 *   in flight — closing would strand the result).
 * - Focus lands on **Cancel**, so the destructive confirm is never the
 *   default action for keyboard users.
 * - `error` keeps the dialog open on a failed mutation (e.g. the D2 409) and
 *   explains why the record is locked instead of silently closing.
 * - `confirmPhrase` adds a type-to-confirm gate (the bin's "Delete forever"):
 *   the confirm button stays disabled until the phrase is typed exactly, and
 *   the input resets every time the dialog opens.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'danger',
  busy = false,
  error = null,
  confirmPhrase,
  onConfirm,
  onCancel,
}: {
  open: boolean
  title: string
  message: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  /** danger paints the header strip red and the confirm button brand-solid. */
  variant?: 'danger' | 'primary'
  busy?: boolean
  error?: string | null
  /** When set, the user must type this exact phrase before confirming. */
  confirmPhrase?: string
  onConfirm: () => void
  onCancel: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const [typed, setTyped] = useState('')

  // Fresh input every time the dialog (re)opens — render-phase adjustment
  // (React's "storing information from previous renders" pattern), not an
  // effect, so there is no extra committed render with stale text.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    setTyped('')
  }

  useEffect(() => {
    if (!open) return
    cancelRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onCancel])

  if (!open) return null

  const phraseOk = !confirmPhrase || typed === confirmPhrase
  const confirmClass =
    variant === 'danger'
      ? 'bg-brand text-white hover:bg-brand-dark'
      : 'bg-ink text-white hover:bg-black'

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/45 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        // never let the click reach a parent overlay (e.g. the client drawer)
        e.stopPropagation()
        if (!busy) onCancel()
      }}
      role="presentation"
    >
      <div
        className="anim-rise w-full max-w-md overflow-hidden rounded-2xl border border-line/70 bg-white shadow-2xl"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-dialog-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 ${variant === 'danger' ? 'bg-brand-light/60' : 'bg-label/60'}`}
        >
          <h2 id="confirm-dialog-title" className="text-sm font-bold text-ink">
            {title}
          </h2>
        </div>

        <div className="px-5 py-4 text-sm leading-relaxed text-steel">{message}</div>

        {confirmPhrase && (
          <div className="px-5 pb-4">
            <label
              htmlFor="confirm-phrase"
              className="mb-1 block text-xs font-semibold uppercase tracking-wide text-steel"
            >
              Type {confirmPhrase} to confirm
            </label>
            <input
              id="confirm-phrase"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              className="h-10 w-full rounded-lg border border-line px-3 font-mono text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/25"
            />
          </div>
        )}

        {error && (
          <p className="mx-5 mb-4 rounded-xl border border-brand/30 bg-brand-light px-3.5 py-2 text-xs font-medium text-brand">
            {error}
          </p>
        )}

        <div className="flex justify-end gap-2 px-5 pb-4">
          <Button variant="secondary" onClick={onCancel} disabled={busy} ref={cancelRef}>
            {cancelLabel}
          </Button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || !phraseOk}
            className={`rounded px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${confirmClass}`}
          >
            {busy ? 'Working…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
