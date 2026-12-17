import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { server } from '../../test/server'
import { AuthContext } from '../auth/auth'
import { NotificationMenu } from './NotificationMenu'

interface MockNotification {
  key: string
  category: string
  severity: string
  title: string
  message: string
  actor_name: string | null
  target_path: string
  is_read: boolean
  created_at: string
}

function renderMenu() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          user: {
            id: 'user-1',
            email: 'admin@metalpro.test',
            full_name: 'Admin',
            role: 'admin',
          },
          loading: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <NotificationMenu />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

function setupMockFeed(initialItems: MockNotification[]) {
  let items = [...initialItems]
  const batchReadCalls: string[][] = []
  const deleteCalls: string[][] = []
  const clearAllCalls: boolean[] = []

  const snapshot = () => ({
    items,
    unread_count: items.filter((i) => !i.is_read).length,
    urgent_count: items.filter(
      (i) => !i.is_read && (i.severity === 'urgent' || i.severity === 'warning'),
    ).length,
  })

  server.use(
    http.get('/api/v1/notifications', () => HttpResponse.json(snapshot())),
    http.post('/api/v1/notifications/mark-read-batch', async ({ request }) => {
      const body = (await request.json()) as { keys: string[] }
      batchReadCalls.push(body.keys)
      const set = new Set(body.keys)
      items = items.map((it) => (set.has(it.key) ? { ...it, is_read: true } : it))
      const s = snapshot()
      return HttpResponse.json({
        ok: true,
        unread_count: s.unread_count,
        urgent_count: s.urgent_count,
        total_count: s.items.length,
      })
    }),
    http.post('/api/v1/notifications/delete', async ({ request }) => {
      const body = (await request.json()) as { keys: string[] }
      deleteCalls.push(body.keys)
      const set = new Set(body.keys)
      items = items.filter((it) => !set.has(it.key))
      const s = snapshot()
      return HttpResponse.json({
        ok: true,
        unread_count: s.unread_count,
        urgent_count: s.urgent_count,
        total_count: s.items.length,
      })
    }),
    http.post('/api/v1/notifications/clear-all', async ({ request }) => {
      const body = (await request.json()) as { read_only?: boolean } | null
      const readOnly = Boolean(body?.read_only)
      clearAllCalls.push(readOnly)
      items = readOnly ? items.filter((it) => !it.is_read) : []
      const s = snapshot()
      return HttpResponse.json({
        ok: true,
        unread_count: s.unread_count,
        urgent_count: s.urgent_count,
        total_count: s.items.length,
      })
    }),
  )

  return { batchReadCalls, deleteCalls, clearAllCalls }
}

const SAMPLE_ITEMS: MockNotification[] = [
  {
    key: 'wac-expiring:1:2026-12-20',
    category: 'certificate',
    severity: 'warning',
    title: 'Warranty expiring in 4d · WAC-2026-0001',
    message: 'PRJ-2026-0001 · Steel Canopy',
    actor_name: null,
    target_path: '/projects/1/warranty',
    is_read: false,
    created_at: new Date().toISOString(),
  },
  {
    key: 'audit:2',
    category: 'quotation',
    severity: 'urgent',
    title: 'Quotation sent to client',
    message: 'QT-2026-0002 · by Team',
    actor_name: null,
    target_path: '/projects/2/quotation',
    is_read: false,
    created_at: new Date().toISOString(),
  },
  {
    key: 'audit:3',
    category: 'billing',
    severity: 'info',
    title: 'Billing approved',
    message: 'PB-2026-0001 · by Team',
    actor_name: null,
    target_path: '/projects/3/billing',
    is_read: true,
    created_at: new Date().toISOString(),
  },
]

describe('NotificationMenu', () => {
  it('hides checkboxes by default and reveals Selection Mode with Check read + Check all', async () => {
    const user = userEvent.setup()
    const { batchReadCalls, deleteCalls } = setupMockFeed(SAMPLE_ITEMS)
    renderMenu()

    const bell = await screen.findByRole('button', { name: /Notifications \(2 unread\)/i })
    await user.click(bell)
    await screen.findByText('Billing approved')

    // Zero checkboxes visible until the user activates Selection Mode.
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)

    // Toggle Selection Mode via the header icon button.
    await user.click(screen.getByRole('button', { name: 'Select notifications' }))

    const checkAll = await screen.findByRole('checkbox', { name: 'Check all notifications' })
    expect(checkAll).not.toBeChecked()

    // "Check read (1)" automatically checks only the read item while keeping unread unchecked.
    await user.click(screen.getByRole('button', { name: 'Check read (1)' }))
    expect(screen.getByText('1 selected')).toBeInTheDocument()
    expect((checkAll as HTMLInputElement).indeterminate).toBe(true)

    // Clicking an unread notification row inside Selection Mode adds it too (no navigation).
    await user.click(screen.getByText('Quotation sent to client'))
    expect(screen.getByText('2 selected')).toBeInTheDocument()

    // Delete both the read item and the checked unread item together.
    await user.click(screen.getByRole('button', { name: 'Delete (2)' }))
    await waitFor(() => expect(deleteCalls).toHaveLength(1))
    expect(deleteCalls[0]).toEqual(['audit:2', 'audit:3'])

    // Check all selects the remaining unread item and batch marks read cleanly.
    await user.click(screen.getByRole('checkbox', { name: 'Check all notifications' }))
    await user.click(screen.getByRole('button', { name: 'Mark read' }))
    await waitFor(() => expect(batchReadCalls).toEqual([['wac-expiring:1:2026-12-20']]))

    // Mark read exits Selection Mode so checkboxes are hidden again.
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
  })

  it('supports single-row Delete and inline-confirmed Clear all', async () => {
    const user = userEvent.setup()
    const { deleteCalls, clearAllCalls } = setupMockFeed(SAMPLE_ITEMS)
    renderMenu()

    await user.click(await screen.findByRole('button', { name: /Notifications \(2 unread\)/i }))

    // Single inline delete on one item in normal view.
    await user.click(screen.getByRole('button', { name: 'Delete Billing approved' }))
    await waitFor(() => expect(deleteCalls).toEqual([['audit:3']]))
    await waitFor(() => expect(screen.queryByText('Billing approved')).not.toBeInTheDocument())

    // Clear all asks for inline confirmation before calling /clear-all.
    await user.click(screen.getByRole('button', { name: 'Clear all' }))
    expect(screen.getByText(/Remove all 2 notification\(s\)/i)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Confirm' }))

    await waitFor(() => expect(clearAllCalls).toEqual([false]))
    await waitFor(() => expect(screen.getByText('No matching notifications')).toBeInTheDocument())
  })

  it('displays an alert banner instead of failing silently when delete fails', async () => {
    const user = userEvent.setup()
    setupMockFeed(SAMPLE_ITEMS)
    server.use(
      http.post('/api/v1/notifications/delete', () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'Endpoint not available' } },
          { status: 404 },
        ),
      ),
    )

    renderMenu()
    await user.click(await screen.findByRole('button', { name: /Notifications \(2 unread\)/i }))
    await user.click(screen.getByRole('button', { name: 'Delete Billing approved' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Endpoint not available')
  })
})
