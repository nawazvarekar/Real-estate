import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { posted, renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import { BookingDetail, Bookings } from './Closing'

const row = (id, lead, status, status_label) => ({
  id, lead, lead_id: id, unit: `Wow Heights - A-10${id}`, status, status_label, price: 5000000, paid: 500000,
  balance: 4500000, paid_pct: 10, docs_missing: 6, booked_on: '2026-01-10',
})
const booking = {
  ...row(3, 'Rahul Patil', 'active', 'Active'),
  documents: [{ name: 'PAN card', got: false }],
  payments: [{ id: 11, label: 'Agreement', amount: 1000000, due_date: '2026-02-01', paid_on: null, mode: '', reference: '', overdue: false }],
}

describe('Bookings list', () => {
  it('filters by buyer and status', async () => {
    fakeServer({ bookings: { count: 2, value: 1, collected: 0, overdue: 0, bookings: [row(1, 'Rahul', 'active', 'Active'), row(2, 'Priya', 'cancelled', 'Cancelled')] } })
    renderPage(<Bookings />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancelled' }))
    expect(screen.getByText('Priya')).toBeInTheDocument()
    expect(screen.queryByText('Rahul')).not.toBeInTheDocument()
  })
})

describe('Booking page', () => {
  const open = async () => {
    const fetch = fakeServer({ 'bookings/3': booking })
    renderPage(<BookingDetail />, { at: '/bookings/3', route: '/bookings/:id' })
    await screen.findByRole('heading', { name: 'Payment schedule' })
    return fetch
  }

  it('records a payment with its reference', async () => {
    const fetch = await open()
    await userEvent.type(screen.getByLabelText('Reference number'), 'CHQ-42')
    await userEvent.click(screen.getByRole('button', { name: 'Mark received' }))
    expect(await screen.findByText('Payment recorded.')).toBeInTheDocument()
    expect(posted(fetch, 'bookings/3')[0]).toMatchObject({ action: 'pay', payment: 11, mode: 'Cheque', reference: 'CHQ-42' })
  })

  it('saves the ticked documents', async () => {
    const fetch = await open()
    await userEvent.click(screen.getByRole('checkbox', { name: 'PAN card' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save documents' }))
    expect(posted(fetch, 'bookings/3')[0]).toEqual({ action: 'documents', documents: ['PAN card'] })
  })

  it('cancels only after the user confirms', async () => {
    const fetch = await open()
    const confirm = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true)
    vi.stubGlobal('confirm', confirm)
    const button = screen.getByRole('button', { name: 'Cancel booking' })

    await userEvent.click(button)
    expect(posted(fetch, 'bookings/3')).toHaveLength(0)
    await userEvent.click(button)
    expect(posted(fetch, 'bookings/3')).toEqual([{ action: 'cancel' }])
  })
})
