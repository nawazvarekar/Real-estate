import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import BackButton from './BackButton'

function Where() {
  return <p data-testid="path">{useLocation().pathname}</p>
}
const open = (path) => render(<MemoryRouter initialEntries={[path]}><BackButton /><Where /></MemoryRouter>)

describe('BackButton', () => {
  it.each(['/', '/login', '/office/login'])('is hidden on %s', (path) => {
    open(path)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it.each([
    ['/leads/7/book', '/leads/7'],
    ['/leads/7', '/leads'],
    ['/inventory/unit/3/cost-sheet', '/inventory/unit/3'],
    ['/bookings/2', '/bookings'],
    ['/signup', '/login'],
  ])('goes from %s to %s when opened directly', async (from, to) => {
    open(from)
    await userEvent.click(screen.getByRole('button', { name: 'Back' }))
    expect(screen.getByTestId('path')).toHaveTextContent(new RegExp(`^${to}$`))
  })
})
