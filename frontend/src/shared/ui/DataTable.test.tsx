import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import { ApiError } from '../lib/api'
import { DataTable, type Column } from './DataTable'

/**
 * The list table's three states: rows, genuinely empty, and — the audit fix
 * (T2) — a failed query. A failed load must never masquerade as an empty
 * register, or the user reads an outage as "there is no data".
 */

type Row = { id: string; name: string }

const columns: Column<Row>[] = [{ key: 'name', header: 'Name', render: (r) => r.name }]

const row: Row = { id: 'r1', name: 'Alpha Steel' }

describe('DataTable states', () => {
  it('renders rows when the query succeeded', () => {
    render(<DataTable columns={columns} rows={[row]} rowKey={(r) => r.id} />)
    expect(screen.getByRole('table')).toBeInTheDocument()
    expect(screen.getByText('Alpha Steel')).toBeInTheDocument()
  })

  it('shows the empty message for a genuinely empty list', () => {
    render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        emptyMessage="No clients yet."
        error={null}
      />,
    )
    expect(screen.getByText('No clients yet.')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('shows a loud error state — not "empty" — when the query failed', () => {
    const error = new ApiError('http_error', 'Request failed with status code 503', 503)
    render(
      <DataTable
        columns={columns}
        rows={[]}
        rowKey={(r) => r.id}
        emptyMessage="No clients yet."
        error={error}
      />,
    )
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Could not load this list')
    expect(alert).toHaveTextContent('Request failed with status code 503')
    // the misleading empty state must NOT appear alongside it
    expect(screen.queryByText('No clients yet.')).not.toBeInTheDocument()
  })

  it('falls back to a generic message for a non-Error failure', () => {
    render(
      <DataTable columns={columns} rows={[]} rowKey={(r) => r.id} error={'boom'} />,
    )
    expect(screen.getByRole('alert')).toHaveTextContent('boom')
  })
})
