import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { inr, longDay, priceLabel, todayISO, useApi } from '../api'
import { Count, Icon, Loaded, PageHead, useSession, useTitle } from '../ui'
import { Amenities, AmenityArt, amenityList, PHOTO_NOTE, Scene } from '../art'

const COLORS = { available: '#1f9d6b', blocked: '#e0a03a', booked: '#e0612b', sold: '#8b8f99' }
const TYPE_ORDER = ['1bhk', '2bhk', '3bhk', 'duplex', 'shop', 'office']
const available = (p) => p.summary.find((s) => s.key === 'available')?.n || 0

function Cover({ project }) {
  const ring = 2 * Math.PI * 24
  return (
    <div className="art">
      <Scene project={project} />
      <span className="tag badge">{project.status_label}</span>
      <svg className="ring" viewBox="0 0 60 60">
        <circle cx="30" cy="30" r="24" fill="rgba(11,27,51,.55)" stroke="rgba(255,255,255,.25)" strokeWidth="5" />
        <circle cx="30" cy="30" r="24" fill="none" stroke="#e4c98a" strokeWidth="5" strokeLinecap="round"
          strokeDasharray={`${(ring * project.sold_pct) / 100} ${ring}`} transform="rotate(-90 30 30)" />
        <text x="30" y="35" textAnchor="middle">{project.sold_pct}%</text>
      </svg>
      <span className="from">{priceLabel(project.price_from)}<small>onwards</small></span>
    </div>
  )
}

export function Projects() {
  useTitle('Inventory')
  const state = useApi('projects')
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('')
  const [sort, setSort] = useState('')
  return (
    <Loaded {...state}>{({ projects }) => {
      const order = {
        low: (a, b) => (a.price_from ?? Infinity) - (b.price_from ?? Infinity),
        high: (a, b) => (b.price_from ?? 0) - (a.price_from ?? 0),
        free: (a, b) => available(b) - available(a),
        sold: (a, b) => b.sold_pct - a.sold_pct,
      }
      const shown = projects.filter((p) => (!status || p.status === status)
        && `${p.name} ${p.location} ${p.amenities}`.toLowerCase().includes(q.trim().toLowerCase()))
      if (sort) shown.sort(order[sort])
      const mix = Object.keys(COLORS).map((key) => ({
        key, n: projects.reduce((sum, p) => sum + (p.summary.find((s) => s.key === key)?.n || 0), 0),
      }))
      const statuses = [...new Map(projects.map((p) => [p.status, p.status_label])).entries()]
      return (
        <>
          <section className="hero-banner fade">
            <div className="eyebrow">Mumbai portfolio</div>
            <h2>Our projects</h2>
            <p>Homes, duplexes, shops and offices across the city, with live availability.</p>
            <div className="acts"><Link className="btn gold" to="/inventory/units">All units</Link></div>
            <div className="mini">
              <div><b><Count value={projects.length} /></b><span>Projects</span></div>
              <div><b><Count value={projects.reduce((n, p) => n + p.total_units, 0)} /></b><span>Units</span></div>
              <div><b><Count value={projects.reduce((n, p) => n + available(p), 0)} /></b><span>Available</span></div>
            </div>
          </section>

          <StatusTiles mix={mix} to={(key) => `/inventory/units?status=${key}`} />

          <div className="filters">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search project, area or amenity (try Powai or pool)" />
            <select className="inline-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort projects">
              <option value="">Default order</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option>
              <option value="free">Most units available</option><option value="sold">Selling fastest</option>
            </select>
            <div className="pills">
              {[['', 'All'], ...statuses].map(([key, label]) => (
                <button type="button" key={key} className={status === key ? 'on' : ''} onClick={() => setStatus(key)}>{label}</button>
              ))}
            </div>
          </div>

          <div className="grid projects">
            {shown.map((p) => (
              <div className="proj-wrap fade" key={p.id}>
                <Link to={`/inventory/project/${p.id}`} className="card proj">
                  <Cover project={p} />
                  <div className="body">
                    <h3>{p.name}</h3>
                    <div className="where">{p.location}</div>
                    <div className="thumbs">
                      {amenityList(p.amenities).slice(0, 4).map((a) => <div key={a} title={a}><AmenityArt name={a} /></div>)}
                      {amenityList(p.amenities).length > 4 && <span>+{amenityList(p.amenities).length - 4}</span>}
                    </div>
                    <div className="stock">
                      {p.summary.filter((s) => s.n).map((s) => <i key={s.key} style={{ flex: s.n, background: COLORS[s.key] }} title={`${s.n} ${s.label}`} />)}
                    </div>
                    <div className="counts"><b>{available(p)} available</b><span>of {p.total_units} units</span></div>
                  </div>
                </Link>
                <Link className="btn alt" to={`/inventory/project/${p.id}/brochure`}>View brochure</Link>
              </div>
            ))}
          </div>
          {shown.length === 0 && <div className="card">No project matches your search.</div>}
        </>
      )
    }}</Loaded>
  )
}
const titled = (k) => k[0].toUpperCase() + k.slice(1)

/** Count and share of units in each status. Clicking a tile links or filters. */
function StatusTiles({ mix, to, active, onPick }) {
  const total = mix.reduce((sum, m) => sum + m.n, 0)
  return (
    <div className="status-tiles fade">
      {mix.map((m) => {
        const share = total ? Math.round((m.n * 100) / total) : 0
        const body = (
          <>
            <span>{titled(m.key)}</span><b><Count value={m.n} /></b>
            <div className="track"><div style={{ width: `${share}%` }} /></div>
            <small>{share}% of units</small>
          </>
        )
        const props = { style: { '--c': COLORS[m.key] }, className: active === m.key ? 'on' : '' }
        return to
          ? <Link key={m.key} to={to(m.key)} {...props}>{body}</Link>
          : <button type="button" key={m.key} aria-pressed={active === m.key} onClick={() => onPick(active === m.key ? '' : m.key)} {...props}>{body}</button>
      })}
    </div>
  )
}

function UnitTable({ units, withProject }) {
  return (
    <div className="card scroll">
      <table>
        <thead><tr><th>Unit</th>{withProject && <th>Project</th>}<th>Type</th><th>Tower</th><th>Floor</th><th>Carpet</th><th>Price</th><th>Status</th></tr></thead>
        <tbody>
          {units.map((u) => (
            <tr key={u.id}><td style={{ boxShadow: `inset 4px 0 0 ${COLORS[u.status]}` }}><Link to={`/inventory/unit/${u.id}`}><b>{u.number}</b></Link></td>{withProject && <td>{u.project}</td>}
              <td>{u.type_label}</td><td>{u.tower || '-'}</td><td>{u.floor}</td><td>{u.carpet} sqft</td><td><b>{inr(u.price)}</b></td>
              <td><span className={`tag ${u.status}`}>{u.status_label}</span></td></tr>
          ))}
          {units.length === 0 && <tr><td colSpan="8" className="empty" style={{ padding: 22 }}>No units match.</td></tr>}
        </tbody>
      </table>
    </div>
  )
}

export function ProjectDetail() {
  const { id } = useParams()
  const state = useApi(`projects/${id}`)
  useTitle(state.data?.project.name || 'Project')
  return <Loaded {...state}>{(d) => <Project key={d.project.id} {...d} />}</Loaded>
}

function Project({ project, units }) {
  const [filter, setFilter] = useState({ type: '', status: '', tower: '' })
  const distinct = (key, label) => [...new Map(units.filter((u) => u[key]).map((u) => [u[key], u[label]])).entries()]
  const shown = units.filter((u) => Object.entries(filter).every(([k, v]) => !v || u[k] === v))
  const towers = [...new Set(units.map((u) => u.tower || 'Main'))].sort()
  const select = (key, all, entries) => (
    <select value={filter[key]} onChange={(e) => setFilter({ ...filter, [key]: e.target.value })} style={{ margin: 0 }}>
      <option value="">{all}</option>{entries.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
    </select>
  )
  return (
    <>
      <section className="cover-hero fade">
        <Scene project={project} />
        <div className="shade" />
        <div className="info">
          <span className="tag">{project.status_label}</span>
          <h2>{project.name}</h2>
          <p>{[project.location, project.rera && `RERA ${project.rera}`,
            project.possession && `Possession ${new Date(project.possession).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' })}`].filter(Boolean).join(' · ')}</p>
          <div className="acts">
            <Link className="btn gold" to={`/inventory/project/${project.id}/brochure`}>Brochure</Link>
            {project.brochure_link && <a className="btn alt" href={project.brochure_link} target="_blank" rel="noreferrer">Builder PDF</a>}
            {project.map_link && <a className="btn alt" href={project.map_link} target="_blank" rel="noreferrer">Map</a>}
            <Link className="btn alt" to="/inventory">All projects</Link>
          </div>
        </div>
        <div className="price-box"><small>Starting from</small><b>{priceLabel(project.price_from)}</b></div>
      </section>
      <div className="kpis">
        {project.summary.map((s) => (
          <button type="button" key={s.key} className="kpi plain" onClick={() => setFilter({ ...filter, status: filter.status === s.key ? '' : s.key })}>
            <span className="k">{s.label}</span><b><Count value={s.n} /></b><span className={`tag ${s.key}`}>{s.label}</span>
          </button>
        ))}
      </div>
      <div className="types">
        {distinct('type', 'type_label').sort(([a], [b]) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b)).map(([type, label]) => {
          const list = units.filter((u) => u.type === type)
          const open = list.filter((u) => u.status === 'available')
          return (
            <button type="button" key={type} className={filter.type === type ? 'on' : ''}
              onClick={() => { setFilter({ ...filter, type: filter.type === type ? '' : type }); document.getElementById('unit-list')?.scrollIntoView({ behavior: 'smooth' }) }}>
              <b>{label}</b><span>{list[0].carpet} sq ft</span>
              <em>{open.length ? priceLabel(Math.min(...open.map((u) => u.price))) : 'Sold out'}</em>
              <small>{open.length} of {list.length} available</small>
            </button>
          )
        })}
      </div>
      {project.highlights.length > 0 && (
        <div className="card"><h3>Highlights</h3><div className="highlights">{project.highlights.map((h) => <div key={h}><Icon name="check" />{h}</div>)}</div></div>
      )}
      {project.amenities && <div className="card"><h3>Amenities</h3><Amenities text={project.amenities} /><p className="photo-note">{PHOTO_NOTE}</p></div>}

      <div className="card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h3 style={{ margin: 0 }}>Availability map</h3>
          <div className="key">{Object.entries(COLORS).map(([k, c]) => <span key={k}><i style={{ background: c }} />{k[0].toUpperCase() + k.slice(1)}</span>)}</div>
        </div>
        <div className="umap" style={{ marginTop: 16 }}>
          {towers.map((tower) => {
            const inTower = units.filter((u) => (u.tower || 'Main') === tower)
            const floors = [...new Set(inTower.map((u) => u.floor))].sort((a, b) => b - a)
            return (
              <div key={tower}>
                <div className="eyebrow" style={{ marginBottom: 8 }}>Tower {tower}</div>
                {floors.map((floor) => (
                  <div className="floor" key={floor}><span className="fl">Fl {floor}</span>
                    <div className="tiles">
                      {inTower.filter((u) => u.floor === floor).sort((a, b) => a.number.localeCompare(b.number)).map((u) => (
                        <Link key={u.id} className={`tile ${u.status}`} to={`/inventory/unit/${u.id}`}
                          title={`${u.type_label} · ${u.carpet} sqft · ${inr(u.price)} · ${u.status_label}`}>
                          {u.number}<br /><span style={{ fontWeight: 500, opacity: 0.9 }}>{u.type_label}</span>
                        </Link>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )
          })}
        </div>
      </div>

      <div className="card row" id="unit-list" style={{ padding: 14, alignItems: 'center' }}>
        {select('type', 'All types', distinct('type', 'type_label'))}
        {select('status', 'All status', distinct('status', 'status_label'))}
        {select('tower', 'All towers', distinct('tower', 'tower'))}
      </div>
      <UnitTable units={shown} />
    </>
  )
}

export function Units() {
  useTitle('Units')
  const state = useApi('units')
  return (
    <>
      <PageHead eyebrow="Inventory" title="Units" sub="Every unit across all projects."><Link className="btn alt" to="/inventory">All projects</Link></PageHead>
      <Loaded {...state}>{({ units }) => <UnitBrowser units={units} />}</Loaded>
    </>
  )
}

function UnitBrowser({ units }) {
  const [params, setParams] = useSearchParams()
  const status = params.get('status') || ''
  const [q, setQ] = useState('')
  const [project, setProject] = useState('')
  const [type, setType] = useState('')
  const [sort, setSort] = useState('')
  const [view, setView] = useState(() => localStorage.getItem('units-view') || 'table')
  const pickView = (v) => { setView(v); localStorage.setItem('units-view', v) }
  const projects = [...new Set(units.map((u) => u.project))].sort()
  const types = [...new Map(units.map((u) => [u.type, u.type_label])).entries()]
    .sort(([a], [b]) => TYPE_ORDER.indexOf(a) - TYPE_ORDER.indexOf(b))
  const text = q.trim().toLowerCase()

  // status tiles count what the other filters leave, so the numbers match the list
  const matched = units.filter((u) => (!project || u.project === project) && (!type || u.type === type)
    && (!text || `${u.number} ${u.project} ${u.tower}`.toLowerCase().includes(text)))
  const shown = matched.filter((u) => !status || u.status === status)
  if (sort) shown.sort((a, b) => (sort === 'low' ? a.price - b.price : b.price - a.price))
  const mix = Object.keys(COLORS).map((key) => ({ key, n: matched.filter((u) => u.status === key).length }))

  return (
    <>
      <StatusTiles mix={mix} active={status} onPick={(key) => setParams(key ? { status: key } : {}, { replace: true })} />
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search unit, tower or project" aria-label="Search units" />
        <select className="inline-select" value={project} onChange={(e) => setProject(e.target.value)} aria-label="Project">
          <option value="">All projects</option>{projects.map((p) => <option key={p}>{p}</option>)}
        </select>
        <select className="inline-select" value={type} onChange={(e) => setType(e.target.value)} aria-label="Type">
          <option value="">All types</option>{types.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select className="inline-select" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort">
          <option value="">By project</option><option value="low">Price: low to high</option><option value="high">Price: high to low</option>
        </select>
      </div>
      <div className="list-bar">
        <span><b>{shown.length}</b> unit{shown.length === 1 ? '' : 's'}</span>
        <div className="range" role="group" aria-label="View">
          {['table', 'cards'].map((k) => <button type="button" key={k} className={view === k ? 'on' : ''} onClick={() => pickView(k)}>{titled(k)}</button>)}
        </div>
      </div>
      {view === 'table' || !shown.length ? <UnitTable units={shown} withProject /> : (
        <div className="lead-cards">
          {shown.map((u) => (
            <Link className="card lead-card" key={u.id} to={`/inventory/unit/${u.id}`} style={{ '--c': COLORS[u.status] }}>
              <div className="who"><div><b>{u.number} · {u.type_label}</b><small className="muted">{u.project}</small></div></div>
              <span className={`tag ${u.status}`}>{u.status_label}</span>
              <span className="price">{inr(u.price)}</span>
              <small className="muted">{[u.tower && `Tower ${u.tower}`, `Floor ${u.floor}`, `${u.carpet} sqft`, u.facing && `${u.facing} facing`].filter(Boolean).join(' · ')}</small>
            </Link>
          ))}
        </div>
      )}
    </>
  )
}

export function UnitDetail() {
  const { id } = useParams()
  const { admin } = useSession()
  const state = useApi(`units/${id}`)
  useTitle(state.data ? `Unit ${state.data.number}` : 'Unit')
  return (
    <Loaded {...state}>{(u) => (
      <>
        <section className="cover-hero fade">
          <Scene project={{ id: u.project_id, name: u.project }} />
          <div className="shade" />
          <div className="info">
            <span className={`tag ${u.status}`}>{u.status_label}</span>
            <h2>{u.number} · {u.type_label}</h2>
            <p>{u.project}</p>
            <div className="acts">
              <Link className="btn gold" to={`/inventory/unit/${u.id}/cost-sheet`}>Cost sheet and EMI</Link>
              <Link className="btn alt" to={`/inventory/project/${u.project_id}`}>View project</Link>
            </div>
          </div>
          <div className="price-box"><small>Total price</small><b>{inr(u.price)}</b></div>
        </section>
        <div className="card">
          <h3>Unit details</h3>
          <div className="brief">
            {[['Type', u.type_label], ['Tower / Floor', `${u.tower || '-'} / ${u.floor}`], ['Facing', u.facing || '-'], ['Carpet', `${u.carpet} sqft`],
              ['Built-up', `${u.builtup} sqft`], ['Rate', `${inr(u.rate)}/sqft`]].map(([label, value]) => (
                <div key={label}><small>{label}</small><b>{value}</b></div>
              ))}
          </div>
          {u.other_charges && <p>Other charges: {u.other_charges}</p>}
          {admin && u.buyer && <p>Linked buyer: <Link to={`/leads/${u.buyer.id}`}>{u.buyer.name}</Link></p>}
        </div>
        <p className="photo-note">{PHOTO_NOTE}</p>
      </>
    )}</Loaded>
  )
}

export function CostSheet() {
  const { id } = useParams()
  const state = useApi(`units/${id}`)
  useTitle('Cost sheet')
  return <Loaded {...state}>{(u) => <Sheet key={u.id} unit={u} />}</Loaded>
}

function Sheet({ unit }) {
  const { company } = useSession()
  const [v, setV] = useState({ base: unit.price, gst: unit.gst, stamp: unit.stamp_duty, reg: unit.registration_fee, down: unit.loan_down, rate: unit.loan_rate, years: unit.loan_years })
  const n = (k) => parseFloat(v[k]) || 0
  const total = n('base') * (1 + (n('gst') + n('stamp')) / 100) + n('reg')
  const loan = n('base') * (1 - n('down') / 100)
  const r = n('rate') / 1200
  const months = n('years') * 12
  const emi = months <= 0 || loan <= 0 ? 0 : r ? (loan * r * (1 + r) ** months) / ((1 + r) ** months - 1) : loan / months
  const row = (key, label, step) => (
    <tr><td>{label}</td><td><input type="number" step={step || 'any'} value={v[key]} onChange={(e) => setV({ ...v, [key]: e.target.value })} /></td></tr>
  )
  return (
    <>
      <PageHead eyebrow={`${company} · ${longDay(todayISO())}`} title={`Cost sheet: ${unit.project} · ${unit.number}`}
        sub={`${unit.type_label} · ${unit.carpet} sqft carpet${unit.rera ? ` · RERA ${unit.rera}` : ''}`}>
        <button type="button" className="noprint" onClick={() => window.print()}>Print / save PDF</button>
      </PageHead>
      <div className="card" style={{ maxWidth: 560 }}>
        <table><tbody>
          {row('base', 'Unit price')}{row('gst', 'GST %')}{row('stamp', 'Stamp duty %')}{row('reg', 'Registration (₹)')}
          <tr><td><b>Total</b></td><td><b className="price">{inr(total)}</b></td></tr>
        </tbody></table>
      </div>
      <div className="card" style={{ maxWidth: 560 }}><h3>Home loan EMI estimate</h3>
        <table><tbody>
          {row('down', 'Down payment %')}{row('rate', 'Interest % per year')}{row('years', 'Years')}
          <tr><td><b>Monthly EMI</b></td><td><b className="price">{inr(emi)}</b></td></tr>
        </tbody></table>
      </div>
      <p style={{ fontSize: 13, color: 'var(--muted)' }}>Indicative only. Taxes, charges and loan rates vary; confirm them before quoting a client.
        {unit.other_charges && ` Other charges: ${unit.other_charges}.`}</p>
    </>
  )
}
