import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'

import { ConfirmDialog } from './ConfirmDialog'

/**
 * The confirm modal is the UI gate in front of every destructive action
 * (bin, void, supersede). Its contract matters for keyboard users and for
 * failed mutations, so both edges are pinned here.
 */

function setup(overrides: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const onConfirm = vi.fn()
  const onCancel = vi.fn()
  const utils = render(
    <ConfirmDialog
      open
      title="Move QT-2026-0001 to the bin?"
      message="It stays in the Bin and can be restored."
      onConfirm={onConfirm}
      onCancel={onCancel}
      {...overrides}
    />,
  )
  return { ...utils, onConfirm, onCancel }
}

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    const { container } = render(
      <ConfirmDialog open={false} title="x" message="y" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('is a labelled modal alert dialog', () => {
    setup()
    const dialog = screen.getByRole('alertdialog')
    expect(dialog).toHaveAttribute('aria-modal', 'true')
    expect(dialog).toHaveAccessibleName('Move QT-2026-0001 to the bin?')
    expect(screen.getByText('It stays in the Bin and can be restored.')).toBeInTheDocument()
  })

  it('focuses Cancel so the destructive action is never the keyboard default', () => {
    setup()
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveFocus()
  })

  it('runs the confirm action', async () => {
    const { onConfirm, onCancel } = setup({ confirmLabel: 'Move to bin' })
    await userEvent.click(screen.getByRole('button', { name: 'Move to bin' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onCancel).not.toHaveBeenCalled()
  })

  it('runs the cancel action', async () => {
    const { onCancel } = setup()
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('cancels on Escape', async () => {
    const { onCancel } = setup()
    await userEvent.keyboard('{Escape}')
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('cancels on a backdrop click but not on a click inside the dialog', async () => {
    const { onCancel } = setup()
    const dialog = screen.getByRole('alertdialog')

    fireEvent.click(dialog)
    expect(onCancel).not.toHaveBeenCalled()

    const backdrop = dialog.parentElement as HTMLElement
    fireEvent.click(backdrop)
    expect(onCancel).toHaveBeenCalledTimes(1)
  })

  it('keeps the dialog open and reports the failure after a rejected mutation', () => {
    setup({ error: 'Client has live projects — the server answered 409.' })
    expect(screen.getByRole('alertdialog')).toBeInTheDocument()
    expect(screen.getByText(/answered 409/)).toBeInTheDocument()
  })

  it('disables both actions while a mutation is in flight', () => {
    setup({ busy: true })
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Working…' })).toBeDisabled()
  })

  it('ignores Escape and backdrop clicks while busy', async () => {
    const { onCancel } = setup({ busy: true })
    await userEvent.keyboard('{Escape}')

    const backdrop = screen.getByRole('alertdialog').parentElement as HTMLElement
    fireEvent.click(backdrop)

    expect(onCancel).not.toHaveBeenCalled()
  })

  it('supports a non-destructive primary variant with custom labels', () => {
    setup({ variant: 'primary', confirmLabel: 'Publish', cancelLabel: 'Keep editing' })
    expect(screen.getByRole('button', { name: 'Publish' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Keep editing' })).toBeInTheDocument()
  })

  it('gates the confirm action behind an exactly-typed phrase', async () => {
    setup({ confirmLabel: 'Delete forever', confirmPhrase: 'DELETE' })
    const confirm = screen.getByRole('button', { name: 'Delete forever' })
    const input = screen.getByLabelText('Type DELETE to confirm')

    expect(confirm).toBeDisabled()

    await userEvent.type(input, 'delete') // wrong case
    expect(confirm).toBeDisabled()

    await userEvent.clear(input)
    await userEvent.type(input, 'DELETE')
    expect(confirm).toBeEnabled()

    await userEvent.type(input, '!')
    expect(confirm).toBeDisabled()
  })

  it('resets the typed phrase every time the dialog reopens', async () => {
    const props = {
      title: 'Delete forever?',
      message: 'Gone.',
      confirmPhrase: 'DELETE',
      onConfirm: vi.fn(),
      onCancel: vi.fn(),
    }
    const { rerender } = render(<ConfirmDialog open {...props} />)
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled()

    rerender(<ConfirmDialog open={false} {...props} />)
    rerender(<ConfirmDialog open {...props} />)

    expect(screen.getByLabelText('Type DELETE to confirm')).toHaveValue('')
    expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
  })
})
