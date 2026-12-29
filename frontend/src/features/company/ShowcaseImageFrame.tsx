import { useId, useState } from 'react'
import type { PlateDiagramKind } from './companyProfileData'

/**
 * Full-bleed decorative architectural photo backdrop with a directional
 * white frosted scrim so dark-ink copy stays high-contrast on light sections
 * while staying hidden from print media.
 */
export function FrostedSectionBackdrop({
  imageSrc,
  rightEdgeTint = 'to-white/90',
  imgClassName = 'opacity-35 saturate-[0.65] contrast-[1.06]',
  scrimClassName = 'bg-gradient-to-r from-white/95 via-white/88 to-white/68',
}: {
  imageSrc: string
  rightEdgeTint?: string
  imgClassName?: string
  scrimClassName?: string
}) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden print:hidden" aria-hidden>
      <img
        src={imageSrc}
        alt=""
        loading="lazy"
        decoding="async"
        className={`h-full w-full object-cover object-center ${imgClassName}`}
      />
      <div className={`absolute inset-0 ${scrimClassName}`} />
      <div
        className={`absolute inset-0 bg-gradient-to-b from-white/85 via-transparent ${rightEdgeTint}`}
      />
    </div>
  )
}

export function BlueprintDiagram({
  kind,
  className = 'h-24 w-full',
}: {
  kind: PlateDiagramKind
  className?: string
}) {
  const uid = useId().replace(/:/g, '')
  const patternId = `bp-${kind}-${uid}`
  const stroke = {
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.6,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
  }

  return (
    <svg viewBox="0 0 240 135" className={className} aria-hidden>
      <defs>
        <pattern id={patternId} width="16" height="16" patternUnits="userSpaceOnUse">
          <path d="M16 0H0V16" fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="0.8" />
        </pattern>
      </defs>
      <rect width="240" height="135" fill="#0d0f14" />
      <rect width="240" height="135" fill={`url(#${patternId})`} />

      {kind === 'hero' && (
        <g {...stroke}>
          <path d="M18 112h204" stroke="rgba(255,255,255,0.24)" />
          <path d="M36 112V46l84-18 84 18v66" stroke="rgba(255,255,255,0.8)" strokeWidth={2.1} />
          <path d="M36 46h168M36 62h168" stroke="#ef3b3f" strokeWidth={2} />
          <path d="M36 46l28 16 28-16 28 16 28-16 28 16 28-16" stroke="rgba(255,255,255,0.65)" />
          <path d="M78 62v50M162 62v50" stroke="rgba(255,255,255,0.45)" strokeDasharray="4 4" />
          <rect x="92" y="82" width="56" height="30" rx="2" stroke="#ef3b3f" strokeWidth={1.8} />
        </g>
      )}

      {kind === 'canopy' && (
        <g {...stroke}>
          <path d="M24 108V38l176-14v14L24 54" stroke="#ef3b3f" strokeWidth={2.2} />
          <path d="M24 38l25 14 25-15 25 14 25-15 25 14 25-15 26 9" stroke="rgba(255,255,255,0.75)" />
          <path d="M24 54v54M18 108h20" stroke="rgba(255,255,255,0.9)" strokeWidth={2.4} />
          <path d="M200 38v40M192 78h16" strokeDasharray="4 3" stroke="rgba(255,255,255,0.45)" />
          <path d="M16 112h208" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}

      {kind === 'mezzanine' && (
        <g {...stroke}>
          <path d="M20 110h200" stroke="rgba(255,255,255,0.28)" />
          <path d="M36 110V62h118v48M95 62v48" stroke="rgba(255,255,255,0.85)" strokeWidth={2.2} />
          <path d="M32 62h126" stroke="#ef3b3f" strokeWidth={2.6} />
          <path d="M40 38v24M68 38v24M96 38v24M124 38v24M150 38v24M38 38h114M38 50h114" stroke="rgba(255,255,255,0.7)" />
          <path d="M154 62l42 48M168 62l38 44" stroke="#ef3b3f" strokeWidth={2} />
        </g>
      )}

      {kind === 'ss304' && (
        <g {...stroke}>
          <rect x="34" y="38" width="172" height="14" rx="2.5" stroke="#ef3b3f" strokeWidth={2.2} />
          <path d="M46 52v54M194 52v54M46 86h148" stroke="rgba(255,255,255,0.88)" strokeWidth={2.1} />
          <rect x="64" y="24" width="42" height="14" rx="2" stroke="rgba(255,255,255,0.65)" />
          <path d="M132 52v18h50V52" stroke="rgba(255,255,255,0.65)" />
          <path d="M24 110h192" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}

      {kind === 'racks' && (
        <g {...stroke}>
          <path d="M32 108V26M98 108V26M164 108V26" stroke="rgba(255,255,255,0.85)" strokeWidth={2.2} />
          <path d="M22 44h184M22 72h184" stroke="#ef3b3f" strokeWidth={2.4} />
          <circle cx="64" cy="35" r="6" stroke="rgba(255,255,255,0.75)" />
          <circle cx="132" cy="35" r="6" stroke="rgba(255,255,255,0.75)" />
          <circle cx="82" cy="63" r="5" stroke="rgba(255,255,255,0.75)" />
          <path d="M196 108V82a8 8 0 0 1 16 0v26" stroke="#ef3b3f" strokeWidth={2.2} />
          <path d="M18 112h204" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}

      {kind === 'welding' && (
        <g {...stroke}>
          <path d="M32 98l54-54h68l-54 54H32Z" stroke="rgba(255,255,255,0.82)" strokeWidth={2} />
          <path d="M86 44l-20 54M114 44l-20 54" stroke="rgba(255,255,255,0.45)" />
          <path d="M156 26l-28 32" stroke="#ef3b3f" strokeWidth={2.4} />
          <circle cx="126" cy="60" r="6" stroke="#ef3b3f" strokeWidth={1.8} />
          <path d="M116 68l-10 8M136 68l10 8M126 48v-8" stroke="#ff8b8f" />
        </g>
      )}

      {kind === 'ss304-bay' && (
        <g {...stroke}>
          <rect x="34" y="34" width="172" height="66" rx="4" stroke="rgba(255,255,255,0.75)" strokeWidth={2} />
          <path d="M34 56h172M120 34v66" stroke="rgba(255,255,255,0.35)" />
          <path d="M56 76l28-14 28 14 28-14 28 14" stroke="#ef3b3f" strokeWidth={2.2} />
          <circle cx="176" cy="45" r="4" stroke="#ef3b3f" />
        </g>
      )}

      {kind === 'coating' && (
        <g {...stroke}>
          <path d="M40 94h160v16H40z" stroke="rgba(255,255,255,0.8)" strokeWidth={1.9} />
          <path d="M40 76h160v18H40z" stroke="rgba(255,255,255,0.5)" />
          <path d="M40 58h160v18H40z" stroke="#ef3b3f" strokeWidth={2.2} />
          <path d="M98 24h44v14l-22 14-22-14V24Z" stroke="rgba(255,255,255,0.85)" />
        </g>
      )}

      {kind === 'erection' && (
        <g {...stroke}>
          <path d="M44 112V24l112 18" stroke="rgba(255,255,255,0.88)" strokeWidth={2.2} />
          <path d="M44 46l24-18M156 42v26" stroke="#ef3b3f" strokeWidth={2} />
          <rect x="134" y="68" width="44" height="22" rx="2" stroke="#ef3b3f" strokeWidth={2} />
          <path d="M22 112h196" stroke="rgba(255,255,255,0.28)" />
        </g>
      )}
    </svg>
  )
}

export function ShowcaseImageFrame({
  imageSrc,
  alt,
  plateCode,
  caption,
  diagram,
  aspectClass = 'aspect-[16/10]',
  onPreview,
  eager = false,
  printClean = false,
}: {
  imageSrc: string | null
  alt: string
  plateCode: string
  caption?: string
  diagram: PlateDiagramKind
  aspectClass?: string
  onPreview?: () => void
  eager?: boolean
  printClean?: boolean
}) {
  const [imgFailed, setImgFailed] = useState(false)
  const hasPhoto = Boolean(imageSrc) && !imgFailed

  const body = (
    <div
      className={`group relative w-full overflow-hidden border bg-[#0d0f14] ${
        printClean ? 'rounded-lg border-line' : 'rounded-xl border-white/15 print:border-line'
      } ${aspectClass}`}
    >
      {hasPhoto && imageSrc ? (
        <img
          src={imageSrc}
          alt={alt}
          loading={eager ? 'eager' : 'lazy'}
          decoding={eager ? 'sync' : 'async'}
          onError={() => setImgFailed(true)}
          className={`h-full w-full object-cover ${
            printClean ? '' : 'transition duration-500 group-hover:scale-[1.03]'
          }`}
        />
      ) : (
        <BlueprintDiagram kind={diagram} className="h-full w-full" />
      )}

      {/* Subtle architectural vignette & framing brackets */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute left-2 top-2 h-2.5 w-2.5 rounded-tl border-l border-t border-[#ef3b3f]/75"
        aria-hidden
      />
      <span
        className="pointer-events-none absolute right-2 top-2 h-2.5 w-2.5 rounded-tr border-r border-t border-white/35"
        aria-hidden
      />

      {/* Top-left Plate Badge */}
      <div className="pointer-events-none absolute left-2.5 top-2.5 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/65 px-2 py-0.5 font-mono text-[8.5px] font-bold uppercase tracking-[0.14em] text-white/95 backdrop-blur-xs">
        <span className={`h-1.5 w-1.5 rounded-full ${hasPhoto ? 'bg-emerald-400' : 'bg-[#ef3b3f]'}`} />
        {plateCode}
      </div>

      {/* Bottom caption bar */}
      <div className="pointer-events-none absolute inset-x-2.5 bottom-2 flex items-end justify-between gap-2 text-left">
        <span
          className={`font-mono text-[9.5px] font-medium text-white/85 ${
            printClean ? 'line-clamp-2 leading-tight' : 'line-clamp-1'
          }`}
        >
          {caption ?? alt}
        </span>
        {onPreview && !printClean && (
          <span className="shrink-0 rounded border border-white/20 bg-white/10 px-1.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-wider text-white/90 print:hidden">
            Inspect ↗
          </span>
        )}
      </div>
    </div>
  )

  if (!onPreview || printClean) return body

  return (
    <button
      type="button"
      onClick={onPreview}
      aria-label={`Inspect visual plate: ${alt}`}
      className="block w-full cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-[#ef3b3f]"
    >
      {body}
    </button>
  )
}
