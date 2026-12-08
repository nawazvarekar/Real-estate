import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { api, useApi } from '../api'
import { ErrorBox, Field, Icon, Loaded, PageHead, useForm, useSession, useTitle } from '../ui'

const PERSONAL = [['profile', 'My profile', 'leads', 'Name, email, password'], ['appearance', 'Appearance', 'spark', 'Light or dark']]
const BUSINESS = [['company', 'Company', 'build', 'Contact details'], ['payments', 'Payment plan', 'flag', 'Stages for new bookings'],
  ['charges', 'Charges and loan', 'home', 'GST, stamp duty, EMI'], ['calling', 'AI calling', 'phone', 'Hours and attempts'], ['access', 'Access', 'key', 'Account requests']]
const PLAN_COLORS = ['#1d3a66', '#c9a45c', '#1f9d6b', '#e0612b', '#7c5cd6', '#0ea5a8', '#e0a03a', '#2563a8', '#d9534f', '#64748b']

export default function Settings() {
  useTitle('Settings')
  const { admin } = useSession()
  const tabs = admin ? [...PERSONAL, ...BUSINESS] : PERSONAL
  const [params, setParams] = useSearchParams()
  const tab = tabs.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'profile'
  return (
    <>
      <PageHead eyebrow="Preferences" title="Settings" sub={admin ? 'Your account and how the business runs.' : 'Your account and display.'} />
      <div className="settings">
        <nav className="set-nav card" role="tablist" aria-label="Settings sections">
          {tabs.map(([key, label, icon, hint]) => (
            <button type="button" role="tab" aria-selected={tab === key} key={key} className={tab === key ? 'on' : ''}
              onClick={() => setParams({ tab: key }, { replace: true })}>
              <i><Icon name={icon} /></i><span><b>{label}</b><small>{hint}</small></span>
            </button>
          ))}
        </nav>
        <div className="set-body fade" key={tab}>
          {tab === 'profile' && <Profile />}
          {tab === 'appearance' && <Appearance />}
          {BUSINESS.some(([k]) => k === tab) && <Business tab={tab} />}
        </div>
      </div>
    </>
  )
}

function Profile() {
  const state = useApi('profile')
  return <Loaded {...state}>{(data) => <ProfileForm data={data} />}</Loaded>
}

function ProfileForm({ data }) {
  const { refresh } = useSession()
  const [saved, setSaved] = useState(false)
  const f = useForm({ name: data.name, email: data.email })
  const submit = f.submit(async (v) => {
    setSaved(false)
    await api('profile', v)
    await refresh()
    setSaved(true)
  })
  return (
    <div className="card">
      <div className="hero-banner who">
        <span className="bigav">{(f.values.name || data.username).slice(0, 1).toUpperCase()}</span>
        <div><h2>{f.values.name || data.username}</h2><p>Username <b>{data.username}</b></p><span className="tag s-negotiation">{data.role}</span></div>
      </div>
      <ErrorBox text={f.message} />
      {saved && <div className="msg">Profile saved.</div>}
      <form onSubmit={submit}>
        <Field label="Full name"><input {...f.bind('name')} /></Field>
        <Field label="Email"><input {...f.bind('email')} type="email" required /></Field>
        <button disabled={f.busy}>Save profile</button> <Link className="btn alt" to="/password-change">Change password</Link>
      </form>
    </div>
  )
}

function Appearance() {
  const [theme, setTheme] = useState(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light')
  const choose = (value) => {
    document.documentElement.dataset.theme = value
    localStorage.setItem('theme', value)
    setTheme(value)
  }
  return (
    <div className="themes">
      {[['light', 'Light'], ['dark', 'Dark']].map(([key, label]) => (
        <button type="button" key={key} className={theme === key ? `on ${key}` : key} onClick={() => choose(key)}>
          <span /><b>{label}</b><small>{theme === key ? 'In use' : 'Click to use'}</small>
        </button>
      ))}
    </div>
  )
}

function Business({ tab }) {
  const state = useApi('settings')
  // keyed by tab so each section starts from what is saved
  return <Loaded {...state}>{(d) => <Section key={tab} tab={tab} settings={d.settings} reload={state.reload} />}</Loaded>
}

const FIELDS = {
  company: ['company_name', 'company_address', 'company_phone', 'company_email', 'company_website'],
  payments: ['payment_plan'],
  charges: ['gst_residential', 'gst_commercial', 'stamp_duty', 'registration_fee', 'loan_rate', 'loan_down', 'loan_years'],
  calling: ['call_start_hour', 'call_end_hour', 'max_attempts'],
  access: ['signup_open'],
}
const LABELS = {
  company_name: 'Company name', company_address: 'Office address', company_phone: 'Sales phone', company_email: 'Sales email', company_website: 'Website',
  gst_residential: 'GST on homes under construction (%)', gst_commercial: 'GST on shops and offices (%)', stamp_duty: 'Stamp duty (%)',
  registration_fee: 'Registration fee (₹)', loan_rate: 'Home loan interest (% a year)', loan_down: 'Down payment (%)', loan_years: 'Loan period (years)',
  call_start_hour: 'Calls start at (hour, 9 to 21)', call_end_hour: 'Calls stop at (hour, 9 to 21)', max_attempts: 'Most attempts per lead (1 to 5)',
}
const HELP = {
  company: 'Shown in the app header, brochures, cost sheets, emails and the AI’s greeting.',
  payments: 'Used for new bookings. Existing bookings keep their schedule.',
  charges: 'Starting values on cost sheets. Confirm tax rates with your accountant.',
  calling: 'Attempt limits apply now. Calling hours apply to real phone calls; practice calls run at any time.',
  access: 'Controls who can ask for an account.',
}

function Section({ tab, settings, reload }) {
  const { refresh } = useSession()
  const [saved, setSaved] = useState(false)
  const f = useForm(Object.fromEntries(FIELDS[tab].map((k) => [k, settings[k]])))
  const submit = f.submit(async (v) => {
    setSaved(false)
    await api('settings', v)
    await refresh()
    reload()
    setSaved(true)
  })
  return (
    <div className="card">
      <div className="set-head">
        <i><Icon name={BUSINESS.find(([k]) => k === tab)[2]} /></i>
        <div><h3>{BUSINESS.find(([k]) => k === tab)[1]}</h3><p>{HELP[tab]}</p></div>
      </div>
      {tab === 'company' && <CompanyPreview v={f.values} />}
      {tab === 'calling' && <CallingHours v={f.values} />}
      <ErrorBox text={f.message} />
      {saved && <div className="msg">Settings saved.</div>}
      <form onSubmit={submit} noValidate>
        {tab === 'payments' && <PlanEditor plan={f.values.payment_plan} onChange={(payment_plan) => { setSaved(false); f.setValues({ payment_plan }) }} />}
        {tab === 'access' && <label className="switch"><input {...f.check('signup_open')} /> Allow people to request an account from the login page</label>}
        {tab !== 'payments' && tab !== 'access' && (
          <div className="set-fields">
            {FIELDS[tab].map((key) => (
              <div key={key}><Field label={LABELS[key]}><input {...f.bind(key)} type={tab === 'company' ? 'text' : 'number'} step="any" /></Field></div>
            ))}
          </div>
        )}
        <button disabled={f.busy}>Save settings</button>
      </form>
    </div>
  )
}

/** Live preview of the details as typed, before saving. */
function CompanyPreview({ v }) {
  return (
    <div className="hero-banner preview">
      <div className="eyebrow">Preview</div>
      <h2>{v.company_name || 'Company name'}</h2>
      <p>{v.company_address || 'Office address'}</p>
      <p>{[v.company_phone, v.company_email, v.company_website].filter(Boolean).join(' · ')}</p>
    </div>
  )
}

/** The calling window drawn across a 24 hour day. */
function CallingHours({ v }) {
  const start = Number(v.call_start_hour)
  const end = Number(v.call_end_hour)
  const valid = start >= 0 && end <= 24 && end > start
  return (
    <div className="hours">
      <div className="day-bar">{valid && <i style={{ left: `${(start * 100) / 24}%`, width: `${((end - start) * 100) / 24}%` }} />}</div>
      <div className="marks"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>24:00</span></div>
      <p>{valid ? <>Calling window <b>{start}:00 to {end}:00</b> · up to <b>{v.max_attempts || 0}</b> attempts per lead</> : 'Enter a start hour earlier than the stop hour.'}</p>
    </div>
  )
}

function PlanEditor({ plan, onChange }) {
  const total = Math.round(plan.reduce((sum, s) => sum + (Number(s.percent) || 0), 0) * 100) / 100
  const set = (i, key, value) => onChange(plan.map((row, n) => (n === i ? { ...row, [key]: value } : row)))
  return (
    <>
      <div className="plan-bar">
        {plan.map((s, i) => Number(s.percent) > 0 && (
          <i key={i} title={`${s.label || `Stage ${i + 1}`}: ${s.percent}%`} style={{ width: `${(Number(s.percent) * 100) / Math.max(total, 100)}%`, background: PLAN_COLORS[i % PLAN_COLORS.length] }}>
            {Number(s.percent) >= 8 && `${s.percent}%`}
          </i>
        ))}
      </div>
      <table className="plan">
        <thead><tr><th>Stage</th><th>Percent</th><th>Days after booking</th><th /></tr></thead>
        <tbody>
          {plan.map((s, i) => (
            <tr key={i}>
              <td><input value={s.label} aria-label={`Stage ${i + 1} name`} onChange={(e) => set(i, 'label', e.target.value)} /></td>
              <td><input type="number" value={s.percent} aria-label={`Stage ${i + 1} percent`} onChange={(e) => set(i, 'percent', e.target.value)} /></td>
              <td><input type="number" value={s.days} aria-label={`Stage ${i + 1} days`} onChange={(e) => set(i, 'days', e.target.value)} /></td>
              <td>{plan.length > 1 && <button type="button" className="small cancel" onClick={() => onChange(plan.filter((_, n) => n !== i))}>Remove</button>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="plan-foot">
        {plan.length < 10 && <button type="button" className="small btn alt" onClick={() => onChange([...plan, { label: '', percent: 0, days: Number(plan[plan.length - 1].days) || 0 }])}>+ Add stage</button>}
        <span className={`tag ${total === 100 ? 'available' : 's-lost'}`}>Total {total}%</span>
      </div>
    </>
  )
}
