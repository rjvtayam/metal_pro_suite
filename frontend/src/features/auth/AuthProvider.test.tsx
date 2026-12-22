import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook } from '@testing-library/react'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'

import { api } from '../../shared/lib/api'
import { AuthProvider } from './AuthProvider'
import { REFRESH_KEY, TOKEN_KEY, useAuth } from './auth'

/**
 * Tier 3A: logout must revoke the server-side auth_sessions row with the
 * refresh token — while never letting a dead API trap the user in place.
 * Local clearing happens first; the revoke is best-effort and bounded.
 */

vi.mock('../../shared/lib/api', () => ({
  api: { get: vi.fn(), post: vi.fn() },
}))

const REFRESH = 'refresh-token-abc'

function renderAuth() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return renderHook(() => useAuth(), {
    wrapper: ({ children }) => (
      <QueryClientProvider client={client}>
        <AuthProvider>{children}</AuthProvider>
      </QueryClientProvider>
    ),
  })
}

/** jsdom cannot navigate; swap location for the call, restore after. */
async function withStubbedLocation(fn: () => Promise<unknown>): Promise<ReturnType<typeof vi.fn>> {
  const assign = vi.fn()
  const original = window.location
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...original, assign },
  })
  try {
    await fn()
  } finally {
    Object.defineProperty(window, 'location', { configurable: true, value: original })
  }
  return assign
}

beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, 'access-token-abc')
  localStorage.setItem(REFRESH_KEY, REFRESH)
  // /auth/me never settles: logout must not depend on the user query.
  vi.mocked(api.get).mockReturnValue(new Promise(() => {}))
  vi.mocked(api.post).mockResolvedValue({ ok: true })
})

afterEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('AuthProvider.logout', () => {
  it('revokes the session server-side with the refresh token', async () => {
    const { result } = renderAuth()

    const assign = await withStubbedLocation(() => act(() => result.current.logout()))

    expect(api.post).toHaveBeenCalledWith('/auth/logout', { refresh_token: REFRESH })
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  it('still logs out locally when the revocation call fails', async () => {
    vi.mocked(api.post).mockRejectedValue(new Error('network down'))
    const { result } = renderAuth()

    const assign = await withStubbedLocation(() => act(() => result.current.logout()))

    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(localStorage.getItem(REFRESH_KEY)).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  it('skips the revoke call when no refresh token is stored', async () => {
    localStorage.removeItem(REFRESH_KEY)
    const { result } = renderAuth()

    const assign = await withStubbedLocation(() => act(() => result.current.logout()))

    expect(api.post).not.toHaveBeenCalled()
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })
})
