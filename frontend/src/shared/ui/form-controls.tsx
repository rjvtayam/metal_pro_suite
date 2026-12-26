import type { ReactNode, Ref } from 'react'

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle?: string
  actions?: ReactNode
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-ink">{title}</h1>
        {subtitle && <p className="mt-0.5 text-sm text-steel">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  )
}

export function Button({
  children,
  onClick,
  variant = 'primary',
  type = 'button',
  disabled = false,
  title,
  ref,
}: {
  children: ReactNode
  onClick?: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  type?: 'button' | 'submit'
  disabled?: boolean
  title?: string
  /** React 19 passes refs as plain props — used by ConfirmDialog's focus trap. */
  ref?: Ref<HTMLButtonElement>
}) {
  const styles = {
    primary: 'bg-brand text-white hover:bg-brand-dark',
    secondary: 'bg-white text-ink border border-line hover:bg-label',
    danger: 'bg-white text-brand border border-brand/40 hover:bg-brand-light',
  }
  return (
    <button
      ref={ref}
      type={type}
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded px-2.5 py-1 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:px-3 sm:py-1.5 sm:text-sm ${styles[variant]}`}
    >
      {children}
    </button>
  )
}

export function Field({
  label,
  children,
  error,
  required,
}: {
  label: string
  children: ReactNode
  error?: string
  required?: boolean
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-steel">
        {label}
        {required && <span className="text-brand"> *</span>}
      </span>
      {children}
      {error && <span className="mt-1 block text-xs text-brand">{error}</span>}
    </label>
  )
}

export const inputClass =
  'w-full rounded border border-line bg-white px-2 py-1 text-xs text-ink outline-none focus:border-brand focus:ring-1 focus:ring-brand/30 sm:px-2.5 sm:py-1.5 sm:text-sm'
