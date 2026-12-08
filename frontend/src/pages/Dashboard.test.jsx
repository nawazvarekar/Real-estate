import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { fakeServer } from '../test/server'
import { Session } from '../ui'
import Dashboard from './Dashboard'

const summary = {
  total: 4, today: 1, today_date: '2026-01-15', week_total: 2, week_change: 0, won: 1, conversion: 25, active: 3,
  trend: Array.from({ length: 30 }, (_, i) => ({ date: `2026-01-${String(i + 1).padStart(2, '0')}`, n: 0 })),
  stages: [{ key: 'new', label: 'New', n: 4 }],
}
const adminData = { ...summary, calls_today: 0, human: [], visits: [], activity: [], unit_counts: [], by_marketer: [] }
const followups = {
  human: [{ id: 1, name: 'Rahul Patil', human_reason: 'Wants a discount', phone: '9876543210' }],
  overdue: [], today: [], visits: [], upcoming: [],
  payments: [{ id: 9, booking_id: 3, lead: 'Priya Sharma', label: 'Agreement', amount: 150000, due_date: '2026-01-01' }],
}
const money = { bookings: [], count: 2, value: 10000000, collected: 2500000, overdue: 150000 }

function open(role) {
  const session = { company: 'Wow Infratech', admin: role === 'admin', user: { name: 'Asha', role } }
  render(<MemoryRouter><Session.Provider value={session}><Dashboard /></Session.Provider></MemoryRouter>)
}

describe('Dashboard for an admin', () => {
  const server = () => fakeServer({ dashboard: adminData, followups, bookings: money, projects: { projects: [] } })

  it("lists today's work", async () => {
    server()
    open('admin')
    const human = await screen.findByRole('region', { name: 'Needs a human' })
    expect(within(human).getByRole('link', { name: /Rahul Patil/ })).toHaveAttribute('href', '/leads/1')
    const payments = screen.getByRole('region', { name: 'Overdue payments' })
    expect(within(payments).getByRole('link', { name: /Priya Sharma/ })).toHaveAttribute('href', '/bookings/3')
  })

  it('shows the money summary', async () => {
    server()
    open('admin')
    expect(await screen.findByText('₹1,00,00,000')).toBeInTheDocument()
    expect(screen.getByText('₹75,00,000')).toBeInTheDocument()
    expect(screen.getByText('25% of sales value')).toBeInTheDocument()
  })
})

describe('Dashboard for marketing', () => {
  it('shows recent leads and never asks for money or admin data', async () => {
    const fetch = fakeServer({ dashboard: { ...summary, recent: [] }, projects: { projects: [] } })
    open('marketing')
    expect(await screen.findByText('No leads yet. Add your first one.')).toBeInTheDocument()
    expect(screen.queryByText('Sales value')).not.toBeInTheDocument()
    const asked = fetch.mock.calls.map(([url]) => url)
    expect(asked).not.toContain('/api/bookings')
    expect(asked).not.toContain('/api/followups')
  })
})
