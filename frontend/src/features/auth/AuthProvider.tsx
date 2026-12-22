import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { api } from '../../shared/lib/api'
import { AuthContext, tokenStore, type AuthUser } from './auth'

/**
 * Resolves the stored JWT into a user; exposes login/logout.
 * `loading` is only true while a token exists AND /auth/me is still resolving —
 * no token means "done" (RequireAuth then redirects to /login).
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [hasToken, setHasToken] = useState(() => Boolean(tokenStore.get()))
  const queryClient = useQueryClient()

  const { data: user, isLoading } = useQuery({
    queryKey: ['auth', 'me'],
    queryFn: () => api.get<AuthUser>('/auth/me'),
    enabled: hasToken,
    retry: false,
    staleTime: 5 * 60_000,
  })

  const login = async (email: string, password: string) => {
    const res = await api.post<{
      access_token: string
      refresh_token?: string | null
      user: AuthUser
    }>('/auth/login', {
      email,
      password,
    })
    tokenStore.set(res.access_token)
    tokenStore.setRefresh(res.refresh_token)
    setHasToken(true)
    // Seed the cache so RequireAuth sees the user without a loading flash.
    queryClient.setQueryData(['auth', 'me'], res.user)
  }

  const logout = async () => {
    const refresh = tokenStore.getRefresh()
    // Clear local state first: even if the API is unreachable, the user is
    // logged out on this device.
    tokenStore.clear()
    queryClient.clear()
    if (refresh) {
      // Best-effort server-side revocation (auth_sessions), bounded so a dead
      // API can never trap the user behind the sign-out button.
      await Promise.race([
        api.post('/auth/logout', { refresh_token: refresh }).catch(() => undefined),
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ])
    }
    // Full reload clears all in-memory state (router, query cache, context).
    window.location.assign('/login')
  }

  return (
    <AuthContext.Provider
      value={{ user: user ?? null, loading: hasToken && isLoading, login, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}
