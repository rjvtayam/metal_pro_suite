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
  it('renders fabrication contractor sections, workshop QA/HSE, and switches capability tabs', async () => {
    const user = userEvent.setup()
    renderProfile()

    expect(
      screen.getByRole('heading', {
        name: /Industrial Steel Fabrication, Custom SS304 & Site Erection/i,
      }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Elmer E\. Donato/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Block 35, Lot 16, Seattle St\./i)).toBeInTheDocument()
    expect(screen.getByText(/Loading Bay Canopies & Roof Trusses/i)).toBeInTheDocument()
    expect(screen.getByText(/Shop-Floor Capabilities & Quality Control/i)).toBeInTheDocument()
    expect(screen.getByText(/Industrial Park HSE Compliance/i)).toBeInTheDocument()

    // Ensure no internal ERP suite flow leaks into the standalone company profile.
    expect(screen.queryByText(/AR LEDGER/i)).toBeNull()

    const ssTab = screen.getByRole('tab', { name: /SS304 Custom Metalwork/i })
    await user.click(ssTab)
    expect(ssTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText(/Cleanroom worktables, pass-through cabinets & utility sinks/i),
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
