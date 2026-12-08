import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ago, api, dateTime, longDay, useApi } from '../api'
import { Count, ErrorBox, Field, Icon, Loaded, useForm, useSession, useTitle } from '../ui'
import Requests, { isPending } from './Requests'
import { SalesRequests } from './SalesRequests'

const TABS = [['sales', 'Sales requests', 'flag'], ['requests', 'Account requests', 'plus'], ['accounts', 'Accounts', 'leads'],
  ['activity', 'Login activity', 'key'], ['online', 'Signed in now', 'spark']]
const KINDS = { login: ['check', 'k-ok'], logout: ['out', 'k-grey'], failed: ['key', 'k-bad'], signup: ['plus', 'k-warn'], change: ['gear', 'k-info'] }
const ROLE_FILTERS = [['', 'Everyone'], ['admin', 'Admins'], ['marketing', 'Marketing'], ['off', 'Disabled or pending']]

const isAdmin = (u) => u.superuser || u.role === 'admin'

export default function ControlPanel() {
  useTitle('Admin Panel')
  const { company } = useSession()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'accounts'
  const go = (key) => setParams({ tab: key }, { replace: true })
  const users = useApi('users')
  const stats = useApi('login-activity?kind=none')
  const sales = useApi('sales-requests')
  const salesWaiting = sales.data?.pending || 0
  const list = users.data?.users || []
  const pending = list.filter(isPending).length
  const online = list.filter((u) => u.sessions)
  const active = list.filter((u) => u.active).length
  const admins = list.filter((u) => u.active && isAdmin(u)).length
  const failed = stats.data?.failed_today || 0
  const waiting = salesWaiting + pending
  const refresh = () => { users.reload(); stats.reload(); sales.reload(); window.dispatchEvent(new Event('requests-changed')) }

  const card = (label, value, key, icon, tone, hint) => (
    <button type="button" className={`kpi plain fade ${tab === key ? 'sel' : ''}`} onClick={() => go(key)}>
      <span className="top2"><span className="k">{label}</span><span className={`ic ${tone}`}><Icon name={icon} /></span></span>
      <b><Count value={value} /></b>
      <small>{hint}</small>
    </button>
  )

  return (
    <div className="admin-panel">
      <div className="hero-banner fade">
        <div className="eyebrow">Administration · {company}</div>
        <h2>Admin Panel</h2>
        <p>{waiting ? `${waiting} request${waiting > 1 ? 's' : ''} waiting for your decision.` : 'Nothing is waiting for your decision.'}</p>
        <div className="acts">
          <button type="button" className="btn gold" onClick={() => go(salesWaiting || !pending ? 'sales' : 'requests')}><Icon name="check" />Review requests</button>
          <button type="button" className="btn alt" onClick={refresh}><Icon name="spark" />Refresh</button>
        </div>
        <div className="mini">
          <div><b><Count value={online.length} /></b><span>Online</span></div>
          <div><b><Count value={active} /></b><span>Active</span></div>
          <div><b><Count value={admins} /></b><span>Admins</span></div>
        </div>
      </div>

      <div className="kpis">
        {card('Sales requests', salesWaiting, 'sales', 'flag', 'g2', salesWaiting ? 'Waiting for approval' : 'All decided')}
        {card('Account requests', pending, 'requests', 'plus', 'g4', pending ? 'New sign-ups to review' : 'No new sign-ups')}
        {card('Accounts', list.length, 'accounts', 'leads', 'g1', `${active} active`)}
        {card('Sign-ins today', stats.data?.logins_today || 0, 'activity', 'key', 'g3', failed ? `${failed} failed attempt${failed > 1 ? 's' : ''}` : 'No failed attempts')}
      </div>

      <div className="tabs" role="tablist">
        {TABS.map(([key, label, icon]) => (
          <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? 'on' : ''} onClick={() => go(key)}>
            <Icon name={icon} />{label}
            {key === 'requests' && pending > 0 && <em className="badge-n">{pending}</em>}
            {key === 'sales' && salesWaiting > 0 && <em className="badge-n">{salesWaiting}</em>}
          </button>
        ))}
      </div>
      {tab === 'sales' && <SalesRequests onChange={refresh} />}
      {tab === 'requests' && <Requests embedded onChange={refresh} />}
      {tab === 'activity' && <Activity />}
      {(tab === 'accounts' || tab === 'online') && (
        <Loaded {...users}>{() => <Accounts key={tab} users={tab === 'online' ? online : list} onlineOnly={tab === 'online'} refresh={refresh} />}</Loaded>
      )}
    </div>
  )
}

function Accounts({ users, onlineOnly, refresh }) {
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [adding, setAdding] = useState(false)
  const [resetting, setResetting] = useState(null)
  const [password, setPassword] = useState('')
  const [q, setQ] = useState('')
  const [role, setRole] = useState('')

  const act = async (user, action, extra, done) => {
    setError(''); setMessage('')
    try {
      await api('users', { user: user.id, action, ...extra })
      setMessage(done)
      refresh()
      return true
    } catch (err) {
      setError(err.message)
      return false
    }
  }
  const reset = async (e) => {
    e.preventDefault()
    if (await act(resetting, 'reset_password', { password }, `Password changed for ${resetting.username}. Give them the new password.`)) {
      setResetting(null); setPassword('')
    }
  }
  const button = (label, onClick, className = 'btn alt') => <button type="button" className={`small ${className}`} onClick={onClick}>{label}</button>

  const text = q.trim().toLowerCase()
  const shown = users.filter((u) => (!text || `${u.username} ${u.name} ${u.email}`.toLowerCase().includes(text))
    && (!role || (role === 'off' ? !u.active : u.active && (role === 'admin') === isAdmin(u))))

  return (
    <>
      <ErrorBox text={error} />
      {message && <div className="msg">{message}</div>}
      {!onlineOnly && (
        <div className="filters">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, username or email" aria-label="Search accounts" />
          <div className="pills">
            {ROLE_FILTERS.map(([k, label]) => <button type="button" key={k} className={role === k ? 'on' : ''} onClick={() => setRole(k)}>{label}</button>)}
          </div>
          {!adding && <button type="button" className="btn gold" onClick={() => setAdding(true)}>+ Create account</button>}
        </div>
      )}
      {adding && <NewAccount onCancel={() => setAdding(false)} onDone={(name) => { setAdding(false); setMessage(`Account ${name} created.`); refresh() }} />}
      {resetting && (
        <form className="card" onSubmit={reset} style={{ maxWidth: 460 }}>
          <h3>New password for {resetting.username}</h3>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" autoComplete="new-password" required autoFocus />
          <button>Set password</button> <button type="button" className="btn alt" onClick={() => { setResetting(null); setPassword('') }}>Cancel</button>
        </form>
      )}
      <div className="people">
        {shown.map((u) => (
          <article className={`card person fade ${isAdmin(u) ? 'boss' : ''}`} key={u.id}>
            <header>
              <span className="face">{(u.name || u.username).slice(0, 1).toUpperCase()}{u.sessions > 0 && <i title="Signed in now" />}</span>
              <div>
                <b>{u.name || u.username}{u.self && <em>You</em>}</b>
                <span>@{u.username}</span>
                <span>{u.email || 'No email'}</span>
              </div>
            </header>
            <div className="chips">
              <span className={`tag ${isAdmin(u) ? 's-negotiation' : 's-contacted'}`}>{u.superuser ? 'Superuser' : u.role === 'admin' ? 'Admin' : 'Marketing'}</span>
              <span className={`tag ${u.active ? 'available' : 'blocked'}`}>{u.active ? 'Active' : u.used ? 'Disabled' : 'Pending'}</span>
            </div>
            <dl>
              <div><dt>Last sign-in</dt><dd title={u.last_login ? dateTime(u.last_login) : undefined}>{u.last_login ? ago(u.last_login) : 'Never'}</dd></div>
              <div><dt>Devices</dt><dd>{u.sessions}</dd></div>
            </dl>
            <footer>
              {u.superuser || u.self ? <small>Protected account</small> : (
                <div className="rowacts">
                  {!u.active && button(u.used ? 'Enable' : 'Accept', () => act(u, 'approve', {}, `${u.username} can sign in now.`), 'accept')}
                  {u.active && (u.role === 'admin'
                    ? button('Make marketing', () => act(u, 'make_marketing', {}, `${u.username} is now marketing.`))
                    : button('Make admin', () => window.confirm(`Give ${u.username} full admin access?`) && act(u, 'make_admin', {}, `${u.username} is now an admin.`)))}
                  {button('Reset password', () => { setResetting(u); setPassword(''); window.scrollTo({ top: 0, behavior: 'smooth' }) })}
                  {u.sessions > 0 && button('Sign out', () => act(u, 'sign_out', {}, `${u.username} signed out of all devices.`))}
                  {u.active && button('Disable', () => window.confirm(`Disable ${u.username}? They will be signed out.`) && act(u, 'disable', {}, `${u.username} disabled.`), 'cancel')}
                </div>
              )}
            </footer>
          </article>
        ))}
      </div>
      {shown.length === 0 && <div className="card" style={{ textAlign: 'center', padding: 36 }}><p className="empty">{users.length ? 'No account matches your search.' : 'Nobody is signed in.'}</p></div>}
    </>
  )
}

function NewAccount({ onCancel, onDone }) {
  const f = useForm({ full_name: '', username: '', email: '', password: '', role: 'marketing' })
  const submit = f.submit(async (v) => { await api('users', { ...v, action: 'create' }); onDone(v.username) })
  const fields = [['full_name', 'Full name', 'text'], ['username', 'Username', 'text'], ['email', 'Email', 'email'], ['password', 'Password', 'password']]
  return (
    <form className="card" onSubmit={submit} style={{ maxWidth: 520 }}>
      <h3>Create account</h3>
      <ErrorBox text={f.message} />
      {fields.map(([name, label, type]) => (
        <Field key={name} label={label} error={f.errors[name]}><input {...f.bind(name)} type={type} autoComplete={type === 'password' ? 'new-password' : 'off'} required /></Field>
      ))}
      <Field label="Role"><select {...f.bind('role')}><option value="marketing">Marketing</option><option value="admin">Admin (full access)</option></select></Field>
      <button disabled={f.busy}>Create account</button> <button type="button" className="btn alt" onClick={onCancel}>Cancel</button>
    </form>
  )
}

/** Events arrive newest first; group neighbours that share a calendar day. */
function byDay(events) {
  const days = []
  for (const e of events) {
    const label = longDay(e.at)
    if (days.at(-1)?.label !== label) days.push({ label, events: [] })
    days.at(-1).events.push(e)
  }
  return days
}

function Activity() {
  const [kind, setKind] = useState('')
  const [q, setQ] = useState('')
  const state = useApi(`login-activity?${new URLSearchParams({ kind, q })}`)
  return (
    <>
      <div className="filters">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search username or detail" aria-label="Search activity" />
        <div className="pills">
          {[['', 'All'], ['login', 'Signed in'], ['failed', 'Failed'], ['logout', 'Signed out'], ['signup', 'Requests'], ['change', 'Changes']].map(([k, label]) => (
            <button type="button" key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{label}</button>
          ))}
        </div>
        <button type="button" className="btn alt" onClick={state.reload}>Refresh</button>
      </div>
      <Loaded {...state}>{({ events, count }) => (
        <div className="card">
          {byDay(events).map((d) => (
            <section className="logday" key={d.label}>
              <h4>{d.label}</h4>
              {d.events.map((e) => {
                const [icon, tone] = KINDS[e.kind] || KINDS.change
                return (
                  <div className="logrow" key={e.id}>
                    <span className={`dot ${tone}`}><Icon name={icon} /></span>
                    <div><b>{e.username}</b> <span>{e.label}</span>{e.detail && <p>{e.detail}</p>}</div>
                    <small>{dateTime(e.at)}<br />{[e.device, e.ip].filter(Boolean).join(' · ')}</small>
                  </div>
                )
              })}
            </section>
          ))}
          {events.length === 0 && <p className="empty">Nothing recorded yet.</p>}
          {count > events.length && <p className="empty">Showing the latest {events.length} of {count}.</p>}
        </div>
      )}</Loaded>
    </>
  )
}
