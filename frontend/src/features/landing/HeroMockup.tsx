import type { ReactNode } from 'react'
import { IconCheck } from './LandingIcons'

export function HeroTelemetryCard({
  eyebrow,
  status,
  statusTone,
  code,
  meta,
  accent,
  positionClass,
}: {
  eyebrow: string
  status: string
  statusTone: string
  code: string
  meta?: string
  accent: ReactNode
  positionClass: string
}) {
  return (
    <div
      className={`overflow-hidden rounded-xl border border-white/15 bg-gradient-to-br from-[#191b22]/95 via-[#14161c]/95 to-[#1d1418]/90 px-3.5 py-2.5 shadow-[0_18px_38px_-14px_rgba(0,0,0,0.8)] backdrop-blur-xl ${positionClass}`}
    >
      <div
        className="pointer-events-none absolute inset-x-3 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
        aria-hidden
      />
      <div
        className="pointer-events-none absolute left-1.5 top-1.5 h-2 w-2 rounded-tl-[2px] border-l border-t border-white/35"
        aria-hidden
      />
      <div className="flex items-center justify-between gap-3">
        <span className="font-mono text-[9.5px] font-bold uppercase tracking-[0.18em] text-white/45">
          {eyebrow}
        </span>
        <span
          className={`rounded border px-1.5 py-0.5 font-mono text-[8.5px] font-extrabold uppercase tracking-wider ${statusTone}`}
        >
          {status}
        </span>
      </div>
      <div className="mt-1.5 flex items-center gap-2">
        {accent}
        <span className="font-mono text-xs font-bold tracking-tight text-white">{code}</span>
        {meta && (
          <span className="ml-auto pl-2 font-mono text-[11px] font-bold text-[#ff8589]">{meta}</span>
        )}
      </div>
    </div>
  )
}

export function Mockup() {
  return (
    <div className="relative mx-auto h-[430px] w-full max-w-[460px]">
      {/* ambient red glow */}
      <div className="absolute -right-10 -top-10 h-72 w-72 rounded-full bg-[#b3141b]/35 blur-[90px]" />
      {/* rotating dashed ring */}
      <svg
        viewBox="0 0 200 200"
        className="anim-spin-slow absolute left-1/2 top-1/2 h-80 w-80 -translate-x-1/2 -translate-y-1/2 opacity-40"
        aria-hidden
      >
        <circle
          cx="100"
          cy="100"
          r="92"
          fill="none"
          stroke="#b3141b"
          strokeWidth="1.2"
          strokeDasharray="4 10"
        />
      </svg>

      {/* main quotation card */}
      <div className="sweep anim-rise delay-2 absolute left-0 top-[74px] w-[83%] overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-br from-[#191b22]/90 via-[#15171d]/85 to-[#231418]/80 p-5 shadow-[0_24px_54px_-16px_rgba(0,0,0,0.78)] backdrop-blur-xl">
        <div
          className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white/30 to-transparent"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute left-2.5 top-2.5 h-2.5 w-2.5 rounded-tl border-l border-t border-[#ef3b3f]/65"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute bottom-2.5 right-2.5 h-2.5 w-2.5 rounded-br border-b border-r border-white/20"
          aria-hidden
        />
        <div className="flex items-center justify-between">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-white/45">
              02 · Quotation
            </div>
            <div className="mt-0.5 flex flex-wrap items-center gap-2">
              <span className="font-mono text-sm font-bold text-white">QT-2026-0001-R1</span>
              <span className="rounded border border-emerald-400/35 bg-emerald-400/10 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase tracking-wider text-emerald-300">
                Accepted
              </span>
            </div>
          </div>
        </div>
        <div className="mt-4 space-y-2.5">
          {[
            { w: '82%', label: 'Fabricate & install canopy', amt: '₱•••.••' },
            { w: '64%', label: 'Structural steel paint system', amt: '₱•••.••' },
            { w: '73%', label: 'Delivery & erection (Calamba)', amt: '₱•••.••' },
          ].map((line, i) => (
            <div key={line.label} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs text-white/75">{line.label}</div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-white/10">
                  <div
                    className={`anim-grow-x delay-${3 + i} h-full rounded-full bg-gradient-to-r from-[#b3141b] to-[#ef3b3f]`}
                    style={{ width: line.w }}
                  />
                </div>
              </div>
              <span className="font-mono text-xs font-semibold text-white/90">{line.amt}</span>
            </div>
          ))}
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-white/45">
            Total incl. 12% VAT
          </span>
          <span className="font-mono text-base font-bold text-white">₱•,•••.••</span>
        </div>
      </div>

      {/* 4 unified HUD telemetry satellite cards positioned cleanly around the main sheet */}
      <HeroTelemetryCard
        eyebrow="01 · Inquiry"
        status="Open"
        statusTone="border-sky-400/35 bg-sky-400/10 text-sky-300"
        code="INQ-2026-0042"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-sky-400/30 bg-sky-400/10">
            <span className="h-2 w-2 rounded-full bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
          </span>
        }
        positionClass="anim-float delay-8 absolute left-0 top-0"
      />

      <HeroTelemetryCard
        eyebrow="05 · Billing"
        status="Approved"
        statusTone="border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
        code="PB-2026-0001-01"
        meta="₱•,•••.••"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-[#ef3b3f]/40 bg-[#b3141b]/25 font-mono text-[10px] font-bold text-[#ff8b8f]">
            ₱
          </span>
        }
        positionClass="anim-float delay-4 absolute right-0 top-2"
      />

      <HeroTelemetryCard
        eyebrow="03 · Fabrication"
        status="Released"
        statusTone="border-[#ef3b3f]/40 bg-[#b3141b]/20 text-[#ff8b8f]"
        code="BOM-2026-0001"
        accent={
          <span className="flex h-5 shrink-0 items-center justify-center rounded-md border border-[#ef3b3f]/40 bg-[#b3141b]/25 px-1.5 font-mono text-[9.5px] font-extrabold text-[#ff8b8f]">
            V2
          </span>
        }
        positionClass="anim-float delay-6 absolute bottom-[52px] right-0"
      />

      <HeroTelemetryCard
        eyebrow="04 · Closeout"
        status="Signed"
        statusTone="border-emerald-400/35 bg-emerald-400/10 text-emerald-300"
        code="COC-2026-0001"
        accent={
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#b3141b] text-white shadow-sm shadow-[#b3141b]/40">
            <IconCheck className="h-3.5 w-3.5" />
          </span>
        }
        positionClass="anim-float-tilt absolute bottom-2 left-2"
      />
    </div>
  )
}
