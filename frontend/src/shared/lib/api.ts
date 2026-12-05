/**
 * Thin typed fetch client for hand-rolled calls (login, media uploads, blobs).
 *
 * `src/shared/api/generated/` is produced by orval from the FastAPI
 * openapi.json (`npm run codegen`, backend must be up on :8000) — types in
 * `generated/model/`, TanStack Query hooks in `generated/endpoints.ts`, all
 * HTTP routed through `shared/lib/mutator.ts` (same contract as `request`
 * below: Bearer token, 401 redirect, error envelope -> ApiError).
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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  // Attach the JWT when present (features/auth/auth.ts owns storage).
  const token = localStorage.getItem('mps.access_token')
  const res = await fetch(`/api/v1${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  })

  if (res.status === 401 && !path.startsWith('/auth/')) {
    // Expired/invalid token — drop it and bounce to the login page.
    localStorage.removeItem('mps.access_token')
    if (!window.location.pathname.startsWith('/login')) {
      window.location.assign('/login')
    }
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
  delete: (path: string) => request<void>(path, { method: 'DELETE' }),
  /**
   * Authenticated binary fetch (PDF endpoints need the Bearer token, so an
   * <a href> can't reach them). Downloads the file under the given name.
   */
  download: async (path: string, filename: string): Promise<void> => {
    const token = localStorage.getItem('mps.access_token')
    const res = await fetch(`/api/v1${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (res.status === 401 && !path.startsWith('/auth/')) {
      localStorage.removeItem('mps.access_token')
      if (!window.location.pathname.startsWith('/login')) {
        window.location.assign('/login')
      }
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
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 10_000)
  },
}
