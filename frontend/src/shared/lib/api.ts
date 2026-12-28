/**
 * Thin typed fetch client for hand-rolled calls (login, media uploads, blobs)
 * plus single-flight JWT refresh shared with the Orval mutator and SSE stream.
 */

export class ApiError extends Error {
  readonly code: string
  readonly status: number
  readonly details?: unknown

  constructor(code: string, message: string, status: number, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.status = status
    this.details = details
  }
}

const ACCESS_KEY = 'mps.access_token'
const REFRESH_KEY = 'mps.refresh_token'

/**
 * Base URL for every API and media call. Set `VITE_API_BASE` at build time for
 * the deployed SPA (e.g. `https://api.metalpro.ph`); when it is unset — local
 * dev behind the vite proxy — this is `''`, so every request stays relative
 * and behavior is byte-for-byte identical to before (plan D4-A / P0-3).
 */
const API_BASE: string = (import.meta.env.VITE_API_BASE ?? '').replace(/\/+$/, '')

/** Prefix a relative app path (`/api/v1/...`, `/media/...`) with the API base. */
export function apiUrl(path: string): string {
  if (/^(?:https?:|blob:|data:)/i.test(path)) return path
  const normalized = path.startsWith('/') ? path : `/${path}`
  return `${API_BASE}${normalized}`
}

let refreshInFlight: Promise<string | null> | null = null

export function clearSessionTokens(): void {
  localStorage.removeItem(ACCESS_KEY)
  localStorage.removeItem(REFRESH_KEY)
}

export function redirectToLogin(): void {
  clearSessionTokens()
  if (!window.location.pathname.startsWith('/login')) {
    window.location.assign('/login')
  }
}

/**
 * Single-flight refresh against POST /api/v1/auth/refresh.
 * Returns the new access token on success, or null if refresh failed/unavailable.
 */
export async function refreshAccessToken(): Promise<string | null> {
  if (refreshInFlight) return refreshInFlight
  const refreshToken = localStorage.getItem(REFRESH_KEY)
  if (!refreshToken) return null

  refreshInFlight = (async () => {
    try {
      const res = await fetch(apiUrl('/api/v1/auth/refresh'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      })
      if (!res.ok) return null
      const data = (await res.json().catch(() => null)) as {
        access_token?: string
        refresh_token?: string | null
      } | null
      if (!data?.access_token) return null
      localStorage.setItem(ACCESS_KEY, data.access_token)
      if (data.refresh_token) {
        localStorage.setItem(REFRESH_KEY, data.refresh_token)
      }
      return data.access_token
    } catch {
      return null
    } finally {
      refreshInFlight = null
    }
  })()

  return refreshInFlight
}

/**
 * Routes that must NOT trigger a silent refresh: a failed login has to surface
 * its 401, and refreshing against /auth/refresh would be circular. Everything
 * else — including /auth/me — refreshes first, so a page reload after the
 * 15-minute access-token expiry recovers the session instead of bouncing.
 */
function skipRefreshFor(path: string): boolean {
  return path.startsWith('/auth/login') || path.startsWith('/auth/refresh')
}

async function fetchWithRefresh(
  input: string,
  init?: RequestInit,
  skipRefresh = false,
): Promise<Response> {
  const token = localStorage.getItem(ACCESS_KEY)
  const doFetch = (tok: string | null) =>
    fetch(input, {
      ...init,
      headers: {
        ...init?.headers,
        ...(tok ? { Authorization: `Bearer ${tok}` } : {}),
      },
    })

  let res = await doFetch(token)
  if (res.status === 401 && !skipRefresh) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      res = await doFetch(nextToken)
    }
  }
  return res
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const isAuthRoute = path.startsWith('/auth/')
  const res = await fetchWithRefresh(
    apiUrl(`/api/v1${path}`),
    {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...init?.headers,
      },
    },
    skipRefreshFor(path),
  )

  if (res.status === 401 && !isAuthRoute) {
    redirectToLogin()
    throw new ApiError('unauthorized', 'Session expired — please sign in again.', 401)
  }

  if (res.status === 204) return undefined as T

  const body = await res.json().catch(() => null)

  if (!res.ok) {
    const err = (body as { error?: { code?: string; message?: string; details?: unknown } })?.error
    throw new ApiError(
      err?.code ?? 'http_error',
      err?.message ?? `Request failed (${res.status})`,
      res.status,
      err?.details,
    )
  }
  return body as T
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, data: unknown) =>
    request<T>(path, { method: 'POST', body: JSON.stringify(data) }),
  put: <T>(path: string, data: unknown) =>
    request<T>(path, { method: 'PUT', body: JSON.stringify(data) }),
  patch: <T>(path: string, data: unknown) =>
    request<T>(path, { method: 'PATCH', body: JSON.stringify(data) }),
  delete: <T = void>(path: string) => request<T>(path, { method: 'DELETE' }),
  /**
   * Authenticated binary fetch (PDF endpoints need the Bearer token, so an
   * <a href> can't reach them). Downloads the file under the given name.
   */
  download: async (path: string, filename: string): Promise<void> => {
    const isAuthRoute = path.startsWith('/auth/')
    const res = await fetchWithRefresh(apiUrl(`/api/v1${path}`), undefined, skipRefreshFor(path))
    if (res.status === 401 && !isAuthRoute) {
      redirectToLogin()
      throw new ApiError('unauthorized', 'Session expired — please sign in again.', 401)
    }
    if (!res.ok) {
      const body = await res.json().catch(() => null)
      const err = (body as { error?: { code?: string; message?: string; details?: unknown } })
        ?.error
      throw new ApiError(
        err?.code ?? 'http_error',
        err?.message ?? `Request failed (${res.status})`,
        res.status,
        err?.details,
      )
    }
    const blob = await res.blob()
    // Prefer the server's canonical name (Content-Disposition) when it sends one.
    const disposition = res.headers.get('Content-Disposition') ?? ''
    const serverName = /filename="?([^";]+)"?/i.exec(disposition)?.[1]
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = serverName ?? filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  },
}
