import type { ReactNode } from 'react'

/** Thin line-icon wrapper shared by every panel header. */
export function Icon({ d, className = 'h-4 w-4' }: { d: ReactNode; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      {d}
    </svg>
  )
}

/** Monospace micro-chip used for panel metadata. */
export function Chip({
  children,
  className = '',
  dark = false,
}: {
  children: ReactNode
  className?: string
  /** chip on a dark surface (HUD chart panels) */
  dark?: boolean
}) {
  return (
    <span
      className={`rounded-full px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.12em] ${
        dark ? 'bg-white/10 text-white/55' : 'bg-label text-steel'
      } ${className}`}
    >
      {children}
    </span>
  )
}

/** Icon-tile + title (+ optional right slot) heading shared by all cards. */
export function PanelHead({
  icon,
  title,
  right,
  dark = false,
}: {
  icon: ReactNode
  title: string
  right?: ReactNode
  /** heading on a dark surface (HUD chart panels) */
  dark?: boolean
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition group-hover:bg-brand-light group-hover:text-brand ${
            dark ? 'bg-white/10 text-white/70' : 'bg-label text-steel'
          }`}
        >
          <Icon d={icon} />
        </span>
        <h2
          className={`truncate text-[13px] font-bold uppercase tracking-wider ${
            dark ? 'text-white' : 'text-ink'
          }`}
        >
          {title}
        </h2>
      </span>
      {right}
    </div>
  )
}

/**
 * Interactive mono filter pill with an optional count badge — the filter
 * language shared by the register cards (COC, BOM, WAC …).
 */
export function FilterChip({
  active,
  count,
  onClick,
  children,
}: {
  active: boolean
  count?: number
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.1em] transition-colors ${
        active
          ? 'border-brand bg-brand text-white shadow-sm'
          : count === 0
            ? 'border-line bg-white text-steel/50 hover:border-brand/40 hover:text-brand'
            : 'border-line bg-white text-steel hover:border-brand hover:text-brand'
      }`}
    >
      {children}
      {count !== undefined && (
        <span
          className={`rounded-full px-1.5 py-px text-[9px] tabular-nums ${
            active ? 'bg-white/20 text-white' : 'bg-label text-steel/80'
          }`}
        >
          {count}
        </span>
      )}
    </button>
  )
}

const STAT_TONES = {
  red: { accent: 'from-[#b3141b] to-[#ef3b3f]', dot: 'bg-[#ef3b3f]' },
  amber: { accent: 'from-amber-500 to-orange-400', dot: 'bg-amber-500' },
  green: { accent: 'from-emerald-600 to-teal-400', dot: 'bg-emerald-500' },
  blue: { accent: 'from-blue-600 to-sky-400', dot: 'bg-blue-500' },
  steel: { accent: 'from-slate-500 to-slate-300', dot: 'bg-slate-400' },
} as const

export type StatTone = keyof typeof STAT_TONES

/**
 * Compact dashboard-style stat tile: gradient hairline, big tabular value,
 * tone dot. Hover feedback is light/colour only — the tile never moves.
 */
export function StatTile({
  label,
  value,
  tone = 'red',
  delay,
  loading = false,
  className = '',
}: {
  label: string
  value: ReactNode
  tone?: StatTone
  /** 1–8 → staggered entrance (70 ms steps, .delay-1 … .delay-8). */
  delay?: number
  loading?: boolean
  className?: string
}) {
  const t = STAT_TONES[tone]
  return (
    <div
      className={`tech-card anim-fade-up relative overflow-hidden rounded-2xl border border-line/60 bg-white p-4 shadow-[0_1px_3px_rgba(15,15,20,0.06)] ${
        delay ? `delay-${delay}` : ''
      } ${className}`}
    >
      <span className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${t.accent}`} aria-hidden />
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-steel">
            {label}
          </div>
          <div className="mt-2 text-2xl font-extrabold leading-none tracking-tight text-ink tabular-nums">
            {loading ? <span className="skeleton inline-block h-7 w-14 rounded" /> : value}
          </div>
        </div>
        <span className={`h-2 w-2 shrink-0 rounded-full ${t.dot}`} aria-hidden />
      </div>
    </div>
  )
}
