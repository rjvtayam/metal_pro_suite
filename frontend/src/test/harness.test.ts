import { http, HttpResponse } from 'msw'
import { describe, expect, it } from 'vitest'

import { server } from './server'

// Probe: the mutator calls relative URLs; this proves MSW resolves them under
// jsdom and that Request/Response semantics reach the client intact.
describe('test harness', () => {
  it('intercepts a relative fetch through MSW', async () => {
    server.use(
      http.get('/api/v1/probe', () => HttpResponse.json({ ok: true })),
    )
    const res = await fetch('/api/v1/probe')
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual({ ok: true })
  })
})
