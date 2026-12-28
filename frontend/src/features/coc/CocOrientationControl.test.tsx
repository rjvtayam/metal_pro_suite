import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { CocOrientationControl } from './CocOrientationControl'

describe('CocOrientationControl', () => {
  it('marks the active orientation and notifies on switch', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()

    render(<CocOrientationControl value="portrait" onChange={onChange} />)

    const portraitBtn = screen.getByRole('button', { name: 'Portrait' })
    const landscapeBtn = screen.getByRole('button', { name: 'Landscape' })

    expect(portraitBtn).toHaveAttribute('aria-pressed', 'true')
    expect(landscapeBtn).toHaveAttribute('aria-pressed', 'false')

    await user.click(landscapeBtn)
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('landscape')
  })
})
