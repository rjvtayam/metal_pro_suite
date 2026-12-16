/**
 * orval mutator — the single HTTP transport for generated hooks.
 *
 * Contract (orval "fetch" custom client): resolves the envelope
 * `{ data, status, headers }` so the generated Response* unions are truthful;
 * non-2xx throws ApiError (error-envelope `code/message/details`), so the
 * generated Error branches never materialize at runtime. 401 -> silent refresh
 * if possible, otherwise clear tokens + bounce to /login.
 */
import { ApiError, apiUrl, redirectToLogin, refreshAccessToken } from './api'

/** Body wrapper orval expects from the mutator module (identity = JSON as-is). */
export type BodyType<TBodyData> = TBodyData

/** Error wrapper orval uses to type react-query hook errors. */
export type ErrorType<TError> = ApiError & { details?: TError }

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH' | 'HEAD' | 'OPTIONS'

type RequestConfig = {
  /** orval omits `method` on GET calls — default it. */
  method?: Method
  params?: Record<string, unknown>
  body?: BodyType<unknown>
  headers?: Record<string, string>
  responseType?: string
  signal?: AbortSignal
}

function buildUrl(url: string, params?: Record<string, unknown>): string {
  if (!params) return url
  const qs = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null) continue
    if (Array.isArray(value)) {
      for (const item of value) qs.append(key, String(item))
    } else {
      qs.append(key, String(value))
    }
  }
  const query = qs.toString()
  return query ? `${url}${url.includes('?') ? '&' : '?'}${query}` : url
}

export async function request<T>(url: string, config: RequestConfig): Promise<T> {
  const { method = 'GET', params, body, headers, responseType, signal } = config

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
  const isBlob = typeof Blob !== 'undefined' && body instanceof Blob
  const isSerialized = typeof body === 'string'
  const needsJson = body !== undefined && !isFormData && !isBlob && !isSerialized
  // apiUrl() prefixes VITE_API_BASE (plan D4-A) — covers /api/v1/* and the
  // relative /media/* URLs the generated media endpoints build.
  const targetUrl = buildUrl(apiUrl(url), params)
  const isAuthRoute = url.startsWith('/api/v1/auth/')

  const send = (token: string | null) =>
    fetch(targetUrl, {
      method,
      signal,
      headers: {
        ...(needsJson ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body:
        body === undefined || isFormData || isBlob || isSerialized
          ? body
          : JSON.stringify(body),
    })

  let res = await send(localStorage.getItem('mps.access_token'))
  if (res.status === 401 && !isAuthRoute) {
    const nextToken = await refreshAccessToken()
    if (nextToken) {
      res = await send(nextToken)
    }
  }

  if (res.status === 401 && !isAuthRoute) {
    redirectToLogin()
    throw new ApiError('unauthorized', 'Session expired — please sign in again.', 401)
  }

  if (!res.ok) {
    const payload = await res.json().catch(() => null)
    const err = (payload as { error?: { code?: string; message?: string; details?: unknown } })
      ?.error
    throw new ApiError(
      err?.code ?? 'http_error',
      err?.message ?? `Request failed (${res.status})`,
      res.status,
      err?.details,
    )
  }

  const envelope =
    res.status === 204 || res.status === 205
      ? { data: undefined, status: res.status, headers: res.headers }
      : {
          data: await (responseType === 'blob'
            ? res.blob()
            : res.json().catch(() => undefined)),
          status: res.status,
          headers: res.headers,
        }
  return envelope as unknown as T
}

export default request
