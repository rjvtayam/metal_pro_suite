import { useEffect, useState } from 'react'
import { Reveal } from '../../shared/lib/motion'

type ZoomScope = 'city' | 'regional'
type OsmLayer = 'mapnik' | 'transportmap'

const FACILITY_LOCATION = {
  company: 'Metal-Pro Industrial Products and Services',
  address: 'Calamba Hills Village 1, B9-L5-P2, Denver Street, Barandal, Calamba, 4027 Laguna',
  shortLocality: 'Calamba Hills Village 1 · Barandal, Calamba',
  plusCode: '644C+6V Calamba, Laguna',
  phoneDisplay: '(049566) 5506',
  phoneHref: 'tel:+63495665506',
  websiteDisplay: 'metalpro-industrial.com',
  websiteHref: 'https://metalpro-industrial.com',
  lat: 14.205563,
  lng: 121.122187,
  manager: 'Elmer E. Donato',
  managerTitle: 'General Manager, Metal-Pro',
  serviceAreas: ['Calamba & Laguna', 'CALABARZON Corridor', 'Metro Manila'],
} as const

function buildOsmEmbedUrl(scope: ZoomScope, layer: OsmLayer): string {
  const { lat, lng } = FACILITY_LOCATION
  const dLng = scope === 'city' ? 0.012 : 0.14
  const dLat = scope === 'city' ? 0.008 : 0.09
  const bbox = `${(lng - dLng).toFixed(5)},${(lat - dLat).toFixed(5)},${(lng + dLng).toFixed(5)},${(lat + dLat).toFixed(5)}`
  return `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=${layer}&marker=${lat}%2C${lng}`
}

function getManilaOpsStatus(now: Date): {
  timeLabel: string
  dayLabel: string
  isOpen: boolean
} {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Manila',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now)

  const pick = (type: string) => parts.find((p) => p.type === type)?.value ?? ''
  const weekday = pick('weekday')
  const hour = Number(pick('hour') || '0')
  const isWorkday = weekday !== 'Sun'
  const isOpen = isWorkday && hour >= 8 && hour < 17

  const timeLabel = new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  }).format(now)

  return { timeLabel, dayLabel: weekday, isOpen }
}

export function LocationMapSection() {
  const [scope, setScope] = useState<ZoomScope>('city')
  const [layer, setLayer] = useState<OsmLayer>('mapnik')
  const [activeZone, setActiveZone] = useState<string>(FACILITY_LOCATION.serviceAreas[0])
  const [copiedAddr, setCopiedAddr] = useState(false)
  const [iframeLoaded, setIframeLoaded] = useState(false)
  const [embedTimedOut, setEmbedTimedOut] = useState(false)
  const [now, setNow] = useState(() => new Date())

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(FACILITY_LOCATION.address)
      setCopiedAddr(true)
      window.setTimeout(() => setCopiedAddr(false), 1800)
    } catch {
      /* ignore clipboard unavailability */
    }
  }

  function changeScope(next: ZoomScope) {
    if (next === scope) return
    setScope(next)
    setIframeLoaded(false)
    setEmbedTimedOut(false)
  }

  function changeLayer(next: OsmLayer) {
    if (next === layer) return
    setLayer(next)
    setIframeLoaded(false)
    setEmbedTimedOut(false)
  }

  function selectZone(zone: string) {
    setActiveZone(zone)
    changeScope(zone === 'Calamba & Laguna' ? 'city' : 'regional')
  }

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60_000)
    return () => window.clearInterval(id)
  }, [])

  const { lat, lng } = FACILITY_LOCATION
  const embedUrl = buildOsmEmbedUrl(scope, layer)

  useEffect(() => {
    if (iframeLoaded) return
    const timer = window.setTimeout(() => setEmbedTimedOut(true), 6000)
    return () => window.clearTimeout(timer)
  }, [embedUrl, iframeLoaded])
  const fullMapUrl = `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=${
    scope === 'city' ? 16 : 12
  }/${lat}/${lng}`
  const directionsUrl = `https://www.openstreetmap.org/directions?to=${lat}%2C${lng}`
  const ops = getManilaOpsStatus(now)

  return (
    <section id="location" className="scroll-mt-20 bg-white py-12 text-ink sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-5 2xl:max-w-7xl">
        <Reveal>
          <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
            <div className="max-w-2xl">
              <div className="text-xs font-bold uppercase tracking-[0.24em] text-brand">
                Operations base &amp; live map
              </div>
              <h2 className="mt-2.5 text-2xl font-extrabold tracking-tight sm:mt-3 sm:text-4xl">
                Barandal, Calamba, Laguna — serving CALABARZON &amp; NCR
              </h2>
              <p className="mt-3 text-base leading-relaxed text-steel">
                Locate Metal-Pro Industrial Products and Services at Calamba Hills Village 1 on
                OpenStreetMap, switch between street and highway views, or launch directions.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 self-start rounded-full border border-line/70 bg-[#fafafb] px-3.5 py-2 font-mono text-xs font-semibold text-ink md:self-auto">
              <span className="relative flex h-2 w-2">
                {ops.isOpen && (
                  <span className="anim-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400" />
                )}
                <span
                  className={`relative inline-flex h-2 w-2 rounded-full ${
                    ops.isOpen ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                />
              </span>
              <span>
                {ops.dayLabel} · {ops.timeLabel} PHT
              </span>
              <span className="text-steel">·</span>
              <span className={ops.isOpen ? 'text-emerald-700' : 'text-steel'}>
                {ops.isOpen ? 'Operations Open' : 'After Hours'}
              </span>
            </div>
          </div>
        </Reveal>

        <div className="mt-6 grid gap-4 sm:mt-10 sm:gap-6 lg:grid-cols-12 lg:items-stretch">
          {/* --------------------------------------- interactive OpenStreetMap (equal height) */}
          <Reveal delay={60} className="flex h-full flex-col lg:col-span-7">
            <div className="flex h-full flex-1 flex-col overflow-hidden rounded-2xl border border-line/70 bg-[#fafafb] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line/60 bg-white px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-light text-brand">
                    <svg
                      viewBox="0 0 24 24"
                      className="h-4 w-4"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden
                    >
                      <path d="M12 21s-7-5.6-7-11a7 7 0 1 1 14 0c0 5.4-7 11-7 11Z" />
                      <circle cx="12" cy="10" r="2.5" />
                    </svg>
                  </span>
                  <div>
                    <div className="text-xs font-bold text-ink">
                      {FACILITY_LOCATION.shortLocality}
                    </div>
                    <div className="font-mono text-[10px] text-steel">
                      {FACILITY_LOCATION.plusCode} · {lat.toFixed(5)}° N, {lng.toFixed(5)}° E
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div
                    role="group"
                    aria-label="Map zoom scope"
                    className="inline-flex rounded-lg border border-line/70 bg-label p-0.5"
                  >
                    {(
                      [
                        ['city', 'City'],
                        ['regional', 'Regional'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => changeScope(val)}
                        aria-pressed={scope === val}
                        className={`rounded-md inline-flex min-h-[24px] items-center px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                          scope === val
                            ? 'bg-white text-ink shadow-sm'
                            : 'text-steel hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  <div
                    role="group"
                    aria-label="OpenStreetMap layer"
                    className="inline-flex rounded-lg border border-line/70 bg-label p-0.5"
                  >
                    {(
                      [
                        ['mapnik', 'Standard'],
                        ['transportmap', 'Highways'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => changeLayer(val)}
                        aria-pressed={layer === val}
                        className={`rounded-md inline-flex min-h-[24px] items-center px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider transition ${
                          layer === val
                            ? 'bg-white text-ink shadow-sm'
                            : 'text-steel hover:text-ink'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="relative min-h-[260px] w-full flex-1 overflow-hidden bg-[#eceef2] sm:min-h-[380px]">
                {!iframeLoaded && (
                  <div className="hero-grid absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
                    <div className="rounded-xl border border-line/80 bg-white/95 px-5 py-4 shadow-sm backdrop-blur-xs">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-brand">
                        {embedTimedOut ? 'Map embed unavailable in this view' : 'Loading OpenStreetMap…'}
                      </div>
                      <div className="mt-1 text-sm font-bold text-ink">
                        {FACILITY_LOCATION.shortLocality}
                      </div>
                      <div className="mt-0.5 font-mono text-[11px] text-steel">
                        {FACILITY_LOCATION.plusCode} · {lat.toFixed(5)}° N, {lng.toFixed(5)}° E
                      </div>
                      {embedTimedOut && (
                        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                          <a
                            href={fullMapUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[28px] items-center rounded-full bg-[#b3141b] px-3.5 py-1 text-xs font-semibold text-white transition hover:bg-[#d0181f]"
                          >
                            Open interactive map ↗
                          </a>
                          <a
                            href={directionsUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex min-h-[28px] items-center rounded-full border border-line bg-white px-3.5 py-1 text-xs font-semibold text-ink transition hover:border-brand/45 hover:text-brand"
                          >
                            Get directions ↗
                          </a>
                        </div>
                      )}
                    </div>
                  </div>
                )}
                <iframe
                  key={embedUrl}
                  title="Metal-Pro Barandal, Calamba OpenStreetMap location"
                  src={embedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  onLoad={() => {
                    setIframeLoaded(true)
                    setEmbedTimedOut(false)
                  }}
                  onError={() => setEmbedTimedOut(true)}
                  className={`relative z-10 h-[calc(100%+24px)] w-full border-0 transition-opacity duration-300 ${
                    iframeLoaded ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 bg-white px-4 py-2.5 text-xs">
                <span className="text-steel">
                  Map data ©{' '}
                  <a
                    href="https://www.openstreetmap.org/copyright"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[24px] items-center font-medium text-ink hover:underline"
                  >
                    OpenStreetMap contributors
                  </a>
                </span>
                <div className="flex items-center gap-4 font-semibold">
                  <a
                    href={fullMapUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[24px] items-center text-steel transition hover:text-ink"
                  >
                    Open full map ↗
                  </a>
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-[24px] items-center text-brand transition hover:underline"
                  >
                    Get directions ↗
                  </a>
                </div>
              </div>
            </div>
          </Reveal>

          {/* ------------------------------------ regional HQ & exact address card */}
          <Reveal delay={140} className="flex h-full flex-col lg:col-span-5">
            <div className="relative flex h-full flex-1 flex-col justify-between overflow-hidden rounded-2xl bg-[#141519] p-4 text-white shadow-xl shadow-black/15 sm:p-7">
              <div className="hero-grid absolute inset-0 opacity-60" aria-hidden />
              <div
                className="absolute -right-12 -top-12 h-44 w-44 rounded-full bg-[#b3141b]/30 blur-3xl"
                aria-hidden
              />

              <div className="relative space-y-5">
                <div>
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.05] px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/75">
                    Metal Fabricator · Calamba HQ
                  </span>
                  <h3 className="mt-3 text-xl font-extrabold tracking-tight text-white">
                    {FACILITY_LOCATION.company}
                  </h3>
                  <p className="mt-2 text-sm leading-relaxed text-white/75">
                    {FACILITY_LOCATION.address}
                  </p>
                  <button
                    type="button"
                    onClick={() => void copyAddress()}
                    className="mt-2.5 inline-flex min-h-[24px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-wider text-white/80 transition hover:border-white/35 hover:text-white"
                  >
                    {copiedAddr ? 'Address copied ✓' : 'Copy HQ address'}
                  </button>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-white/[0.04] p-4 sm:grid-cols-2">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                      Telephone
                    </div>
                    <a
                      href={FACILITY_LOCATION.phoneHref}
                      className="mt-1 block min-h-[24px] leading-6 font-mono text-xs font-semibold text-white hover:text-[#ff8b8f]"
                    >
                      {FACILITY_LOCATION.phoneDisplay}
                    </a>
                  </div>
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                      Website
                    </div>
                    <a
                      href={FACILITY_LOCATION.websiteHref}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-1 block min-h-[24px] truncate leading-6 font-mono text-xs font-semibold text-white hover:text-[#ff8b8f]"
                    >
                      {FACILITY_LOCATION.websiteDisplay}
                    </a>
                  </div>
                  <div className="sm:col-span-2">
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                      Plus code
                    </div>
                    <div className="mt-1 font-mono text-xs font-semibold text-white/85">
                      {FACILITY_LOCATION.plusCode}
                    </div>
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                    Service zones
                  </div>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {FACILITY_LOCATION.serviceAreas.map((zone) => {
                      const active = activeZone === zone
                      return (
                        <button
                          key={zone}
                          type="button"
                          onClick={() => selectZone(zone)}
                          aria-pressed={active}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                            active
                              ? 'border-[#ef3b3f] bg-[#b3141b] text-white shadow-sm'
                              : 'border-white/10 bg-white/[0.05] text-white/80 hover:border-white/30 hover:text-white'
                          }`}
                        >
                          {zone}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                    Operating hours
                  </div>
                  <div className="mt-1 text-sm font-semibold text-white">
                    Monday – Saturday · 08:00 AM – 05:00 PM PHT
                  </div>
                </div>
              </div>

              <div className="relative mt-6 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <div>
                    <div className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-white/45">
                      Executive office
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-white">
                      {FACILITY_LOCATION.manager}
                    </div>
                    <div className="text-xs text-white/60">{FACILITY_LOCATION.managerTitle}</div>
                  </div>
                  <span className="rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2.5 py-1 font-mono text-[10px] font-bold uppercase text-emerald-300">
                    Barandal Hub
                  </span>
                </div>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  )
}
