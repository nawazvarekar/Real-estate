import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import Dashboard from './Dashboard'

const summary = {
  total: 4, today: 1, today_date: '2026-01-15', week_total: 2, week_change: 0, won: 1, conversion: 25, active: 3,
  trend: Array.from({ length: 30 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, n: 0 })),
  stages: [{ key: 'new', label: 'New', n: 4 }],
}
const admin = {
  ...summary, calls_today: 0, visits: [], activity: [], unit_counts: [], by_marketer: [],
  human: [{ id: 1, name: 'Rahul Patil', phone: '9876543210', human_reason: 'Wants a discount' }],
}

describe('Dashboard', () => {
  it('shows an admin the KPI cards, handovers and export', async () => {
    fakeServer({ dashboard: admin, projects: { projects: [] } })
    renderPage(<Dashboard />)
    expect(await screen.findByText('Total leads')).toBeInTheDocument()
    expect(screen.getByText('AI calls today')).toBeInTheDocument()
    expect(screen.getByText('Wants a discount')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Export leads' })).toHaveAttribute('href', '/api/leads/export')
  })

  it('shows marketing their own figures without admin actions', async () => {
    fakeServer({ dashboard: { ...summary, recent: [] }, projects: { projects: [] } })
    renderPage(<Dashboard />, { role: 'marketing' })
    expect(await screen.findByText('My leads')).toBeInTheDocument()
    expect(screen.getByText('No leads yet. Add your first one.')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'Export leads' })).not.toBeInTheDocument()
    expect(screen.queryByText('Needs a human')).not.toBeInTheDocument()
  })

  it('keeps day links and their selected period in sync', async () => {
    const days = Array.from({ length: 30 }, (_, i) => ({
      date: new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10), n: i,
    }))
    fakeServer({ dashboard: { ...admin, trend: days }, projects: { projects: [] } })
    renderPage(<Dashboard />)
    const period = await screen.findByRole('group', { name: 'Chart period' })
    const sevenDays = within(period).getByRole('button', { name: '7 days' })
    await userEvent.setup().click(sevenDays)

    expect(sevenDays).toHaveAttribute('aria-pressed', 'true')
    expect(sevenDays).toHaveFocus()
    expect(screen.getByRole('link', { name: /29 leads$/ })).toHaveAttribute('href', '/leads?date=2026-01-30')
    expect(screen.queryByRole('link', { name: /22 leads$/ })).not.toBeInTheDocument()
  })
})
