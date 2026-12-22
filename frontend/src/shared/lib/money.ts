/**
 * Exact decimal preview arithmetic — mirrors backend Decimal math so the
 * numbers on screen always match what the server will persist
 * (quotations/service.py: line_amount = qty * unit_price HALF_UP 2dp,
 * subtotal = Σ lines, vat = subtotal * 0.12 HALF_UP, total = subtotal + vat).
 *
 * Strings in, integer cents out (bigint) — floats never touch money here.
 * NOTE: quotation VAT is added ON TOP; billing VAT is inclusive (net/1.12).
 */

interface Dec {
  n: bigint
  scale: number
}

const DEC_RE = /^\d{1,18}(\.\d{1,6})?$/

/** "12.345" -> { n: 12345n, scale: 3 }; null for junk / negatives. */
export function parseDec(raw: string): Dec | null {
  const t = (raw ?? '').trim()
  if (!DEC_RE.test(t)) return null
  const [int, frac = ''] = t.split('.')
  return { n: BigInt(int + frac), scale: frac.length }
}

/** Round `n` (given at `from` scale) to `to` places, HALF_UP. Non-negative. */
function roundScale(n: bigint, from: number, to: number): bigint {
  if (from <= to) return n * 10n ** BigInt(to - from)
  const div = 10n ** BigInt(from - to)
  const q = n / div
  const r = n % div
  return r * 2n >= div ? q + 1n : q
}

/** qty * unit_price -> cents, HALF_UP to 2dp; null when either input is invalid. */
export function lineCents(qty: string, unitPrice: string): bigint | null {
  const q = parseDec(qty)
  const p = parseDec(unitPrice)
  if (!q || !p || q.n <= 0n || p.n < 0n) return null
  return roundScale(q.n * p.n, q.scale + p.scale, 2)
}

/** Sum of line cents; null if any line is invalid or the list is empty. */
export function sumCents(lines: (bigint | null)[]): bigint | null {
  if (lines.length === 0 || lines.some((l) => l === null)) return null
  return lines.reduce<bigint>((acc, l) => acc + (l as bigint), 0n)
}

/** 12% VAT computed ON TOP of a 2dp subtotal, HALF_UP — quotation math. */
export function vatOnTopCents(subtotalCents: bigint): bigint {
  const x = subtotalCents * 12n
  const div = 100n
  const q = x / div
  const r = x % div
  return r * 2n >= div ? q + 1n : q
}

/** Integer cents -> "1234.56" (a Decimal-safe string for the API). */
export function centsToString(cents: bigint): string {
  const neg = cents < 0n
  const abs = neg ? -cents : cents
  const s = abs.toString().padStart(3, '0')
  return `${neg ? '-' : ''}${s.slice(0, -2)}.${s.slice(-2)}`
}

/** NUMERIC(14,2) string -> exact integer cents (no floats touch money). */
export function toCents(v: string | undefined): bigint {
  const t = (v ?? '').trim()
  if (!t) return 0n
  const neg = t.startsWith('-')
  const parts = (neg ? t.slice(1) : t).split('.')
  // Guard (audit T2): one malformed amount — scientific notation ("1.2e5"),
  // a stray letter, a second dot — would throw inside BigInt and take the
  // whole dashboard render down with it. Degrade to 0 instead of crashing.
  if (parts.length > 2) return 0n
  const [i, f = ''] = parts
  if (!/^\d*$/.test(i) || !/^\d*$/.test(f)) return 0n
  const frac = (f + '00').slice(0, 2)
  const cents = BigInt((i || '0') + frac)
  return neg ? -cents : cents
}

/** Exact integer percentage (0..100) from BigInt cent amounts. */
export function pctOfCents(part: bigint, whole: bigint): number {
  if (whole <= 0n || part <= 0n) return 0
  if (part >= whole) return 100
  return Number((part * 100n) / whole)
}
