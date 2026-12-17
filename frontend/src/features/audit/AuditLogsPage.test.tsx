import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { AuditActorOut, AuditLogOut } from '../../shared/api/generated/model'
import { api } from '../../shared/lib/api'
import { server } from '../../test/server'
import { AuthContext } from '../auth/auth'
import { AuditLogsPage } from './AuditLogsPage'

const MOCK_ACTORS: AuditActorOut[] = [
  { id: 'u-1', full_name: 'System Administrator', email: 'admin@metalpro.test' },
]

const MOCK_LOGS: AuditLogOut[] = [
  {
    id: 'evt-1',
    actor_id: 'u-1',
    actor_name: 'System Administrator',
    actor_email: 'admin@metalpro.test',
    action: 'media.uploaded',
    entity: 'media',
    entity_id: '01a27c98-0000-0000-0000-000000000001',
    ip: '127.0.0.1',
    diff: { mime: 'image/png', size_bytes: 80 },
    target_path: null,
    created_at: '2026-12-16T02:05:31Z',
  },
  {
    id: 'evt-2',
    actor_id: 'u-1',
    actor_name: 'System Administrator',
    actor_email: 'admin@metalpro.test',
    action: 'quotation.issued',
    entity: 'quotation',
    entity_id: '01a27c88-0000-0000-0000-000000000002',
    ip: null,
    diff: { quotation_no: 'QT-2026-0004', status: { from: 'draft', to: 'issued' } },
    target_path: '/projects/p-1/quotation',
    created_at: '2026-12-16T01:30:00Z',
  },
]

function renderAuditPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          user: {
            id: 'u-1',
            email: 'admin@metalpro.test',
            full_name: 'System Administrator',
            role: 'admin',
          },
          loading: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <AuditLogsPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('AuditLogsPage', () => {
  it('renders plain-English audit rows and opens slide-over details on row click or Details button', async () => {
    const user = userEvent.setup()
    const seenQueries: string[] = []

    server.use(
      http.get('/api/v1/audit-logs/actors', () => HttpResponse.json(MOCK_ACTORS)),
      http.get('/api/v1/audit-logs', ({ request }) => {
        seenQueries.push(new URL(request.url).search)
        return HttpResponse.json(MOCK_LOGS, {
          headers: { 'X-Total-Count': String(MOCK_LOGS.length) },
        })
      }),
    )

    renderAuditPage()

    // Human-readable action & summary — no raw `media.uploaded` or `size_bytes: 80` code lines.
    await screen.findByText('Uploaded file')
    expect(screen.queryByText('media.uploaded')).not.toBeInTheDocument()
    expect(screen.queryByText(/size_bytes/i)).not.toBeInTheDocument()
    expect(screen.getByText(/File Format: PNG Image · File Size: 80 B/)).toBeInTheDocument()
    expect(screen.getByText('Sent quotation')).toBeInTheDocument()
    expect(screen.getByText('QT-2026-0004')).toBeInTheDocument()

    // Clicking the quotation row opens the detail drawer cleanly without showing raw JSON by default.
    await user.click(screen.getByText('Sent quotation'))
    const dialog = await screen.findByRole('dialog', { name: 'Audit entry details' })
    expect(dialog).toBeInTheDocument()
    expect(screen.getByText('Field Changes')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Quotation →' })).toBeInTheDocument()
    expect(screen.queryByText(/"quotation_no"/)).not.toBeInTheDocument()

    // Expanding technical details reveals the raw JSON only on demand.
    await user.click(screen.getByRole('button', { name: 'Show technical details' }))
    expect(screen.getByText(/"quotation_no"/)).toBeInTheDocument()

    // Escape closes the drawer.
    await user.keyboard('{Escape}')
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Audit entry details' })).not.toBeInTheDocument(),
    )

    // Clicking Details button also opens the drawer cleanly.
    await user.click(screen.getByRole('button', { name: 'Inspect Uploaded file' }))
    expect(await screen.findByRole('dialog', { name: 'Audit entry details' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Close' }))

    // Payment chip & CSV export wire through cleanly.
    const downloadSpy = vi.spyOn(api, 'download').mockResolvedValue()
    await user.click(screen.getByRole('button', { name: 'Payment' }))
    await waitFor(() => expect(seenQueries.some((q) => q.includes('entity=payment'))).toBe(true))

    await user.click(screen.getByRole('button', { name: 'Export CSV' }))
    expect(downloadSpy).toHaveBeenCalledWith(
      '/audit-logs/export?entity=payment',
      expect.stringMatching(/^metalpro-audit-payment-\d{4}-\d{2}-\d{2}\.csv$/),
    )
    downloadSpy.mockRestore()
  })
})
