import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth'
import { LandingPage } from './LandingPage'

beforeAll(() => {
  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null
    readonly rootMargin = ''
    readonly scrollMargin = ''
    readonly thresholds = [0]
    disconnect() {}
    observe() {}
    takeRecords(): IntersectionObserverEntry[] {
      return []
    }
    unobserve() {}
  }
  window.IntersectionObserver = MockIntersectionObserver
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList
})

function renderLanding(signedIn = false) {
  return render(
    <AuthContext.Provider
      value={{
        user: signedIn
          ? { id: 'u-1', email: 'admin@metalpro.ph', full_name: 'Admin', role: 'admin' }
          : null,
        loading: false,
        login: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('LandingPage navigation and interactive sections', () => {
  it('opens and closes the mobile/tablet menu via toggle button and Escape key', async () => {
    const user = userEvent.setup()
    renderLanding(false)

    const menuBtn = screen.getByRole('button', { name: 'Toggle navigation sections' })
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('landing-mobile-menu')).toBeNull()

    await user.click(menuBtn)
    expect(menuBtn).toHaveAttribute('aria-expanded', 'true')
    expect(document.getElementById('landing-mobile-menu')).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(menuBtn).toHaveAttribute('aria-expanded', 'false')
    expect(document.getElementById('landing-mobile-menu')).toBeNull()
  })

  it('switches CTA label when signed in and toggles Purpose & Insights tabs', async () => {
    const user = userEvent.setup()
    renderLanding(true)

    expect(screen.getAllByRole('link', { name: /Open dashboard/i }).length).toBeGreaterThan(0)

    const quotesTab = screen.getByRole('tab', { name: /02\s*Quotes/i })
    await user.click(quotesTab)
    expect(quotesTab).toHaveAttribute('aria-selected', 'true')

    const footerProfileLinks = screen.getAllByRole('link', { name: /Company Profile/i })
    expect(footerProfileLinks.length).toBeGreaterThan(0)
    expect(footerProfileLinks[0]).toHaveAttribute('href', '/company-profile')
    expect(footerProfileLinks[0]).toHaveAttribute('target', '_blank')
  })
})
