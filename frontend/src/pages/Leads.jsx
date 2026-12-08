import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, day, shortDay, STAGE_COLORS, useApi } from '../api'
import { Avatar, Count, ErrorBox,Field, Icon, LeadLink, Loaded, PageHead, Stage, useForm, useSession, useTitle } from '../ui'

const AddButtons = () => (
  <>
    <Link className="btn gold" to="/leads/add"><Icon name="plus" />Add lead</Link>
    <Link className="btn alt" to="/leads/upload">Upload CSV</Link>
  </>
)

/** The next thing booked with this lead: a site visit if set, otherwise a follow-up. */
function NextStep({ lead }) {
  const when = lead.site_visit_at || lead.next_followup
  if (!when || lead.stage === 'closed' || lead.stage === 'lost') return <span className="muted">-</span>
  const late = new Date(when) < new Date()
  return (
    <span className={`next${late ? ' late' : ''}`}>
      {lead.site_visit_at ? 'Site visit' : 'Follow-up'} · {shortDay(when)}{late && ' (past)'}
    </span>
  )
}

export function LeadList() {
  useTitle('Leads')
  const { admin } = useSession()
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState(params.get('q') || '')
  useEffect(() => { setQ(params.get('q') || '') }, [params])
  const { data: options } = useApi('options')
  const state = useApi(`leads?${params}`)

  const set = (name, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(name, value)
    else next.delete(name)
    setParams(next)
  }
  const stage = params.get('stage') || ''
  const columns = useApi('pipeline').data?.columns || []
  const all = columns.reduce((sum, c) => sum + c.n, 0)
  const [view, setView] = useState(() => localStorage.getItem('leads-view') || 'table')
  const pick = (v) => { setView(v); localStorage.setItem('leads-view', v) }
  const tile = (key, label, n, color) => (
    <button type="button" key={key} aria-pressed={stage === key} className={stage === key ? 'on' : ''} style={{ '--c': color }} onClick={() => set('stage', key)}>
      <span>{label}</span><b><Count value={n} /></b>
    </button>
  )
  const chips = [
    stage === 'active' && 'Active leads',
    params.get('date') && `Added on ${day(params.get('date'))}`,
    params.get('by') && `Added by ${params.get('by')}`,
    params.get('called') === 'today' && 'AI calls today',
  ].filter(Boolean)

  return (
    <>
      <PageHead eyebrow="Pipeline" title="Leads" sub={admin ? 'Every enquiry across the team.' : 'The enquiries you have added.'}><AddButtons /></PageHead>
      <div className="stage-strip lead-tiles fade">
        {tile('', 'All leads', all, '#1d3a66')}
        {columns.map((c) => tile(c.key, c.label, c.n, STAGE_COLORS[c.key]))}
      </div>
      <form className="card row" style={{ padding: 14, alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); set('q', q) }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or number" style={{ margin: 0, flex: 2 }} />
        <select value={stage} onChange={(e) => set('stage', e.target.value)} style={{ margin: 0 }}>
          <option value="">All stages</option>
          <option value="active">Active (not closed or lost)</option>
          {options?.stages.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button style={{ flex: 'none' }}>Search</button>
      </form>
      <Loaded {...state}>{({ count, leads }) => (
        <>
          <div className="list-bar">
            <span><b>{count}</b> lead{count === 1 ? '' : 's'} {chips.map((c) => <span className="tag" key={c}>{c}</span>)}{' '}
              {String(params) && <Link to="/leads">Clear filters</Link>}</span>
            <div className="range" role="group" aria-label="View">
              {[['table', 'Table'], ['cards', 'Cards']].map(([k, label]) => <button type="button" key={k} className={view === k ? 'on' : ''} onClick={() => pick(k)}>{label}</button>)}
            </div>
          </div>
          {leads.length === 0 && <div className="card" style={{ textAlign: 'center', padding: 40 }}><h3>No leads found</h3><p className="empty">Try another search or stage.</p></div>}
          {leads.length > 0 && view === 'table' && (
            <div className="card scroll fade" style={{ padding: 8 }}>
              <table>
                <thead><tr><th>Lead</th><th>Phone</th><th>Project</th><th>Stage</th><th>Next step</th><th>Added</th>{admin && <th>Added by</th>}</tr></thead>
                <tbody>
                  {leads.map((l) => (
                    <tr key={l.id}>
                      <td className="lead-name" style={{ '--c': STAGE_COLORS[l.stage] }}><Avatar name={l.name} /><LeadLink lead={l} />{l.needs_human && <span className="tag s-lost">Needs human</span>}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{l.phone}</td>
                      <td>{l.project || '-'}{l.unit && <><br /><small className="muted">Unit {l.unit}</small></>}</td>
                      <td><Stage lead={l} /></td>
                      <td><NextStep lead={l} /></td>
                      <td style={{ whiteSpace: 'nowrap' }}>{shortDay(l.created_at)}</td>
                      {admin && <td>{l.added_by}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {leads.length > 0 && view === 'cards' && (
            <div className="lead-cards">
              {leads.map((l) => (
                <Link className="card lead-card fade" key={l.id} to={`/leads/${l.id}`} style={{ '--c': STAGE_COLORS[l.stage] }}>
                  <div className="who"><Avatar name={l.name} flush /><div><b>{l.name}</b><small className="muted">{l.phone}</small></div></div>
                  <div className="row-tags"><Stage lead={l} />{l.needs_human && <span className="tag s-lost">Needs human</span>}</div>
                  <div className="where"><Icon name="build" />{l.project || 'No project'}{l.unit && ` · ${l.unit}`}</div>
                  <NextStep lead={l} />
                  <small className="muted">Added {shortDay(l.created_at)}{admin && ` by ${l.added_by}`}</small>
                </Link>
              ))}
            </div>
          )}
          {count > leads.length && <p className="empty">Showing {leads.length} of {count}. Search or filter to narrow the list.</p>}
        </>
      )}</Loaded>
    </>
  )
}

const EMPTY = { name: '', phone: '', email: '', source: '', project: '' }

export function LeadAdd() {
  useTitle('Add lead')
  const { data: options } = useApi('options')
  const [added, setAdded] = useState(null)
  const f = useForm(EMPTY)
  const submit = f.submit(async (v) => {
    setAdded(null)
    const res = await api('leads', v)
    setAdded(res)
    f.setValues(EMPTY)
  })
  const project = options?.projects.find(([id]) => String(id) === String(f.values.project))?.[1]
  return (
    <>
      <PageHead eyebrow="New" title="Add lead" sub="Name and phone are enough to start."><Link className="btn alt" to="/leads/upload">Upload CSV instead</Link></PageHead>
      {added && <div className="msg">Lead {added.name} added. <Link to={`/leads/${added.id}`}>Open lead →</Link></div>}
      <div className="intake-grid">
        <div className="card fade">
          <form onSubmit={submit}>
            <ErrorBox text={f.message} />
            <h3>Contact</h3>
            <div className="set-fields">
              <div><Field label="Name *" error={f.errors.name}><input {...f.bind('name')} placeholder="Client's full name" required autoFocus /></Field></div>
              <div><Field label="Phone *" error={f.errors.phone}><input {...f.bind('phone')} inputMode="tel" placeholder="Mobile number" required /></Field></div>
              <div><Field label="Email" error={f.errors.email}><input {...f.bind('email')} type="email" placeholder="name@example.com" /></Field></div>
            </div>
            <h3>Interest</h3>
            <label htmlFor="source">Source</label>
            <input id="source" {...f.bind('source')} placeholder="Where did they come from?" />
            {f.errors.source && <div className="err">{f.errors.source.join(' ')}</div>}
            <div className="pills quick">
              {['Walk-in', 'Website', 'Referral', 'Facebook', 'Property portal'].map((s) => (
                <button type="button" key={s} aria-pressed={f.values.source === s} className={f.values.source === s ? 'on' : ''}
                  onClick={() => f.setValues((v) => ({ ...v, source: s }))}>{s}</button>
              ))}
            </div>
            <Field label="Project" error={f.errors.project}>
              <select {...f.bind('project')}><option value="">Not decided</option>
                {options?.projects.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select>
            </Field>
            <div className="row-acts">
              <button disabled={f.busy}>{f.busy ? 'Saving…' : 'Save lead'}</button>
              <button type="button" className="btn alt" onClick={() => f.setValues(EMPTY)}>Clear</button>
            </div>
          </form>
        </div>
        <aside className="hero-banner lead-preview fade">
          <div className="eyebrow">Preview</div>
          <div className="bigav">{(f.values.name.trim() || '?').slice(0, 1).toUpperCase()}</div>
          <h2>{f.values.name || 'New lead'}</h2>
          <p>{f.values.phone || 'Phone number'}</p>
          {f.values.email && <p>{f.values.email}</p>}
          <dl>
            <div><dt>Project</dt><dd>{project || 'Not decided'}</dd></div>
            <div><dt>Source</dt><dd>{f.values.source || 'Not set'}</dd></div>
            <div><dt>Stage</dt><dd>New</dd></div>
          </dl>
        </aside>
      </div>
    </>
  )
}

/** First rows of a CSV, enough to check the columns before uploading. The server does the real reading. */
function readRows(text) {
  return text.split(/\r?\n/).filter((line) => line.trim()).map((line) =>
    (line.match(/("([^"]|"")*"|[^,]*)(,|$)/g) || []).slice(0, 3)
      .map((cell) => cell.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim()))
}

const TEMPLATE = `data:text/csv;charset=utf-8,${encodeURIComponent('name,phone,source\r\n')}`

export function LeadUpload() {
  useTitle('Upload leads')
  const [report, setReport] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [file, setFile] = useState(null)
  const choose = async (e) => {
    const picked = e.target.files[0]
    setReport(null); setError('')
    setFile(picked ? { name: picked.name, size: picked.size, rows: readRows(await picked.text()) } : null)
  }
  const submit = async (e) => {
    e.preventDefault()
    const form = e.currentTarget
    setBusy(true); setError(''); setReport(null)
    try {
      setReport(await api('leads/upload', new FormData(form)))
      form.reset()
      setFile(null)
    } catch (err) {
      setError(err.message)
    }
    setBusy(false)
  }
  return (
    <>
      <PageHead eyebrow="Bulk" title="Upload leads (CSV)" sub="Add many leads at once."><Link className="btn alt" to="/leads/add">Add one instead</Link></PageHead>
      {report && (
        <div className="card fade">
          <h3>Upload finished</h3>
          <div className="report">
            <div className="good"><b><Count value={report.added} /></b><span>added</span></div>
            <div className="warn"><b><Count value={report.dupes} /></b><span>duplicates skipped</span></div>
            <div className="bad"><b><Count value={report.bad} /></b><span>invalid rows</span></div>
          </div>
          <Link className="btn" to="/leads">View leads</Link>
        </div>
      )}
      <div className="intake-grid">
        <div className="card fade">
          <ErrorBox text={error} />
          <form onSubmit={submit}>
            <label className={`drop-zone${file ? ' has' : ''}`}>
              <Icon name={file ? 'check' : 'plus'} />
              <b>{file ? file.name : 'Drop your CSV file here'}</b>
              <span>{file ? `${(file.size / 1024).toFixed(1)} KB · click to choose another` : 'or click to choose one (up to 2 MB)'}</span>
              <input type="file" name="file" accept=".csv" required onChange={choose} />
            </label>
            {file && file.rows.length > 0 && (
              <div className="scroll">
                <table>
                  <thead><tr><th>Name</th><th>Phone</th><th>Source</th></tr></thead>
                  <tbody>{file.rows.slice(0, 6).map((r, i) => <tr key={i}><td>{r[0]}</td><td>{r[1]}</td><td>{r[2] || '-'}</td></tr>)}</tbody>
                </table>
                <p className="empty">Showing {Math.min(6, file.rows.length)} of {file.rows.length} lines in the file, including any header.</p>
              </div>
            )}
            <button disabled={busy || !file}>{busy ? 'Uploading…' : 'Upload leads'}</button>
          </form>
        </div>
        <div className="card fade">
          <h3>How it works</h3>
          <ol className="steps">
            <li><b>Prepare the columns</b><span>In this order: name, phone, source. Source is optional, but keep at least the first two.</span></li>
            <li><b>Save as CSV</b><span>From Excel, choose "CSV UTF-8".</span></li>
            <li><b>Upload</b><span>Numbers already in the system are skipped.</span></li>
          </ol>
          <a className="btn alt" href={TEMPLATE} download="leads-template.csv">Download template</a>
        </div>
      </div>
    </>
  )
}

export function Pipeline() {
  useTitle('Pipeline')
  const state = useApi('pipeline')
  return (
    <>
      <PageHead eyebrow="Kanban" title="Sales pipeline" sub="Every lead by stage, newest first."><Link className="btn gold" to="/leads/add"><Icon name="plus" />Add lead</Link></PageHead>
      <Loaded {...state}>{({ columns }) => <Board columns={columns} />}</Loaded>
    </>
  )
}

function Board({ columns }) {
  const [q, setQ] = useState('')
  const [human, setHuman] = useState(false)
  const total = columns.reduce((sum, c) => sum + c.n, 0)
  const count = (key) => columns.find((c) => c.key === key)?.n || 0
  const text = q.trim().toLowerCase()
  const filtering = !!text || human
  const matches = (l) => (!human || l.needs_human) && (!text || `${l.name} ${l.phone} ${l.project} ${l.unit}`.toLowerCase().includes(text))
  const jump = (key) => document.getElementById(`col-${key}`)?.scrollIntoView({ behavior: 'smooth', inline: 'start', block: 'nearest' })

  return (
    <>
      <div className="card board-summary fade">
        <div className="figures">
          <div><b><Count value={total} /></b><span>leads</span></div>
          <div><b><Count value={total - count('closed') - count('lost')} /></b><span>active</span></div>
          <div><b><Count value={count('closed')} /></b><span>won</span></div>
          <div><b><Count value={count('lost')} /></b><span>lost</span></div>
        </div>
        <div className="stock big-stock">
          {columns.filter((c) => c.n).map((c) => <i key={c.key} title={`${c.label}: ${c.n}`} style={{ flex: c.n, background: STAGE_COLORS[c.key] }} />)}
        </div>
        <div className="pills">
          {columns.map((c) => (
            <button type="button" key={c.key} onClick={() => jump(c.key)}><i className="swatch" style={{ background: STAGE_COLORS[c.key] }} />{c.label} · {c.n}</button>
          ))}
        </div>
      </div>

      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter cards by name, phone, project or unit" aria-label="Filter cards" />
        <div className="pills"><button type="button" aria-pressed={human} className={human ? 'on' : ''} onClick={() => setHuman(!human)}>Needs human only</button></div>
      </div>
      {filtering && <p className="empty">Filtering the newest 12 cards in each stage. <Link to={text ? `/leads?q=${encodeURIComponent(q.trim())}` : '/leads'}>Search all leads →</Link></p>}

      <div className="board rich">
        {columns.map((c) => {
          const cards = c.leads.filter(matches)
          return (
            <div className="colm fade" id={`col-${c.key}`} key={c.key} style={{ '--c': STAGE_COLORS[c.key] }}>
              <Link className="hd" to={`/leads?stage=${c.key}`}>
                <span>{c.label}</span>
                <span className="c">{filtering ? cards.length : c.n}</span>
              </Link>
              <small className="share">{total ? Math.round((c.n * 100) / total) : 0}% of all leads</small>
              {cards.map((l) => (
                <Link className="lc" key={l.id} to={`/leads/${l.id}`}>
                  <div className="who"><Avatar name={l.name} flush /><div><b>{l.name}</b><small>{l.phone}</small></div></div>
                  <div className="where"><Icon name="build" />{l.project || 'No project'}{l.unit && ` · ${l.unit}`}</div>
                  {(l.site_visit_at || l.next_followup) && <NextStep lead={l} />}
                  {l.needs_human && <div><span className="tag s-lost" title={l.human_reason}>Needs human</span></div>}
                  <div className="meta"><span>{l.added_by}</span><span>{shortDay(l.created_at)}</span></div>
                </Link>
              ))}
              {cards.length === 0 && <p className="drop">{filtering ? 'No match' : 'Nothing here'}</p>}
              {c.n > c.leads.length && <Link className="more" to={`/leads?stage=${c.key}`}>View all {c.n} →</Link>}
            </div>
          )
        })}
      </div>
    </>
  )
}
