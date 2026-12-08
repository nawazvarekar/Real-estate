import { vi } from 'vitest'

/** Fake backend: give a reply per API path. A reply is data, or [status, data]. */
export function fakeServer(replies) {
  const fetch = vi.fn(async (url) => {
    const path = url.replace('/api/', '').split('?')[0]
    const reply = replies[path] ?? [404, { error: 'Not found.' }]
    const [status, data] = Array.isArray(reply) ? reply : [200, reply]
    return { ok: status < 400, status, json: async () => data }
  })
  vi.stubGlobal('fetch', fetch)
  return fetch
}
