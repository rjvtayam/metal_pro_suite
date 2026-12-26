import { useState, type ReactNode } from 'react'

import { ApiError } from '../lib/api'

export type SortDir = 'asc' | 'desc'
export type SortValue = string | number | null | undefined

export interface Column<T> {
  key: string
  header: ReactNode
  render: (row: T) => ReactNode
  className?: string
  /**
   * Opt-in column sorting: the comparable value for a row. Empty values
   * (null / undefined / '') sink to the bottom in both directions, numbers
   * compare numerically and strings compare naturally (case-insensitive).
   * Omit to keep the column static — rows stay in the server's order.
   */
  sortValue?: (row: T) => SortValue
}

interface DataTableProps<T> {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string
  loading?: boolean
  emptyMessage?: string
  /**
   * The list query failed (audit T2). Renders a loud error state instead of
   * the misleading "Nothing here yet" empty state — a failed load must never
   * look like an empty register. Pass react-query's `error` (null when fine).
   */
  error?: unknown
  onRowClick?: (row: T) => void
  /**
   * Initial sort (only honoured when that column defines a sortValue).
   * Without it, rows render in the order the server returned them.
   */
  defaultSort?: { key: string; dir: SortDir }
}

interface SortState {
  key: string
  dir: SortDir
}

const isEmpty = (v: SortValue): boolean => v === null || v === undefined || v === ''

/** Readable message for a failed list query. */
function errorText(err: unknown): string {
  if (err instanceof ApiError) return err.message
  if (err instanceof Error) return err.message
  if (typeof err === 'string' && err) return err
  return 'Unexpected error'
}

/** Numbers compare numerically; everything else compares naturally. */
function compareValues(a: SortValue, b: SortValue): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b), undefined, {
    numeric: true,
    sensitivity: 'base',
  })
}

/** Stacked chevrons — the active direction lights up in brand red. */
function SortIndicator({ active, dir }: { active: boolean; dir: SortDir }) {
  return (
    <span className="flex flex-col gap-px leading-none" aria-hidden>
      <span className={`text-[7px] ${active && dir === 'asc' ? 'text-brand' : 'text-steel/35'}`}>
        ▲
      </span>
      <span className={`text-[7px] ${active && dir === 'desc' ? 'text-brand' : 'text-steel/35'}`}>
        ▼
      </span>
    </span>
  )
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  loading = false,
  emptyMessage = 'Nothing here yet.',
  error,
  onRowClick,
  defaultSort,
}: DataTableProps<T>) {
  /* only accept a default sort when that column is actually sortable */
  const [sort, setSort] = useState<SortState | null>(() =>
    defaultSort && columns.find((c) => c.key === defaultSort.key)?.sortValue
      ? { ...defaultSort }
      : null,
  )

  /* click cycle: unsorted → asc → desc → back to the server's order */
  const toggleSort = (key: string) =>
    setSort((s) => {
      if (!s || s.key !== key) return { key, dir: 'asc' }
      if (s.dir === 'asc') return { key, dir: 'desc' }
      return null
    })

  if (loading) {
    return (
      <div className="overflow-hidden rounded-xl border border-line/60 bg-white shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
        <div className="h-9 border-b border-line/60 bg-label/70" aria-hidden />
        <div className="space-y-3 p-4" role="status" aria-label="Loading">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-5 w-full rounded" />
          ))}
        </div>
      </div>
    )
  }

  if (rows.length === 0) {
    if (error != null) {
      // Failed load ≠ empty register: say so loudly (audit T2).
      return (
        <div
          role="alert"
          className="rounded-xl border border-dashed border-brand/40 bg-brand-light/40 px-6 py-10 text-center"
        >
          <span
            className="mx-auto mb-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-brand/10"
            aria-hidden
          >
            <span className="h-2 w-2 rounded-full bg-brand" />
          </span>
          <p className="text-sm font-medium text-brand">
            Could not load this list — {errorText(error)}
          </p>
          <p className="mt-1 text-xs text-steel">Check your connection, then reload the page.</p>
        </div>
      )
    }
    return (
      <div className="rounded-xl border border-dashed border-line bg-white/70 px-6 py-10 text-center">
        <span
          className="mx-auto mb-2.5 flex h-9 w-9 items-center justify-center rounded-full bg-label"
          aria-hidden
        >
          <span className="h-2 w-2 rounded-full bg-steel/50" />
        </span>
        <p className="text-sm text-steel">{emptyMessage}</p>
      </div>
    )
  }

  /* client-side sort — only for columns that opted in via sortValue */
  let sorted = rows
  if (sort) {
    const valueOf = columns.find((c) => c.key === sort.key)?.sortValue
    if (valueOf) {
      const dir = sort.dir === 'asc' ? 1 : -1
      sorted = rows
        .map((row, i) => ({ row, i, v: valueOf(row) }))
        .sort((a, b) => {
          const aEmpty = isEmpty(a.v)
          const bEmpty = isEmpty(b.v)
          if (aEmpty || bEmpty) {
            if (aEmpty && bEmpty) return a.i - b.i
            return aEmpty ? 1 : -1 // nulls stay last in both directions
          }
          const cmp = compareValues(a.v, b.v)
          return cmp !== 0 ? cmp * dir : a.i - b.i // stable tie-break
        })
        .map((x) => x.row)
    }
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-line/60 bg-white shadow-[0_1px_3px_rgba(15,15,20,0.06)]">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b border-line bg-label/70 shadow-[inset_0_-1px_0_rgba(179,20,27,0.22)]">
            {columns.map((col) => {
              const sortable = Boolean(col.sortValue)
              const active = sortable && sort?.key === col.key
              const dir: SortDir = active && sort ? sort.dir : 'asc'
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={
                    !sortable
                      ? undefined
                      : active && sort
                        ? sort.dir === 'asc'
                          ? 'ascending'
                          : 'descending'
                        : 'none'
                  }
                  className={`px-2.5 py-1.5 text-left font-mono text-[9px] font-bold uppercase tracking-[0.1em] text-steel sm:px-3.5 sm:text-[10px] sm:tracking-[0.12em] ${col.className ?? ''}`}
                >
                  {sortable ? (
                    <button
                      type="button"
                      onClick={() => toggleSort(col.key)}
                      title={
                        active && sort
                          ? sort.dir === 'asc'
                            ? 'Sorted ascending — click for descending'
                            : 'Sorted descending — click to reset'
                          : 'Sort ascending'
                      }
                      className={`inline-flex min-h-[24px] items-center gap-1.5 transition-colors ${
                        active ? 'text-brand' : 'hover:text-ink'
                      }`}
                    >
                      <span>{col.header}</span>
                      <SortIndicator active={Boolean(active)} dir={dir} />
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              )
            })}
          </tr>
        </thead>
        <tbody>
          {sorted.map((row) => (
            <tr
              key={rowKey(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              className={`group border-b border-line/50 transition-colors last:border-0 ${
                onRowClick ? 'cursor-pointer hover:bg-brand-light/40' : ''
              }`}
            >
              {columns.map((col, idx) => (
                <td
                  key={col.key}
                  className={`px-2.5 py-2 text-xs align-top transition-shadow sm:px-3.5 sm:py-2.5 sm:text-sm ${
                    idx === 0 ? 'group-hover:shadow-[inset_3px_0_0_#b3141b]' : ''
                  } ${col.className ?? ''}`}
                >
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
