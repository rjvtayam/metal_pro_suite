import type { DashboardComparisonOut } from '../../shared/api/generated/model'
import { formatCurrency } from '../../shared/lib/formatters'
import type { ComparisonGrain } from '../../shared/lib/preferences'

export type ComparisonMatchMode = 'ptd' | 'full'

export function getLocalTodayIso(): string {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function parseIsoDate(iso: string): [number, number, number] {
  const [y, m, d] = iso.split('-').map(Number)
  return [y || 2026, m || 1, d || 1]
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function toIsoDate(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

export function stepAnchorDate(
  iso: string,
  grain: ComparisonGrain,
  direction: -1 | 1,
): string {
  const [y, m, d] = parseIsoDate(iso)
  if (grain === 'week') {
    const dt = new Date(Date.UTC(y, m - 1, d + direction * 7))
    return toIsoDate(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate())
  }
  if (grain === 'month') {
    const zeroIdx = y * 12 + (m - 1) + direction
    const ny = Math.floor(zeroIdx / 12)
    const nm = (zeroIdx % 12) + 1
    const nd = Math.min(d, daysInMonth(ny, nm))
    return toIsoDate(ny, nm, nd)
  }
  const ny = y + direction
  const nd = Math.min(d, daysInMonth(ny, m))
  return toIsoDate(ny, m, nd)
}

export function grainShortLabel(grain: ComparisonGrain): string {
  if (grain === 'week') return 'WoW'
  if (grain === 'month') return 'MoM'
  return 'YoY'
}

export function formatPctBadge(
  pctChange: string | null | undefined,
  deltaPositive: boolean,
  suffix = '',
): { label: string; trend: 'up' | 'down' | 'neutral' } {
  if (pctChange === null || pctChange === undefined) {
    return deltaPositive
      ? { label: `NEW${suffix ? ` ${suffix}` : ''}`, trend: 'up' }
      : { label: `—${suffix ? ` ${suffix}` : ''}`, trend: 'neutral' }
  }
  const num = Number(pctChange)
  if (!Number.isFinite(num) || num === 0) {
    return { label: `0.0%${suffix ? ` ${suffix}` : ''}`, trend: 'neutral' }
  }
  const sign = num > 0 ? '+' : ''
  return {
    label: `${sign}${num.toFixed(1)}%${suffix ? ` ${suffix}` : ''}`,
    trend: num > 0 ? 'up' : 'down',
  }
}

export function formatSignedMoneyDelta(rawDelta: string): string {
  const val = Number(rawDelta)
  if (!Number.isFinite(val) || val === 0) return '₱0.00'
  const sign = val > 0 ? '+' : '-'
  return `${sign}${formatCurrency(Math.abs(val).toFixed(2))}`
}

export function formatSignedIntDelta(delta: number): string {
  if (delta === 0) return '0'
  return delta > 0 ? `+${delta}` : String(delta)
}

export function exportComparisonCsv(data: DashboardComparisonOut): void {
  const lines: string[] = [
    ['METAL-PRO Suite Comparison Report', `${data.grain.toUpperCase()} (${data.mode.toUpperCase()})`].join(','),
    ['Current Period', `"${data.current_label}"`, data.current_start, data.current_end].join(','),
    ['Previous Period', `"${data.previous_label}"`, data.previous_start, data.previous_end].join(','),
    '',
    ['KPI Summary', 'Current', 'Previous', 'Delta', 'Pct Change %'].join(','),
    [
      'Billed (Net)',
      data.kpis.billed_net.current,
      data.kpis.billed_net.previous,
      data.kpis.billed_net.delta,
      data.kpis.billed_net.pct_change ?? 'NEW',
    ].join(','),
    [
      'Payments Collected',
      data.kpis.collected.current,
      data.kpis.collected.previous,
      data.kpis.collected.delta,
      data.kpis.collected.pct_change ?? 'NEW',
    ].join(','),
    [
      'Accepted Contracts',
      data.kpis.contracted_value.current,
      data.kpis.contracted_value.previous,
      data.kpis.contracted_value.delta,
      data.kpis.contracted_value.pct_change ?? 'NEW',
    ].join(','),
    [
      'Projects Created',
      data.kpis.projects_created.current,
      data.kpis.projects_created.previous,
      data.kpis.projects_created.delta,
      data.kpis.projects_created.pct_change ?? 'NEW',
    ].join(','),
    [
      'Quotations Created',
      data.kpis.quotations_count.current,
      data.kpis.quotations_count.previous,
      data.kpis.quotations_count.delta,
      data.kpis.quotations_count.pct_change ?? 'NEW',
    ].join(','),
    [
      'Certificates Created',
      data.kpis.certificates_count.current,
      data.kpis.certificates_count.previous,
      data.kpis.certificates_count.delta,
      data.kpis.certificates_count.pct_change ?? 'NEW',
    ].join(','),
    [
      'Operational Documents',
      data.kpis.documents_total.current,
      data.kpis.documents_total.previous,
      data.kpis.documents_total.delta,
      data.kpis.documents_total.pct_change ?? 'NEW',
    ].join(','),
    '',
    [
      'Bucket',
      'Current Billed',
      'Previous Billed',
      'Current Collected',
      'Previous Collected',
      'Current Contracted',
      'Previous Contracted',
      'Current Docs',
      'Previous Docs',
    ].join(','),
    ...data.buckets.map((b) =>
      [
        `"${b.label}"`,
        b.current_billed,
        b.previous_billed,
        b.current_collected,
        b.previous_collected,
        b.current_contracted,
        b.previous_contracted,
        b.current_docs,
        b.previous_docs,
      ].join(','),
    ),
    '',
    ['Annual Benchmark Year', 'Billed (Net)', 'Collected', 'Accepted Contracts', 'Projects', 'Documents'].join(','),
    ...data.annual_trend.map((y) =>
      [y.year, y.billed_net, y.collected, y.contracted_value, y.projects_count, y.documents_count].join(','),
    ),
  ]

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `metalpro-comparison-${data.grain}-${data.anchor_date}.csv`
  link.click()
  URL.revokeObjectURL(url)
}
