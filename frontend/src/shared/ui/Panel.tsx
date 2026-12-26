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

/** Shared futuristic HUD corner/edge chrome used by StatTile & Dashboard cards. */
export function HudDecor({
  tone = 'red',
  dark = false,
}: {
  tone?: StatTone
  dark?: boolean
}) {
  const t = STAT_TONES[tone]
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl" aria-hidden>
      {/* top-right ambient tint + diagonal speed shards */}
      <div
        className={`absolute -right-8 -top-10 h-32 w-48 rounded-full blur-2xl ${
          dark ? 'opacity-20' : 'opacity-65'
        } ${t.halo}`}
      />
      <div
        className={`absolute right-12 -top-2 h-24 w-3 -skew-x-[24deg] ${
          dark ? 'bg-white/[0.03]' : t.shard
        }`}
      />
      <div
        className={`absolute right-6 -top-2 h-28 w-5 -skew-x-[24deg] ${
          dark ? 'bg-white/[0.025]' : t.shardSoft
        }`}
      />

      {/* left beveled telemetry edge rail */}
      <span
        className={`absolute bottom-7 left-0 top-3.5 w-[4px] bg-gradient-to-b ${t.rail}`}
        style={{ clipPath: 'polygon(0 0, 100% 3px, 100% calc(100% - 6px), 0 100%)' }}
      />

      {/* bottom-right micro ticks (////) + chamfered corner wedge */}
      <div className="absolute bottom-1.5 right-14 flex items-center gap-1 opacity-75">
        {[0, 1, 2, 3].map((i) => (
          <span
            key={i}
            className="h-1.5 w-1 -skew-x-[24deg] rounded-[1px]"
            style={{ backgroundColor: t.hex, opacity: 0.28 + i * 0.16 }}
          />
        ))}
      </div>
      <span
        className={`absolute bottom-0 right-0 h-5 w-12 bg-gradient-to-r ${t.accent} opacity-90`}
        style={{ clipPath: 'polygon(22% 100%, 48% 28%, 100% 0, 100% 100%)' }}
      />
    </div>
  )
}

/** Concentric orbital ring badge matching the futuristic HUD medallion style. */
export function OrbitalIcon({
  icon,
  tone = 'red',
  dark = false,
}: {
  icon: ReactNode
  tone?: StatTone
  dark?: boolean
}) {
  const t = STAT_TONES[tone]
  return (
    <span className="relative flex h-8 w-8 shrink-0 items-center justify-center sm:h-10 sm:w-10">
      <svg viewBox="0 0 40 40" className="absolute inset-0 h-full w-full -rotate-45" aria-hidden>
        <circle
          cx="20"
          cy="20"
          r="17.5"
          fill="none"
          stroke={dark ? 'rgba(255,255,255,0.16)' : t.hex}
          strokeOpacity={dark ? 1 : 0.22}
          strokeWidth="1.25"
        />
        <circle
          cx="20"
          cy="20"
          r="17.5"
          fill="none"
          stroke={t.hex}
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray="44 16 14 14"
        />
      </svg>
      <span
        className={`relative flex h-5 w-5 items-center justify-center rounded-full shadow-[0_3px_10px_rgba(15,23,42,0.14)] ring-1 sm:h-7 sm:w-7 ${
          dark
            ? 'bg-[#1c1e24] text-white ring-white/15'
            : `bg-white ${t.text} ring-black/[0.05]`
        }`}
      >
        <Icon d={icon} className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
      </span>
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
  tone = 'red',
  orbital = false,
}: {
  icon: ReactNode
  title: string
  subtitle?: string
  right?: ReactNode
  /** heading on a dark surface (HUD chart panels) */
  dark?: boolean
  tone?: StatTone
  orbital?: boolean
}) {
  const t = STAT_TONES[tone]
  return (
    <div className="relative flex flex-wrap items-center justify-between gap-2 sm:gap-3">
      <span className="flex min-w-0 items-center gap-2 sm:gap-2.5">
        {orbital ? (
          <OrbitalIcon icon={icon} tone={tone} dark={dark} />
        ) : (
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg transition group-hover:bg-brand-light group-hover:text-brand sm:h-8 sm:w-8 ${
              dark ? 'bg-white/10 text-white/75' : 'bg-label text-steel'
            }`}
          >
            <Icon d={icon} />
          </span>
        )}
        {orbital && (
          <span
            className={`h-5 w-px shrink-0 ${dark ? 'bg-white/15' : 'bg-line/70'}`}
            aria-hidden
          />
        )}
        <span className="min-w-0">
          <h2
            className={`truncate text-xs font-extrabold uppercase tracking-wider sm:text-[13px] ${
              dark ? 'text-white' : 'text-ink'
            }`}
          >
            {title}
          </h2>
          {subtitle && (
            <p
              className={`truncate text-[10px] leading-tight sm:text-[11px] ${
                dark ? 'text-white/50' : t.sub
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
      className={`flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[9px] font-bold uppercase tracking-[0.08em] transition-colors sm:gap-1.5 sm:px-3 sm:py-1 sm:text-[10px] sm:tracking-[0.1em] ${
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

const ICON_DEFAULT_STAT = (
  <>
    <path d="M4 18h16" />
    <path d="M7 14v-3M12 14V7M17 14v-5" />
  </>
)

const STAT_TONES = {
  red: {
    hex: '#d0181f',
    accent: 'from-[#b3141b] via-[#ef3b3f] to-[#ff6b6e]',
    rail: 'from-[#b3141b] to-[#ef3b3f]',
    cardBorder: 'border-[#ef3b3f]/25 hover:border-[#ef3b3f]/45',
    cardGlow:
      'shadow-[0_10px_28px_-16px_rgba(179,20,27,0.32),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_32px_-14px_rgba(179,20,27,0.42)]',
    halo: 'bg-rose-200/70',
    shard: 'bg-[#ef3b3f]/[0.06]',
    shardSoft: 'bg-[#ef3b3f]/[0.04]',
    text: 'text-[#b3141b]',
    sub: 'text-steel',
    checkBg: 'bg-[#b3141b]',
    pill: 'border-[#ef3b3f]/25 bg-rose-50/90 text-[#b3141b]',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(239,59,63,0.45)]',
  },
  amber: {
    hex: '#d97706',
    accent: 'from-amber-400 via-amber-500 to-orange-500',
    rail: 'from-amber-400 to-orange-500',
    cardBorder: 'border-amber-400/30 hover:border-amber-500/50',
    cardGlow:
      'shadow-[0_10px_28px_-16px_rgba(217,119,6,0.28),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_32px_-14px_rgba(217,119,6,0.38)]',
    halo: 'bg-amber-200/65',
    shard: 'bg-amber-500/[0.06]',
    shardSoft: 'bg-amber-500/[0.04]',
    text: 'text-amber-600',
    sub: 'text-steel',
    checkBg: 'bg-amber-500',
    pill: 'border-amber-500/25 bg-amber-50/90 text-amber-700',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(245,158,11,0.45)]',
  },
  green: {
    hex: '#059669',
    accent: 'from-emerald-400 via-emerald-500 to-teal-500',
    rail: 'from-emerald-400 to-teal-500',
    cardBorder: 'border-emerald-400/30 hover:border-emerald-500/50',
    cardGlow:
      'shadow-[0_10px_28px_-16px_rgba(5,150,105,0.28),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_32px_-14px_rgba(5,150,105,0.38)]',
    halo: 'bg-emerald-200/65',
    shard: 'bg-emerald-500/[0.06]',
    shardSoft: 'bg-emerald-500/[0.04]',
    text: 'text-emerald-600',
    sub: 'text-steel',
    checkBg: 'bg-emerald-600',
    pill: 'border-emerald-500/25 bg-emerald-50/90 text-emerald-700',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(16,185,129,0.45)]',
  },
  blue: {
    hex: '#2563eb',
    accent: 'from-sky-400 via-blue-600 to-indigo-600',
    rail: 'from-sky-400 to-blue-600',
    cardBorder: 'border-blue-400/30 hover:border-blue-500/50',
    cardGlow:
      'shadow-[0_10px_28px_-16px_rgba(37,99,235,0.3),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_32px_-14px_rgba(37,99,235,0.4)]',
    halo: 'bg-sky-200/75',
    shard: 'bg-blue-500/[0.06]',
    shardSoft: 'bg-blue-500/[0.04]',
    text: 'text-blue-600',
    sub: 'text-steel',
    checkBg: 'bg-blue-600',
    pill: 'border-blue-500/25 bg-blue-50/90 text-blue-700',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(37,99,235,0.45)]',
  },
  indigo: {
    hex: '#4f46e5',
    accent: 'from-indigo-400 via-indigo-600 to-violet-600',
    rail: 'from-indigo-400 to-violet-600',
    cardBorder: 'border-indigo-400/30 hover:border-indigo-500/50',
    cardGlow:
      'shadow-[0_10px_28px_-16px_rgba(79,70,229,0.28),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_32px_-14px_rgba(79,70,229,0.38)]',
    halo: 'bg-indigo-200/70',
    shard: 'bg-indigo-500/[0.06]',
    shardSoft: 'bg-indigo-500/[0.04]',
    text: 'text-indigo-600',
    sub: 'text-steel',
    checkBg: 'bg-indigo-600',
    pill: 'border-indigo-500/25 bg-indigo-50/90 text-indigo-700',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(99,102,241,0.45)]',
  },
  steel: {
    hex: '#475569',
    accent: 'from-slate-400 via-slate-500 to-slate-600',
    rail: 'from-slate-400 to-slate-600',
    cardBorder: 'border-slate-300/80 hover:border-slate-400',
    cardGlow:
      'shadow-[0_10px_24px_-16px_rgba(71,85,105,0.22),0_2px_6px_rgba(15,23,42,0.05)] hover:shadow-[0_14px_28px_-14px_rgba(71,85,105,0.3)]',
    halo: 'bg-slate-200/70',
    shard: 'bg-slate-500/[0.05]',
    shardSoft: 'bg-slate-500/[0.03]',
    text: 'text-slate-600',
    sub: 'text-steel',
    checkBg: 'bg-slate-600',
    pill: 'border-slate-300/80 bg-slate-100/90 text-slate-700',
    barShadow: 'shadow-[0_2px_8px_-1px_rgba(100,116,139,0.35)]',
  },
} as const

export type StatTone = keyof typeof STAT_TONES

export interface StatComparisonChip {
  label: string
  trend?: 'up' | 'down' | 'neutral'
}

/**
 * Futuristic HUD stat tile: frosted bright-white surface, left beveled
 * accent spine, top-right orbital ring icon, chamfered bottom-right corner
 * ticks, pill check badge, glowing gradient tube bar, and shield footer.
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
  comparisonChip,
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
  comparisonChip?: StatComparisonChip
  progressPct?: number
  className?: string
}) {
  const t = STAT_TONES[tone]
  const tileIcon = icon ?? ICON_DEFAULT_STAT
  const clampedPct =
    progressPct !== undefined ? Math.max(0, Math.min(100, Math.round(progressPct))) : undefined
  const hasFooter = sublabel !== undefined || clampedPct !== undefined

  return (
    <div
      className={`anim-fade-up relative flex flex-col justify-between overflow-hidden rounded-xl border bg-gradient-to-br from-white via-white to-[#f6f9ff] p-3 transition-all duration-200 sm:rounded-2xl sm:p-5 ${t.cardBorder} ${t.cardGlow} ${
        delay ? `delay-${delay}` : ''
      } ${className}`}
    >
      <HudDecor tone={tone} />

      <div className="relative flex items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 sm:gap-2">
            <span className={`shrink-0 ${t.text}`}>
              <Icon d={tileIcon} className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </span>
            <span className="h-3 w-px shrink-0 bg-line/70 sm:h-3.5" aria-hidden />
            <span className="truncate text-[9.5px] font-extrabold uppercase tracking-[0.08em] text-ink/90 sm:text-[11px] sm:tracking-[0.12em]">
              {label}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 sm:mt-3 sm:gap-2.5">
            <div className="text-base font-black leading-none tracking-tight text-ink tabular-nums sm:text-[26px]">
              {loading ? (
                <span className="skeleton inline-block h-5 w-20 rounded sm:h-7 sm:w-28" />
              ) : (
                value
              )}
            </div>
            {!loading && badge && (
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[9px] font-bold tracking-wide sm:gap-1.5 sm:px-2.5 sm:text-[10.5px] ${t.pill}`}
              >
                <span
                  className={`flex h-3 w-3 shrink-0 items-center justify-center rounded-full text-white sm:h-3.5 sm:w-3.5 ${t.checkBg}`}
                  aria-hidden
                >
                  <svg
                    viewBox="0 0 12 12"
                    className="h-2 w-2 sm:h-2.5 sm:w-2.5"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M2.5 6.2 5 8.5 9.5 3.5" />
                  </svg>
                </span>
                {badge}
              </span>
            )}
          </div>
        </div>

        <OrbitalIcon icon={tileIcon} tone={tone} />
      </div>

      {hasFooter && (
        <div className="relative mt-2.5 sm:mt-4">
          {clampedPct !== undefined && (
            <div
              className="mb-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#e4e9f2] ring-1 ring-inset ring-black/[0.04] sm:mb-3 sm:h-2.5"
              aria-hidden
            >
              {loading ? (
                <div className="skeleton h-full w-1/2 rounded-full" />
              ) : (
                <div
                  className={`sweep-thin relative h-full overflow-hidden rounded-full bg-gradient-to-r transition-[width] duration-500 ${t.accent} ${t.barShadow}`}
                  style={{ width: `${clampedPct}%` }}
                />
              )}
            </div>
          )}
          {sublabel && (
            <div className="flex items-center gap-1.5 text-[10px] font-medium text-ink/75 sm:gap-2 sm:text-[11.5px]">
              <span className={`shrink-0 ${t.text}`} aria-hidden>
                <svg viewBox="0 0 24 24" className="h-3 w-3 fill-current sm:h-3.5 sm:w-3.5">
                  <path d="M12 2 4 5.5v5.3c0 4.9 3.4 9.5 8 10.7 4.6-1.2 8-5.8 8-10.7V5.5L12 2Zm-1.2 12.6-2.9-2.9 1.2-1.2 1.7 1.7 4-4 1.2 1.2-5.2 5.2Z" />
                </svg>
              </span>
              <span className="h-2.5 w-px shrink-0 bg-line/70 sm:h-3" aria-hidden />
              <span className="min-w-0 flex-1 truncate">
                {loading ? <span className="skeleton inline-block h-3 w-24 rounded sm:w-32" /> : sublabel}
              </span>
              {!loading && comparisonChip ? (
                <span
                  className={`inline-flex shrink-0 items-center gap-0.5 rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-tight ${
                    comparisonChip.trend === 'up'
                      ? 'border-emerald-500/30 bg-emerald-50 text-emerald-700'
                      : comparisonChip.trend === 'down'
                        ? 'border-rose-500/30 bg-rose-50 text-rose-700'
                        : 'border-slate-300/70 bg-slate-100 text-steel'
                  }`}
                >
                  {comparisonChip.label}
                </span>
              ) : (
                <svg
                  viewBox="0 0 16 16"
                  className="h-3 w-3 shrink-0 text-steel/70"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden
                >
                  <path d="m6 4 4 4-4 4" />
                </svg>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
