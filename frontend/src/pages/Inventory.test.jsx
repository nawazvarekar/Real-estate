import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import { Projects } from './Inventory'

const project = (id, name, location, price_from) => ({
  id, name, location, price_from, status: 'ready', status_label: 'Ready to move', amenities: '', sold_pct: 10,
  total_units: 10, summary: [{ key: 'available', label: 'Available', n: 9 }],
})
const projects = [project(1, 'Wow Heights', 'Andheri', 13000000), project(2, 'Wow Greens', 'Powai', 9000000)]
const names = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)

describe('Inventory', () => {
  const open = async () => {
    fakeServer({ projects: { projects } })
    renderPage(<Projects />)
    await screen.findByRole('heading', { name: 'Wow Heights' })
  }

  it('searches by area', async () => {
    await open()
    await userEvent.type(screen.getByPlaceholderText(/Search project/), 'powai')
    expect(names()).toEqual(['Wow Greens'])
  })

  it('sorts by price', async () => {
    await open()
    await userEvent.selectOptions(screen.getByLabelText('Sort projects'), 'low')
    expect(names()).toEqual(['Wow Greens', 'Wow Heights'])
  })

  it('says when nothing matches', async () => {
    await open()
    await userEvent.type(screen.getByPlaceholderText(/Search project/), 'zzz')
    expect(screen.getByText('No project matches your search.')).toBeInTheDocument()
  })
})
