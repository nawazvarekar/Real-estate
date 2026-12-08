import { render } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { vi } from 'vitest'
import { Session } from '../ui'

/** Show one page as an admin (default) or a marketing user. */
export function renderPage(element, { role = 'admin', at = '/', route = '*' } = {}) {
  const session = {
    company: 'Wow Infratech', admin: role === 'admin', signupOpen: true, refresh: vi.fn(),
    user: { username: 'asha', name: 'Asha', role },
  }
  return render(
    <MemoryRouter initialEntries={[at]}>
      <Session.Provider value={session}><Routes><Route path={route} element={element} /></Routes></Session.Provider>
    </MemoryRouter>,
  )
}

/** What was POSTed to an API path, in order. */
export const posted = (fetch, path) => fetch.mock.calls
  .filter(([url, options]) => url === `/api/${path}` && options.method === 'POST')
  .map(([, options]) => (typeof options.body === 'string' ? JSON.parse(options.body) : options.body))
