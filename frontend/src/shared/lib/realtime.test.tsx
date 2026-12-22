import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { TOKEN_KEY } from '../../features/auth/auth'
import { RealtimeProvider } from './realtime'

/**
 * SSE has no replay: domain_change frames emitted while the stream is down
 * are gone forever. The provider must therefore resync everything on a
 * reconnect — but NOT on the first connect, where every query is fresh.
 */

vi.mock('./api', () => ({
  apiUrl: (path: string) => path,
  refreshAccessToken: vi.fn(),
}))

const FRAME = 'event: domain_change\ndata: {"entity":"client"}\n\n'

function okResponse(chunks: string[], opts: { end: boolean }) {
  const encoder = new TextEncoder()
  let i = 0
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: (): Promise<{ done: boolean; value?: Uint8Array }> => {
          if (i < chunks.length) {
            return Promise.resolve({ done: false, value: encoder.encode(chunks[i++]) })
          }
          if (opts.end) return Promise.resolve({ done: true, value: undefined })
          return new Promise(() => {}) // stream stays open ("live")
        },
      }),
    },
  }
}

function renderRealtime(client: QueryClient) {
  return render(
    <QueryClientProvider client={client}>
      <RealtimeProvider>
        <p>app</p>
      </RealtimeProvider>
    </QueryClientProvider>,
  )
}

/** Flush the promise chain inside connect() (everything there is microtasks). */
async function flushMicrotasks() {
  await act(async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

beforeEach(() => {
  localStorage.setItem(TOKEN_KEY, 'access-token')
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  localStorage.clear()
  vi.clearAllMocks()
})

describe('RealtimeProvider reconnect resync', () => {
  it('applies the event on first connect without a full resync', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(okResponse([FRAME], { end: true })),
    )

    renderRealtime(client)
    await flushMicrotasks()

    expect(vi.mocked(fetch)).toHaveBeenCalledTimes(1)
    // the event itself invalidated its own keys…
    expect(spy).toHaveBeenCalledWith({ queryKey: ['clients'] })
    // …but a first connect must not blow away every fresh query.
    expect(spy).not.toHaveBeenCalledWith()
  })

  it('fully resyncs after the stream drops and reconnects', async () => {
    const client = new QueryClient()
    const spy = vi.spyOn(client, 'invalidateQueries')
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(okResponse([FRAME], { end: true })) // drop after first frame
      .mockResolvedValueOnce(okResponse([FRAME], { end: false })) // reconnect, stays live
    vi.stubGlobal('fetch', fetchMock)

    renderRealtime(client)
    await flushMicrotasks()
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // 1s backoff (attempt 0) -> reconnect
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1000)
    })
    await flushMicrotasks()

    expect(fetchMock).toHaveBeenCalledTimes(2)
    // the no-arg invalidateQueries() = full resync of everything missed
    expect(spy).toHaveBeenCalledWith()
  })
})
