/**
 * Zero-truncation list loading (audit C2).
 *
 * Every list endpoint caps a single request with `limit`, so a naive
 * `?limit=100` query silently drops every row past the first page — fatal for
 * registers (the status chips count the full set) and for dropdowns (an
 * unlisted project is unselectable). This walks `offset` until a short page
 * arrives, so callers always receive the complete result set.
 *
 * `fetchPage` is a generated orval list call: the mutator already throws
 * ApiError on non-2xx and resolves the `{ status, data }` envelope, so the
 * checks here only guard the envelope branch and a payload that is not an
 * array (both unreachable today, but a silent partial list is worse than a
 * loud failure).
 */
import { ApiError } from './api'

/** Safety valve: 2000 pages × 500 rows = 1,000,000 rows. */
const MAX_PAGES = 2000

type PageEnvelope = { status: number; data: unknown }

/**
 * Fetch every row of a paginated list endpoint.
 *
 * @param fetchPage one generated list call — receives `limit`/`offset`
 * @param pageSize rows per request (the API maximum is 500)
 */
export async function fetchAllPages<T>(
  fetchPage: (params: { limit: number; offset: number }) => Promise<PageEnvelope>,
  pageSize = 500,
): Promise<T[]> {
  const rows: T[] = []
  let offset = 0
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const res = await fetchPage({ limit: pageSize, offset })
    if (res.status !== 200) {
      throw new ApiError('http_error', `List page failed (${res.status})`, res.status)
    }
    if (!Array.isArray(res.data)) {
      throw new ApiError('bad_response', 'List page was not an array', res.status)
    }
    const chunk = res.data as T[]
    rows.push(...chunk)
    if (chunk.length < pageSize) return rows
    offset += pageSize
  }
  return rows
}
