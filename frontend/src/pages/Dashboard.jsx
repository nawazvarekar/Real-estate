import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { ago, dateTime, longDay, priceLabel, shortDay, STAGE_COLORS, useApi } from '../api'
import { Scene } from '../art'
import { Avatar, Count, Icon, LeadLink, Loaded, Stage, useSession, useTitle } from '../ui'

export default function Dashboard() {
  useTitle('Dashboard')
  const state = useApi('dashboard')
  return <Loaded {...state}>{(d) => <View d={d} />}</Loaded>
}

function Kpi({ to, label, icon, color, value, children }) {
  return (
    <Link className="kpi" to={to}>
      <div className="top2"><span className="k">{label}</span><div className={`ic ${color}`}><Icon name={icon} /></div></div>
      <b><Count value={value} /></b>
      {children}
    </Link>
  )
}

function useChartEntrance() {
  const ref = useRef(null)
  const [visible, setVisible] = useState(() => !window.IntersectionObserver)

  useEffect(() => {
    if (!window.IntersectionObserver) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setVisible(true)
        observer.disconnect()
      }
    }, { threshold: 0.15 })
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [])

  return { ref, entrance: visible ? 'chart-entered' : 'chart-pending' }
}

/** Small trend line in the first card. Hovering shows each day's count. */
function Sparkline({ trend }) {
  const [at, setAt] = useState(null)
  const top = Math.max(...trend.map((t) => t.n)) || 1
  const x = (i) => 4 + (i * 112) / Math.max(1, trend.length - 1)
  const y = (n) => 36 - (n / top) * 32
  const line = `M${trend.map((t, i) => `${x(i).toFixed(1)},${y(t.n).toFixed(1)}`).join(' L')}`
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect()
    setAt(Math.min(trend.length - 1, Math.max(0, Math.round(((e.clientX - box.left) / box.width) * (trend.length - 1)))))
  }
  if (!trend.length) return null
  return (
    <div className="spark-wrap" onMouseMove={move} onMouseLeave={() => setAt(null)}>
      <svg className="spark" viewBox="0 0 120 40" preserveAspectRatio="none" aria-hidden="true">
        <path className="spark-fill" d={`${line} L${x(trend.length - 1)},40 L4,40 Z`} fill="#c9a45c" fillOpacity=".18" />
        <path className="spark-stroke" d={line} pathLength="1" fill="none" stroke="#c9a45c" strokeWidth="2" strokeLinecap="round" />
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
const CHART_PERIODS = [7, 14, 30]

/** Lead intake: smooth area chart over 7, 14 or 30 days. Each day is a hover and click target. */
function IntakeChart({ trend: all }) {
  const [range, setRange] = useState(14)
  const { ref, entrance } = useChartEntrance()
  const gradientId = useId()
  const trend = all.slice(-range)
  const peak = Math.max(0, ...trend.map((t) => t.n))
  const total = trend.reduce((sum, t) => sum + t.n, 0)
  const average = trend.length ? total / trend.length : 0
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
  const area = points.length ? `${line} L${points[points.length - 1][0]},100 L${points[0][0]},100 Z` : ''
  const width = trend.length * 100

  return (
    <div ref={ref} className={`card intake ${entrance}${trend.length === 30 ? ' dense' : ''}`}>
      <div className="intake-head">
        <div>
          <h3>Lead intake</h3>
          <div className="big"><b><Count value={total} /></b><span>leads in {range} days</span></div>
          <span className={`delta ${change === 0 ? 'flat' : change > 0 ? 'up' : 'down'}`}>{change === 0 ? 'No change' : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)}`} vs previous week</span>
        </div>
        <div className="figures">
          <div><b>{week}</b><span>this week</span></div>
          <div><b>{average.toFixed(1)}</b><span>per day</span></div>
          <div><b>{peak}</b><span>best day</span></div>
        </div>
      </div>

      <div className="range intake-range" role="group" aria-label="Chart period" style={{ '--period-index': CHART_PERIODS.indexOf(range) }}>
        {CHART_PERIODS.map((n) => <button type="button" key={n} className={range === n ? 'on' : ''} aria-pressed={range === n} onClick={() => setRange(n)}>{n} days</button>)}
      </div>

      {trend.length > 0 ? <div className="flow" key={range} style={{ gridTemplateColumns: `repeat(${trend.length},minmax(0,1fr))` }}>
        <div className="plot">
          {trend.length < 30 && (
            <div className="y-axis" aria-hidden="true">
              {[top, top / 2, 0].map((v, i) => <span key={i} style={{ top: `${i * 50}%` }}>{Number.isInteger(v) ? v : v.toFixed(1)}</span>)}
            </div>
          )}
          <svg viewBox={`0 0 ${width} 100`} preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id={`${gradientId}-fill`} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor="#2f4a7d" stopOpacity=".4" /><stop offset="1" stopColor="#2f4a7d" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${gradientId}-line`} x1="0" x2={width} y1="0" y2="0" gradientUnits="userSpaceOnUse">
                <stop offset="0" stopColor="#2f4a7d" /><stop offset=".6" stopColor="#3f6482" /><stop offset="1" stopColor="#4b7a78" />
              </linearGradient>
            </defs>
            {[0, 50, 100].map((y) => <line key={y} className="grid-line" x1="0" x2={width} y1={y} y2={y} />)}
            <g className="intake-series">
              <rect width={width} height="100" fill="transparent" />
              <path d={area} fill={`url(#${gradientId}-fill)`} />
              <path d={line} className="curve" stroke={`url(#${gradientId}-line)`} />
            </g>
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
                <div className="point" style={{ top: y, '--point-delay': `${(i + 0.5) / trend.length * 520}ms` }}>
                  <em>{t.n}</em><i />
                  <div className={`tip${i < 2 ? ' left' : i > trend.length - 3 ? ' right' : ''}`} aria-hidden="true"><b>{leadsText(t.n)}</b>{weekday(t.date)}, {shortDay(t.date)}</div>
                </div>
              </div>
              <div className={`axis${trend.length === 30 && !today ? ' thin' : ''}`}>{trend.length < 30 && <><span>{today ? 'Today' : weekday(t.date)}</span><b>{Number(t.date.slice(8))}</b></>}
                {trend.length === 30 && (trend.length - 1 - i) % 5 === 0 && <b>{today ? 'Today' : shortDay(t.date)}</b>}</div>
            </Link>
          )
        })}
      </div> : <p className="empty intake-foot">Lead activity will appear here.</p>}
      {trend.length > 0 && <div className="intake-foot">Select a day to view its leads.</div>}
    </div>
  )
}

/** Donut with clickable slices and legend. Hovering either one shows that stage in the middle. */
function PipelinePie({ stages, total }) {
  const [hovered, setHovered] = useState(null)
  const [focused, setFocused] = useState(null)
  const { ref, entrance } = useChartEntrance()
  const active = hovered ?? focused
  const radius = 52
  const circle = 2 * Math.PI * radius
  const shown = stages.filter((s) => s.n)
  const current = shown.find((s) => s.key === active)
  const interact = (key) => ({ onMouseEnter: () => setHovered(key), onMouseLeave: () => setHovered(null), onFocus: () => setFocused(key), onBlur: () => setFocused(null) })
  let used = 0
  return (
    <div ref={ref} className={`donut-wrap ${entrance}${current ? ' picking' : ''}`}>
      <svg width="180" height="180" viewBox="0 0 140 140">
        <g transform="rotate(-90 70 70)">
          <circle cx="70" cy="70" r={radius} fill="none" stroke="var(--line)" strokeWidth="16" />
          {shown.map((s, index) => {
            const length = (circle * s.n) / total
            const offset = -used
            used += length
            return (
              <Link key={s.key} className={`slice${active === s.key ? ' on' : ''}`} to={`/leads?stage=${s.key}`} aria-label={`${s.label}: ${s.n}`} {...interact(s.key)}>
                <circle cx="70" cy="70" r={radius} fill="none" stroke={STAGE_COLORS[s.key]} strokeWidth="16"
                  strokeDasharray={`${length} ${circle - length}`} strokeDashoffset={offset}
                  style={{ '--slice-circumference': circle, '--slice-delay': `${index * 36}ms` }} />
              </Link>
            )
          })}
        </g>
        <Link to="/leads" className="donut-mid" aria-label={`View all ${leadsText(total)}`}>
          <circle cx="70" cy="70" r="40" fill="transparent" />
          <text x="70" y="68" textAnchor="middle" fontFamily="Plus Jakarta Sans,sans-serif" fontSize="26" fontWeight="800" fill="var(--ink)">{current ? current.n : total}</text>
          <text x="70" y="84" textAnchor="middle" fontSize={current ? 8 : 9} letterSpacing={current ? 0.4 : 1.5} fill="var(--muted)">{current ? current.label.toUpperCase() : 'LEADS'}</text>
        </Link>
      </svg>
      <div className="legend">
        {shown.map((s) => (
          <Link key={s.key} to={`/leads?stage=${s.key}`} className={active === s.key ? 'on' : ''} {...interact(s.key)}>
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
      <div className="dashboard-panel-heading">
        <h3>Our projects</h3><Link to="/inventory">View inventory <Icon name="arrow" /></Link>
      </div>
      <div className="showcase">
        {data.projects.length === 0 && <p className="empty">No projects yet.</p>}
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

function View({ d }) {
  const { user, admin } = useSession()
  return (
    <div className="dashboard">
      <section className="dashboard-hero">
        <div className="dashboard-welcome">
          <time dateTime={d.today_date}>{longDay(d.today_date)}</time>
          <h1>{greeting()}, {user.name}</h1>
          <p>{admin
            ? <>{d.active} active leads in your pipeline{d.human.length > 0 && <>, <b>{d.human.length}</b> waiting for a human</>}.</>
            : <>You have added <b>{d.today}</b> lead{d.today === 1 ? '' : 's'} today.</>}</p>
          <Link className="btn gold" to="/leads/add"><Icon name="plus" />Add lead</Link>
        </div>
      </section>
      <nav className="dashboard-actions" aria-label="Dashboard actions">
        <Link className="btn alt" to="/leads/upload">Upload CSV</Link>
        <Link className="btn alt" to="/pipeline">Open board <Icon name="arrow" /></Link>
        {admin && <>
          <Link className="btn alt" to="/followups">Follow-ups</Link>
          <Link className="btn alt" to="/bookings">Bookings</Link>
          <a className="btn alt" href="/api/leads/export">Export leads</a>
        </>}
      </nav>

      <div className="kpis">
        <Kpi to="/leads" label={admin ? 'Total leads' : 'My leads'} icon="leads" color="g1" value={d.total}>
          <span className={`delta ${d.week_change >= 0 ? 'up' : 'down'}`}>{d.week_change >= 0 ? '▲' : '▼'} {Math.abs(d.week_change)}%</span> <small>vs previous 7 days</small>
          <Sparkline trend={d.trend.slice(-14)} />
        </Kpi>
        <Kpi to={`/leads?date=${d.today_date}`} label="Added today" icon="plus" color="g2" value={d.today}>
          <small>{d.week_total} in the last 7 days</small>
        </Kpi>
        <Kpi to="/leads?stage=closed" label="Closed won" icon="flag" color="g3" value={d.won}>
          <small>{d.conversion}% conversion</small>
        </Kpi>
        {admin
          ? <Kpi to="/leads?called=today" label="AI calls today" icon="phone" color="g4" value={d.calls_today}><small>{d.human.length} need a human</small></Kpi>
          : <Kpi to="/leads?stage=active" label="Active leads" icon="phone" color="g4" value={d.active}><small>still in the pipeline</small></Kpi>}
      </div>

      <div className="cols dashboard-analytics">
        <IntakeChart trend={d.trend} />
        <div className="card">
          <h3>Pipeline mix</h3>
          <PipelinePie stages={d.stages} total={d.total} />
          {d.total === 0 && <p className="empty dashboard-pipeline-empty">Pipeline stages will appear when leads are added.</p>}
        </div>
      </div>

      <Showcase />

      {admin ? <AdminPanels d={d} /> : (
        <div className="card fade"><h3>Recent leads</h3>
          {d.recent.length === 0 && <p className="empty">No leads yet. Add your first one.</p>}
          {d.recent.map((l) => (
            <div key={l.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 0', borderBottom: '1px solid var(--line)' }}>
              <div><Avatar name={l.name} /><LeadLink lead={l} /> <small style={{ color: 'var(--muted)' }}>{l.phone}</small></div>
              <Stage lead={l} />
            </div>
          ))}
        </div>
      )}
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
        <div className="card fade" style={d.human.length ? { borderColor: '#f2b9a2' } : null}><h3>Needs a human</h3>
          <div className="feed">
            {d.human.length === 0 && <p className="empty">No handovers waiting. The AI is handling everything.</p>}
            {d.human.map((l) => (
              <div className="it" key={l.id}><div className="dot" style={{ background: 'var(--bad)' }}><Icon name="phone" /></div>
                <div className="tx"><LeadLink lead={l} /> <small style={{ color: 'var(--muted)' }}>{l.phone}</small><p style={{ color: 'var(--bad)' }}>{l.human_reason}</p></div></div>
            ))}
          </div>
        </div>
        <div className="card fade"><h3>Upcoming site visits</h3>
          <div className="feed">
            {d.visits.length === 0 && <p className="empty">No visits scheduled yet.</p>}
            {d.visits.map((l) => (
              <div className="it" key={l.id}>
                <div className="datebox"><b>{shortDay(l.site_visit_at).split(' ')[0]}</b><span>{shortDay(l.site_visit_at).split(' ')[1]}</span></div>
                <div className="tx"><LeadLink lead={l} /><p>{dateTime(l.site_visit_at)}{l.project && ` · ${l.project}`}</p></div></div>
            ))}
          </div>
        </div>
      </div>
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
