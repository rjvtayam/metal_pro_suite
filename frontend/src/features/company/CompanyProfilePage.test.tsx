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
  it('renders contractor profile, visual plates, gallery lightbox, and Quick RFQ builder', async () => {
    const user = userEvent.setup()
    renderProfile()

    expect(document.title).toMatch(/Company Profile — Metal-Pro/i)
    expect(
      screen.getByRole('heading', {
        name: /Industrial Steel Fabrication, Custom SS304 & Site Erection/i,
      }),
    ).toBeInTheDocument()
    expect(screen.getAllByText(/Elmer E\. Donato/i).length).toBeGreaterThan(0)
    expect(screen.getByText(/Structural Welding & Fit-Up Bay/i)).toBeInTheDocument()
    expect(
      screen.getByText(/invest time and effort and combine them with integrity and good planning/i),
    ).toBeInTheDocument()
    expect(screen.getByText(/ensure your vision comes to fruition/i)).toBeInTheDocument()

    // Capability tabs work cleanly
    const ssTab = screen.getByRole('tab', { name: /SS304 Custom Metalwork/i })
    await user.click(ssTab)
    expect(ssTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getByText(/Cleanroom worktables, pass-through cabinets & utility sinks/i),
    ).toBeInTheDocument()

    // Visual plate opens Lightbox and closes cleanly with Escape
    await user.click(
      screen.getByRole('button', { name: /Inspect visual plate: Structural Welding & Fit-Up Bay/i }),
    )
    expect(
      screen.getByRole('dialog', { name: /Structural Welding & Fit-Up Bay/i }),
    ).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(
      screen.queryByRole('dialog', { name: /Structural Welding & Fit-Up Bay/i }),
    ).toBeNull()

    // Quick RFQ builder updates pre-filled mailto link
    await user.selectOptions(
      screen.getByRole('combobox', { name: /Select RFQ trade discipline/i }),
      'SS304 Custom Metalwork',
    )
    const mailLink = screen.getByRole('link', { name: /Send RFQ Email/i })
    expect(mailLink.getAttribute('href')).toContain(encodeURIComponent('SS304 Custom Metalwork'))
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
