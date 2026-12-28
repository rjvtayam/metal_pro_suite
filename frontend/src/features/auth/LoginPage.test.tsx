import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { server } from '../../test/server'
import { AuthContext } from './auth'
import { LoginPage } from './LoginPage'

function renderLogin(initialEntry = '/login') {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <QueryClientProvider client={qc}>
      <AuthContext.Provider
        value={{
          user: null,
          loading: false,
          login: vi.fn(),
          logout: vi.fn(),
        }}
      >
        <MemoryRouter initialEntries={[initialEntry]}>
          <LoginPage />
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
}

describe('LoginPage auth mode flows', () => {
  it('switches from sign-in to forgot-password mode, submits reset request, and navigates back', async () => {
    const user = userEvent.setup()
    let submittedEmail: string | null = null

    server.use(
      http.post('/api/v1/auth/forgot-password', async ({ request }) => {
        const body = (await request.json()) as { email: string }
        submittedEmail = body.email
        return HttpResponse.json({
          ok: true,
          message: 'If the account exists, a password reset link was sent.',
        })
      }),
    )

    renderLogin()

    expect(screen.getByRole('button', { name: /Sign in to workspace/i })).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Forgot password\?/i }))
    expect(screen.getByRole('button', { name: /Request password reset/i })).toBeInTheDocument()

    await user.type(screen.getByPlaceholderText(/name@company\.ph/i), 'estimator@metalpro.ph')
    await user.click(screen.getByRole('button', { name: /Request password reset/i }))

    await waitFor(() => {
      expect(submittedEmail).toBe('estimator@metalpro.ph')
    })

    await user.click(screen.getByRole('button', { name: /Back to sign in/i }))
    expect(screen.getByRole('button', { name: /Sign in to workspace/i })).toBeInTheDocument()
  })

  it('opens directly in reset mode when a ?reset_token= query parameter is present', () => {
    renderLogin('/login?reset_token=demo-reset-token-123')

    expect(screen.getByRole('button', { name: /Update password/i })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /Back to sign in/i })).toBeInTheDocument()
  })
})
