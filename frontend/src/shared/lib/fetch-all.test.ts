import { describe, expect, it, vi } from 'vitest'

import { ApiError } from './api'
import { fetchAllPages } from './fetch-all'

/**
 * Zero-truncation contract (audit C2): walk `offset` until a short page,
 * never drop rows past a single request's `limit`, and fail loudly instead
 * of returning a silently partial list.
 */

type Row = { id: number }

const rows = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: i + 1 }))

/** An in-memory server that honors limit/offset, recording every call. */
function server(all: Row[]) {
  const calls: { limit: number; offset: number }[] = []
  const fetchPage = vi.fn(async (params: { limit: number; offset: number }) => {
    calls.push(params)
    return {
      status: 200,
      data: all.slice(params.offset, params.offset + params.limit),
    }
  })
  return { fetchPage, calls }
}

describe('fetchAllPages', () => {
  it('returns a single short page with one request', async () => {
    const { fetchPage, calls } = server(rows(3))
    const out = await fetchAllPages<Row>(fetchPage)
    expect(out).toHaveLength(3)
    expect(calls).toEqual([{ limit: 500, offset: 0 }])
  })

  it('walks offset until a short page — no row is ever dropped', async () => {
    const { fetchPage, calls } = server(rows(5))
    const out = await fetchAllPages<Row>(fetchPage, 2)
    expect(out.map((r) => r.id)).toEqual([1, 2, 3, 4, 5])
    expect(calls).toEqual([
      { limit: 2, offset: 0 },
      { limit: 2, offset: 2 },
      { limit: 2, offset: 4 },
    ])
  })

  it('asks for the next page after an exactly-full page', async () => {
    // 4 rows at pageSize 2: page 2 is full, so the loop must probe offset 4
    // (empty page) before stopping — a full page is not the last page.
    const { fetchPage, calls } = server(rows(4))
    const out = await fetchAllPages<Row>(fetchPage, 2)
    expect(out).toHaveLength(4)
    expect(calls).toHaveLength(3)
  })

  it('returns an empty list for an empty register', async () => {
    const { fetchPage, calls } = server([])
    const out = await fetchAllPages<Row>(fetchPage)
    expect(out).toEqual([])
    expect(calls).toHaveLength(1)
  })

  it('throws ApiError instead of returning a partial list on a failed page', async () => {
    const fetchPage = vi.fn(async () => ({ status: 500, data: [] }))
    await expect(fetchAllPages<Row>(fetchPage)).rejects.toThrow(ApiError)
    await expect(fetchAllPages<Row>(fetchPage)).rejects.toMatchObject({ status: 500 })
  })

  it('throws when a 200 page is not an array', async () => {
    const fetchPage = vi.fn(async () => ({ status: 200, data: { rows: [] } }))
    await expect(fetchAllPages<Row>(fetchPage)).rejects.toThrow(ApiError)
  })
})
