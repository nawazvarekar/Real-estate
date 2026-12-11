import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

export const Session = createContext(null)
export const useSession = () => useContext(Session)

export function useTitle(title) {
  const { company } = useSession()
  useEffect(() => { document.title = `${title} · ${company}` }, [title, company])
}

const ICONS = {
  home: <path d="M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10" />,
  leads: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.6-3.6 3.1-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.8a3.5 3.5 0 010 6.4M18 14.8c2 .6 3.2 2.3 3.5 5.2" /></>,
  plus: <><circle cx="12" cy="12" r="9" /><path d="M12 8v8M8 12h8" /></>,
  build: <path d="M4 21V5l8-3v19M12 9l8 3v9M2 21h20M8 8h.01M8 12h.01M8 16h.01M16 15h.01M16 18h.01" />,
  users: <><path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z" /><path d="M9 12l2 2 4-4" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
  mail: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  key: <><circle cx="8" cy="15" r="4" /><path d="M11 12l9-9M16 7l3 3M14 9l2 2" /></>,
  out: <path d="M9 4H5a1 1 0 00-1 1v14a1 1 0 001 1h4M16 8l4 4-4 4M20 12H9" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2z" />,
  check: <path d="M5 12l5 5 9-10" />,
  spark: <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z" />,
  flag: <path d="M5 21V4M5 4h12l-2 4 2 4H5" />,
  menu: <path d="M4 6h16M4 12h16M4 18h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  moon: <path d="M20.9 13.3A9 9 0 0 1 10.7 3.1 9 9 0 1 0 20.9 13.3Z" />,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
}
export const Icon = ({ name }) => <svg className="i" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>

export function PageHead({ eyebrow, title, sub, children }) {
  return (
    <div className="pagehead">
      <div><div className="eyebrow">{eyebrow}</div><h2 style={{ margin: 0 }}>{title}</h2>{sub && <p>{sub}</p>}</div>
      {children && <div className="row" style={{ flex: 'none' }}>{children}</div>}
    </div>
  )
}

/** Shows loading or error until data has arrived. */
export function Loaded({ data, error, children }) {
  if (error) return <div className="msg bad">{error}</div>
  if (!data) return <p className="empty">Loading…</p>
  return children(data)
}

export const Stage = ({ lead }) => <span className={`tag s-${lead.stage}`}>{lead.stage_label}</span>
export const Avatar = ({ name, flush }) => <span className="pill-av" style={flush ? { margin: 0 } : null}>{name.slice(0, 1)}</span>
export const LeadLink = ({ lead }) => <Link to={`/leads/${lead.id}`}><b>{lead.name}</b></Link>

const group = (v) => (Number.isInteger(Number(v)) && !String(v).includes('.') && Math.abs(v) >= 1000 ? Number(v).toLocaleString('en-IN') : v)

/** Animate between values while respecting the system motion preference. */
export function Count({ value }) {
  const [shown, setShown] = useState(() => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === false ? 0 : value)
  const current = useRef(shown)
  useEffect(() => {
    const motion = window.matchMedia?.('(prefers-reduced-motion: reduce)')
    const from = Number(current.current)
    const decimals = String(value).split('.')[1]?.length || 0
    let frame, start
    const update = (next) => {
      current.current = next
      setShown(next)
    }
    const finish = () => {
      cancelAnimationFrame(frame)
      update(value)
    }
    if (!motion || motion.matches || from === value) {
      finish()
      return undefined
    }
    const step = (ts) => {
      start ??= ts
      const p = Math.min((ts - start) / 520, 1)
      if (p === 1) {
        update(value)
        return
      }
      const eased = 1 - (1 - p) ** 3
      update((from + (value - from) * eased).toFixed(decimals))
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    const onPreferenceChange = (event) => { if (event.matches) finish() }
    motion.addEventListener('change', onPreferenceChange)
    return () => {
      cancelAnimationFrame(frame)
      motion.removeEventListener('change', onPreferenceChange)
    }
  }, [value])
  return group(shown)
}

export function Field({ label, error, children }) {
  return (
    <>
      <label>{label}{children}</label>
      {error && <div className="err">{error.join(' ')}</div>}
    </>
  )
}

/** Small form state helper: values, input binding, errors and a busy flag. */
export function useForm(initial) {
  const [values, setValues] = useState(initial)
  const [errors, setErrors] = useState({})
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const bind = (name) => ({
    name,
    value: values[name] ?? '',
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.value })),
  })
  const check = (name) => ({
    type: 'checkbox',
    checked: !!values[name],
    onChange: (e) => setValues((v) => ({ ...v, [name]: e.target.checked })),
  })
  const submit = (action) => async (e) => {
    e?.preventDefault()
    setBusy(true); setErrors({}); setMessage('')
    try {
      await action(values)
    } catch (err) {
      setErrors(err.errors || {})
      setMessage(err.message)
    } finally {
      setBusy(false)
    }
  }
  return { values, setValues, bind, check, submit, errors, message, busy }
}

export const ErrorBox = ({ text }) => (text ? <div className="msg bad">{text}</div> : null)
