import type { ReactNode } from 'react'

/**
 * Status badge keyed by the backend enums. Colors are semantic, not per-module,
 * so `draft` looks the same on a quotation and a billing.
 */

type Tone = 'grey' | 'blue' | 'amber' | 'green' | 'red' | 'purple'

const TONES: Record<Tone, string> = {
  grey: 'bg-label text-steel border-line',
  blue: 'bg-blue-50 text-blue-700 border-blue-200',
  amber: 'bg-amber-50 text-amber-700 border-amber-200',
  green: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  red: 'bg-brand-light text-brand border-brand/30',
  purple: 'bg-purple-50 text-purple-700 border-purple-200',
}

const STATUS_TONE: Record<string, Tone> = {
  // project lifecycle
  inquiry: 'grey',
  quoting: 'blue',
  awarded: 'purple',
  in_progress: 'blue',
  completed: 'green',
  cancelled: 'red',
  // quotation
  draft: 'grey',
  sent: 'blue',
  accepted: 'green',
  rejected: 'red',
  expired: 'amber',
  superseded: 'grey',
  // certificates + billing
  issued: 'blue',
  signed: 'green',
  void: 'red',
  approved: 'green',
  // bom
  released: 'green',
}

const LABELS: Record<string, string> = {
  in_progress: 'In progress',
  sales_estimator: 'Sales / Estimator',
  project_manager: 'Project Manager',
}

export function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_TONE[status] ?? 'grey'
  const label = LABELS[status] ?? status.replace(/_/g, ' ')
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider ${TONES[tone]}`}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70" aria-hidden />
      {label}
    </span>
  )
}

export function Badge({ children, tone = 'grey' }: { children: ReactNode; tone?: Tone }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {children}
    </span>
  )
}
