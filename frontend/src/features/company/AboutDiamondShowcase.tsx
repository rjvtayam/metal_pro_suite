import { useState } from 'react'
import { Reveal } from '../../shared/lib/motion'
import { IconAward, IconShield } from '../landing/LandingIcons'
import {
  IconCompass,
  IconHorizon,
  IconRuler,
  IconScale,
  IconSpark,
  IconTarget,
} from './CompanyProfileIcons'
import {
  COMPANY_CREDO,
  COMPANY_PROFILE_INFO,
  CORE_PILLARS,
  HERO_SHOWCASE,
  WORKSHOP_GALLERY,
  type PlateDiagramKind,
} from './companyProfileData'
import { BlueprintDiagram } from './ShowcaseImageFrame'

export interface AboutPlateRequest {
  title: string
  plateCode: string
  caption: string
  imageSrc: string | null
  diagram: PlateDiagramKind
  tag: string
}

function DiamondTileMedia({
  imageSrc,
  alt,
  diagram,
  label,
  tag,
  onClick,
  highlighted,
  posClass,
  roundedClass = 'rounded-[22px] sm:rounded-[26px]',
  floatClass = '',
}: {
  imageSrc: string | null
  alt: string
  diagram: PlateDiagramKind
  label: string
  tag: string
  onClick: () => void
  highlighted: boolean
  posClass: string
  roundedClass?: string
  floatClass?: string
}) {
  const [failed, setFailed] = useState(false)
  const hasPhoto = Boolean(imageSrc) && !failed

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Inspect visual plate: ${alt}`}
      title={`${alt} — click to inspect`}
      className={`group absolute rotate-45 cursor-pointer overflow-hidden border bg-[#121318] transition-all duration-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#b3141b] ${posClass} ${roundedClass} ${floatClass} ${
        highlighted
          ? 'z-20 scale-[1.03] border-[#b3141b] shadow-[0_18px_36px_-12px_rgba(179,20,27,0.55)] ring-2 ring-[#b3141b]/45'
          : 'border-white/80 shadow-[0_16px_32px_-16px_rgba(15,23,42,0.45)] hover:z-20 hover:scale-[1.03] hover:border-[#b3141b]'
      }`}
    >
      {/* Counter-rotate inner content so photos & architectural schematics stay level */}
      <div className="h-full w-full -rotate-45 scale-[1.46] transition-transform duration-700 group-hover:scale-[1.54]">
        {hasPhoto && imageSrc ? (
          <img
            src={imageSrc}
            alt={alt}
            loading="lazy"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover grayscale-[30%] contrast-[1.06] transition duration-500 group-hover:grayscale-0"
          />
        ) : (
          <BlueprintDiagram kind={diagram} className="h-full w-full" />
        )}
      </div>

      {/* Subtle vignette + crisp hover tag */}
      <div
        className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-black/15 opacity-80 transition group-hover:opacity-65"
        aria-hidden
      />
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center -rotate-45 opacity-0 transition duration-300 group-hover:opacity-100">
        <span className="rounded-full border border-white/25 bg-black/75 px-2.5 py-1 text-center font-mono text-[8.5px] font-bold uppercase tracking-wider text-white shadow-lg backdrop-blur-xs">
          {tag} · {label}
        </span>
      </div>
    </button>
  )
}

function PillarIcon({ tag }: { tag: string }) {
  if (tag.includes('PRECISION')) return <IconRuler className="h-4 w-4" />
  if (tag.includes('WORKMANSHIP')) return <IconSpark className="h-4 w-4" />
  if (tag.includes('SAFETY')) return <IconShield className="h-4 w-4" />
  return <IconAward className="h-4 w-4" />
}

export function AboutDiamondShowcase({
  onSelectPlate,
}: {
  onSelectPlate: (plate: AboutPlateRequest) => void
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null)

  const credoRows = [
    {
      id: 'services',
      title: COMPANY_CREDO.services.title,
      code: '01 · STRATEGIC MANDATE',
      icon: <IconCompass className="h-5 w-5" />,
      content: <span>{COMPANY_CREDO.services.text}</span>,
    },
    {
      id: 'philosophy',
      title: COMPANY_CREDO.philosophy.title,
      code: '02 · INTEGRITY & PLANNING',
      icon: <IconScale className="h-5 w-5" />,
      content: <span>{COMPANY_CREDO.philosophy.text}</span>,
    },
    {
      id: 'mission',
      title: COMPANY_CREDO.mission.title,
      code: '03 · PARTNERSHIP',
      icon: <IconTarget className="h-5 w-5" />,
      content: (
        <span>
          {COMPANY_CREDO.mission.lead}
          <em className="font-semibold italic text-brand">{COMPANY_CREDO.mission.highlight}</em>
          {COMPANY_CREDO.mission.tail}
        </span>
      ),
    },
    {
      id: 'vision',
      title: COMPANY_CREDO.vision.title,
      code: '04 · REGIONAL OUTLOOK',
      icon: <IconHorizon className="h-5 w-5" />,
      content: <span>{COMPANY_CREDO.vision.text}</span>,
    },
  ]

  const mosaicPlates = [
    {
      spec: WORKSHOP_GALLERY[0],
      tag: WORKSHOP_GALLERY[0].locationTag,
      posClass: 'left-[3%] top-[35.5%] h-[29%] w-[29%]',
      floatClass: 'anim-float',
    },
    {
      spec: WORKSHOP_GALLERY[1],
      tag: WORKSHOP_GALLERY[1].locationTag,
      posClass: 'left-[26.5%] top-[12%] h-[29%] w-[29%]',
      floatClass: '',
    },
    {
      spec: WORKSHOP_GALLERY[2],
      tag: WORKSHOP_GALLERY[2].locationTag,
      posClass: 'left-[26.5%] top-[59%] h-[29%] w-[29%]',
      floatClass: '',
    },
    {
      spec: HERO_SHOWCASE,
      tag: 'Barandal HQ Floor',
      posClass: 'left-[55%] top-[22%] h-[56%] w-[56%]',
      roundedClass: 'rounded-[30px] sm:rounded-[36px]',
      floatClass: '',
    },
  ]

  return (
    <section
      id="cp-overview"
      className="relative scroll-mt-24 overflow-hidden bg-white py-14 text-ink sm:py-20 print:py-8"
    >
      {/* Subtle architectural dot backdrop */}
      <div
        className="pointer-events-none absolute inset-0 opacity-45"
        style={{
          backgroundImage: 'radial-gradient(rgb(15 15 20 / 0.06) 1px, transparent 1px)',
          backgroundSize: '20px 20px',
        }}
        aria-hidden
      />

      <div className="relative mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Left Column: Diamond-accented Heading + Vertical Diamond Medallion Stack */}
          <div className="lg:col-span-6">
            <Reveal>
              <div>
                {/* Top diamond pip ornament (adapted from sample design) */}
                <div className="flex items-center gap-2.5">
                  <span className="h-px w-10 bg-line" aria-hidden />
                  <div className="flex items-center gap-1.5" aria-hidden>
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#b3141b]" />
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#ef3b3f]" />
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#141519]" />
                  </div>
                  <span className="h-px w-10 bg-line" aria-hidden />
                  <span className="ml-1 font-mono text-[10px] font-bold uppercase tracking-[0.22em] text-brand">
                    About Metal-Pro
                  </span>
                </div>

                <h2 className="mt-3 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">
                  Built for Heavy Industry from Raw Steel to Handover
                </h2>

                {/* Bottom diamond pip ornament under heading */}
                <div className="mt-3 flex items-center gap-2.5" aria-hidden>
                  <span className="h-px w-14 bg-line" />
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#b3141b]" />
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#b3141b]" />
                    <span className="h-2 w-2 rotate-45 rounded-[2px] bg-[#b3141b]" />
                  </div>
                  <span className="h-px flex-1 max-w-[120px] bg-line" />
                </div>
              </div>
            </Reveal>

            {/* Vertical Diamond Medallion List: Services · Philosophy · Mission · Vision */}
            <div className="mt-7 space-y-5">
              {credoRows.map((row, idx) => {
                const isActive = hoveredIdx === idx
                return (
                  <Reveal key={row.id} delay={idx * 65}>
                    <div
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onMouseLeave={() => setHoveredIdx(null)}
                      className="group flex items-start gap-5 rounded-2xl p-2 -mx-2 transition-colors duration-200 hover:bg-[#f8f9fc]"
                    >
                      {/* Rotated Rounded-Diamond Icon Medallion */}
                      <div className="pt-1.5 pl-1.5">
                        <div
                          className={`flex h-12 w-12 shrink-0 rotate-45 items-center justify-center rounded-xl border transition-all duration-300 ${
                            isActive
                              ? 'scale-105 border-[#b3141b] bg-[#b3141b] text-white shadow-lg shadow-[#b3141b]/25'
                              : 'border-slate-300 bg-white text-brand shadow-xs group-hover:border-[#b3141b] group-hover:bg-[#b3141b] group-hover:text-white'
                          }`}
                        >
                          <div className="-rotate-45 transition-transform duration-300 group-hover:scale-110">
                            {row.icon}
                          </div>
                        </div>
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <h3 className="text-base font-extrabold tracking-tight text-ink sm:text-lg">
                            {row.title}
                          </h3>
                          <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.14em] text-steel/80">
                            {row.code}
                          </span>
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-steel sm:text-[13.5px]">
                          {row.content}
                        </p>
                      </div>
                    </div>
                  </Reveal>
                )
              })}
            </div>
          </div>

          {/* Right Column: Interlocking 4-Diamond Photo & Blueprint Collage Mosaic */}
          <div className="lg:col-span-6">
            <Reveal delay={120}>
              <div className="relative mx-auto aspect-square w-full max-w-[340px] sm:max-w-[460px] lg:ml-auto lg:mr-0 lg:max-w-[500px]">
                {/* Ambient crimson + grid backdrop behind the diamond constellation */}
                <div
                  className="pointer-events-none absolute left-[18%] top-[18%] h-[64%] w-[64%] rotate-45 rounded-3xl border border-dashed border-[#b3141b]/20 bg-gradient-to-br from-[#f8e9ea]/60 via-transparent to-slate-100/70"
                  aria-hidden
                />

                {mosaicPlates.map((tile, idx) => (
                  <DiamondTileMedia
                    key={tile.spec.slotKey}
                    imageSrc={tile.spec.imageSrc}
                    alt={tile.spec.title}
                    diagram={tile.spec.diagram}
                    label={tile.spec.plateCode}
                    tag={tile.tag}
                    highlighted={hoveredIdx === idx}
                    posClass={tile.posClass}
                    roundedClass={tile.roundedClass}
                    floatClass={tile.floatClass}
                    onClick={() =>
                      onSelectPlate({
                        title: tile.spec.title,
                        plateCode: tile.spec.plateCode,
                        caption: tile.spec.caption,
                        imageSrc: tile.spec.imageSrc,
                        diagram: tile.spec.diagram,
                        tag: tile.tag,
                      })
                    }
                  />
                ))}

                {/* Corner technical plate annotation */}
                <div className="pointer-events-none absolute bottom-1 left-2 inline-flex items-center gap-1.5 rounded-full border border-line/70 bg-white/90 px-3 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-steel shadow-xs backdrop-blur-xs">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#b3141b]" />
                  <span>Click any diamond plate to inspect</span>
                </div>
              </div>
            </Reveal>
          </div>
        </div>

        {/* Bottom Architectural Ribbon: 4 Contractor Standards + General Manager Direct Supervision */}
        <Reveal delay={160}>
          <div className="mt-10 grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {CORE_PILLARS.map((pillar) => (
              <div
                key={pillar.tag}
                className="tech-card lift flex h-full flex-col justify-between rounded-2xl border border-line/75 bg-white p-4 shadow-2xs"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.16em] text-brand">
                      {pillar.tag}
                    </span>
                    <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-light text-brand">
                      <PillarIcon tag={pillar.tag} />
                    </span>
                  </div>
                  <h3 className="mt-2 text-sm font-extrabold text-ink">{pillar.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-steel">{pillar.copy}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line/70 bg-[#fafafb] px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-light text-brand">
                <IconAward className="h-4 w-4" />
              </span>
              <div>
                <div className="text-xs font-extrabold text-ink">
                  {COMPANY_PROFILE_INFO.generalManager}
                </div>
                <div className="font-mono text-[10px] text-steel">
                  {COMPANY_PROFILE_INFO.managerTitle} · Direct Workshop &amp; Site Supervision ·{' '}
                  {COMPANY_PROFILE_INFO.plusCode}
                </div>
              </div>
            </div>
            <span className="rounded-full border border-line bg-white px-3 py-1 font-mono text-[9.5px] font-bold uppercase tracking-wider text-brand">
              Principal-Led Closeout
            </span>
          </div>
        </Reveal>
      </div>
    </section>
  )
}
