import { render, screen, within } from '@testing-library/react'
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
      screen.getAllByRole('heading', {
        name: /Industrial Steel Fabrication, Custom SS304 & Site Erection/i,
      }).length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/Elmer E\. Donato/i).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/Structural Welding & Fit-Up Bay/i).length).toBeGreaterThan(0)
    expect(
      screen.getAllByText(/invest time and effort and combine them with integrity and good planning/i)
        .length,
    ).toBeGreaterThan(0)
    expect(screen.getAllByText(/ensure your vision comes to fruition/i).length).toBeGreaterThan(0)

    // Hero quick-jump trade pill activates the corresponding Trade Scope tab
    await user.click(screen.getByRole('button', { name: /03 · SURFACE.*Protective Coating Systems/i }))
    expect(screen.getByRole('tab', { name: /Protective Coating Systems/i })).toHaveAttribute(
      'aria-selected',
      'true',
    )

    // Capability tabs work cleanly
    const ssTab = screen.getByRole('tab', { name: /SS304 Custom Metalwork/i })
    await user.click(ssTab)
    expect(ssTab).toHaveAttribute('aria-selected', 'true')
    expect(
      screen.getAllByText(/Cleanroom worktables, pass-through cabinets & utility sinks/i).length,
    ).toBeGreaterThan(0)

    // Printable A4 document expands all 4 trade disciplines & renders 4 paginated sheets
    const printDoc = screen.getByLabelText(/Printable Company Profile A4 Document/i)
    expect(within(printDoc).getByText(/Page 1 of 4/i)).toBeInTheDocument()
    expect(within(printDoc).getByText(/Page 4 of 4/i)).toBeInTheDocument()
    expect(within(printDoc).getByText(/Structural Steel Fabrication/i)).toBeInTheDocument()
    expect(within(printDoc).getByText(/SS304 Custom Metalwork/i)).toBeInTheDocument()
    expect(within(printDoc).getByText(/Protective Coating Systems/i)).toBeInTheDocument()
    expect(within(printDoc).getByText(/Site Delivery & Erection/i)).toBeInTheDocument()

    // Industrial corridor trust bar & interactive Works discipline filter
    const corridorBar = screen.getByLabelText(/Industrial metrics and active service corridors/i)
    expect(within(corridorBar).getByText(/Core Trade Disciplines/i)).toBeInTheDocument()
    expect(within(corridorBar).getByText(/QA & Photo Closeout/i)).toBeInTheDocument()

    const filterGroup = screen.getByRole('group', { name: /Filter fabricated works by discipline/i })
    await user.click(within(filterGroup).getByRole('button', { name: /Cleanroom & SS304/i }))
    expect(within(filterGroup).getByRole('button', { name: /Cleanroom & SS304/i })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await user.click(within(filterGroup).getByRole('button', { name: /All Works/i }))

    // Visual plate (diamond showcase or gallery card) opens Lightbox and closes cleanly with Escape
    await user.click(
      screen.getAllByRole('button', {
        name: /Inspect visual plate: Structural Welding & Fit-Up Bay/i,
      })[0],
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
