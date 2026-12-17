import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import type { AuditLogOut, UserOut } from '../../shared/api/generated/model'
import { server } from '../../test/server'
import { AuthContext } from '../auth/auth'
import { UsersPage } from './UsersPage'

const MOCK_USERS: UserOut[] = [
  {
    id: 'adm-1',
    email: 'admin@metalpro.test',
    full_name: 'System Admin',
    role: 'admin',
    is_active: true,
    last_login: '2026-12-16T01:00:00Z',
    avatar_media_id: null,
    avatar_url: null,
    created_at: '2026-01-01T00:00:00Z',
    service_ended_at: null,
    service_end_reason: null,
    ended_by: null,
    ended_by_name: null,
  },
  {
    id: 'eng-1',
    email: 'eng@metalpro.test',
    full_name: 'Eng. Mateo Cruz',
    role: 'engineer',
    is_active: true,
    last_login: '2026-12-15T12:00:00Z',
    avatar_media_id: null,
    avatar_url: null,
    created_at: '2026-02-01T00:00:00Z',
    service_ended_at: null,
    service_end_reason: null,
    ended_by: null,
    ended_by_name: null,
  },
  {
    id: 'fab-1',
    email: 'fab@metalpro.test',
    full_name: 'Luis Santos',
    role: 'fabricator',
    is_active: false,
    last_login: null,
    avatar_media_id: null,
    avatar_url: null,
    created_at: '2026-03-01T00:00:00Z',
    service_ended_at: '2026-12-10T00:00:00Z',
    service_end_reason: 'End of Contract',
    ended_by: 'adm-1',
    ended_by_name: 'System Admin',
  },
]

const MOCK_DRAWER_LOGS: AuditLogOut[] = [
  {
    id: 'log-1',
    actor_id: 'eng-1',
    actor_name: 'Eng. Mateo Cruz',
    actor_email: 'eng@metalpro.test',
    action: 'bom.created',
    entity: 'bom',
    entity_id: 'b-1',
    ip: '127.0.0.1',
    diff: { version: 1 },
    target_path: '/projects/p-1/bom',
    created_at: '2026-12-15T12:05:00Z',
  },
]

function renderUsersPage() {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          user: {
            id: 'adm-1',
            email: 'admin@metalpro.test',
            full_name: 'System Admin',
            role: 'admin',
          },
          loading: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter>
          <UsersPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('UsersPage', () => {
  it('supports RBAC role matrix, role/status filtering, Staff Detail Drawer, and resend welcome', async () => {
    const user = userEvent.setup()
    let currentUsers = [...MOCK_USERS]
    const welcomeCalls: string[] = []
    const patchCalls: Array<{ id: string; body: Record<string, unknown> }> = []

    server.use(
      http.get('/api/v1/admin/mail-settings', () =>
        HttpResponse.json({
          source: 'db',
          enabled: true,
          host: 'smtp.gmail.com',
          port: 587,
          username: 'ricky@gmail.com',
          security: 'starttls',
          from_email: 'ricky@gmail.com',
          from_name: 'Metal-Pro',
          frontend_base_url: 'http://localhost:5173',
          has_password: true,
          updated_at: null,
        }),
      ),
      http.get('/api/v1/users', () => HttpResponse.json(currentUsers)),
      http.get('/api/v1/audit-logs', ({ request }) => {
        const actor = new URL(request.url).searchParams.get('actor_id')
        return HttpResponse.json(actor === 'eng-1' ? MOCK_DRAWER_LOGS : [])
      }),
      http.post('/api/v1/users/:userId/resend-welcome', ({ params }) => {
        welcomeCalls.push(String(params.userId))
        return HttpResponse.json({ email_sent: true, message: 'Queued' })
      }),
      http.patch('/api/v1/users/:userId', async ({ params, request }) => {
        const body = (await request.json()) as Record<string, unknown>
        patchCalls.push({ id: String(params.userId), body })
        currentUsers = currentUsers.map((u) =>
          u.id === params.userId ? { ...u, ...body } : u,
        )
        return HttpResponse.json(currentUsers.find((u) => u.id === params.userId)!)
      }),
    )

    renderUsersPage()

    await screen.findByText('Eng. Mateo Cruz')
    expect(screen.getByText('Luis Santos')).toBeInTheDocument()

    // Open RBAC Matrix and click Finance / Engineer role card to filter.
    await user.click(screen.getByRole('button', { name: 'RBAC Roles' }))
    expect(await screen.findByText('RBAC Role & Permission Matrix')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: /Engineer/i }))
    expect(screen.getByText('Eng. Mateo Cruz')).toBeInTheDocument()
    expect(screen.queryByText('Luis Santos')).not.toBeInTheDocument()

    // Clear role filter via dropdown.
    await user.selectOptions(screen.getByRole('combobox', { name: 'Filter by role' }), '')
    expect(screen.getByText('Luis Santos')).toBeInTheDocument()

    // Click Engineer row to inspect account details, activity, and Resend welcome email.
    await user.click(screen.getByText('Eng. Mateo Cruz'))
    const drawer = await screen.findByRole('dialog', { name: 'Staff account details' })
    expect(drawer).toBeInTheDocument()
    expect(await screen.findByText('Drafted BOM')).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Resend welcome email' }))
    await waitFor(() => expect(welcomeCalls).toEqual(['eng-1']))

    // Suspend account cleanly from drawer.
    await user.click(screen.getByRole('button', { name: 'Suspend account' }))
    await waitFor(() => expect(patchCalls[0]).toEqual({ id: 'eng-1', body: { is_active: false } }))

    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Staff account details' })).not.toBeInTheDocument(),
    )

    // Create User form supports Generate temporary password.
    await user.click(screen.getByRole('button', { name: '+ New user' }))
    await user.click(screen.getByRole('button', { name: 'Generate' }))
    const pwdInput = screen.getByLabelText(/Temporary password/i) as HTMLInputElement
    expect(pwdInput.type).toBe('text')
    expect(pwdInput.value.length).toBeGreaterThanOrEqual(12)
  })
})
