import type { CocOrientation } from './types'

const OPTIONS: { value: CocOrientation; label: string }[] = [
  { value: 'portrait', label: 'Portrait' },
  { value: 'landscape', label: 'Landscape' },
]

/** Segmented Portrait / Landscape layout switcher for COC preview, print, and PDF export. */
export function CocOrientationControl({
  value,
  onChange,
}: {
  value: CocOrientation
  onChange: (next: CocOrientation) => void
}) {
  return (
    <div
      role="group"
      aria-label="Certificate layout orientation"
      className="coc-no-print inline-flex items-center rounded-lg border border-line/70 bg-[#fafafb] p-0.5"
    >
      {OPTIONS.map((opt) => {
        const active = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className={`rounded-md px-2.5 py-1 text-xs font-semibold transition ${
              active ? 'bg-[#141519] text-white shadow-xs' : 'text-steel hover:text-ink'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
