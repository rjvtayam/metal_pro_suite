/**
 * Metal-Pro brand lockup — the official logo mark plus the wordmark.
 *
 *  * LogoMark — standalone logo image (background keyed to transparent so it
 *    reads on both light and dark surfaces).
 *  * Logo     — horizontal lockup (mark + METAL PRO SUITE) and stacked variant.
 *
 * The mark always carries the brand colors; `tone` only flips the wordmark
 * between near-black (light surfaces) and white (dark surfaces).
 */
import logoUrl from '../../assets/metal-pro-logo.png'

export function LogoMark({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <img
      src={logoUrl}
      alt=""
      aria-hidden="true"
      className={`${className} shrink-0 object-contain`}
    />
  )
}

export function Logo({
  tone = 'light',
  stacked = false,
  markClass = 'h-8',
  textClass = '',
  tagline,
  taglineClass = '',
}: {
  tone?: 'light' | 'dark'
  stacked?: boolean
  markClass?: string
  textClass?: string
  tagline?: string
  taglineClass?: string
}) {
  const wordmark =
    tone === 'dark'
      ? 'text-white'
      : 'text-[#141519]'

  if (stacked) {
    return (
      <span className={`inline-flex flex-col items-center gap-2 ${textClass}`}>
        <LogoMark className={`${markClass} w-auto`} />
        <span className="text-center leading-none">
          <span
            className={`block font-display text-lg font-extrabold tracking-[0.22em] ${wordmark}`}
          >
            METAL <span className="text-brand">PRO</span>
          </span>
          {tagline ? (
            <span
              className={`mt-1.5 block font-mono text-[9px] uppercase tracking-[0.28em] ${
                tone === 'dark' ? 'text-white/40' : 'text-ink-3'
              } ${taglineClass}`}
            >
              {tagline}
            </span>
          ) : null}
        </span>
      </span>
    )
  }

  return (
    <span className={`inline-flex items-center gap-2.5 ${textClass}`}>
      <LogoMark className={`${markClass} w-auto`} />
      <span className="leading-none">
        <span
          className={`block font-display text-lg font-extrabold tracking-[0.22em] ${wordmark}`}
        >
          METAL <span className="text-brand">PRO</span>
        </span>
        {tagline ? (
          <span
            className={`mt-1.5 block font-mono text-[9px] uppercase tracking-[0.28em] ${
              tone === 'dark' ? 'text-white/40' : 'text-ink-3'
            } ${taglineClass}`}
          >
            {tagline}
          </span>
        ) : null}
      </span>
    </span>
  )
}
