import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ago, dateTime, inr, longDay, priceLabel, shortDay, STAGE_COLORS, useApi } from '../api'
import { Scene } from '../art'
import { Avatar, Count, Icon, LeadLink, Loaded, Stage, useSession, useTitle } from '../ui'

export default function Dashboard() {
  useTitle('Dashboard')
  const state = useApi('dashboard')
  return <Loaded {...state}>{(d) => <View d={d} />}</Loaded>
}

function Kpi({ to, label, icon, color, value, delay, children }) {
  return (
    <Link className={`kpi fade d${delay}`} to={to}>
      <div className="top2"><span className="k">{label}</span><div className={`ic ${color}`}><Icon name={icon} /></div></div>
      <b><Count value={value} /></b>
      {children}
    </Link>
  )
}

/** Small trend line in the first card. Hovering shows each day's count. */
function Sparkline({ trend }) {
  const [at, setAt] = useState(null)
  const top = Math.max(...trend.map((t) => t.n)) || 1
  const x = (i) => 4 + (i * 112) / (trend.length - 1)
  const y = (n) => 36 - (n / top) * 32
  const line = `M${trend.map((t, i) => `${x(i).toFixed(1)},${y(t.n).toFixed(1)}`).join(' L')}`
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(trend.length - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (trend.length - 1)))))
  }
  return (
    <div className="spark-wrap" onMouseMove={move} onMouseLeave={() => setAt(null)}>
      <svg className="spark" viewBox="0 0 120 40" preserveAspectRatio="none">
        <path d={`${line} L116,40 L4,40 Z`} fill="#c9a45c" fillOpacity=".18" />
        <path d={line} fill="none" stroke="#c9a45c" strokeWidth="2" strokeLinecap="round" />
      </svg>
      {at !== null && <>
        <i style={{ left: `${(x(at) / 120) * 100}%`, top: `${(y(trend[at].n) / 40) * 100}%` }} />
        <span style={{ left: `${Math.min(78, Math.max(22, (x(at) / 120) * 100))}%` }}>{shortDay(trend[at].date)}: {trend[at].n}</span>
      </>}
    </div>
  )
}
const weekday = (iso) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' })
const leadsText = (n) => `${n} lead${n === 1 ? '' : 's'}`

/** Lead intake: smooth area chart over 7, 14 or 30 days. Each day is a hover and click target. */
function IntakeChart({ trend: all }) {
  const [range, setRange] = useState(14)
  const trend = all.slice(-range)
  const peak = Math.max(...trend.map((t) => t.n))
  const total = trend.reduce((sum, t) => sum + t.n, 0)
  const average = total / trend.length
  const sum = (list) => list.reduce((s, t) => s + t.n, 0)
  const week = sum(all.slice(-7))
  const change = week - sum(all.slice(-14, -7))
  const top = Math.max(peak, 1)

  // 100 units per day across, 100 units high. Level tangents keep the curve from dipping below zero.
  const points = trend.map((t, i) => [i * 100 + 50, 100 - (t.n / top) * 100])
  const line = points.reduce((d, [x, y], i) => {
    if (!i) return `M${x},${y}`
    const [px, py] = points[i - 1]
    return `${d} C${px + 50},${py} ${x - 50},${y} ${x},${y}`
  }, '')
  const area = `${line} L${points[points.length - 1][0]},100 L${points[0][0]},100 Z`

  return (
    <div className={`card fade d2 intake${range === 30 ? ' dense' : ''}`}>
      <div className="intake-head">
        <div>
          <h3>Lead intake</h3>
          <div className="big"><b><Count value={total} /></b><span>leads in {range} days</span></div>
          <span className={`delta ${change >= 0 ? 'up' : 'down'}`}>{change >= 0 ? '▲' : '▼'} {Math.abs(change)} vs previous week</span>
        </div>
        <div className="figures">
          <div><b>{week}</b><span>this week</span></div>
          <div><b>{average.toFixed(1)}</b><span>per day</span></div>
          <div><b>{peak}</b><span>best day</span></div>
        </div>
      </div>

      <div className="range" role="group" aria-label="Chart period">
        {[7, 14, 30].map((n) => <button type="button" key={n} className={range === n ? 'on' : ''} onClick={() => setRange(n)}>{n} days</button>)}
      </div>

      <div className="flow" key={range} style={{ gridTemplateColumns: `repeat(${range},minmax(0,1fr))` }}>
        <div className="plot">
          <svg viewBox={`0 0 ${range * 100} 100`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="flow-fill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#5b8def" stopOpacity=".45" /><stop offset="1" stopColor="#5b8def" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="flow-line" x1="0" x2={range * 100} y1="0" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#5b8def" /><stop offset=".6" stopColor="#7c5cd6" /><stop offset="1" stopColor="#d3a84f" />
              </linearGradient>
            </defs>
            {[0, 50, 100].map((y) => <line key={y} className="grid-line" x1="0" x2={range * 100} y1={y} y2={y} />)}
            <path d={area} fill="url(#flow-fill)" />
            <path d={line} className="curve" stroke="url(#flow-line)" />
          </svg>
        </div>
        {trend.map((t, i) => {
          const today = i === trend.length - 1
          const best = peak > 0 && t.n === peak
          const y = `${100 - (t.n / top) * 100}%`
          return (
            <Link key={t.date} to={`/leads?date=${t.date}`} aria-label={`${weekday(t.date)}, ${shortDay(t.date)}: ${leadsText(t.n)}`}
              className={`day${best ? ' best' : ''}${today ? ' today' : ''}${t.n ? '' : ' zero'}`}>
              <div className="track-y">
                <div className="point" style={{ top: y }}>
                  <em>{t.n}</em><i />
                  <div className={`tip${i < 2 ? ' left' : i > range - 3 ? ' right' : ''}`}><b>{leadsText(t.n)}</b>{weekday(t.date)}, {shortDay(t.date)}</div>
                </div>
              </div>
              <div className={`axis${range === 30 && !today ? ' thin' : ''}`}>{range < 30 && <><span>{today ? 'Today' : weekday(t.date).slice(0, 3)}</span><b>{Number(t.date.slice(8))}</b></>}
                {range === 30 && (range - 1 - i) % 5 === 0 && <b>{today ? 'Today' : shortDay(t.date)}</b>}</div>
            </Link>
          )
        })}
      </div>
      <div className="intake-foot">Hover a day for details. Click it to open those leads.</div>
    </div>
  )
}

/** Donut with clickable slices and legend. Hovering either one shows that stage in the middle. */
function PipelinePie({ stages, total }) {
  const [active, setActive] = useState(null)
  const radius = 52
  const circle = 2 * Math.PI * radius
  const shown = stages.filter((s) => s.n)
  const current = shown.find((s) => s.key === active)
  const hover = (key) => ({ onMouseEnter: () => setActive(key), onMouseLeave: () => setActive(null), onFocus: () => setActive(key), onBlur: () => setActive(null) })
  let used = 0
  return (
    <div className={`donut-wrap${current ? ' picking' : ''}`}>
      <svg width="180" height="180" viewBox="0 0 140 140">
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--line)" strokeWidth="16" />
          {shown.map((s) => {
            const length = (circle * s.n) / total
            const offset = -used
            used += length
            return (
              <Link key={s.key} className={`slice${active === s.key ? ' on' : ''}`} to={`/leads?stage=${s.key}`} aria-label={`${s.label}: ${s.n}`} {...hover(s.key)}>
                <circle cx="70" cy="70" r={radius} fill="none" stroke={STAGE_COLORS[s.key]} strokeWidth="16"
                  strokeDasharray={`${length} ${circle - length}`} strokeDashoffset={offset} />
              </Link>
            )
          })}
        </g>
        <Link to={current ? `/leads?stage=${current.key}` : '/leads'} className="donut-mid">
          <circle cx="70" cy="70" r="40" fill="transparent" />
          <text x="70" y="68" textAnchor="middle" fontFamily="Plus Jakarta Sans,sans-serif" fontSize="26" fontWeight="800" fill="var(--ink)">{current ? current.n : total}</text>
          <text x="70" y="84" textAnchor="middle" fontSize={current ? 8 : 9} letterSpacing={current ? 0.4 : 1.5} fill="var(--muted)">{current ? current.label.toUpperCase() : 'LEADS'}</text>
        </Link>
      </svg>
      <div className="legend">
        {shown.map((s) => (
          <Link key={s.key} to={`/leads?stage=${s.key}`} className={active === s.key ? 'on' : ''} {...hover(s.key)}>
            <span><em style={{ fontStyle: 'normal' }}><i style={{ background: STAGE_COLORS[s.key] }} />{s.label}</em>
              <b>{s.n} <small style={{ color: 'var(--muted)', fontWeight: 500 }}>· {Math.round((s.n * 100) / total)}%</small></b></span>
          </Link>
        ))}
      </div>
    </div>
  )
}
function Showcase() {
  const { data } = useApi('projects')
  if (!data) return null
  return (
    <div className="card fade">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <h3>Our projects</h3><Link to="/inventory">View all {data.projects.length} →</Link>
      </div>
      <div className="showcase">
        {data.projects.map((p) => (
          <Link key={p.id} to={`/inventory/project/${p.id}`}>
            <Scene project={p} />
            <div><b>{p.name}</b><span>{p.location.replace(', Mumbai', '')}</span><em>{priceLabel(p.price_from)}</em>
              <div className="track sold"><div className="bar" style={{ width: `${p.sold_pct}%` }} /></div>
              <span>{p.sold_pct}% booked or sold · {p.summary.find((s) => s.key === 'available')?.n || 0} available</span></div>
          </Link>
        ))}
      </div>
    </div>
  )
}

const UNIT_COLORS = { available: '#1f9d6b', blocked: '#e0a03a', booked: '#e0612b', sold: '#8b8f99' }

function greeting() {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
}

/** One list of things to act on, with its total. */
function Todo({ title, tone, items, empty, to, children }) {
  return (
    <section className="todo" style={{ '--c': tone }} aria-label={title}>
      <header><h3>{title}</h3><b>{items.length}</b></header>
      {items.length === 0 && <p className="empty">{empty}</p>}
      <ul>{items.slice(0, 4).map((item) => <li key={item.id}>{children(item)}</li>)}</ul>
      {items.length > 4 && <Link className="more" to={to}>View all {items.length} →</Link>}
    </section>
  )
}

const Who = ({ lead, note }) => (
  <Link to={`/leads/${lead.id}`}><b>{lead.name}</b><span>{note}</span></Link>
)

/** Admin only: what has to be done today, shown first. */
function TodayWork() {
  const state = useApi('followups')
  return (
    <>
      <h3 className="section">Today&apos;s work</h3>
      <Loaded {...state}>{(f) => (
        <div className="todos">
          <Todo title="Needs a human" tone="#c2410c" items={f.human} empty="No handovers waiting." to="/followups">
            {(l) => <Who lead={l} note={l.human_reason || l.phone} />}
          </Todo>
          <Todo title="Follow-ups due" tone="#b7791f" items={[...f.overdue, ...f.today]} empty="Nothing due today." to="/followups">
            {(l) => <Who lead={l} note={dateTime(l.next_followup)} />}
          </Todo>
          <Todo title="Site visits" tone="#0e8a8d" items={f.visits} empty="No visits scheduled." to="/followups">
            {(l) => <Who lead={l} note={`${dateTime(l.site_visit_at)}${l.project ? ` · ${l.project}` : ''}`} />}
          </Todo>
          <Todo title="Overdue payments" tone="#a8233a" items={f.payments} empty="No payments overdue." to="/followups">
            {(p) => <Link to={`/bookings/${p.booking_id}`}><b>{p.lead}</b><span>{inr(p.amount)} · {p.label}, due {shortDay(p.due_date)}</span></Link>}
          </Todo>
        </div>
      )}</Loaded>
    </>
  )
}

/** Admin only: money from bookings that are not cancelled. */
function Money() {
  const state = useApi('bookings')
  return (
    <>
      <h3 className="section">Money</h3>
      <Loaded {...state}>{(m) => {
        const collected = m.value ? Math.round((m.collected * 100) / m.value) : 0
        return (
          <Link className="money-card" to="/bookings">
            <div><span>Sales value</span><b>{inr(m.value)}</b><small>{m.count} booking{m.count === 1 ? '' : 's'}</small></div>
            <div><span>Collected</span><b>{inr(m.collected)}</b><small>{collected}% of sales value</small></div>
            <div><span>Still to collect</span><b>{inr(m.value - m.collected)}</b><small>including future instalments</small></div>
            <div className={m.overdue ? 'late' : ''}><span>Overdue</span><b>{inr(m.overdue)}</b><small>{m.overdue ? 'past the due date' : 'nothing is late'}</small></div>
            <i className="progress" aria-hidden="true"><i style={{ width: `${collected}%` }} /></i>
          </Link>
        )
      }}</Loaded>
    </>
  )
}

function View({ d }) {
  const { user, admin } = useSession()
  return (
    <div className="dash">
      <header className="dash-head fade">
        <div>
          <div className="eyebrow">{longDay(d.today_date)}</div>
          <h2>{greeting()}, {user.name}</h2>
        </div>
        <div className="acts">
          <Link className="btn gold" to="/leads/add"><Icon name="plus" />Add lead</Link>
          <Link className="btn alt" to="/leads/upload">Upload CSV</Link>
          {admin && <a className="btn alt" href="/api/leads/export">Export leads</a>}
        </div>
      </header>

      {admin ? <><TodayWork /><Money /></> : (
        <div className="card fade"><h3>Recent leads</h3>
          {d.recent.length === 0 && <p className="empty">No leads yet. Add your first one.</p>}
          {d.recent.map((l) => (
            <div key={l.id} className="recent">
              <div><Avatar name={l.name} /><LeadLink lead={l} /> <small>{l.phone}</small></div>
              <Stage lead={l} />
            </div>
          ))}
        </div>
      )}

      <h3 className="section">Leads</h3>
      <div className="kpis">
        <Kpi to="/leads" label={admin ? 'Total leads' : 'My leads'} icon="leads" color="g1" value={d.total} delay={1}>
          <span className={`delta ${d.week_change >= 0 ? 'up' : 'down'}`}>{d.week_change >= 0 ? '▲' : '▼'} {Math.abs(d.week_change)}%</span> <small>vs previous 7 days</small>
          <Sparkline trend={d.trend.slice(-14)} />
        </Kpi>
        <Kpi to={`/leads?date=${d.today_date}`} label="Added today" icon="plus" color="g2" value={d.today} delay={2}>
          <small>{d.week_total} in the last 7 days</small>
        </Kpi>
        <Kpi to="/leads?stage=closed" label="Closed won" icon="flag" color="g3" value={d.won} delay={3}>
          <small>{d.conversion}% conversion</small>
        </Kpi>
        {admin
          ? <Kpi to="/leads?called=today" label="AI calls today" icon="phone" color="g4" value={d.calls_today} delay={4}><small>made by the assistant</small></Kpi>
          : <Kpi to="/leads?stage=active" label="Active leads" icon="phone" color="g4" value={d.active} delay={4}><small>still in the pipeline</small></Kpi>}
      </div>

      <div className="cols">
        <IntakeChart trend={d.trend} />
        <div className="card fade d3"><h3>Pipeline</h3><PipelinePie stages={d.stages} total={d.total} /></div>
      </div>

      {admin && <AdminPanels d={d} />}

      <Showcase />
    </div>
  )
}

function AdminPanels({ d }) {
  const units = d.unit_counts.reduce((sum, u) => sum + u.n, 0)
  const taken = d.unit_counts.filter((u) => u.key === 'booked' || u.key === 'sold').reduce((sum, u) => sum + u.n, 0)
  const leader = Math.max(1, ...d.by_marketer.map((r) => r.n))
  return (
    <>
      <div className="cols even">
        <div className="card fade"><h3>Recent activity</h3>
          <div className="feed">
            {d.activity.length === 0 && <p className="empty">No activity yet.</p>}
            {d.activity.map((n) => (
              <div className="it" key={n.id}><div className={`dot ${n.kind}`}><Icon name={n.kind === 'call' ? 'phone' : 'spark'} /></div>
                <div className="tx"><Link to={`/leads/${n.lead_id}`}><b>{n.lead}</b></Link> <small style={{ color: 'var(--muted)' }}>· {ago(n.at)}</small><p>{n.text}</p></div></div>
            ))}
          </div>
        </div>
        <div style={{ display: 'grid', gap: 18 }}>
          <div className="card fade" style={{ margin: 0 }}><h3>Inventory</h3>
            <p className="empty">{units ? Math.round((taken * 100) / units) : 0}% of {units} units booked or sold</p>
            <div className="stock big-stock">
              {d.unit_counts.filter((u) => u.n).map((u) => <i key={u.key} title={`${u.label}: ${u.n}`} style={{ flex: u.n, background: UNIT_COLORS[u.key] }} />)}
            </div>
            <div className="grid units4">
              {d.unit_counts.map((u) => (
                <Link key={u.key} to={`/inventory/units?status=${u.key}`} style={{ padding: 12, borderRadius: 12, background: 'var(--bg)', textAlign: 'center' }}>
                  <span className={`tag ${u.key}`}>{u.label}</span><b style={{ display: 'block', font: '700 26px var(--serif)', marginTop: 6 }}>{u.n}</b>
                </Link>
              ))}
            </div>
          </div>
          <div className="card fade" style={{ margin: 0 }}><h3>Leads by marketer</h3>
            {d.by_marketer.map((r, i) => (
              <Link key={r.username} to={`/leads?by=${encodeURIComponent(r.username)}`} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 0' }}>
                <span className={`rank r${i + 1}`}>{i + 1}</span>
                <Avatar name={r.username.toUpperCase()} flush /><span style={{ flex: 1 }}>{r.username}</span>
                <div className="track" style={{ maxWidth: 120, height: 8 }}><div className="bar" style={{ width: `${(r.n * 100) / leader}%` }} /></div><b>{r.n}</b>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </>
  )
}
