import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, useApi } from '../api'
import { Avatar, ErrorBox, Icon, Loaded, PageHead, useTitle } from '../ui'

/** A request is a sign-up that is not yet active and has never logged in. */
export const isPending = (u) => !u.active && !u.used && !u.superuser

export default function Requests({ embedded, onChange }) {
  useTitle(embedded ? 'Admin Panel' : 'Requests')
  const state = useApi('users')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const decide = async (user, action) => {
    if (action === 'reject' && !window.confirm(`Cancel the request from ${user.name || user.username}? The account will be removed.`)) return
    setBusy(true); setError(''); setMessage('')
    try {
      await api('users', { user: user.id, action })
      setMessage(action === 'approve' ? `${user.username} accepted. They can log in now.` : `Request from ${user.username} cancelled.`)
      state.reload()
      window.dispatchEvent(new Event('requests-changed'))
      onChange?.()
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }

  return (
    <>
      {!embedded && (
        <PageHead eyebrow="Administration" title="Account requests" sub="New sign-ups wait here until you accept or cancel them.">
          <Link className="btn alt" to="/control">Admin Panel</Link>
        </PageHead>
      )}
      <ErrorBox text={error} />
      {message && <div className="msg">{message}</div>}
      <Loaded {...state}>{({ users }) => {
        const pending = users.filter(isPending)
        if (!pending.length) {
          return <div className="card" style={{ textAlign: 'center', padding: 40 }}><h3>No pending requests</h3><p className="empty">When someone uses "Create account" on the login page, their request appears here.</p></div>
        }
        return (
          <div className="requests">
            {pending.map((u) => (
              <div className="card request fade" key={u.id}>
                <div className="who">
                  <Avatar name={(u.name || u.username).toUpperCase()} flush />
                  <div><b>{u.name || u.username}</b><span>@{u.username}</span><span>{u.email}</span></div>
                </div>
                <span className="tag blocked">Waiting · Marketing</span>
                <div className="acts">
                  <button type="button" className="accept" disabled={busy} onClick={() => decide(u, 'approve')}><Icon name="check" />Accept</button>
                  <button type="button" className="cancel" disabled={busy} onClick={() => decide(u, 'reject')}>Cancel request</button>
                </div>
              </div>
            ))}
          </div>
        )
      }}</Loaded>
    </>
  )
}
