/**
 * Metal-Pro brand lockup — the gear mark from the official logo plus the
 * METAL PRO wordmark (PRO in brand red), used by the landing header/footer,
 * the login split screen and the app sidebar so every surface matches.
 *
 *  * LogoMark — standalone gear badge (steel gradient ring + red hub).
 *  * Logo     — mark + wordmark, inline (tagline beside) or stacked
 *              (tagline underneath), on dark or light surfaces.
 */
import type { ReactNode } from 'react'

/** The gear mark — 8 teeth, steel ring, floating brand-red hub. */
export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 48 48"
      className={className}
      role="img"
      aria-label="Metal-Pro gear logo"
      fill="none"
    >
      <defs>
        <linearGradient id="mpsGearSteel" x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#c9cfd8" />
          <stop offset="0.45" stopColor="#929aaa" />
          <stop offset="1" stopColor="#5b6371" />
        </linearGradient>
      </defs>
      {/* 8 teeth */}
      <g fill="url(#mpsGearSteel)">
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(45 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(90 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(135 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(180 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(225 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(270 24 24)" />
        <rect x="20.6" y="3.4" width="6.8" height="10.4" rx="2.2" transform="rotate(315 24 24)" />
      </g>
      {/* ring with a hole (evenodd keeps the centre open) */}
      <path
        fill="url(#mpsGearSteel)"
        fillRule="evenodd"
        d="M24 9.2a14.8 14.8 0 1 0 0 29.6 14.8 14.8 0 1 0 0-29.6Z M24 14.8a9.2 9.2 0 1 1 0 18.4 9.2 9.2 0 1 1 0-18.4Z"
      />
      {/* brand-red hub */}
      <circle cx="24" cy="24" r="6.4" fill="#ef3b3f" />
    </svg>
  )
}

type LogoTone = 'light' | 'dark'

export function Logo({
  tone = 'dark',
  stacked = false,
  markClass = 'h-8 w-8',
  textClass = 'text-lg',
  tagline,
  taglineClass,
  className = '',
}: {
  /** surface the logo sits on: 'dark' → white METAL, 'light' → ink METAL */
  tone?: LogoTone
  /** tagline under the wordmark instead of beside it */
  stacked?: boolean
  markClass?: string
  textClass?: string
  tagline?: ReactNode
  taglineClass?: string
  className?: string
}) {
  const metal = tone === 'dark' ? 'text-white' : 'text-ink'
  const pro = tone === 'dark' ? 'text-[#ef3b3f]' : 'text-brand'
  const tag =
    taglineClass ??
    (tone === 'dark' ? 'text-[11px] text-white/45' : 'text-[11px] text-steel')

  return (
    <span className={`flex items-center gap-2.5 ${className}`}>
      <LogoMark className={`${markClass} shrink-0`} />
      <span className={stacked ? 'min-w-0' : 'flex min-w-0 flex-wrap items-baseline gap-x-2'}>
        <span
          className={`block font-extrabold tracking-tight ${textClass} ${metal}`}
        >
          METAL <span className={pro}>PRO</span>
        </span>
        {tagline && <span className={`block ${tag}`}>{tagline}</span>}
      </span>
    </span>
  )
}
