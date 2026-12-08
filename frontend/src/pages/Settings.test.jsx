import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { posted, renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import Settings from './Settings'

const profile = { username: 'asha', name: 'Asha', email: 'asha@example.com', role: 'Marketing' }
const settings = { payment_plan: [{ label: 'Token', percent: 100, days: 0 }] }

describe('Settings', () => {
  it('hides business settings from marketing, even by address', async () => {
    const fetch = fakeServer({ profile })
    renderPage(<Settings />, { role: 'marketing', at: '/settings?tab=payments' })
    expect(await screen.findByRole('button', { name: 'Save profile' })).toBeInTheDocument()
    expect(screen.queryByRole('tab', { name: /Payment plan/ })).not.toBeInTheDocument()
    expect(fetch.mock.calls.map(([url]) => url)).not.toContain('/api/settings')
  })

  it('totals the payment plan as it is edited and saves it', async () => {
    const fetch = fakeServer({ settings: { settings } })
    renderPage(<Settings />, { at: '/settings?tab=payments' })
    const percent = await screen.findByLabelText('Stage 1 percent')
    await userEvent.clear(percent)
    await userEvent.type(percent, '90')
    expect(screen.getByText('Total 90%')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Save settings' }))
    expect(posted(fetch, 'settings')[0].payment_plan[0].percent).toBe('90')
  })

  it('remembers the dark theme', async () => {
    fakeServer({ profile })
    renderPage(<Settings />, { at: '/settings?tab=appearance' })
    await userEvent.click(screen.getByRole('button', { name: /Dark/ }))
    expect(localStorage.getItem('theme')).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
