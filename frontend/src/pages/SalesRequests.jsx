import { useState } from 'react'
import { Link } from 'react-router-dom'
import { api, dateTime, inr, useApi } from '../api'
import { ErrorBox, Field, Loaded, useForm } from '../ui'

const TAG = { pending: 'blocked', accepted: 'available', rejected: 's-lost' }

/** Admin Panel tab: accept or reject what marketing has asked to book. */
export function SalesRequests({ onChange }) {
  const state = useApi('sales-requests')
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)

  const decide = async (item, action) => {
    let reason = ''
    if (action === 'reject') {
      reason = window.prompt(`Why are you rejecting the request for ${item.lead}? (optional)`, '')
      if (reason === null) return
    } else if (!window.confirm(`Book ${item.unit} for ${item.lead} at ${inr(item.price)}?`)) return
    setBusy(true); setError(''); setMessage('')
    try {
      await api('sales-requests', { id: item.id, action, reason })
      setMessage(action === 'accept' ? `Accepted. ${item.unit} is booked for ${item.lead}.` : `Request for ${item.lead} rejected.`)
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
      <ErrorBox text={error} />
      {message && <div className="msg">{message}</div>}
      <Loaded {...state}>{({ requests }) => {
        const waiting = requests.filter((r) => r.status === 'pending')
        const done = requests.filter((r) => r.status !== 'pending')
        return (
          <>
            {waiting.length === 0 && <div className="card" style={{ textAlign: 'center', padding: 36 }}><h3>No sales requests waiting</h3><p className="empty">When marketing sends one from a lead page, it appears here.</p></div>}
            <div className="requests" style={{ marginBottom: 18 }}>
              {waiting.map((r) => (
                <div className="card request" key={r.id}>
                  <div className="who"><div><b><Link to={`/leads/${r.lead_id}`}>{r.lead}</Link></b><span>{r.phone} · asked by {r.by}</span></div></div>
                  <div><b>{r.unit}</b><br /><span className="price">{inr(r.price)}</span>
                    {r.price !== r.list_price && <small style={{ color: 'var(--muted)' }}> · list {inr(r.list_price)}</small>}</div>
                  {r.note && <p style={{ margin: 0, color: 'var(--muted)' }}>"{r.note}"</p>}
                  {r.unit_status !== 'available' && <span className="tag s-lost">Unit is no longer available</span>}
                  <div className="acts">
                    <button type="button" className="accept" disabled={busy} onClick={() => decide(r, 'accept')}>Accept and book</button>
                    <button type="button" className="cancel" disabled={busy} onClick={() => decide(r, 'reject')}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
            {done.length > 0 && (
              <div className="card scroll"><h3 style={{ padding: '0 12px' }}>Decided</h3>
                <table><thead><tr><th>Client</th><th>Unit</th><th>Price</th><th>Asked by</th><th>Result</th><th>Decided by</th><th /></tr></thead>
                  <tbody>{done.map((r) => (
                    <tr key={r.id}><td>{r.lead}</td><td>{r.unit}</td><td>{inr(r.price)}</td><td>{r.by}</td>
                      <td><span className={`tag ${TAG[r.status]}`}>{r.status_label}</span>{r.reason && <><br /><small>{r.reason}</small></>}</td>
                      <td>{r.decided_by}</td><td>{r.booking_id && <Link to={`/bookings/${r.booking_id}`}>Booking →</Link>}</td></tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </>
        )
      }}</Loaded>
    </>
  )
}

/** Card on a lead page where marketing sends a request and sees the answer. */
export function LeadSalesRequest({ leadId }) {
  const state = useApi(`leads/${leadId}/sales-request`)
  return <Loaded {...state}>{(d) => <RequestCard leadId={leadId} data={d} reload={state.reload} />}</Loaded>
}

function RequestCard({ leadId, data, reload }) {
  const f = useForm({ unit: '', price: '', note: '' })
  const waiting = data.requests.some((r) => r.status === 'pending')
  const booked = data.requests.some((r) => r.status === 'accepted')
  const submit = f.submit(async (v) => {
    await api(`leads/${leadId}/sales-request`, v)
    f.setValues({ unit: '', price: '', note: '' })
    reload()
  })
  return (
    <div className="card" style={{ maxWidth: 620 }}>
      <h3>Sales request</h3>
      {data.requests.map((r) => (
        <p key={r.id}><span className={`tag ${TAG[r.status]}`}>{r.status_label}</span> <b>{r.unit}</b> at {inr(r.price)} <small style={{ color: 'var(--muted)' }}>· {dateTime(r.created_at)}</small>
          {r.reason && <><br /><small>Reason: {r.reason}</small></>}</p>
      ))}
      {!waiting && !booked && (
        <form onSubmit={submit}>
          <ErrorBox text={f.message} />
          <Field label="Unit the client wants">
            <select {...f.bind('unit')} required><option value="">Choose a unit</option>
              {data.units.map((u) => <option key={u.id} value={u.id}>{u.project} · {u.number} · {u.type_label} · {inr(u.price)}</option>)}</select>
          </Field>
          <Field label="Agreed price (leave empty for list price)"><input {...f.bind('price')} type="number" min="1" step="1" /></Field>
          <Field label="Note for the admin"><input {...f.bind('note')} maxLength="300" /></Field>
          <button disabled={f.busy}>Send request to admin</button>
        </form>
      )}
      {waiting && <p className="empty">Waiting for an admin to accept or reject.</p>}
    </div>
  )
}
