import { useCallback, useEffect, useState } from 'react'

const csrf = () => document.cookie.match(/(?:^|; )csrftoken=([^;]+)/)?.[1] || ''

/** Call the backend. Pass a body (object or FormData) to POST. Throws Error with .errors for form fields. */
export async function api(path, body) {
  const options = { credentials: 'same-origin', headers: {} }
  if (body !== undefined) {
    options.method = 'POST'
    options.headers['X-CSRFToken'] = csrf()
    if (body instanceof FormData) options.body = body
    else {
      options.headers['Content-Type'] = 'application/json'
      options.body = JSON.stringify(body)
    }
  }
  let res, data
  try {
    res = await fetch(`/api/${path}`, options)
    data = await res.json()
  } catch {
    throw new Error('Cannot reach the server. Check that the backend is running.')
  }
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event('logged-out'))
    throw Object.assign(new Error(data.error || 'Something went wrong.'), { errors: data.errors })
  }
  return data
}

/** Load data for a page. */
export function useApi(path) {
  const [state, setState] = useState({ path, data: null, error: '' })
  const [version, setVersion] = useState(0)
  useEffect(() => {
    let current = true
    api(path)
      .then((data) => current && setState({ path, data, error: '' }))
      .catch((e) => current && setState({ path, data: null, error: e.message }))
    return () => { current = false }
  }, [path, version])
  const reload = useCallback(() => setVersion((v) => v + 1), [])
  const stale = state.path !== path
  return { data: stale ? null : state.data, error: stale ? '' : state.error, reload }
}

const IST = 'Asia/Kolkata'
const format = (value, opts) => (value ? new Intl.DateTimeFormat('en-IN', { timeZone: IST, ...opts }).format(new Date(value)) : '-')
export const day = (v) => format(v, { day: '2-digit', month: 'short', year: 'numeric' })
export const shortDay = (v) => format(v, { day: '2-digit', month: 'short' })
export const dateTime = (v) => format(v, { weekday: 'short', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })
export const longDay = (v) => format(v, { weekday: 'long', day: '2-digit', month: 'long', year: 'numeric' })
export const todayISO = () => new Intl.DateTimeFormat('en-CA', { timeZone: IST }).format(new Date())
export const inr = (n) => `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`
export const priceLabel = (n) => (!n ? '-' : n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : `₹${(n / 1e5).toFixed(1)} L`)

export function ago(v) {
  const mins = Math.max(0, Math.round((Date.now() - new Date(v)) / 60000))
  if (mins < 60) return `${mins} min ago`
  if (mins < 1440) return `${Math.round(mins / 60)} h ago`
  return `${Math.round(mins / 1440)} d ago`
}

export const STAGE_COLORS = {
  new: '#94a3b8', contacted: '#3b82f6', interested: '#7c5cd6', site_visit: '#0ea5a8',
  negotiation: '#e0a03a', booking: '#f08a3c', closed: '#1f9d6b', lost: '#d9534f',
}
