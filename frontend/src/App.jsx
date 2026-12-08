import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, Navigate, Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import { api } from './api'
import { Icon, Session } from './ui'
import BackButton from './BackButton'
import { Login, Signup, ForgotPassword, ResetPassword, ChangePassword } from './pages/Auth'
import Dashboard from './pages/Dashboard'
import { LeadList, LeadAdd, LeadUpload, Pipeline } from './pages/Leads'
import { LeadDetail, CallRoom, EmailDraft, NewBooking } from './pages/LeadDetail'
import { Projects, ProjectDetail, Units, UnitDetail, CostSheet } from './pages/Inventory'
import Brochure from './pages/Brochure'
import { Bookings, BookingDetail, Followups } from './pages/Closing'
import ControlPanel from './pages/ControlPanel'
import Settings from './pages/Settings'
import Requests, { isPending } from './pages/Requests'

export default function App() {
  const [state, setState] = useState(null)
  const [error, setError] = useState('')

  const refresh = useCallback(
    () => api('me').then((d) => { setState(d); setError('') }).catch((e) => setError(e.message)),
    [],
  )
  useEffect(() => {
    refresh()
    window.addEventListener('logged-out', refresh)
    return () => window.removeEventListener('logged-out', refresh)
  }, [refresh])

  const { pathname } = useLocation()
  useEffect(() => { window.scrollTo(0, 0) }, [pathname])

  if (error) return <div className="wrap"><div className="msg bad">{error}</div><button onClick={refresh}>Try again</button></div>
  if (!state) return <div className="wrap"><p className="empty">Loading…</p></div>

  const session = {
    user: state.user, company: state.company, contact: state.contact, signupOpen: state.signup_open,
    admin: state.user?.role === 'admin', refresh,
  }
  return (
    <Session.Provider value={session}>
      {state.user ? <Shell session={session} /> : <Guest session={session} />}
    </Session.Provider>
  )
}

function Brand({ company, sub = 'Sales Suite' }) {
  return (
    <Link className="brand" to="/" title="Go to dashboard">
      <div className="mark">{company.slice(0, 1)}</div><div><b>{company}</b><small>{sub}</small></div>
    </Link>
  )
}

function Guest({ session }) {
  const { pathname, search } = useLocation()
  const office = pathname.startsWith('/office')
  return (
    <div className={`auth${office ? ' office' : ''}`}>
      <section className="hero">
        <div className="slides" aria-hidden="true">
          {['seaview', 'heights', 'greens', 'plaza'].map((name, i) => (
            <img key={name} src={`/photos/cover-${name}.jpg`} alt="" style={{ animationDelay: `${i * 6}s` }} />
          ))}
        </div>
        <Brand company={session.company} sub={office ? 'Admin Portal' : undefined} />
        <div>
          <h1>From first call to <em>keys in hand.</em></h1>
          <p>One workspace for lead capture, AI-assisted outreach and closing — built for premium real estate teams.</p>
          <ul>
            <li><Icon name="spark" />AI calls in Hindi, Marathi and English</li>
            <li><Icon name="build" />Live inventory of every flat and shop</li>
            <li><Icon name="check" />No double selling, full audit trail</li>
          </ul>
        </div>
        <small>© {session.company} · Pictures are illustrative</small>
      </section>
      <section className="authr">
        <div style={{ width: '100%', maxWidth: 400 }}>
          <BackButton />
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/office/login" element={<Login key="office" portal="office" />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/password-reset" element={<ForgotPassword />} />
            <Route path="/reset/:uid/:token" element={<ResetPassword />} />
            <Route path="*" element={<Navigate to={office ? '/office/login' : '/login'} replace state={{ from: pathname + search }} />} />
          </Routes>
        </div>
      </section>
    </div>
  )
}

function toggleTheme() {
  const root = document.documentElement
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark'
  localStorage.setItem('theme', root.dataset.theme)
}

function ThemeButton() {
  return (
    <button type="button" className="workspace-icon" aria-label="Toggle color theme" title="Toggle color theme" onClick={toggleTheme}>
      <span className="theme-moon"><Icon name="moon" /></span>
      <span className="theme-sun"><Icon name="sun" /></span>
    </button>
  )
}

function Shell({ session }) {
  const { user, admin, company, refresh } = session
  const { pathname, state, key: locationKey } = useLocation()
  const navigate = useNavigate()
  const [waiting, setWaiting] = useState(0)
  const [sales, setSales] = useState(0)
  const [menuOpen, setMenuOpen] = useState(false)
  const menuButton = useRef(null)
  const mainContent = useRef(null)
  useEffect(() => { setMenuOpen(false) }, [locationKey])
  useEffect(() => {
    if (!admin) return undefined
    const load = () => {
      api('users').then((d) => setWaiting(d.users.filter(isPending).length)).catch(() => {})
      api('sales-requests').then((d) => setSales(d.pending)).catch(() => {})
    }
    load()
    window.addEventListener('requests-changed', load)
    return () => window.removeEventListener('requests-changed', load)
  }, [admin, pathname])
  const badge = waiting > 0 && <em className="badge-n">{waiting}</em>
  const logout = async () => {
    await api('logout', {}).catch(() => {})
    navigate(admin ? '/office/login' : '/login')
    refresh()
  }

  const on = (...prefixes) => prefixes.some((p) => (p === '/' ? pathname === '/' : pathname.startsWith(p))) ? 'on' : ''
  const leadsOn = on('/leads', '/calls') && !['/leads/add', '/leads/upload'].includes(pathname) ? 'on' : ''
  const item = (to, icon, label, cls, count) => (
    <Link to={to} className={cls} aria-current={cls ? 'page' : undefined}>
      <Icon name={icon} /><span>{label}</span>{count}
    </Link>
  )
  const closeMenu = (event) => {
    if (!menuOpen || event.key !== 'Escape') return
    setMenuOpen(false)
    menuButton.current?.focus()
  }

  return (
    <div className={`shell workspace${admin ? ' office' : ''}`} onKeyDown={closeMenu}>
      <a className="skip-content" href="#main-content" onClick={(event) => {
        event.preventDefault()
        setMenuOpen(false)
        mainContent.current?.focus()
      }}>Skip to content</a>
      <header className="top workspace-mobile">
        <Brand company={company} sub={admin ? 'Admin Portal' : undefined} />
        <ThemeButton />
        <button ref={menuButton} type="button" className="workspace-icon" aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen} aria-controls="workspace-sidebar" onClick={() => setMenuOpen(!menuOpen)}>
          <Icon name={menuOpen ? 'close' : 'menu'} />
          {waiting + sales > 0 && <span className="menu-indicator" aria-hidden="true" />}
        </button>
      </header>
      <aside id="workspace-sidebar" className={`side${menuOpen ? ' menu-open' : ''}`}>
        <Brand company={company} sub={admin ? 'Admin Portal' : undefined} />
        <nav className="nav" aria-label="Workspace" onClick={(event) => {
          if (menuOpen && event.target.closest('a') && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
            mainContent.current?.focus({ preventScroll: true })
          }
        }}>
          <div className="lbl">Workspace</div>
          {item('/', 'home', 'Dashboard', on('/'))}
          {item('/inventory', 'build', 'Inventory', on('/inventory'))}
          {item('/leads', 'leads', 'Leads', leadsOn)}
          {item('/pipeline', 'flag', 'Pipeline', on('/pipeline'))}
          {item('/leads/add', 'plus', 'Add Lead', on('/leads/add', '/leads/upload'))}
          {admin && <>
            <div className="lbl">Closing</div>
            {item('/followups', 'phone', 'Follow-ups', on('/followups'))}
            {item('/bookings', 'check', 'Bookings', on('/bookings'))}
            <div className="lbl">Administration</div>
            {item('/requests', 'check', 'Requests', on('/requests'), badge)}
            {item('/control', 'users', 'Admin Panel', on('/control'), sales > 0 && <em className="badge-n">{sales}</em>)}
            {user.is_staff && <a href="/admin/"><Icon name="build" />Manage Data</a>}
          </>}
          <div className="lbl">Account</div>
          {item('/settings', 'gear', 'Settings', on('/settings', '/password-change'))}
        </nav>
        <div className="me">
          <div className="av">{user.username.slice(0, 1).toUpperCase()}</div>
          <div><b>{user.name}</b><small>{admin ? 'Closing team' : 'Marketing'}</small></div>
          <button type="button" aria-label="Log out" title="Log out" onClick={logout}><Icon name="out" /></button>
        </div>
      </aside>

      <div className="main">
        <header className="workspace-tools">
          <div className="workspace-tools-inner">
            <span>{admin ? 'Admin workspace' : 'Sales workspace'}</span>
            <ThemeButton />
          </div>
        </header>
        <main id="main-content" className="wrap" tabIndex={-1} ref={mainContent}>
          <BackButton />
          {state?.msg && <div className="msg">{state.msg}</div>}
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/leads" element={<LeadList />} />
            <Route path="/leads/add" element={<LeadAdd />} />
            <Route path="/leads/upload" element={<LeadUpload />} />
            <Route path="/leads/:id" element={<LeadDetail />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/inventory" element={<Projects />} />
            <Route path="/inventory/project/:id" element={<ProjectDetail />} />
            <Route path="/inventory/units" element={<Units />} />
            <Route path="/inventory/project/:id/brochure" element={<Brochure />} />
            <Route path="/inventory/unit/:id" element={<UnitDetail />} />
            <Route path="/inventory/unit/:id/cost-sheet" element={<CostSheet />} />
            <Route path="/password-change" element={<ChangePassword />} />
            <Route path="/settings" element={<Settings />} />
            {admin && <>
              <Route path="/leads/:id/email" element={<EmailDraft />} />
              <Route path="/leads/:id/book" element={<NewBooking />} />
              <Route path="/calls/:id" element={<CallRoom />} />
              <Route path="/bookings" element={<Bookings />} />
              <Route path="/bookings/:id" element={<BookingDetail />} />
              <Route path="/followups" element={<Followups />} />
              <Route path="/control" element={<ControlPanel />} />
              <Route path="/users" element={<Navigate to="/control" replace />} />
              <Route path="/requests" element={<Requests />} />
            </>}
            <Route path="/login" element={<Navigate to={state?.from || '/'} replace />} />
            <Route path="/office/login" element={<Navigate to={state?.from || '/'} replace />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>

      <nav className="bottom" aria-label="Quick navigation">
        {item('/', 'home', 'Home', on('/'))}
        {item('/inventory', 'build', 'Inventory', on('/inventory'))}
        {item('/leads', 'leads', 'Leads', leadsOn)}
        {item('/pipeline', 'flag', 'Board', on('/pipeline'))}
        {item('/leads/add', 'plus', 'Add', on('/leads/add', '/leads/upload'))}
        {admin && item('/control', 'users', 'Admin', on('/control', '/requests'), waiting + sales > 0 && <em className="badge-n">{waiting + sales}</em>)}
      </nav>
    </div>
  )
}
