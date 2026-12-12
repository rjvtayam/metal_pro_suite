import { describe, expect, it } from 'vitest'

import { formatAmount, formatCurrency, formatDate, formatPercent } from './formatters'

/**
 * Display edge only: values arrive as NUMERIC strings from the API and are
 * formatted with the Philippine locale. Exact strings are asserted so a locale
 * or Intl change in the toolchain is caught rather than silently shipped.
 */

describe('formatCurrency', () => {
  it('formats peso amounts with two decimals', () => {
    expect(formatCurrency('1234.5')).toBe('₱1,234.50')
    expect(formatCurrency('1234567.89')).toBe('₱1,234,567.89')
    expect(formatCurrency(0)).toBe('₱0.00')
    expect(formatCurrency('-500.00')).toBe('-₱500.00')
  })

  it('returns an em dash for missing or unparseable values', () => {
    expect(formatCurrency(null)).toBe('—')
    expect(formatCurrency(undefined)).toBe('—')
    expect(formatCurrency('')).toBe('—')
    expect(formatCurrency('not-a-number')).toBe('—')
    expect(formatCurrency('abc')).toBe('—')
  })
})

describe('formatAmount', () => {
  it('groups thousands without a currency symbol', () => {
    expect(formatAmount('1234.5')).toBe('1,234.50')
    expect(formatAmount(1234567)).toBe('1,234,567.00')
    expect(formatAmount('0')).toBe('0.00')
  })

  it('returns an em dash for missing values', () => {
    expect(formatAmount(null)).toBe('—')
    expect(formatAmount('')).toBe('—')
    expect(formatAmount('garbage')).toBe('—')
  })
})

describe('formatPercent', () => {
  it('appends a percent sign and trims trailing zeros', () => {
    expect(formatPercent('12.5')).toBe('12.5%')
    expect(formatPercent('40')).toBe('40%')
    expect(formatPercent(100)).toBe('100%')
    expect(formatPercent('33.333')).toBe('33.33%')
  })

  it('returns an em dash for missing values', () => {
    expect(formatPercent(null)).toBe('—')
    expect(formatPercent('')).toBe('—')
    expect(formatPercent('n/a')).toBe('—')
  })
})

describe('formatDate', () => {
  it('formats a date-only string without a UTC off-by-one', () => {
    // Date-only values are anchored at local midnight; parsing them as UTC
    // would show the previous day in Manila.
    expect(formatDate('2026-06-30')).toBe('Jun 30, 2026')
    expect(formatDate('2026-01-01')).toBe('Jan 01, 2026')
  })

  it('formats full ISO timestamps', () => {
    expect(formatDate('2026-06-30T08:15:00+08:00')).toBe('Jun 30, 2026')
  })

  it('returns an em dash for missing or invalid values', () => {
    expect(formatDate(null)).toBe('—')
    expect(formatDate(undefined)).toBe('—')
    expect(formatDate('')).toBe('—')
    expect(formatDate('not-a-date')).toBe('—')
  })
})
