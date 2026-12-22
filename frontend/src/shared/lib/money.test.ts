import { describe, expect, it } from 'vitest'

import {
  centsToString,
  lineCents,
  parseDec,
  pctOfCents,
  sumCents,
  toCents,
  vatOnTopCents,
} from './money'

/**
 * These assertions are the contract with backend/app/modules/quotations/
 * service.py: line_amount = qty × unit_price HALF_UP 2dp, vat = subtotal × 12%
 * HALF_UP, totals as Decimal. Every expected value below is what Python's
 * Decimal quantize(HALF_UP) produces for the same inputs.
 */

describe('parseDec', () => {
  it('parses integer and fractional strings exactly', () => {
    expect(parseDec('12.345')).toEqual({ n: 12345n, scale: 3 })
    expect(parseDec('7')).toEqual({ n: 7n, scale: 0 })
    expect(parseDec(' 7 ')).toEqual({ n: 7n, scale: 0 })
    expect(parseDec('0.00')).toEqual({ n: 0n, scale: 2 })
  })

  it('rejects negatives, junk and over-precision', () => {
    expect(parseDec('-1')).toBeNull()
    expect(parseDec('1e5')).toBeNull()
    expect(parseDec('1,000')).toBeNull()
    expect(parseDec('abc')).toBeNull()
    expect(parseDec('')).toBeNull()
    expect(parseDec('1.')).toBeNull()
    expect(parseDec('.5')).toBeNull()
    // 6 decimals is the documented maximum; 7 is refused, never rounded.
    expect(parseDec('1.123456')).not.toBeNull()
    expect(parseDec('1.1234567')).toBeNull()
  })
})

describe('lineCents', () => {
  it('multiplies without floats', () => {
    // 10 × 1234.50 = 12,345.00
    expect(lineCents('10', '1234.50')).toBe(1234500n)
    // 0.1 × 0.2 is the classic float trap; exact math gives 0.02.
    expect(lineCents('0.1', '0.2')).toBe(2n)
  })

  it('rounds HALF_UP at 2dp, like the server', () => {
    // 3 × 0.335 = 1.005 → 1.01
    expect(lineCents('3', '0.335')).toBe(101n)
    // 1 × 2.005 = 2.005 → 2.01
    expect(lineCents('1', '2.005')).toBe(201n)
    // 1 × 2.0049 = 2.0049 → 2.00
    expect(lineCents('1', '2.0049')).toBe(200n)
    // 1 × 0.005 = 0.005 → 0.01 (exact half rounds away from zero)
    expect(lineCents('1', '0.005')).toBe(1n)
    // 5 × 2.5 = 12.50 → 1250
    expect(lineCents('5', '2.5')).toBe(1250n)
  })

  it('supports fractional quantities', () => {
    // 2.5 kg × 120.00 = 300.00
    expect(lineCents('2.5', '120.00')).toBe(30000n)
  })

  it('is null for zero quantity, negatives or junk', () => {
    expect(lineCents('0', '100')).toBeNull()
    expect(lineCents('1', '-100')).toBeNull()
    expect(lineCents('-1', '100')).toBeNull()
    expect(lineCents('one', '100')).toBeNull()
  })

  it('keeps far more than 2dp of headroom for huge products', () => {
    // 999,999,999 units × ₱999,999,999.00 = ₱999,999,998,000,000,001.00.
    // A float would lose the last digits (9.999999980000001e17); bigint
    // arithmetic is exact all the way to cents.
    expect(lineCents('999999999', '999999999')).toBe(99999999800000000100n)
  })
})

describe('sumCents', () => {
  it('adds exact cents', () => {
    expect(sumCents([100n, 250n, 5n])).toBe(355n)
  })

  it('is null for an empty list or any invalid line', () => {
    expect(sumCents([])).toBeNull()
    expect(sumCents([100n, null])).toBeNull()
  })
})

describe('vatOnTopCents', () => {
  it('matches the 12% quotation VAT', () => {
    // 12,345.00 × 12% = 1,481.40
    expect(vatOnTopCents(1234500n)).toBe(148140n)
    expect(vatOnTopCents(0n)).toBe(0n)
  })

  it('rounds the half-cent up', () => {
    // 0.13 × 12% = 0.0156 → 0.02
    expect(vatOnTopCents(13n)).toBe(2n)
    // 0.01 × 12% = 0.0012 → 0.00
    expect(vatOnTopCents(1n)).toBe(0n)
  })
})

describe('centsToString', () => {
  it('renders a Decimal-safe 2dp string', () => {
    expect(centsToString(1234500n)).toBe('12345.00')
    expect(centsToString(5n)).toBe('0.05')
    expect(centsToString(0n)).toBe('0.00')
    expect(centsToString(-123n)).toBe('-1.23')
  })

  it('round-trips through toCents', () => {
    for (const cents of [0n, 1n, 99n, 100n, 123456789n, -4500n]) {
      expect(toCents(centsToString(cents))).toBe(cents)
    }
  })
})

describe('toCents', () => {
  it('parses NUMERIC(14,2) strings', () => {
    expect(toCents('1234.50')).toBe(123450n)
    expect(toCents('1234.5')).toBe(123450n)
    expect(toCents('12')).toBe(1200n)
    expect(toCents('0.05')).toBe(5n)
    expect(toCents('-0.05')).toBe(-5n)
  })

  it('treats empty input as zero', () => {
    expect(toCents(undefined)).toBe(0n)
    expect(toCents('')).toBe(0n)
    expect(toCents('   ')).toBe(0n)
  })

  it('truncates beyond two decimals instead of rounding', () => {
    // Display-only helper: server values are already 2dp. Never let a stray
    // 3dp value round silently to a different cent.
    expect(toCents('1.239')).toBe(123n)
    expect(toCents('1.999')).toBe(199n)
  })

  it('degrades to zero on malformed input instead of throwing', () => {
    // BigInt('12e') throws — one bad API value would white-screen the whole
    // dashboard render (audit T2). A wrong amount beats a blank page.
    expect(toCents('1.2e5')).toBe(0n)
    expect(toCents('abc')).toBe(0n)
    expect(toCents('12a')).toBe(0n)
    expect(toCents('12.34.56')).toBe(0n)
    expect(toCents('-')).toBe(0n)
    expect(toCents('1,000.00')).toBe(0n)
  })
})

describe('pctOfCents', () => {
  it('computes integer percentages used by progress bars', () => {
    expect(pctOfCents(500n, 1000n)).toBe(50)
    expect(pctOfCents(1n, 3n)).toBe(33) // floored, never 34
    expect(pctOfCents(999n, 1000n)).toBe(99)
  })

  it('clamps at 0 and 100', () => {
    expect(pctOfCents(0n, 1000n)).toBe(0)
    expect(pctOfCents(1000n, 1000n)).toBe(100)
    expect(pctOfCents(2000n, 1000n)).toBe(100)
    expect(pctOfCents(500n, 0n)).toBe(0)
    expect(pctOfCents(500n, -10n)).toBe(0)
  })
})
