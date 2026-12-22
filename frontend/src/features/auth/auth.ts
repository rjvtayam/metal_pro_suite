/**
 * Auth state: JWT in localStorage + current user resolved via GET /auth/me.
 * The token is attached to every request by shared/lib/api.ts.
 */

import { createContext, useContext } from 'react'

export const TOKEN_KEY = 'mps.access_token'
export const REFRESH_KEY = 'mps.refresh_token'

export interface AuthUser {
  id: string
  email: string
  full_name: string
  role: string
  avatar_media_id?: string | null
  avatar_url?: string | null
  created_at?: string | null
  service_ended_at?: string | null
}

export const tokenStore = {
  get(): string | null {
    return localStorage.getItem(TOKEN_KEY)
  },
  set(token: string) {
    localStorage.setItem(TOKEN_KEY, token)
  },
  getRefresh(): string | null {
    return localStorage.getItem(REFRESH_KEY)
  },
  setRefresh(token: string | null | undefined) {
    if (token) localStorage.setItem(REFRESH_KEY, token)
    else localStorage.removeItem(REFRESH_KEY)
  },
  clear() {
    localStorage.removeItem(TOKEN_KEY)
    localStorage.removeItem(REFRESH_KEY)
  },
}

export interface AuthContextValue {
  user: AuthUser | null
  /** true while the initial /auth/me resolution is in flight */
  loading: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => Promise<void>
}

export const AuthContext = createContext<AuthContextValue | null>(null)

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}

/** Role helpers — mirror backend/app/core/rbac.py */
export function hasRole(user: AuthUser | null, ...roles: string[]): boolean {
  if (!user) return false
  return user.role === 'admin' || roles.includes(user.role)
}
