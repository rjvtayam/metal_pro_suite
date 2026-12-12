import { http, HttpResponse } from 'msw'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { server } from '../../test/server'
import { ApiError } from './api'
import { request, type ErrorType } from './mutator'

/**
 * Transport contract of the orval mutator: envelope shape, JSON handling,
 * error envelope → ApiError, and the 401 → refresh → retry path.
 *
 * `redirectToLogin` is mocked because jsdom cannot navigate; its real behavior
 * (clear tokens + assign /login) is asserted in api.test.ts through the
 * exported function's contract instead.
 */

vi.mock('./api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./api')>()
  return { ...actual, redirectToLogin: vi.fn() }
})

const ACCESS = 'mps.access_token'
const REFRESH = 'mps.refresh_token'

beforeEach(() => {
  localStorage.clear()
  vi.clearAllMocks()
})

describe('request — URL building', () => {
  it('serializes params, repeats arrays and skips null/undefined', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/things', ({ request: req }) => {
        seen = new URL(req.url).search
        return HttpResponse.json({ ok: true })
      }),
    )

    await request('/api/v1/things', {
      params: { limit: 10, q: undefined, empty: null, tags: ['a', 'b'] },
    })

    expect(seen).toBe('?limit=10&tags=a&tags=b')
  })

  it('joins with & when the path already has a query', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/things', ({ request: req }) => {
        seen = new URL(req.url).search
        return HttpResponse.json({ ok: true })
      }),
    )

    await request('/api/v1/things?sort=name', { params: { limit: 5 } })

    expect(seen).toBe('?sort=name&limit=5')
  })

  it('omits the query string entirely when there are no params', async () => {
    let seen = ''
    server.use(
      http.get('/api/v1/things', ({ request: req }) => {
        seen = new URL(req.url).search
        return HttpResponse.json({ ok: true })
      }),
    )

    await request('/api/v1/things', {})
    expect(seen).toBe('')
  })
})

describe('request — bodies', () => {
  it('sends JSON objects with a JSON content type', async () => {
    let body: unknown = null
    let contentType = ''
    server.use(
      http.post('/api/v1/things', async ({ request: req }) => {
        contentType = req.headers.get('content-type') ?? ''
        body = await req.json()
        return HttpResponse.json({ id: '1' }, { status: 201 })
      }),
    )

    const res = await request<{ data: { id: string }; status: number }>('/api/v1/things', {
      method: 'POST',
      body: { name: 'Beam' },
    })

    expect(contentType).toContain('application/json')
    expect(body).toEqual({ name: 'Beam' })
    expect(res.status).toBe(201)
    expect(res.data).toEqual({ id: '1' })
  })

  it('passes FormData through untouched', async () => {
    let contentType = ''
    let received = 0
    server.use(
      http.post('/api/v1/media', async ({ request: req }) => {
        contentType = req.headers.get('content-type') ?? ''
        const form = await req.formData()
        received = String(form.get('note') ?? '').length
        return HttpResponse.json({ ok: true })
      }),
    )

    const form = new FormData()
    form.append('note', 'site photo')
    await request('/api/v1/media', { method: 'POST', body: form })

    expect(contentType).toContain('multipart/form-data')
    expect(received).toBe('site photo'.length)
  })

  it('does not stringify an already-serialized body', async () => {
    let raw = ''
    server.use(
      http.put('/api/v1/things/1', async ({ request: req }) => {
        raw = await req.text()
        return HttpResponse.json({ ok: true })
      }),
    )

    await request('/api/v1/things/1', { method: 'PUT', body: '{"already":"json"}' })
    expect(raw).toBe('{"already":"json"}')
  })

  it('sends no body on GET', async () => {
    let hasBody = true
    server.use(
      http.get('/api/v1/things', async ({ request: req }) => {
        hasBody = (await req.text()).length > 0
        return HttpResponse.json({ ok: true })
      }),
    )

    await request('/api/v1/things', {})
    expect(hasBody).toBe(false)
  })
})

describe('request — envelope and errors', () => {
  it('returns { data, status, headers } for JSON responses', async () => {
    server.use(
      http.get('/api/v1/things', () =>
        HttpResponse.json([{ id: 'a' }], {
          headers: { 'X-Total-Count': '42' },
        }),
      ),
    )

    const res = await request<{
      data: { id: string }[]
      status: number
      headers: Headers
    }>('/api/v1/things', {})

    expect(res.status).toBe(200)
    expect(res.data).toEqual([{ id: 'a' }])
    expect(res.headers.get('X-Total-Count')).toBe('42')
  })

  it('returns an undefined body for 204', async () => {
    server.use(
      http.delete('/api/v1/things/1', () => new HttpResponse(null, { status: 204 })),
    )

    const res = await request<{ data: undefined; status: number }>('/api/v1/things/1', {
      method: 'DELETE',
    })

    expect(res.status).toBe(204)
    expect(res.data).toBeUndefined()
  })

  it('turns an empty 200 body into undefined instead of throwing', async () => {
    server.use(
      http.get('/api/v1/empty', () => new HttpResponse('', { status: 200 })),
    )

    const res = await request<{ data: unknown }>('/api/v1/empty', {})
    expect(res.data).toBeUndefined()
  })

  it('maps the error envelope onto ApiError', async () => {
    server.use(
      http.post('/api/v1/billings', () =>
        HttpResponse.json(
          {
            error: {
              code: 'conflict',
              message: 'Payment 2000.00 exceeds outstanding 1500.00.',
              details: { outstanding: '1500.00' },
            },
          },
          { status: 409 },
        ),
      ),
    )

    const failure = await request('/api/v1/billings', { method: 'POST', body: {} }).catch(
      (err: unknown) => err,
    )

    expect(failure).toBeInstanceOf(ApiError)
    const err = failure as ErrorType<{ outstanding: string }>
    expect(err.code).toBe('conflict')
    expect(err.status).toBe(409)
    expect(err.message).toBe('Payment 2000.00 exceeds outstanding 1500.00.')
    expect(err.details).toEqual({ outstanding: '1500.00' })
  })

  it('falls back to a generic code when the body is not an envelope', async () => {
    server.use(
      http.get('/api/v1/broken', () => new HttpResponse('<html>502</html>', { status: 502 })),
    )

    const failure = (await request('/api/v1/broken', {}).catch((e: unknown) => e)) as ApiError
    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.code).toBe('http_error')
    expect(failure.status).toBe(502)
    expect(failure.message).toBe('Request failed (502)')
  })
})

describe('request — authentication', () => {
  it('attaches the stored access token', async () => {
    localStorage.setItem(ACCESS, 'access-1')
    let auth = ''
    server.use(
      http.get('/api/v1/me', ({ request: req }) => {
        auth = req.headers.get('authorization') ?? ''
        return HttpResponse.json({ id: 'u1' })
      }),
    )

    await request('/api/v1/me', {})
    expect(auth).toBe('Bearer access-1')
  })

  it('refreshes once and replays the request on 401', async () => {
    localStorage.setItem(ACCESS, 'expired')
    localStorage.setItem(REFRESH, 'refresh-1')
    let refreshes = 0

    server.use(
      http.get('/api/v1/projects', ({ request: req }) => {
        const auth = req.headers.get('authorization')
        if (auth !== 'Bearer fresh') {
          return HttpResponse.json({ error: { code: 'unauthorized' } }, { status: 401 })
        }
        return HttpResponse.json([{ id: 'p1' }])
      }),
      http.post('/api/v1/auth/refresh', async ({ request: req }) => {
        refreshes += 1
        expect(await req.json()).toEqual({ refresh_token: 'refresh-1' })
        return HttpResponse.json({ access_token: 'fresh', refresh_token: 'refresh-2' })
      }),
    )

    const res = await request<{ data: { id: string }[]; status: number }>(
      '/api/v1/projects',
      {},
    )

    expect(refreshes).toBe(1)
    expect(res.status).toBe(200)
    expect(res.data).toEqual([{ id: 'p1' }])
    expect(localStorage.getItem(ACCESS)).toBe('fresh')
    expect(localStorage.getItem(REFRESH)).toBe('refresh-2')
  })

  it('refreshes only once for concurrent 401s (single-flight)', async () => {
    localStorage.setItem(ACCESS, 'expired')
    localStorage.setItem(REFRESH, 'refresh-1')
    let refreshes = 0

    server.use(
      http.get('/api/v1/a', ({ request: req }) =>
        req.headers.get('authorization') === 'Bearer fresh'
          ? HttpResponse.json({ ok: 'a' })
          : HttpResponse.json({}, { status: 401 }),
      ),
      http.get('/api/v1/b', ({ request: req }) =>
        req.headers.get('authorization') === 'Bearer fresh'
          ? HttpResponse.json({ ok: 'b' })
          : HttpResponse.json({}, { status: 401 }),
      ),
      http.post('/api/v1/auth/refresh', async () => {
        refreshes += 1
        await new Promise((resolve) => setTimeout(resolve, 20))
        return HttpResponse.json({ access_token: 'fresh' })
      }),
    )

    const [a, b] = await Promise.all([request('/api/v1/a', {}), request('/api/v1/b', {})])

    expect(refreshes).toBe(1)
    expect(a).toBeDefined()
    expect(b).toBeDefined()
  })

  it('redirects and throws when the refresh itself fails', async () => {
    localStorage.setItem(ACCESS, 'expired')
    localStorage.setItem(REFRESH, 'dead')

    server.use(
      http.get('/api/v1/projects', () => HttpResponse.json({}, { status: 401 })),
      http.post('/api/v1/auth/refresh', () =>
        HttpResponse.json({ error: { code: 'unauthorized' } }, { status: 401 }),
      ),
    )

    const apiModule = await import('./api')
    const failure = (await request('/api/v1/projects', {}).catch((e: unknown) => e)) as ApiError

    expect(failure).toBeInstanceOf(ApiError)
    expect(failure.code).toBe('unauthorized')
    expect(failure.message).toContain('Session expired')
    expect(vi.mocked(apiModule.redirectToLogin)).toHaveBeenCalledTimes(1)
  })

  it('never refreshes on the auth routes themselves', async () => {
    localStorage.setItem(REFRESH, 'refresh-1')
    let refreshes = 0

    server.use(
      http.post('/api/v1/auth/login', () =>
        HttpResponse.json(
          { error: { code: 'permission_denied', message: 'Invalid email or password.' } },
          { status: 403 },
        ),
      ),
      http.post('/api/v1/auth/refresh', () => {
        refreshes += 1
        return HttpResponse.json({ access_token: 'fresh' })
      }),
    )

    const failure = (await request('/api/v1/auth/login', {
      method: 'POST',
      body: { email: 'a@b.co', password: 'wrong-pass' },
    }).catch((e: unknown) => e)) as ApiError

    expect(refreshes).toBe(0)
    expect(failure.code).toBe('permission_denied')
    expect(failure.status).toBe(403)
  })
})
