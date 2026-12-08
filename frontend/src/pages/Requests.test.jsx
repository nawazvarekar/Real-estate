import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { posted, renderPage } from '../test/page'
import { fakeServer } from '../test/server'
import Requests, { isPending } from './Requests'

const waiting = { id: 4, username: 'newbie', name: 'New Person', email: 'n@example.com', active: false, used: false, superuser: false }

describe('Account requests', () => {
  it('counts only never-used, inactive accounts as requests', () => {
    expect(isPending(waiting)).toBe(true)
    expect(isPending({ ...waiting, used: true })).toBe(false)
    expect(isPending({ ...waiting, active: true })).toBe(false)
  })

  it('accepts a request', async () => {
    const fetch = fakeServer({ users: { users: [waiting] } })
    renderPage(<Requests />)
    await userEvent.click(await screen.findByRole('button', { name: 'Accept' }))
    expect(await screen.findByText('newbie accepted. They can log in now.')).toBeInTheDocument()
    expect(posted(fetch, 'users')).toEqual([{ user: 4, action: 'approve' }])
  })

  it('does not remove an account if the admin changes their mind', async () => {
    const fetch = fakeServer({ users: { users: [waiting] } })
    vi.stubGlobal('confirm', () => false)
    renderPage(<Requests />)
    await userEvent.click(await screen.findByRole('button', { name: 'Cancel request' }))
    expect(posted(fetch, 'users')).toHaveLength(0)
  })
})
