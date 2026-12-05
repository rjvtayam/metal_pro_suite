import { Fragment, type ReactNode } from 'react'
import { Icon } from './Panel'

export interface BannerStat {
  label: string
  value: string | number
}

/**
 * Dark command-bar page header: dot-grid backdrop, red radial glow,
 * mono stat readouts and an action slot. Shared by the record pages.
 */
export function PageBanner({
  icon,
  title,
  subtitle,
  stats = [],
  actions,
}: {
  icon: ReactNode
  title: ReactNode
  subtitle?: string
  stats?: BannerStat[]
  actions?: ReactNode
}) {
  return (
    <section className="anim-fade-up relative overflow-hidden rounded-2xl bg-[#141519] px-6 py-6 text-white">
      <div className="hero-grid absolute inset-0 opacity-70" aria-hidden />
      <div
        className="anim-gradient-pan absolute inset-0 bg-[radial-gradient(ellipse_at_88%_10%,rgb(179_20_27/0.38),transparent_55%)]"
        aria-hidden
      />
      <div
        className="anim-float absolute -right-8 -top-14 h-40 w-40 rounded-full bg-[#b3141b]/35 blur-3xl"
        aria-hidden
      />

      <div className="relative flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white/10 text-white ring-1 ring-white/15">
              <Icon d={icon} />
            </span>
            <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{title}</h1>
          </div>
          {subtitle && (
            <p className="anim-fade-up delay-1 mt-2 max-w-2xl text-sm text-white/60">{subtitle}</p>
          )}
          {stats.length > 0 && (
            <div className="anim-fade-up delay-2 mt-4 flex flex-wrap items-center gap-4">
              {stats.map((s, i) => (
                <Fragment key={s.label}>
                  {i > 0 && <span className="h-6 w-px bg-white/15" aria-hidden />}
                  <span className="flex items-baseline gap-2">
                    <span className="text-lg font-extrabold tabular-nums">{s.value}</span>
                    <span className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                      {s.label}
                    </span>
                  </span>
                </Fragment>
              ))}
            </div>
          )}
        </div>
        {actions && <div className="anim-fade-up delay-3 flex items-center gap-2">{actions}</div>}
      </div>
    </section>
  )
}
