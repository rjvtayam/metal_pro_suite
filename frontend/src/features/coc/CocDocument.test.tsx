import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CocDocument } from './CocDocument'
import { CocOrientationControl } from './CocOrientationControl'
import { chunkPortraitScopeRows, cocPdfDownloadArgs } from './coc-layout'
import type { Coc, CocScopeRow } from './types'

function makeScopeRows(count: number): CocScopeRow[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `row-${idx + 1}`,
    line_no: idx + 1,
    description: `Scope package ${idx + 1}`,
    before_photo_id: null,
    after_photo_id: null,
    remarks: `Remark ${idx + 1}`,
  }))
}

function makeCoc(scopeCount: number): Coc {
  return {
    id: 'coc-1',
    coc_no: 'COC-2026-0001',
    project_id: 'proj-1',
    subject: 'Steel Walkway Fabrication',
    po_number: 'PO-2026-0101',
    issue_date: '2026-06-30',
    completion_date: '2026-06-28',
    client_name: 'ABC Steel Works',
    client_address: 'Makati City',
    certification_text: null,
    status: 'issued',
    voided_at: null,
    void_reason: null,
    prepared_by_name: 'Juan Dela Cruz',
    prepared_by_position: 'Project Manager',
    verified_by_name: 'Eng. Maria Santos',
    verified_by_position: 'Project Engineer',
    verified_at: null,
    issued_at: '2026-06-30',
    created_at: '2026-06-30T00:00:00Z',
    scope_rows: makeScopeRows(scopeCount),
    annex_photos: [],
  }
}

describe('CocDocument', () => {
  it('defaults to A4 Portrait and fits up to 3 scope rows together with signatures on page 2', () => {
    const { container } = render(<CocDocument coc={makeCoc(3)} />)
    const root = container.querySelector('.coc-doc')
    expect(root).toHaveAttribute('data-orientation', 'portrait')

    const pages = container.querySelectorAll('section.page')
    expect(pages).toHaveLength(3)
    expect(screen.getByText(/Page 1 of 3/)).toBeInTheDocument()
    expect(screen.getByText(/Page 2 of 3/)).toBeInTheDocument()
    expect(screen.getByText(/Page 3 of 3/)).toBeInTheDocument()

    // Page 2 holds all 3 scope rows + Prepared/Verified signature block together.
    const scopePage = pages[1]
    expect(scopePage.querySelectorAll('tbody tr')).toHaveLength(3)
    expect(scopePage.querySelector('.sigs')).not.toBeNull()
  })

  it('paginates above 3 scope rows so signature pages never exceed 3 rows', () => {
    const chunks = chunkPortraitScopeRows(makeScopeRows(5))
    expect(chunks.map((c) => [c.rows.length, c.showSigs])).toEqual([
      [2, false],
      [3, true],
    ])

    const { container } = render(<CocDocument coc={makeCoc(5)} orientation="portrait" />)
    const pages = container.querySelectorAll('section.page')
    expect(pages).toHaveLength(4)
    expect(pages[1].querySelectorAll('tbody tr')).toHaveLength(2)
    expect(pages[1].querySelector('.sigs')).toBeNull()
    expect(pages[2].querySelectorAll('tbody tr')).toHaveLength(3)
    expect(pages[2].querySelector('.sigs')).not.toBeNull()
  })

  it('supports A4 Landscape without duplicating scope rows across pages 1 and 2', () => {
    const { container } = render(<CocDocument coc={makeCoc(3)} orientation="landscape" />)
    const root = container.querySelector('.coc-doc')
    expect(root).toHaveAttribute('data-orientation', 'landscape')

    const pages = container.querySelectorAll('section.page')
    expect(pages).toHaveLength(3)
    expect(pages[0].querySelectorAll('table.scope tbody tr')).toHaveLength(1)
    expect(pages[0]).toHaveTextContent('Scope package 1')
    expect(pages[1].querySelectorAll('table.scope tbody tr')).toHaveLength(2)
    expect(pages[1]).toHaveTextContent('Scope package 2')
    expect(pages[1]).toHaveTextContent('Scope package 3')
    expect(pages[1]).not.toHaveTextContent('Scope package 1')
  })
})

describe('CocOrientationControl', () => {
  it('toggles between Portrait and Landscape and builds matching PDF export URLs', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<CocOrientationControl value="portrait" onChange={onChange} />)

    const portraitBtn = screen.getByRole('button', { name: 'Portrait' })
    const landscapeBtn = screen.getByRole('button', { name: 'Landscape' })
    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true')
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'false')

    await user.click(landscapeBtn)
    expect(onChange).toHaveBeenCalledWith('landscape')

    expect(cocPdfDownloadArgs('abc', 'COC-2026-0001', 'portrait')).toEqual([
      '/certificates/coc/abc/pdf?orientation=portrait',
      'COC-2026-0001.pdf',
    ])
    expect(cocPdfDownloadArgs('abc', 'COC-2026-0001', 'landscape')).toEqual([
      '/certificates/coc/abc/pdf?orientation=landscape',
      'COC-2026-0001-landscape.pdf',
    ])
  })
})
