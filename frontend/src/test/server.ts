/**
 * MSW server shared by the test suite.
 *
 * No default handlers: each test declares exactly the requests it expects, so
 * `onUnhandledRequest: 'error'` turns a surprise network call into a failure
 * instead of a silent pass.
 */
import { setupServer } from 'msw/node'

export const server = setupServer()
