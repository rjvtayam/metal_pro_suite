import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { AppErrorBoundary, ErrorFallback, RouteErrorFallback } from './AppErrorBoundary'

/**
 * Audit F7: a thrown render used to unwind the whole tree into a blank white
 * screen. The boundary must catch it, show a recoverable card with the
 * message, and offer a way back — while healthy children pass through.
 */

function Boom(): never {
  throw new Error('render exploded')
}

afterEach(() => vi.restoreAllMocks())

describe('AppErrorBoundary', () => {
  it('renders healthy children untouched', () => {
    render(
      <AppErrorBoundary>
        <p>All good</p>
      </AppErrorBoundary>,
    )
    expect(screen.getByText('All good')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('catches a thrown render and shows the fallback instead of a blank screen', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {}) // React logs the crash
    render(
      <AppErrorBoundary>
        <Boom />
      </AppErrorBoundary>,
    )
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('Something went wrong')
    expect(alert).toHaveTextContent('render exploded')
  })

  it('offers reload and a route back into the app', () => {
    render(<ErrorFallback error={new Error('nope')} />)
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to dashboard' })).toBeInTheDocument()
  })

  it('routes a failing route element into the errorElement fallback', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter(
      [
        { path: '/', element: <p>home</p> },
        { path: '/boom', element: <Boom />, errorElement: <RouteErrorFallback /> },
      ],
      { initialEntries: ['/boom'] },
    )
    render(<RouterProvider router={router} />)
    const alert = screen.getByRole('alert')
    expect(alert).toHaveTextContent('This page failed to load')
    expect(alert).toHaveTextContent('render exploded')
  })
})
