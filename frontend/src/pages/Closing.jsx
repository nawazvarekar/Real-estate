import { useEffect, useState } from 'react'
import { Link, useLocation, useParams } from 'react-router-dom'
import { ago, api, dateTime, day, inr, longDay, priceLabel, shortDay, todayISO, useApi } from '../api'
import { Avatar, Count, ErrorBox, Icon, LeadLink, Loaded, PageHead, Stage, useTitle } from '../ui'

const TONE = { active: 's-negotiation', completed: 'available', cancelled: 's-lost' }
const money = (n) => (n ? priceLabel(n) : inr(0))

/** Ring showing how much of the money has come in. */
function Ring({ pct, size = 124 }) {
  const circle = 2 * Math.PI * 52
  return (
    <svg className="pay-ring" width={size} height={size} viewBox="0 0 124 124" role="img" aria-label={`${pct}% collected`}>
      <circle cx="62" cy="62" r="52" className="back" />
      <circle cx="62" cy="62" r="52" className="front" strokeDasharray={`${(circle * Math.min(pct, 100)) / 100} ${circle}`} transform="rotate(-90 62 62)" />
      <text x="62" y="64" textAnchor="middle" className="pct">{pct}%</text>
      <text x="62" y="82" textAnchor="middle" className="cap">COLLECTED</text>
    </svg>
  )
}

export function Bookings() {
  useTitle('Bookings')
  const state = useApi('bookings')
  return (
    <>
      <PageHead eyebrow="Closing" title="Bookings and payments" sub="Money collected, documents pending and every sale in progress."><Link className="btn alt" to="/followups">Follow-ups</Link></PageHead>
      <Loaded {...state}>{(d) => <BookingList data={d} />}</Loaded>
    </>
  )
}

function BookingList({ data: d }) {
  const [status, setStatus] = useState('')
  const [q, setQ] = useState('')
  const pct = d.value ? Math.round((d.collected * 100) / d.value) : 0
  const text = q.trim().toLowerCase()
  const shown = d.bookings.filter((b) => (!status || b.status === status) && `${b.lead} ${b.unit}`.toLowerCase().includes(text))
  const statuses = [...new Map(d.bookings.map((b) => [b.status, b.status_label])).entries()]
  const figure = (label, value, full, tone) => (
    <div className={tone} title={full}><span>{label}</span><b>{value}</b></div>
  )
  return (
    <>
      <section className="hero-banner money fade">
        <Ring pct={pct} />
        <div className="figs">
          {figure('Live bookings', <Count value={d.count} />, `${d.count} bookings`)}
          {figure('Sale value', money(d.value), inr(d.value))}
          {figure('Collected', money(d.collected), inr(d.collected))}
          {figure('Balance', money(d.value - d.collected), inr(d.value - d.collected))}
          <Link to="/followups#payments" className={d.overdue ? 'warn' : ''} title={inr(d.overdue)}><span>Overdue</span><b>{money(d.overdue)}</b></Link>
        </div>
      </section>

      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search buyer or unit" aria-label="Search bookings" />
        <div className="pills">
          {[['', 'All'], ...statuses].map(([k, label]) => <button type="button" key={k} className={status === k ? 'on' : ''} onClick={() => setStatus(k)}>{label}</button>)}
        </div>
      </div>

      <div className="requests" style={{ marginBottom: 18 }}>
        {shown.map((b) => (
          <Link className={`card deal fade ${b.status}`} key={b.id} to={`/bookings/${b.id}`}>
            <header>
              <Avatar name={b.lead.toUpperCase()} flush />
              <div><b>{b.lead}</b><span>{b.unit}</span></div>
              <span className={`tag ${TONE[b.status]}`}>{b.status_label}</span>
            </header>
            <div className="price">{inr(b.price)}</div>
            <div className="track"><div className="bar" style={{ width: `${b.paid_pct}%` }} /></div>
            <div className="split"><span>{inr(b.paid)} received ({b.paid_pct}%)</span><span>{inr(b.balance)} due</span></div>
            <footer>
              <span className={`tag ${b.docs_missing ? 'blocked' : 'available'}`}>{b.docs_missing ? `${b.docs_missing} document${b.docs_missing > 1 ? 's' : ''} missing` : 'Documents complete'}</span>
              <small>Booked {day(b.booked_on)}</small>
            </footer>
          </Link>
        ))}
      </div>
      {shown.length === 0 && <div className="card" style={{ textAlign: 'center', padding: 40 }}><h3>{d.bookings.length ? 'No booking matches' : 'No bookings yet'}</h3><p className="empty">{d.bookings.length ? 'Try another search or status.' : 'Open a lead and choose "Create booking".'}</p></div>}
    </>
  )
}

export function BookingDetail() {
  useTitle('Booking')
  const { id } = useParams()
  const state = useApi(`bookings/${id}`)
  return <Loaded {...state}>{(d) => <Booking key={d.id} initial={d} />}</Loaded>
}

function Booking({ initial }) {
  const [b, setBooking] = useState(initial)
  const [docs, setDocs] = useState(initial.documents.filter((d) => d.got).map((d) => d.name))
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const active = b.status === 'active'
  const paidCount = b.payments.filter((p) => p.paid_on).length

  const send = async (body, done) => {
    setBusy(true); setError(''); setMessage('')
    try {
      setBooking(await api(`bookings/${b.id}`, body))
      if (done) setMessage(done)
    } catch (err) {
      setError(err.message)
      window.scrollTo(0, 0)
    }
    setBusy(false)
  }
  const pay = (e, payment) => {
    e.preventDefault()
    send({ action: 'pay', payment, ...Object.fromEntries(new FormData(e.currentTarget)) }, 'Payment recorded.')
  }

  return (
    <>
      <PageHead eyebrow={`Booking #${b.id} · ${b.status_label}`} title={<Link to={`/leads/${b.lead_id}`}>{b.lead}</Link>} sub={`${b.unit} · booked ${day(b.booked_on)}`}>
        <Link className="btn alt" to="/bookings">All bookings</Link>
      </PageHead>
      <ErrorBox text={error} />
      {message && <div className="msg">{message}</div>}
      <section className="hero-banner money fade">
        <Ring pct={b.paid_pct} />
        <div className="figs">
          <div><span>Agreed price</span><b>{inr(b.price)}</b></div>
          <div><span>Collected</span><b>{inr(b.paid)}</b></div>
          <div><span>Balance</span><b>{inr(b.balance)}</b></div>
          <div><span>Payments</span><b>{paidCount} of {b.payments.length}</b></div>
          <div className={b.docs_missing ? 'warn' : ''}><span>Documents missing</span><b>{b.docs_missing}</b></div>
        </div>
      </section>

      <div className="card"><h3>Payment schedule</h3>
        <ol className="schedule">
          {b.payments.map((p, i) => (
            <li key={p.id} className={p.paid_on ? 'paid' : p.overdue ? 'late' : ''}>
              <i>{p.paid_on ? <Icon name="check" /> : i + 1}</i>
              <div className="head">
                <div><b>{p.label}</b><small>Due {day(p.due_date)}</small></div>
                <span className="price">{inr(p.amount)}</span>
              </div>
              {p.paid_on ? <div><span className="tag available">Received {day(p.paid_on)}</span> <small>{p.mode} {p.reference}</small></div>
                : (
                  <>
                    {p.overdue && <span className="tag s-lost">Overdue</span>}
                    {active && (
                      <form className="row" onSubmit={(e) => pay(e, p.id)}>
                        <input type="date" name="paid_on" aria-label="Paid on" defaultValue={todayISO()} />
                        <select name="mode" aria-label="Payment mode"><option>Cheque</option><option>NEFT/RTGS</option><option>UPI</option><option>Cash</option></select>
                        <input name="reference" aria-label="Reference number" placeholder="Reference no." />
                        <button disabled={busy}>Mark received</button>
                      </form>
                    )}
                  </>
                )}
            </li>
          ))}
        </ol>
      </div>

      <div className="card"><h3>Documents</h3>
        <div className="doc-grid">
          {b.documents.map((d) => (
            <label key={d.name} className={docs.includes(d.name) ? 'got' : ''}>
              <input type="checkbox" checked={docs.includes(d.name)} disabled={!active}
                onChange={(e) => setDocs(e.target.checked ? [...docs, d.name] : docs.filter((x) => x !== d.name))} /> {d.name}
            </label>
          ))}
        </div>
        {active && <button style={{ marginTop: 14 }} disabled={busy} onClick={() => send({ action: 'documents', documents: docs }, 'Documents saved.')}>Save documents</button>}
      </div>

      {active && (
        <div className="card"><h3>Finish</h3>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="accept" disabled={busy} onClick={() => send({ action: 'complete' }, 'Sale completed.')}>Complete sale</button>
            <button className="cancel" disabled={busy} onClick={() => window.confirm('Cancel this booking and release the unit?') && send({ action: 'cancel' }, 'Booking cancelled.')}>Cancel booking</button>
          </div>
          <p style={{ fontSize: 13, color: 'var(--muted)' }}>A sale can be completed only after all payments and documents are in.</p>
        </div>
      )}
    </>
  )
}

/* Follow-ups is built from the Dashboard's parts: banner, KPI cards, tile strip and feed cards. */
export function Followups() {
  useTitle('Follow-ups')
  const state = useApi('followups')
  const only = useLocation().hash.slice(1)
  const [q, setQ] = useState('')
  const text = q.trim().toLowerCase()

  return (
    <Loaded {...state}>{(d) => {
      const late = d.payments.reduce((sum, p) => sum + p.amount, 0)
      const calls = d.overdue.length + d.today.length
      const groups = [
        { id: 'overdue', title: 'Overdue calls', color: '#e0a03a', items: d.overdue, field: 'next_followup', empty: 'Nothing overdue.' },
        { id: 'upcoming', title: 'Upcoming calls', color: '#7c5cd6', items: d.upcoming, field: 'next_followup', empty: 'Nothing scheduled.' },
        { id: 'payments', title: 'Overdue payments', color: '#e0612b', items: d.payments, empty: 'No payment is overdue.' },
        { id: 'today', title: 'Later today', color: '#3b82f6', items: d.today, field: 'next_followup', empty: 'Nothing more today.' },
        { id: 'human', title: 'Needs a human', color: '#d9534f', items: d.human, empty: 'Nobody is waiting for a person.' },
        { id: 'visits', title: 'Upcoming site visits', color: '#0ea5a8', items: d.visits, field: 'site_visit_at', empty: 'No visits scheduled yet.' },
      ]
      const total = groups.reduce((sum, g) => sum + g.items.length, 0)
      const picked = groups.find((g) => g.id === only)

      const kpi = (id, label, icon, color, value, delay, note) => (
        <Link className={`kpi fade d${delay}`} to={`#${id}`}>
          <div className="top2"><span className="k">{label}</span><div className={`ic ${color}`}><Icon name={icon} /></div></div>
          <b><Count value={value} /></b>
          <small>{note}</small>
        </Link>
      )

      const row = (g) => (x) => {
        const payment = g.id === 'payments'
        const [date, month] = g.id === 'visits' ? shortDay(x.site_visit_at).split(' ') : []
        return (
          <div className="it" key={x.id}>
            {g.id === 'visits'
              ? <div className="datebox"><b>{date}</b><span>{month}</span></div>
              : <div className="dot" style={{ background: g.color }}><Icon name={payment ? 'flag' : 'phone'} /></div>}
            <div className="tx" style={{ flex: 1 }}>
              <Link to={payment ? `/bookings/${x.booking_id}` : `/leads/${x.id}`}><b>{x.name || x.lead}</b></Link>
              {g.late && <small className="muted"> · {ago(x[g.field])}</small>}
              <p>{payment ? `${x.label} · due ${day(x.due_date)}`
                : g.id === 'human' ? x.human_reason
                  : `${dateTime(x[g.field])}${x.project ? ` · ${x.project}` : ''}`}</p>
            </div>
            {payment
              ? <b style={{ alignSelf: 'center', whiteSpace: 'nowrap' }}>{inr(x.amount)}</b>
              : <a className="btn alt small" style={{ alignSelf: 'center' }} href={`tel:${x.phone}`}><Icon name="phone" />{x.phone}</a>}
          </div>
        )
      }

      const panel = (g, limit) => {
        const items = g.items.filter((x) => `${x.name || x.lead} ${x.phone || ''}`.toLowerCase().includes(text))
        const group = { ...g, late: g.id === 'overdue' }
        return (
          <div className="card fade" key={g.id} id={g.id}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
              <h3>{g.title}</h3>
              {limit && items.length > limit && <Link to={`#${g.id}`}>View all {items.length} →</Link>}
              {!limit && <Link to="/followups">← All follow-ups</Link>}
            </div>
            <div className="feed">
              {items.length === 0 && <p className="empty">{text ? 'No match.' : g.empty}</p>}
              {items.slice(0, limit || items.length).map(row(group))}
            </div>
          </div>
        )
      }

      return (
        <>
          <section className="hero-banner fade">
            <div className="eyebrow">{longDay(todayISO())}</div>
            <h2>Follow-ups</h2>
            <p>{calls ? <><b>{calls}</b> call{calls === 1 ? '' : 's'} need you today. Start with the oldest.</> : 'You are all caught up.'}</p>
            <div className="acts">
              {d.overdue[0] && <Link className="btn gold" to={`/leads/${d.overdue[0].id}`}><Icon name="phone" />Call the oldest</Link>}
              <Link className="btn alt" to="/leads">All leads</Link>
              <Link className="btn alt" to="/pipeline">Open board</Link>
              <Link className="btn alt" to="/bookings">Bookings</Link>
            </div>
            <div className="mini">
              <a><div><b><Count value={total} /></b><span>To follow</span></div></a>
              <Link to="/bookings"><div><b>{late ? priceLabel(late) : inr(0)}</b><span>Payments late</span></div></Link>
            </div>
          </section>

          <div className="kpis">
            {kpi('overdue', 'Overdue calls', 'phone', 'g4', d.overdue.length, 1, d.overdue[0] ? `Oldest ${ago(d.overdue[0].next_followup)}` : 'All clear')}
            {kpi('today', 'Later today', 'check', 'g1', d.today.length, 2, d.today.length ? 'Still to call today' : 'Nothing more today')}
            {kpi('upcoming', 'Upcoming', 'spark', 'g3', d.upcoming.length, 3, `${d.visits.length} site visits ahead`)}
            {kpi('payments', 'Overdue payments', 'flag', 'g2', d.payments.length, 4, `${inr(late)} to collect`)}
          </div>

          <div className="stage-strip follow-strip fade d2">
            {groups.map((g) => {
              const share = total ? Math.round((g.items.length * 100) / total) : 0
              return (
                <Link key={g.id} to={only === g.id ? '/followups' : `#${g.id}`} className={only === g.id ? 'on' : ''} style={{ '--c': g.color }}>
                  <span>{g.title}</span><b><Count value={g.items.length} /></b>
                  <div className="track"><div style={{ width: `${share}%` }} /></div>
                  <small>{share}%</small>
                </Link>
              )
            })}
          </div>

          <div className="filters">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" aria-label="Search follow-ups" />
          </div>

          {picked ? panel(picked) : [0, 2, 4].map((i) => (
            <div className="cols even" key={i}>{panel(groups[i], 6)}{panel(groups[i + 1], 6)}</div>
          ))}
        </>
      )
    }}</Loaded>
  )
}
