import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../features/auth/auth'
import { AppShell } from './AppShell'

/**
 * Responsive shell behaviour (docs/DEPLOYMENT_PLAN.md pre-launch polish).
 *
 * jsdom applies no CSS media queries, so the `lg:` breakpoints that hide the
 * rail and show the toggle are verified in the browser instead. What these
 * tests own is the JavaScript half of the drawer — the part that can silently
 * rot without anyone resizing a window: open/close wiring, the scroll lock,
 * Escape, and closing on navigation so the drawer never covers the page it
 * just routed to.
 */

// The header badge and bell are unrelated to layout; stub them so MSW's
// "unexpected request fails loudly" rule stays intact for real regressions.
vi.mock('../features/bin/bin-query', () => ({
  BIN_QUERY_KEY: ['bin'],
  fetchBin: vi.fn(async () => ({ items: [], counts: {} })),
}))
vi.mock('../features/notifications/NotificationMenu', () => ({
  NotificationMenu: () => null,
}))

const USER = {
  id: 'user-1',
  email: 'admin@metalpro.test',
  full_name: 'System Administrator',
  role: 'admin',
}

function renderShell(initialPath = '/dashboard') {
  const logout = vi.fn(async () => {})
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  render(
    <QueryClientProvider client={client}>
      <AuthContext.Provider
        value={{ user: USER, loading: false, login: vi.fn(), logout }}
      >
        <MemoryRouter initialEntries={[initialPath]}>
          <Routes>
            <Route element={<AppShell />}>
              <Route path="/dashboard" element={<div>Dashboard page</div>} />
              <Route path="/clients" element={<div>Clients page</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>,
  )
  return { logout }
}

const drawer = () => document.getElementById('app-nav-drawer')

describe('AppShell responsive drawer', () => {
  it('starts closed with the toggle collapsed and scroll unlocked', () => {
    renderShell()
    const toggle = screen.getByRole('button', { name: /open navigation/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(toggle).toHaveAttribute('aria-controls', 'app-nav-drawer')
    expect(drawer()).toBeNull()
    expect(document.body.style.overflow).toBe('')
  })

  it('opens the drawer, locks body scroll and exposes the full nav', async () => {
    const user = userEvent.setup()
    renderShell()

    await user.click(screen.getByRole('button', { name: /open navigation/i }))

    const el = drawer()
    expect(el).not.toBeNull()
    // aria-expanded flips and the label follows, so screen readers announce
    // the button's new meaning rather than a stale "Open navigation".
    const toggle = screen.getByRole('button', { name: /close navigation/i })
    expect(toggle).toHaveAttribute('aria-expanded', 'true')
    expect(document.body.style.overflow).toBe('hidden')

    // Scoped to the drawer: the desktop rail renders the same links in the
    // DOM (it is only hidden by CSS), so an unscoped query finds two.
    const links = within(el as HTMLElement)
    expect(links.getByRole('link', { name: /dashboard/i })).toBeInTheDocument()
    expect(links.getByRole('link', { name: /clients/i })).toBeInTheDocument()
    expect(links.getByRole('button', { name: /sign out/i })).toBeInTheDocument()
  })

  it('closes on Escape and releases the scroll lock', async () => {
    const user = userEvent.setup()
    renderShell()

    await user.click(screen.getByRole('button', { name: /open navigation/i }))
    expect(drawer()).not.toBeNull()

    await user.keyboard('{Escape}')

    await waitFor(() => expect(drawer()).toBeNull())
    expect(document.body.style.overflow).toBe('')
    expect(
      screen.getByRole('button', { name: /open navigation/i }),
    ).toHaveAttribute('aria-expanded', 'false')
  })

  it('closes when the backdrop is clicked', async () => {
    const user = userEvent.setup()
    renderShell()

    await user.click(screen.getByRole('button', { name: /open navigation/i }))
    const el = drawer()
    expect(el).not.toBeNull()

    // The backdrop is the element immediately preceding the drawer panel.
    const backdrop = el?.previousElementSibling
    expect(backdrop).not.toBeNull()

    await user.click(backdrop as HTMLElement)

    await waitFor(() => expect(drawer()).toBeNull())
    expect(document.body.style.overflow).toBe('')
  })

  it('closes on navigation so the drawer never covers the routed page', async () => {
    const user = userEvent.setup()
    renderShell()

    await user.click(screen.getByRole('button', { name: /open navigation/i }))
    const el = drawer() as HTMLElement
    expect(el).not.toBeNull()

    await user.click(within(el).getByRole('link', { name: /clients/i }))

    await waitFor(() => expect(drawer()).toBeNull())
    expect(document.body.style.overflow).toBe('')
    await waitFor(() =>
      expect(screen.getByText('Clients page')).toBeInTheDocument(),
    )
  })

  it('restores the scroll lock if the shell unmounts while the drawer is open', async () => {
    const user = userEvent.setup()
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    })
    const view = render(
      <QueryClientProvider client={client}>
        <AuthContext.Provider
          value={{ user: USER, loading: false, login: vi.fn(), logout: vi.fn() }}
        >
          <MemoryRouter initialEntries={['/dashboard']}>
            <Routes>
              <Route element={<AppShell />}>
                <Route path="/dashboard" element={<div>Dashboard page</div>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </QueryClientProvider>,
    )

    await user.click(screen.getByRole('button', { name: /open navigation/i }))
    expect(drawer()).not.toBeNull()
    expect(document.body.style.overflow).toBe('hidden')

    view.unmount()

    // The cleanup must never leave the page unable to scroll after the shell
    // is torn down mid-navigation.
    expect(document.body.style.overflow).toBe('')
  })
})
