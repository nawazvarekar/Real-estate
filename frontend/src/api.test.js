import { describe, expect, it, vi } from 'vitest'
import { ago, api, day, inr, priceLabel } from './api'
import { fakeServer } from './test/server'

describe('api()', () => {
  it('sends a GET without a body', async () => {
    const fetch = fakeServer({ me: { user: null } })
    await expect(api('me')).resolves.toEqual({ user: null })
    expect(fetch.mock.calls[0][1].method).toBeUndefined()
  })

  it('POSTs JSON with the CSRF token', async () => {
    document.cookie = 'csrftoken=abc123'
    const fetch = fakeServer({ leads: { id: 1 } })
    await api('leads', { name: 'Client' })
    const [url, options] = fetch.mock.calls[0]
    expect(url).toBe('/api/leads')
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({ 'X-CSRFToken': 'abc123', 'Content-Type': 'application/json' })
    expect(JSON.parse(options.body)).toEqual({ name: 'Client' })
  })

  it('leaves the content type to the browser for file uploads', async () => {
    const fetch = fakeServer({ 'leads/upload': { added: 1 } })
    const form = new FormData()
    await api('leads/upload', form)
    expect(fetch.mock.calls[0][1].body).toBe(form)
    expect(fetch.mock.calls[0][1].headers['Content-Type']).toBeUndefined()
  })

  it('throws the server message and field errors', async () => {
    fakeServer({ leads: [400, { error: 'Please correct.', errors: { phone: ['Bad number'] } }] })
    await expect(api('leads', {})).rejects.toMatchObject({ message: 'Please correct.', errors: { phone: ['Bad number'] } })
  })

  it('announces a logout on 401', async () => {
    fakeServer({ dashboard: [401, { error: 'Please log in.' }] })
    const heard = vi.fn()
    window.addEventListener('logged-out', heard)
    await expect(api('dashboard')).rejects.toThrow('Please log in.')
    window.removeEventListener('logged-out', heard)
    expect(heard).toHaveBeenCalledOnce()
  })

  it('explains when the server cannot be reached', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    await expect(api('me')).rejects.toThrow('Cannot reach the server')
  })
})

describe('formatting', () => {
  it('writes rupees with Indian digit grouping', () => {
    expect(inr(12345678)).toBe('₹1,23,45,678')
    expect(inr(undefined)).toBe('₹0')
  })

  it('uses lakh and crore', () => {
    expect(priceLabel(5000000)).toBe('₹50.0 L')
    expect(priceLabel(12500000)).toBe('₹1.25 Cr')
    expect(priceLabel(0)).toBe('-')
  })

  it('shows dates in India time', () => {
    expect(day('2026-01-14T20:00:00Z')).toMatch(/15 Jan 2026/)
    expect(day(null)).toBe('-')
  })

  it('shows how long ago something happened', () => {
    const before = (minutes) => new Date(Date.now() - minutes * 60000).toISOString()
    expect(ago(before(5))).toBe('5 min ago')
    expect(ago(before(180))).toBe('3 h ago')
    expect(ago(before(2880))).toBe('2 d ago')
  })
})
