/**
 * Lightweight motion helpers — no animation library needed.
 *  * Reveal  — fades/translates children in the first time they scroll into
 *              view (IntersectionObserver), with an optional stagger delay.
 *  * CountUp — animates a number from 0 to `value` with an ease-out curve.
 *              Both honor prefers-reduced-motion (jump straight to the end).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  )
}

export function Reveal({
  children,
  className = '',
  delay = 0,
}: {
  children: ReactNode
  className?: string
  /** ms of extra transition delay (for staggering siblings) */
  delay?: number
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true)
          io.disconnect()
        }
      },
      { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [])

  return (
    <div
      ref={ref}
      className={`reveal ${inView ? 'in' : ''} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </div>
  )
}

/** Animates `value` up from 0 once scrolled into view (or after `delay`), easing out. */
export function CountUp({
  value,
  format,
  duration = 900,
  delay = 0,
}: {
  value: number
  /** renders the in-flight number (round inside for whole numbers) */
  format: (n: number) => string
  duration?: number
  delay?: number
}) {
  const ref = useRef<HTMLSpanElement | null>(null)
  const [inView, setInView] = useState(() => prefersReducedMotion())
  const [n, setN] = useState(() => (prefersReducedMotion() ? value : 0))

  useEffect(() => {
    if (inView) return
    const el = ref.current
    if (!el) return
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true)
          io.disconnect()
        }
      },
      { threshold: 0.15 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [inView])

  useEffect(() => {
    if (!inView) return
    if (prefersReducedMotion()) {
      const id = requestAnimationFrame(() => setN(value))
      return () => cancelAnimationFrame(id)
    }
    let raf = 0
    let start = 0
    const tick = (t: number) => {
      if (!start) start = t
      const p = Math.min(1, (t - start) / duration)
      const eased = 1 - Math.pow(1 - p, 3) // ease-out cubic
      setN(value * eased)
      if (p < 1) raf = requestAnimationFrame(tick)
      else setN(value) // land exactly on the target
    }
    const timer = window.setTimeout(() => {
      raf = requestAnimationFrame(tick)
    }, delay)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(raf)
    }
  }, [inView, value, duration, delay])

  return (
    <span ref={ref} className="tabular-nums">
      {format(n)}
    </span>
  )
}
