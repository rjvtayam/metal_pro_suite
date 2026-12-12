/**
 * Vitest setup — DOM matchers, MSW lifecycle, per-test isolation.
 *
 * The suite runs with `globals: false`; every test imports what it uses from
 * `vitest` explicitly (no tsconfig type wiring, no magic globals).
 */
import '@testing-library/jest-dom/vitest'
import { cleanup } from '@testing-library/react'
import { afterAll, afterEach, beforeAll } from 'vitest'

import { server } from './server'

beforeAll(() => {
  // MSW 3 names this onUnhandledFrame; a surprise network call must fail loudly.
  server.listen({ onUnhandledFrame: 'error' })
})

afterEach(() => {
  cleanup()
  server.resetHandlers()
})

afterAll(() => {
  server.close()
})
