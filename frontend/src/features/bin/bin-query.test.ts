import { beforeEach, describe, expect, it, vi } from 'vitest'

import { ApiError } from '../../shared/lib/api'
import { BIN_QUERY_KEY, fetchBin } from './bin-query'

/**
 * Zero-truncation contract for the bin (audit C2): the ONE fetcher shared by
 * the header badge and the Bin page walks `offset` until a short page, keeps
 * the global `counts` on every page, and fails loudly instead of handing back
 * a silently partial list.
 */

const { listBinApiV1BinGet } = vi.hoisted(() => ({ listBinApiV1BinGet: vi.fn() }))

vi.mock('../../shared/api/generated/endpoints', () => ({ listBinApiV1BinGet }))

const ids = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `row-${i + 1}` }))

/** An in-memory server that honors limit/offset over `total` rows. */
function server(total: number) {
  listBinApiV1BinGet.mockImplementation(
    async (params: { limit: number; offset: number }) => ({
      status: 200,
      data: {
        items: ids(total).slice(params.offset, params.offset + params.limit),
        counts: { quotation: total },
      },
    }),
  )
}

// Block body on purpose: mockReset() returns the mock for chaining, and a
// beforeEach that RETURNS a function makes vitest call it as a cleanup hook
// (i.e. invoke the mock with no args after the test — see git history).
beforeEach(() => {
  listBinApiV1BinGet.mockReset()
})

describe('fetchBin', () => {
  it('serves a small bin with one request and keeps the global counts', async () => {
    server(3)
    const out = await fetchBin()
    expect(out.items.map((i) => i.id)).toEqual(['row-1', 'row-2', 'row-3'])
    expect(out.counts).toEqual({ quotation: 3 })
    expect(listBinApiV1BinGet).toHaveBeenCalledTimes(1)
    expect(listBinApiV1BinGet).toHaveBeenCalledWith({ limit: 500, offset: 0 })
  })

  it('walks offset past a full page — no record is ever dropped', async () => {
    // 500-row page 1 + 200-row page 2: the loop must ask for offset 500
    server(700)
    const out = await fetchBin()
    expect(out.items).toHaveLength(700)
    expect(listBinApiV1BinGet).toHaveBeenNthCalledWith(2, { limit: 500, offset: 500 })
    expect(out.counts).toEqual({ quotation: 700 }) // counts travel with every page
  })

  it('probes one extra page after an exactly-full page', async () => {
    // 500 rows exactly: page 1 is full, so an empty offset-500 probe must run
    // before the walk stops (a full page is not proof of the last page).
    server(500)
    const out = await fetchBin()
    expect(out.items).toHaveLength(500)
    expect(listBinApiV1BinGet).toHaveBeenCalledTimes(2)
    expect(listBinApiV1BinGet).toHaveBeenNthCalledWith(2, { limit: 500, offset: 500 })
  })

  it('throws ApiError instead of returning a partial list on a failed page', async () => {
    server(600)
    listBinApiV1BinGet.mockResolvedValueOnce({ status: 200, data: { items: ids(500), counts: {} } })
    listBinApiV1BinGet.mockResolvedValueOnce({ status: 503, data: undefined })
    const err = await fetchBin().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError) // page 1 landed, page 2 failed
    expect(err).toMatchObject({ status: 503 }) // loud failure, never a partial bin
  })

  it('exposes the one cache key both observers share', () => {
    // AppShell's badge and BinPage must resolve to the same entry — a second
    // key (or a second fetcher) is exactly the truncation bug this prevents.
    expect(BIN_QUERY_KEY).toEqual(['bin'])
  })
})
