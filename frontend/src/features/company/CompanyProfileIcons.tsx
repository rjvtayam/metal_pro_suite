import { useId } from 'react'

const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function IconPrinter({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M6 9V4h12v5" />
      <path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2" />
      <rect x="6" y="14" width="12" height="6" rx="1" />
    </svg>
  )
}

export function IconCopy({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <rect x="9" y="9" width="11" height="11" rx="2" />
      <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
    </svg>
  )
}

export function IconPin({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M12 21s-6-5.2-6-10.5a6 6 0 1 1 12 0C18 15.8 12 21 12 21Z" />
      <circle cx="12" cy="10.5" r="2.2" />
    </svg>
  )
}

export function IconPhone({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2A19.8 19.8 0 0 1 11.2 19a19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.9.6 2.8.7a2 2 0 0 1 1.7 2Z" />
    </svg>
  )
}

export function IconMail({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  )
}

export function IconClock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.2 2" />
    </svg>
  )
}

export function IconCompass({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="12" cy="12" r="9" />
      <polygon points="16.2 7.8 14 14 7.8 16.2 10 10 16.2 7.8" />
    </svg>
  )
}

export function IconBeam({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 5h16M4 19h16M6 5v3.5a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V5M6 19v-3.5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2V19M12 10.5v3" />
    </svg>
  )
}

export function IconSteelSheet({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <path d="M8 9h8M8 12.5h5M15.5 15.5l2 2" />
    </svg>
  )
}

export function IconSprayShield({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z" />
      <path d="M8.5 13.5c1.5-2.5 5.5-2.5 7 0M10 9.5h4" />
    </svg>
  )
}

export function IconCraneRig({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 20V5l15 3M4 9l5-3M16 7.5V14" />
      <rect x="13" y="14" width="6" height="4" rx="1" />
      <path d="M2 20h10" />
    </svg>
  )
}

export function IconRuler({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 17 17 4l3 3L7 20H4v-3Z" />
      <path d="m14 7 1.5 1.5M11 10l1.5 1.5M8 13l1.5 1.5" />
    </svg>
  )
}

export function IconSpark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M13 2 5 14h6l-1 8 9-12h-6l0-8Z" />
    </svg>
  )
}

export function IconTarget({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" />
    </svg>
  )
}

export function IconHorizon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6Z" />
      <circle cx="12" cy="12" r="2.8" />
    </svg>
  )
}

export function IconScale({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M12 4v16M7 20h10M5 8h14M5 8l-2 5a2.5 2.5 0 0 0 4 0L5 8ZM19 8l-2 5a2.5 2.5 0 0 0 4 0l-2-5Z" />
    </svg>
  )
}

export function IconFactory({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 20V9l6 4V9l6 4V4h6v16H3Z" />
      <path d="M18 8h.01M18 12h.01M7 16h.01M11 16h.01" />
    </svg>
  )
}

export function IconTruckDock({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M3 16V6h11v10H3ZM14 10h4l3 3v3h-7v-6Z" />
      <circle cx="7" cy="17.5" r="1.8" />
      <circle cx="17.5" cy="17.5" r="1.8" />
    </svg>
  )
}

export function IconCleanroom({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M9 3h6M10 3v5l-4.5 8.5A2 2 0 0 0 7.2 19.5h9.6a2 2 0 0 0 1.7-3L14 8V3" />
      <path d="M7.5 14h9" />
    </svg>
  )
}

export function IconBuilding({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 20V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v15M16 10h4v10M2 20h20M8 7h4M8 11h4M8 15h4" />
    </svg>
  )
}

export function IconCamera({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden {...stroke}>
      <path d="M4 8a2 2 0 0 1 2-2h2l1.5-2h5L16 6h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" />
      <circle cx="12" cy="12.5" r="3.2" />
    </svg>
  )
}

/**
 * Architectural rotating circular stamp seal for Hero focal balance.
 */
export function CapabilitySealSvg({
  className = '',
  positionClass = 'relative',
}: {
  className?: string
  positionClass?: string
}) {
  const uid = useId().replace(/:/g, '')
  const ringId = `cp-seal-ring-${uid}`

  return (
    <div
      className={`${positionClass} flex h-24 w-24 items-center justify-center rounded-full border border-white/15 bg-[#121318]/95 shadow-[0_14px_34px_-10px_rgba(0,0,0,0.85)] backdrop-blur-md ${className}`}
      aria-hidden
    >
      <svg viewBox="0 0 120 120" className="anim-spin-slow h-[88px] w-[88px] text-white/80">
        <defs>
          <path
            id={ringId}
            d="M 60, 60 m -42, 0 a 42,42 0 1,1 84,0 a 42,42 0 1,1 -84,0"
          />
        </defs>
        <text className="fill-current font-mono text-[8.4px] font-bold uppercase tracking-[0.23em]">
          <textPath href={`#${ringId}`} startOffset="0%">
            METAL-PRO · BARANDAL HUB · STEEL &amp; SS304 ·
          </textPath>
        </text>
      </svg>
      <div className="absolute flex h-11 w-11 items-center justify-center rounded-full border border-[#ef3b3f]/65 bg-gradient-to-br from-[#8d1016] to-[#d0181f] text-white shadow-inner">
        <IconBeam className="h-5 w-5" />
      </div>
    </div>
  )
}
