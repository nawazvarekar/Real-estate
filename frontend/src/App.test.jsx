import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import App from './App'
import { fakeServer } from './test/server'

const guest = { user: null, company: 'Wow Infratech', signup_open: true }
const signedIn = (role) => ({ ...guest, user: { username: 'asha', name: 'Asha', role, is_staff: false } })
const open = (path) => render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>)

describe('signed out', () => {
  it('sends any page to the login screen', async () => {
    fakeServer({ me: guest })
    open('/bookings')
    expect(await screen.findByRole('heading', { name: 'Sign in to Wow Infratech' })).toBeInTheDocument()
  })

  it('keeps Sign in disabled until the terms are accepted, then logs in', async () => {
    const fetch = fakeServer({ me: guest, login: [400, { error: 'Wrong username or password.' }] })
    const user = userEvent.setup()
    open('/login')
    const button = await screen.findByRole('button', { name: /Sign in/ })
    await user.type(screen.getByLabelText('Username'), 'asha')
    await user.type(screen.getByPlaceholderText('Your password'), 'secret')
    expect(button).toBeDisabled()

    await user.click(screen.getByRole('checkbox'))
    await user.click(button)

    expect(await screen.findByText('Wrong username or password.')).toBeInTheDocument()
    const sent = fetch.mock.calls.find(([url]) => url === '/api/login')[1]
    expect(JSON.parse(sent.body)).toEqual({ username: 'asha', password: 'secret', accept_terms: true })
  })

  it('hides "Create account" when sign-up is closed', async () => {
    fakeServer({ me: { ...guest, signup_open: false } })
    open('/login')
    await screen.findByRole('button', { name: /Sign in/ })
    expect(screen.queryByRole('link', { name: 'Create account' })).not.toBeInTheDocument()
  })
})

describe('menus by role', () => {
  // The password page needs no data of its own, so only the menu is under test.
  it('hides closing and admin menus from marketing', async () => {
    fakeServer({ me: signedIn('marketing') })
    open('/password-change')
    await screen.findByRole('heading', { name: 'Change password' })
    expect(screen.queryByRole('link', { name: 'Bookings' })).not.toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Admin Panel/ })).not.toBeInTheDocument()
  })

  it('shows them to an admin', async () => {
    fakeServer({ me: signedIn('admin'), users: { users: [] }, 'sales-requests': { pending: 0 } })
    open('/password-change')
    expect(await screen.findByRole('link', { name: 'Bookings' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: /Admin Panel/ })).toBeInTheDocument()
  })
})

describe('server problems', () => {
  it('shows the error with a retry button', async () => {
    fakeServer({ me: [500, { error: 'Something broke.' }] })
    open('/')
    expect(await screen.findByText('Something broke.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument()
  })
})
