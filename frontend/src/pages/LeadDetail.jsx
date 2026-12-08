import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api, dateTime, day, inr, useApi } from '../api'
import { PHOTO_NOTE, Scene } from '../art'
import { ErrorBox, Field, Icon, Loaded, PageHead, Stage, useForm, useTitle } from '../ui'
import { LeadSalesRequest } from './SalesRequests'

export function LeadDetail() {
  const { id } = useParams()
  const state = useApi(`leads/${id}`)
  const { data: options } = useApi('options')
  useTitle(state.data?.name || 'Lead')
  return (
    <Loaded {...state}>{(lead) => (options
      // Rebuild the forms whenever the saved lead changes
      ? <View key={`${lead.id}-${JSON.stringify(lead.form)}`} lead={lead} options={options} reload={state.reload} />
      : null)}</Loaded>
  )
}

function Stepper({ stage, stages }) {
  const order = stages.filter(([k]) => k !== 'lost')
  const current = order.findIndex(([k]) => k === stage)
  return (
    <>
      <div className="stepper" style={{ marginTop: 22 }}>
        {order.map(([k, label], i) => (
          <div key={k} className={`st ${i < current ? 'done' : i === current ? 'on' : 'todo'}`}><i>{i < current ? '✓' : i + 1}</i>{label}</div>
        ))}
      </div>
      {stage === 'lost' && <span className="tag s-lost">Lost</span>}
    </>
  )
}

function View({ lead, options, reload }) {
  const blocked = lead.form?.do_not_call
  const facts = [
    ['Project', lead.project || 'Not chosen'],
    ['Unit', lead.unit || 'Not linked'],
    ['Source', lead.source || 'Unknown'],
    ['Added', `${day(lead.created_at)} by ${lead.added_by}`],
    ['Site visit', lead.site_visit_at ? dateTime(lead.site_visit_at) : 'Not set'],
    ['Next follow-up', lead.next_followup ? dateTime(lead.next_followup) : 'Not set'],
  ]
  return (
    <>
      <section className="hero-banner lead-hero fade">
        <div className="bigav">{lead.name.slice(0, 1).toUpperCase()}</div>
        <div className="info">
          <div className="eyebrow">Lead #{lead.id}</div>
          <h2>{lead.name}</h2>
          <p>{[lead.phone, lead.email].filter(Boolean).join(' · ')}</p>
          <div className="acts">
            {!blocked && <a className="btn gold" href={`tel:${lead.phone}`}><Icon name="phone" />Call</a>}
            {lead.email && <a className="btn alt" href={`mailto:${lead.email}`}>Email</a>}
            <Link className="btn alt" to="/leads">All leads</Link>
          </div>
        </div>
        <span className={`tag s-${lead.stage} stage-badge`}>{lead.stage_label}</span>
      </section>
      <div className="brief fade" style={{ marginBottom: 18 }}>
        {facts.map(([label, value]) => <div className="fact" key={label}><small>{label}</small><b>{value}</b></div>)}
      </div>
      {lead.admin && <div className="card fade"><h3 style={{ margin: 0 }}>Journey</h3><Stepper stage={lead.stage} stages={options.stages} /></div>}
      {lead.admin ? <Admin lead={lead} options={options} reload={reload} /> : <LeadSalesRequest leadId={lead.id} />}
    </>
  )
}

function Admin({ lead, options, reload }) {
  const navigate = useNavigate()
  const [language, setLanguage] = useState(lead.form.language)
  const [error, setError] = useState('')
  const form = useForm(lead.form)
  const note = useForm({ kind: 'note', text: '' })

  const startCall = async (e) => {
    e.preventDefault()
    setError('')
    try {
      const res = await api(`leads/${lead.id}/call`, { language })
      navigate(`/calls/${res.id}`)
    } catch (err) {
      setError(err.message)
    }
  }
  const handled = async () => {
    try { await api(`leads/${lead.id}/human-done`, {}); reload() } catch (err) { setError(err.message) }
  }
  const save = form.submit(async (v) => {
    await api(`leads/${lead.id}`, v)
    navigate(`/leads/${lead.id}`, { replace: true, state: { msg: 'Lead updated.' } })
    reload()
  })
  const addNote = note.submit(async (v) => {
    await api(`leads/${lead.id}/note`, v)
    note.setValues({ kind: 'note', text: '' })
    reload()
  })

  return (
    <>
      <ErrorBox text={error} />
      {lead.needs_human && (
        <div className="card fade" style={{ borderColor: '#f2b9a2', background: 'var(--badbg)' }}>
          <b>Needs a human:</b> {lead.human_reason}
          <div style={{ marginTop: 10 }}><button onClick={handled}>Mark handled</button></div>
        </div>
      )}
      <div className="cols even">
        <div>
          <div className="card fade d1"><h3>AI assistant</h3>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
              <span className="tag">{options.languages.find(([k]) => k === lead.form.language)?.[1]}</span>
              <span className="tag">{lead.call_attempts} call attempt{lead.call_attempts === 1 ? '' : 's'}</span>
              {lead.site_visit_at && <span className="tag s-site_visit">Visit {dateTime(lead.site_visit_at)}</span>}
              {lead.form.do_not_call && <span className="tag s-lost">Do not call</span>}
            </div>
            {lead.can_call ? (
              <form onSubmit={startCall} className="row">
                <select value={language} onChange={(e) => setLanguage(e.target.value)} style={{ margin: 0 }}>
                  {options.languages.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <button style={{ flex: 2 }}><Icon name="phone" />Start simulated AI call</button>
              </form>
            ) : <p style={{ color: 'var(--bad)', margin: 0 }}>Cannot call: {lead.cannot_reason}</p>}
            <p style={{ margin: '14px 0 0' }}>
              {lead.email ? <Link className="btn alt" to={`/leads/${lead.id}/email`}>Draft AI email</Link>
                : <small style={{ color: 'var(--muted)' }}>Add an email below to send an email.</small>}
            </p>
          </div>

          <div className="card fade d2"><h3>Booking</h3>
            {lead.bookings.map((b) => <p key={b.id}><Link to={`/bookings/${b.id}`}><b>{b.unit}</b></Link> <span className="tag">{b.status_label}</span></p>)}
            {lead.bookings.length === 0 && <p className="empty">No booking yet.</p>}
            <Link className="btn alt" to={`/leads/${lead.id}/book`}>Create booking</Link>
          </div>

          <div className="card fade d2"><h3>Update lead</h3>
            <form onSubmit={save}>
              <ErrorBox text={form.message} />
              <Field label="Stage" error={form.errors.stage}><select {...form.bind('stage')}>{options.stages.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Email" error={form.errors.email}><input {...form.bind('email')} type="email" /></Field>
              <Field label="Language" error={form.errors.language}><select {...form.bind('language')}>{options.languages.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Project" error={form.errors.project}>
                <select {...form.bind('project')}><option value="">---------</option>{options.projects.map(([pid, name]) => <option key={pid} value={pid}>{name}</option>)}</select>
              </Field>
              <Field label="Unit" error={form.errors.unit}>
                <select {...form.bind('unit')}><option value="">---------</option>{lead.units.map((u) => <option key={u.id} value={u.id}>{u.project} - {u.number}</option>)}</select>
              </Field>
              <Field label="Next follow-up" error={form.errors.next_followup}><input {...form.bind('next_followup')} type="datetime-local" /></Field>
              {[['do_not_call', 'Do not call'], ['ai_paused', 'AI paused'], ['needs_human', 'Needs a human']].map(([name, label]) => (
                <label key={name} style={{ display: 'block', margin: '4px 0 8px' }}><input {...form.check(name)} /> {label}</label>
              ))}
              <button style={{ width: '100%' }} disabled={form.busy}>Save changes</button>
              <p style={{ fontSize: 13, color: 'var(--muted)', margin: '10px 0 0' }}>Booking links the unit and marks it Booked. Closed marks it Sold.</p>
            </form>
          </div>
        </div>

        <div>
          <div className="card fade d2"><h3>Log a call or note</h3>
            <form onSubmit={addNote}>
              <ErrorBox text={note.message} />
              <div className="pills" role="group" aria-label="Entry type">
                {[['call', 'Call'], ['email', 'Email'], ['note', 'Note']].map(([k, label]) => (
                  <button type="button" key={k} aria-pressed={note.values.kind === k} className={note.values.kind === k ? 'on' : ''}
                    onClick={() => note.setValues((v) => ({ ...v, kind: k }))}>{label}</button>
                ))}
              </div>
              <textarea {...note.bind('text')} rows="3" placeholder="What happened?" aria-label="Details" required />
              <button style={{ width: '100%' }} disabled={note.busy}>Add to timeline</button>
            </form>
          </div>
          <div className="card fade d3"><h3>Timeline <span className="tag">{lead.timeline.length}</span></h3>
            <div className="tl rich">
              {lead.timeline.map((ev) => (
                <div key={ev.key} className={`ev ${ev.kind}`}>
                  <b>{ev.title}</b> <small>· {dateTime(ev.at)}{ev.by && ` · ${ev.by}`}</small>
                  {ev.text && <p style={{ whiteSpace: 'pre-line' }}>{ev.text}</p>}
                  {ev.call_id && <Link to={`/calls/${ev.call_id}`} style={{ fontSize: 13 }}>View transcript →</Link>}
                </div>
              ))}
              {lead.timeline.length === 0 && <p className="empty">No activity yet. Start an AI call or add a note.</p>}
            </div>
          </div>
        </div>
      </div>
    </>
  )
}

export function CallRoom() {
  useTitle('AI call')
  const { id } = useParams()
  const state = useApi(`calls/${id}`)
  return <Loaded {...state}>{(call) => <Call key={call.id} initial={call} />}</Loaded>
}

function Call({ initial }) {
  const [call, setCall] = useState(initial)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const input = useRef(null)
  const chat = useRef(null)
  useEffect(() => { if (!busy) input.current?.focus() }, [busy])
  // keep the newest line in view
  useEffect(() => { chat.current?.scrollTo({ top: chat.current.scrollHeight, behavior: 'smooth' }) }, [call.transcript.length, busy])

  const send = async (body) => {
    setBusy(true); setError('')
    try {
      setCall(await api(`calls/${call.id}`, body))
      setText('')
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }
  const live = call.status === 'live'
  return (
    <>
      <section className="hero-banner lead-hero fade">
        <div className={`call-av${live ? ' live' : ''}`}><Icon name="phone" /></div>
        <div className="info">
          <div className="eyebrow">Simulated AI call</div>
          <h2>{call.lead}</h2>
          <p>AI engine: <b>{call.live_ai ? 'Claude' : 'scripted fallback (set ANTHROPIC_API_KEY for real AI)'}</b> · {call.transcript.length} message{call.transcript.length === 1 ? '' : 's'}</p>
        </div>
        <span className={`tag stage-badge ${live ? 'available' : 'sold'}`}>{live ? '● Live' : 'Ended'}</span>
      </section>

      <div className="card call-card">
        <div className="chat" ref={chat} aria-live="polite">
          {call.transcript.map((t, i) => {
            const lead = t.who === 'lead'
            return (
              <div key={i} className={`line ${lead ? 'them' : 'ai'}`}>
                <i>{lead ? call.lead.slice(0, 1).toUpperCase() : 'AI'}</i>
                <div><small>{lead ? call.lead : 'AI assistant'}</small><p>{t.text}</p></div>
              </div>
            )
          })}
          {busy && <p className="empty">Working…</p>}
        </div>
        {live && (
          <form className="composer" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send({ text }) }}>
            <input ref={input} value={text} onChange={(e) => setText(e.target.value)} placeholder="Type what the lead says…" aria-label="What the lead says" autoComplete="off" disabled={busy} />
            <button disabled={busy}>Send</button>
            <button type="button" className="hangup" disabled={busy} onClick={() => send({ hangup: true })}><Icon name="phone" />Hang up</button>
          </form>
        )}
      </div>
      <ErrorBox text={error} />
      {live ? <p className="empty">In a real call the lead speaks on the phone. Here you type their side.</p> : (
        <div className="card fade outcome">
          <h3>Call summary</h3>
          {call.outcome && <span className="tag s-negotiation">{call.outcome}</span>}
          <p>{call.summary || 'No summary recorded.'}</p>
          <div className="row-acts">
            <Link className="btn" to={`/leads/${call.lead_id}`}>Back to lead</Link>
            {call.lead_email && <Link className="btn alt" to={`/leads/${call.lead_id}/email`}>Draft follow-up email</Link>}
          </div>
        </div>
      )}
    </>
  )
}

export function EmailDraft() {
  useTitle('Email draft')
  const { id } = useParams()
  const state = useApi(`leads/${id}/email`)
  return <Loaded {...state}>{(draft) => <Email id={id} draft={draft} />}</Loaded>
}

function Email({ id, draft }) {
  const navigate = useNavigate()
  const f = useForm({ subject: draft.subject, body: draft.body })
  const send = f.submit(async (v) => {
    const res = await api(`leads/${id}/email`, v)
    navigate(`/leads/${id}`, { replace: true, state: { msg: `Email ${res.status} to ${draft.email}.` } })
  })
  const words = f.values.body.trim() ? f.values.body.trim().split(/\s+/).length : 0
  const changed = f.values.subject !== draft.subject || f.values.body !== draft.body
  return (
    <>
      <PageHead eyebrow="Email draft" title={`Email to ${draft.lead}`} sub="Review and edit the AI draft, then send.">
        <Link className="btn alt" to={`/leads/${id}`}>Back to lead</Link>
      </PageHead>
      <div className="note-strip">Emails currently print to the server window until real email is connected.</div>
      <div className="cols even">
        <div className="card fade">
          <h3>Compose</h3>
          <ErrorBox text={f.message} />
          <form onSubmit={send}>
            <Field label="Subject"><input {...f.bind('subject')} required /></Field>
            <Field label="Body"><textarea {...f.bind('body')} rows="14" required /></Field>
            <div className="compose-foot">
              <small>{words} word{words === 1 ? '' : 's'}</small>
              {changed && <button type="button" className="linklike" onClick={() => f.setValues({ subject: draft.subject, body: draft.body })}>Restore AI draft</button>}
            </div>
            <div className="row-acts"><button disabled={f.busy}>{f.busy ? 'Sending…' : 'Send email'}</button> <Link className="btn alt" to={`/leads/${id}`}>Cancel</Link></div>
          </form>
        </div>
        <div className="card fade mail">
          <header>
            <span className="eyebrow">Preview</span>
            <h3>{f.values.subject || '(no subject)'}</h3>
            <small>To: <b>{draft.email || '(no email on file)'}</b></small>
          </header>
          <div className="mail-body">{f.values.body}</div>
        </div>
      </div>
    </>
  )
}

export function NewBooking() {
  useTitle('New booking')
  const { id } = useParams()
  const state = useApi(`leads/${id}/book`)
  return <Loaded {...state}>{(info) => <BookingForm id={id} info={info} />}</Loaded>
}

function BookingForm({ id, info }) {
  const navigate = useNavigate()
  const f = useForm({ unit: info.unit || '', price: '' })
  const submit = f.submit(async (v) => {
    const res = await api(`leads/${id}/book`, v)
    navigate(`/bookings/${res.id}`, { replace: true, state: { msg: 'Booking created.' } })
  })
  const plan = useApi('settings').data?.settings.payment_plan || []
  const [project, setProject] = useState('')
  const [type, setType] = useState('')
  const unit = info.units.find((u) => String(u.id) === String(f.values.unit))
  const price = Math.round(Number(f.values.price) || unit?.price || 0)
  const difference = unit && price ? price - unit.price : 0
  const projects = [...new Set(info.units.map((u) => u.project))].sort()
  const types = [...new Map(info.units.map((u) => [u.type, u.type_label])).entries()]
  // the chosen unit stays in the list even when a filter would hide it
  const listed = info.units.filter((u) => u === unit || ((!project || u.project === project) && (!type || u.type === type)))

  return (
    <>
      <PageHead eyebrow="New booking" title={info.lead} sub="Choose a unit, agree the price and check the schedule.">
        <Link className="btn alt" to={`/leads/${id}`}>Back to lead</Link>
      </PageHead>
      <div className="cols even">
        <div className="card fade">
          <h3>Booking details</h3>
          <ErrorBox text={f.message} />
          <div className="row">
            <select value={project} onChange={(e) => setProject(e.target.value)} aria-label="Filter by project">
              <option value="">All projects</option>{projects.map((p) => <option key={p}>{p}</option>)}
            </select>
            <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Filter by type">
              <option value="">All types</option>{types.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </div>
          <form onSubmit={submit}>
            <Field label={`Unit (${listed.length} shown)`}>
              <select {...f.bind('unit')} required><option value="">Choose a unit</option>
                {listed.map((u) => <option key={u.id} value={u.id}>{u.project} · {u.number} · {u.type_label} · {inr(u.price)}</option>)}</select>
            </Field>
            <Field label="Agreed price (leave empty to use the list price)"><input {...f.bind('price')} type="number" min="1" step="1" placeholder={unit ? String(Math.round(unit.price)) : ''} /></Field>
            <button style={{ width: '100%' }} disabled={f.busy}>{f.busy ? 'Creating…' : 'Create booking'}</button>
          </form>
          <p className="empty" style={{ fontSize: 13 }}>This marks the unit Booked and creates the payment schedule set in Settings.</p>
        </div>

        <div className="card fade booking-preview">
          {!unit ? <p className="empty" style={{ textAlign: 'center', padding: '60px 0' }}>Choose a unit to see its details and payment schedule.</p> : (
            <>
              <div className="shot">
                <Scene project={{ id: unit.project_id, name: unit.project }} />
                <div><b>{unit.number} · {unit.type_label}</b><span>{unit.project}</span></div>
              </div>
              <div className="brief">
                {[['Tower / Floor', `${unit.tower || '-'} / ${unit.floor}`], ['Carpet', `${unit.carpet} sqft`], ['List price', inr(unit.price)], ['Agreed price', inr(price)]]
                  .map(([label, value]) => <div key={label}><small>{label}</small><b>{value}</b></div>)}
              </div>
              {difference !== 0 && <p><span className={`tag ${difference < 0 ? 'blocked' : 'available'}`}>{inr(Math.abs(difference))} {difference < 0 ? 'below' : 'above'} list price</span></p>}
              {plan.length > 0 && price > 0 && (
                <>
                  <h3 style={{ marginTop: 18 }}>Payment schedule preview</h3>
                  <table><tbody>
                    {schedule(plan, price).map((s, i) => (
                      <tr key={i}><td><b>{s.label}</b><br /><small className="muted">{s.percent}% · {s.days ? `${s.days} days after booking` : 'on booking'}</small></td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{inr(s.amount)}</td></tr>
                    ))}
                  </tbody></table>
                </>
              )}
              <p className="photo-note">{PHOTO_NOTE}</p>
            </>
          )}
        </div>
      </div>
    </>
  )
}

/** Same split the server makes: each stage rounded, the last one takes the remainder. */
function schedule(plan, price) {
  let left = price
  return plan.map((s, i) => {
    const amount = i === plan.length - 1 ? left : Math.round((price * Number(s.percent)) / 100)
    left -= amount
    return { ...s, amount }
  })
}
