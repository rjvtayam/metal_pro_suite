/**
 * Shared bin query — zero truncation (audit C2).
 *
 * The header badge (AppShell) and the Bin page read the SAME `['bin']`
 * cache entry, so both must use ONE query function: with react-query's
 * key-based caching, a second observer carrying a different fetcher would
 * silently reuse the first one's payload — a single `limit=500` page that
 * hides every record past it.
 *
 * This walks `offset` until a short page arrives (the `fetch-all.ts`
 * loop over the bin's `{ items, counts }` envelope). `counts` are
 * computed server-side for the whole table on every page, so tabs, chips
 * and the badge stay exact at any window size.
 */
import { listBinApiV1BinGet } from '../../shared/api/generated/endpoints'
import type { BinItemOut, BinOut } from '../../shared/api/generated/model'
import { ApiError } from '../../shared/lib/api'

/** Query key that holds the complete bin (header badge + page share it). */
export const BIN_QUERY_KEY = ['bin'] as const

/** Rows per request — the API maximum. */
const PAGE_SIZE = 500

/** Safety valve: 2000 pages × 500 rows = 1,000,000 rows. */
const MAX_PAGES = 2000

/** Fetch every binned record: walk `offset` until a short page arrives. */
export async function fetchBin(): Promise<BinOut> {
  const items: BinItemOut[] = []
  let counts: BinOut['counts'] = {}
  let offset = 0
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await listBinApiV1BinGet({ limit: PAGE_SIZE, offset })
    if (res.status !== 200) {
      throw new ApiError('http_error', `Bin page failed (${res.status})`, res.status)
    }
    items.push(...res.data.items)
    counts = res.data.counts
    if (res.data.items.length < PAGE_SIZE) break
    offset += PAGE_SIZE
  }
  return { items, counts }
}
