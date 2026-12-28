const stroke = {
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.8,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
}

export function IconDoc(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5M9 13h6M9 17h4" />
    </svg>
  )
}

export function IconLayers(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="m12 3 9 5-9 5-9-5 9-5Z" />
      <path d="m3 13 9 5 9-5M3 17l9 5 9-5" />
    </svg>
  )
}

export function IconAward(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <circle cx="12" cy="9" r="5.5" />
      <path d="M8.5 13.5 7 21l5-2.5L17 21l-1.5-7.5" />
    </svg>
  )
}

export function IconWallet(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <rect x="3" y="6" width="18" height="13" rx="2" />
      <path d="M3 10h18M16.5 14.5h.01" />
    </svg>
  )
}

export function IconShield(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M12 3 5 6v5c0 4.4 3 8.3 7 9.5 4-1.2 7-5.1 7-9.5V6l-7-3Z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  )
}

export function IconCalc(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8 7h8M8.5 11h.01M12 11h.01M15.5 11h.01M8.5 14.5h.01M12 14.5h.01M15.5 14.5h.01M8.5 18h.01M12 18h.01M15.5 18h.01" />
    </svg>
  )
}

export function IconArrow(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </svg>
  )
}

export function IconCheck(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="m5 13 4 4L19 7" />
    </svg>
  )
}

export function IconX(p: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={p.className} {...stroke}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  )
}
