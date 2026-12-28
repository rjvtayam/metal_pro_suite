import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { server } from '../../test/server'
import { ApiError, api, clearSessionTokens, redirectToLogin, refreshAccessToken } from './api'

/**
 * Hand-rolled client used by login, uploads, downloads and the SSE bootstrap.
 * Focus: token refresh semantics (single-flight, rotation) and the download
 * path — the two places a mistake costs users a session or a file.
 */

const ACCESS = 'mps.access_token'
const REFRESH = 'mps.refresh_token'

beforeEach(() => {
  localStorage.clear()
})

describe('refreshAccessToken', () => {
  it('returns null without touching the network when no refresh token exists', async () => {
    // MSW is configured with onUnhandledRequest: 'error', so any request here
    // would fail the test.
    expect(await refreshAccessToken()).toBeNull()
  })

  it('stores the rotated pair and returns the new access token', async () => {
    localStorage.setItem(REFRESH, 'r1')
    let body: unknown = null

    server.use(
      http.post('/api/v1/auth/refresh', async ({ request: req }) => {
        body = await req.json()
        return HttpResponse.json({ access_token: 'a2', refresh_token: 'r2' })
      }),
    )

    expect(await refreshAccessToken()).toBe('a2')
    expect(body).toEqual({ refresh_token: 'r1' })
    expect(localStorage.getItem(ACCESS)).toBe('a2')
    expect(localStorage.getItem(REFRESH)).toBe('r2')
  })

  it('keeps the previous refresh token when the server does not rotate it', async () => {
    localStorage.setItem(REFRESH, 'r1')
    server.use(
      http.post('/api/v1/auth/refresh', () =>
        HttpResponse.json({ access_token: 'a2', refresh_token: null }),
      ),
    )

    expect(await refreshAccessToken()).toBe('a2')
    expect(localStorage.getItem(REFRESH)).toBe('r1')
  })

  it('returns null on a rejected refresh and changes nothing', async () => {
    localStorage.setItem(ACCESS, 'stale-access')
    localStorage.setItem(REFRESH, 'r1')
    server.use(
      http.post('/api/v1/auth/refresh', () =>
        HttpResponse.json({ error: { code: 'unauthorized' } }, { status: 401 }),
      ),
    )

    expect(await refreshAccessToken()).toBeNull()
    expect(localStorage.getItem(ACCESS)).toBe('stale-access')
    expect(localStorage.getItem(REFRESH)).toBe('r1')
  })

  it('returns null when the refresh response has no access token', async () => {
    localStorage.setItem(REFRESH, 'r1')
    server.use(http.post('/api/v1/auth/refresh', () => HttpResponse.json({})))
    expect(await refreshAccessToken()).toBeNull()
  })

  it('returns null instead of throwing on a network failure', async () => {
    localStorage.setItem(REFRESH, 'r1')
    server.use(http.post('/api/v1/auth/refresh', () => HttpResponse.error()))
    expect(await refreshAccessToken()).toBeNull()
  })

  it('collapses concurrent calls into one request', async () => {
    localStorage.setItem(REFRESH, 'r1')
    let calls = 0
    server.use(
      http.post('/api/v1/auth/refresh', async () => {
        calls += 1
        await new Promise((resolve) => setTimeout(resolve, 20))
        return HttpResponse.json({ access_token: 'a2' })
      }),
    )

    const results = await Promise.all([
      refreshAccessToken(),
      refreshAccessToken(),
      refreshAccessToken(),
    ])

    expect(calls).toBe(1)
    expect(results).toEqual(['a2', 'a2', 'a2'])
  })

  it('allows a new attempt after a completed (failed) refresh', async () => {
    localStorage.setItem(REFRESH, 'r1')
    let calls = 0
    server.use(
      http.post('/api/v1/auth/refresh', () => {
        calls += 1
        return HttpResponse.json({}, { status: 401 })
      }),
    )

    expect(await refreshAccessToken()).toBeNull()
    expect(await refreshAccessToken()).toBeNull()
    expect(calls).toBe(2)
  })
})

describe('clearSessionTokens', () => {
  it('removes both tokens and leaves unrelated keys alone', () => {
    localStorage.setItem(ACCESS, 'a')
    localStorage.setItem(REFRESH, 'r')
    localStorage.setItem('mps.theme', 'dark')

    clearSessionTokens()

    expect(localStorage.getItem(ACCESS)).toBeNull()
    expect(localStorage.getItem(REFRESH)).toBeNull()
    expect(localStorage.getItem('mps.theme')).toBe('dark')
  })
})

describe('redirectToLogin', () => {
  it('clears the session before navigating', () => {
    localStorage.setItem(ACCESS, 'a')
    localStorage.setItem(REFRESH, 'r')

    // jsdom does not implement navigation; replacing location for this call
    // keeps the assertion on the observable contract (tokens + target path).
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, pathname: '/projects', assign },
    })

    try {
      redirectToLogin()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }

    expect(localStorage.getItem(ACCESS)).toBeNull()
    expect(localStorage.getItem(REFRESH)).toBeNull()
    expect(assign).toHaveBeenCalledWith('/login')
  })

  it('does not navigate when already on the login page', () => {
    const assign = vi.fn()
    const original = window.location
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: { ...original, pathname: '/login', assign },
    })

    try {
      redirectToLogin()
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original })
    }

    expect(assign).not.toHaveBeenCalled()
  })
})

describe('api.get', () => {
  it('returns the JSON body', async () => {
    localStorage.setItem(ACCESS, 'a1')
    server.use(http.get('/api/v1/dashboard', () => HttpResponse.json({ projects: 3 })))

    await expect(api.get('/dashboard')).resolves.toEqual({ projects: 3 })
  })

  it('throws ApiError with the envelope fields', async () => {
    server.use(
      http.get('/api/v1/dashboard', () =>
        HttpResponse.json(
          { error: { code: 'permission_denied', message: 'Missing permission: x' } },
          { status: 403 },
        ),
      ),
    )

    const failure = (await api.get('/dashboard').catch((e: unknown) => e)) as ApiError
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.code).toBe('permission_denied')
    expect(failure.status).toBe(403)
  })

  it('returns undefined for 204', async () => {
    server.use(http.delete('/api/v1/things/1', () => new HttpResponse(null, { status: 204 })))
    await expect(api.delete('/things/1')).resolves.toBeUndefined()
  })

  it('recovers from an expired access token via the refresh flow', async () => {
    localStorage.setItem(ACCESS, 'expired')
    localStorage.setItem(REFRESH, 'r1')

    server.use(
      http.get('/api/v1/me', ({ request: req }) =>
        req.headers.get('authorization') === 'Bearer fresh'
          ? HttpResponse.json({ email: 'tech@metalpro.ph' })
          : HttpResponse.json({}, { status: 401 }),
      ),
      http.post('/api/v1/auth/refresh', () =>
        HttpResponse.json({ access_token: 'fresh', refresh_token: 'r2' }),
      ),
    )

    await expect(api.get('/me')).resolves.toEqual({ email: 'tech@metalpro.ph' })
  })
})

describe('api.download', () => {
  /** jsdom's URL may not implement blobs; swap just the two static helpers. */
  function stubObjectUrls() {
    const create = vi.fn(() => 'blob:mock')
    const revoke = vi.fn()
    const originalCreate = URL.createObjectURL
    const originalRevoke = URL.revokeObjectURL
    Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke })
    return {
      create,
      restore: () => Object.assign(URL, { createObjectURL: originalCreate, revokeObjectURL: originalRevoke }),
    }
  }

  it('clicks an anchor named by Content-Disposition', async () => {
    const clicks: string[] = []
    const urls = stubObjectUrls()

    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push(this.download)
      })

    server.use(
      http.get('/api/v1/billings/1/pdf', () =>
        new HttpResponse('%PDF-1.7 fake', {
          status: 200,
          headers: {
            'Content-Type': 'application/pdf',
            'Content-Disposition': 'inline; filename="PB-2026-0001.pdf"',
          },
        }),
      ),
    )

    await api.download('/billings/1/pdf', 'fallback.pdf')

    expect(clicks).toEqual(['PB-2026-0001.pdf'])
    expect(urls.create).toHaveBeenCalledTimes(1)
    click.mockRestore()
    urls.restore()
  })

  it('falls back to the supplied filename when the server sends none', async () => {
    const clicks: string[] = []
    const urls = stubObjectUrls()
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push(this.download)
      })

    server.use(
      http.get('/api/v1/certificates/coc/1/pdf', () =>
        new HttpResponse('%PDF-1.7 fake', {
          status: 200,
          headers: { 'Content-Type': 'application/pdf' },
        }),
      ),
    )

    await api.download('/certificates/coc/1/pdf', 'coc.pdf')
    expect(clicks).toEqual(['coc.pdf'])
    click.mockRestore()
    urls.restore()
  })

  it('throws ApiError instead of downloading an error page', async () => {
    server.use(
      http.get('/api/v1/billings/9/pdf', () =>
        HttpResponse.json(
          { error: { code: 'not_found', message: 'Billing 9 not found' } },
          { status: 404 },
        ),
      ),
    )

    const failure = (await api
      .download('/billings/9/pdf', 'x.pdf')
      .catch((e: unknown) => e)) as ApiError
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.code).toBe('not_found')
    expect(failure.status).toBe(404)
  })

  it('resolves relative paths with apiUrl while leaving absolute and blob URLs intact', async () => {
    const { apiUrl } = await import('./api')
    expect(apiUrl('/media/avatars/a.png')).toBe('/media/avatars/a.png')
    expect(apiUrl('media/avatars/a.png')).toBe('/media/avatars/a.png')
    expect(apiUrl('https://cdn.example.com/photo.png')).toBe('https://cdn.example.com/photo.png')
    expect(apiUrl('blob:https://example.com/123')).toBe('blob:https://example.com/123')
  })
})
