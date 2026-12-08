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

/** Icon-tile + title (+ optional subtitle and right slot) heading shared by all cards. */
export function PanelHead({
  icon,
  title,
  subtitle,
  right,
  dark = false,
}: {
  icon: ReactNode
  title: string
  subtitle?: string
  right?: ReactNode
  /** heading on a dark surface (HUD chart panels) */
  dark?: boolean
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition group-hover:bg-brand-light group-hover:text-brand ${
            dark ? 'bg-white/10 text-white/75' : 'bg-label text-steel'
          }`}
        >
          <Icon d={icon} />
        </span>
        <span className="min-w-0">
          <h2
            className={`truncate text-[13px] font-bold uppercase tracking-wider ${
              dark ? 'text-white' : 'text-ink'
            }`}
          >
            {title}
          </h2>
          {subtitle && (
            <p
              className={`truncate text-[11px] leading-tight ${
                dark ? 'text-white/45' : 'text-steel'
              }`}
            >
              {subtitle}
            </p>
          )}
        </span>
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
  red: {
    accent: 'from-[#b3141b] to-[#ef3b3f]',
    dot: 'bg-[#ef3b3f]',
    iconBg: 'border-[#b3141b]/15 bg-[#f8e9ea]/70 text-[#b3141b]',
    pill: 'border-[#b3141b]/15 bg-[#f8e9ea]/80 text-[#b3141b]',
  },
  amber: {
    accent: 'from-amber-500 to-orange-400',
    dot: 'bg-amber-500',
    iconBg: 'border-amber-500/20 bg-amber-50/80 text-amber-700',
    pill: 'border-amber-500/20 bg-amber-50 text-amber-700',
  },
  green: {
    accent: 'from-emerald-600 to-teal-400',
    dot: 'bg-emerald-500',
    iconBg: 'border-emerald-500/20 bg-emerald-50/80 text-emerald-700',
    pill: 'border-emerald-500/20 bg-emerald-50 text-emerald-700',
  },
  blue: {
    accent: 'from-blue-600 to-sky-400',
    dot: 'bg-blue-500',
    iconBg: 'border-blue-500/20 bg-blue-50/80 text-blue-700',
    pill: 'border-blue-500/20 bg-blue-50 text-blue-700',
  },
  steel: {
    accent: 'from-slate-500 to-slate-400',
    dot: 'bg-slate-400',
    iconBg: 'border-line/70 bg-[#f4f4f6] text-steel',
    pill: 'border-line/70 bg-[#f4f4f6] text-steel',
  },
} as const

export type StatTone = keyof typeof STAT_TONES

/**
 * Executive KPI stat card: textured tech-card surface without a top stripe,
 * tabular numeral + badge, bordered icon chip, divider line, and continuous
 * gradient tube gauge with a subtle light sweep.
 */
export function StatTile({
  label,
  value,
  tone = 'red',
  delay,
  loading = false,
  icon,
  badge,
  sublabel,
  progressPct,
  className = '',
}: {
  label: string
  value: ReactNode
  tone?: StatTone
  /** 1–8 → staggered entrance (70 ms steps, .delay-1 … .delay-8). */
  delay?: number
  loading?: boolean
  icon?: ReactNode
  badge?: ReactNode
  sublabel?: ReactNode
  progressPct?: number
  className?: string
}) {
  const t = STAT_TONES[tone]
  const clampedPct =
    progressPct !== undefined ? Math.max(0, Math.min(100, Math.round(progressPct))) : undefined
  const hasFooter = sublabel !== undefined || clampedPct !== undefined

  return (
    <div
      className={`tech-card anim-fade-up flex flex-col justify-between overflow-hidden rounded-2xl border border-line/70 bg-white p-5 shadow-[0_2px_6px_rgba(15,15,20,0.05)] ${
        delay ? `delay-${delay}` : ''
      } ${className}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${t.dot}`} aria-hidden />
            <span className="truncate text-[11px] font-bold uppercase tracking-[0.12em] text-steel">
              {label}
            </span>
          </div>
          <div className="mt-2.5 flex flex-wrap items-baseline gap-2.5">
            <div className="text-[26px] font-extrabold leading-none tracking-tight text-ink tabular-nums">
              {loading ? <span className="skeleton inline-block h-7 w-28 rounded" /> : value}
            </div>
            {!loading && badge && (
              <span
                className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold tracking-wide ${t.pill}`}
              >
                {badge}
              </span>
            )}
          </div>
        </div>
        {icon && (
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${t.iconBg}`}
          >
            <Icon d={icon} className="h-4 w-4" />
          </span>
        )}
      </div>

      {hasFooter && (
        <div className="mt-4 border-t border-line/50 pt-3">
          {clampedPct !== undefined && (
            <div
              className="mb-2 h-2 w-full overflow-hidden rounded-full bg-[#eceef2] p-[2px] ring-1 ring-inset ring-black/[0.06]"
              aria-hidden
            >
              {loading ? (
                <div className="skeleton h-full w-1/2 rounded-full" />
              ) : (
                <div
                  className={`sweep-thin relative h-full overflow-hidden rounded-full bg-gradient-to-r transition-[width] duration-500 ${t.accent}`}
                  style={{ width: `${clampedPct}%` }}
                />
              )}
            </div>
          )}
          {sublabel && (
            <div className="truncate text-[11px] font-medium text-steel">
              {loading ? <span className="skeleton inline-block h-3 w-32 rounded" /> : sublabel}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
