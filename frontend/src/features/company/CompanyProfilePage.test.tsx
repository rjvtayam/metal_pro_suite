import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeAll, describe, expect, it, vi } from 'vitest'

import { AuthContext } from '../auth/auth'
import { CompanyProfilePage } from './CompanyProfilePage'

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

function renderProfile() {
  return render(
    <AuthContext.Provider
      value={{
        user: null,
        loading: false,
        login: vi.fn(),
        logout: vi.fn(),
      }}
    >
      <MemoryRouter>
        <CompanyProfilePage />
      </MemoryRouter>
    </AuthContext.Provider>,
  )
}

describe('CompanyProfilePage', () => {
  it('renders official Metal-Pro corporate credentials and switches trade capability tabs', async () => {
    const user = userEvent.setup()
    renderProfile()

    expect(
      screen.getByRole('heading', { name: /Precision Steel Fabrication & Industrial Contracting/i }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Elmer E\. Donato/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Block 35, Lot 16, Seattle St\./i)).toBeInTheDocument()

    const ssTab = screen.getByRole('tab', { name: /SS304 Custom Metalwork/i })
    await user.click(ssTab)
    expect(ssTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText(/Cleanroom worktables, pass-throughs & utility enclosures/i),
    ).toBeInTheDocument()
  })

  it('triggers browser print when Print Profile is clicked', async () => {
    const user = userEvent.setup()
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {})

    renderProfile()
    await user.click(screen.getByRole('button', { name: /Print Profile/i }))
    expect(printSpy).toHaveBeenCalledTimes(1)

    printSpy.mockRestore()
  })
})
