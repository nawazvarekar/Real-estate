import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { api } from '../api'
import Legal from '../Legal'
import { ErrorBox, Field, Icon, PageHead,useForm, useSession, useTitle } from '../ui'

export function Login({ portal = 'team' }) {
  const office = portal === 'office'
  useTitle(office ? 'Admin sign in' : 'Login')
  const { company, signupOpen, refresh } = useSession()
  const f = useForm({ username: '', password: '', accept_terms: false, remember: true })
  const [doc, setDoc] = useState(null)
  const [show, setShow] = useState(false)
  const [caps, setCaps] = useState(false)
  const checkCaps = (e) => setCaps(!!e.getModifierState?.('CapsLock'))
  const submit = f.submit(async (v) => {
    await api('login', { ...v, portal })
    await refresh()
  })
  return (
    <div className="card login-card fade">
      <span className="login-mark"><Icon name="key" /></span>
      <div className="eyebrow">{office ? 'Admin portal' : 'Welcome back'}</div>
      <h2>{office ? 'Administrator sign in' : `Sign in to ${company}`}</h2>
      <p style={{ color: 'var(--muted)', margin: '0 0 22px' }}>{office ? 'For the closing team and administrators only.' : 'Use your work email or username to continue.'}</p>
      <form onSubmit={submit}>
        <ErrorBox text={f.message} />
        <label htmlFor="username">Email or username</label>
        <div className="input-icon">
          <Icon name="mail" />
          <input id="username" {...f.bind('username')} autoComplete="username" autoCapitalize="none" spellCheck="false" placeholder="name@company.com" autoFocus required />
        </div>
        <div className="label-row">
          <label htmlFor="password">Password</label>
          <Link to="/password-reset">Forgot password?</Link>
        </div>
        <div className="input-icon">
          <Icon name="key" />
          <input id="password" {...f.bind('password')} type={show ? 'text' : 'password'} autoComplete="current-password" placeholder="Your password" onKeyUp={checkCaps} onKeyDown={checkCaps} required />
          <button type="button" className="peek" aria-pressed={show} aria-label="Show password" onClick={() => setShow(!show)}>{show ? 'Hide' : 'Show'}</button>
        </div>
        {caps && <div className="err">Caps Lock is on.</div>}
        <label className="switch"><input {...f.check('remember')} /> Keep me signed in</label>
        <div className="consent">
          <input id="accept_terms" {...f.check('accept_terms')} />
          <span>
            <label htmlFor="accept_terms">I agree to the</label>{' '}
            <button type="button" className="linklike" onClick={() => setDoc('terms')}>Terms and Conditions</button> and{' '}
            <button type="button" className="linklike" onClick={() => setDoc('privacy')}>Privacy Policy</button>
          </span>
        </div>
        <button style={{ width: '100%', marginTop: 6 }} disabled={f.busy || !f.values.accept_terms}>{f.busy ? 'Signing in…' : 'Sign in →'}</button>
      </form>
      {!office && signupOpen && (
        <div className="signup-ask">
          <span>New to the team?</span>
          <Link className="btn alt" to="/signup">Request an account</Link>
        </div>
      )}
      <p className="portal-switch">
        {office ? <Link to="/login">← Team sign-in</Link> : <>Administrator? <Link to="/office/login">Sign in to the Admin portal</Link></>}
      </p>
      {doc && <Legal doc={doc} onClose={() => setDoc(null)}
        onAgree={() => { f.setValues((v) => ({ ...v, accept_terms: true })); setDoc(null) }} />}
    </div>
  )
}

export function Signup() {
  useTitle('Sign up')
  const { signupOpen } = useSession()
  const [done, setDone] = useState(false)
  const f = useForm({ full_name: '', username: '', email: '', password: '', confirm_password: '' })
  const submit = f.submit(async (v) => { await api('signup', v); setDone(true) })
  if (done) {
    return <div className="card"><h2>Request sent</h2><p>An admin has to approve it before you can log in.</p><Link className="btn" to="/login">Back to login</Link></div>
  }
  if (!signupOpen) {
    return <div className="card"><h2>Sign-up is closed</h2><p>Ask your administrator to create an account for you.</p><Link className="btn" to="/login">Back to login</Link></div>
  }
  const fields = [['full_name', 'Full name', 'text'], ['username', 'Username', 'text'], ['email', 'Email', 'email'],
    ['password', 'Password', 'password'], ['confirm_password', 'Confirm password', 'password']]
  return (
    <div className="card">
      <h2>Request an account</h2>
      <p style={{ fontSize: 14 }}>New accounts are for the marketing team and must be approved by an admin before you can log in.</p>
      <form onSubmit={submit}>
        <ErrorBox text={f.message} />
        {fields.map(([name, label, type]) => (
          <Field key={name} label={label} error={f.errors[name]}><input {...f.bind(name)} type={type} required /></Field>
        ))}
        <button style={{ width: '100%' }} disabled={f.busy}>Send request</button>
      </form>
      <p style={{ marginBottom: 0, fontSize: 14 }}>Already have an account? <Link to="/login">Login</Link></p>
    </div>
  )
}

export function ForgotPassword() {
  useTitle('Forgot password')
  const [sent, setSent] = useState(false)
  const f = useForm({ email: '' })
  const submit = f.submit(async (v) => { await api('password-reset', v); setSent(true) })
  if (sent) {
    return (
      <div className="card"><h2>Check your email</h2>
        <p>If an active account uses that address, a reset link has been created. If no email arrives, ask your administrator to reset your password.</p>
        <Link className="btn" to="/login">Back to login</Link></div>
    )
  }
  return (
    <div className="card">
      <h2>Forgot password</h2>
      <p>Enter your account email and we will send a reset link.</p>
      <form onSubmit={submit}>
        <ErrorBox text={f.message} />
        <Field label="Email" error={f.errors.email}><input {...f.bind('email')} type="email" required autoFocus /></Field>
        <button style={{ width: '100%' }} disabled={f.busy}>Send reset link</button>
      </form>
      <p><Link to="/login">Back to login</Link></p>
    </div>
  )
}

export function ResetPassword() {
  useTitle('Reset password')
  const { uid, token } = useParams()
  const [done, setDone] = useState(false)
  const f = useForm({ new_password1: '', new_password2: '' })
  const submit = f.submit(async (v) => { await api('password-reset/confirm', { ...v, uid, token }); setDone(true) })
  if (done) return <div className="card"><h2>Password changed</h2><Link className="btn" to="/login">Sign in</Link></div>
  return (
    <div className="card">
      <h2>Choose a new password</h2>
      <form onSubmit={submit}>
        <ErrorBox text={f.message} />
        <Field label="New password" error={f.errors.new_password1}><input {...f.bind('new_password1')} type="password" required /></Field>
        <Field label="Confirm new password" error={f.errors.new_password2}><input {...f.bind('new_password2')} type="password" required /></Field>
        <button style={{ width: '100%' }} disabled={f.busy}>Save password</button>
      </form>
    </div>
  )
}

export function ChangePassword() {
  useTitle('Change password')
  const navigate = useNavigate()
  const f = useForm({ old_password: '', new_password1: '', new_password2: '' })
  const submit = f.submit(async (v) => {
    await api('password-change', v)
    navigate('/', { state: { msg: 'Password changed.' } })
  })
  const [show, setShow] = useState(false)
  const next = f.values.new_password1
  const again = f.values.new_password2
  const checks = [
    ['At least 8 characters', next.length >= 8],
    ['Not only numbers', next.length > 0 && !/^\d+$/.test(next)],
    ['Upper and lower case letters', /[a-z]/.test(next) && /[A-Z]/.test(next)],
    ['A number or symbol', /[^A-Za-z]/.test(next)],
  ]
  const score = next ? checks.filter(([, ok]) => ok).length + (next.length >= 12 ? 1 : 0) : 0
  const strength = !next ? '' : next.length < 8 || score <= 2 ? 'Weak' : score <= 3 ? 'Fair' : 'Strong'
  const fields = [['old_password', 'Current password', 'current-password'], ['new_password1', 'New password', 'new-password'],
    ['new_password2', 'Confirm new password', 'new-password']]
  return (
    <>
      <PageHead eyebrow="Account" title="Change password" sub="Choose one you do not use anywhere else.">
        <Link className="btn alt" to="/settings">Back to settings</Link>
      </PageHead>
      <div className="intake-grid">
        <div className="card fade">
          <form onSubmit={submit}>
            <ErrorBox text={f.message} />
            {fields.map(([name, label, auto]) => (
              <div key={name}>
                <label htmlFor={name}>{label}</label>
                <div className="input-icon">
                  <Icon name="key" />
                  <input id={name} {...f.bind(name)} type={show ? 'text' : 'password'} autoComplete={auto} required />
                </div>
                {f.errors[name] && <div className="err">{f.errors[name].join(' ')}</div>}
                {name === 'new_password1' && strength && (
                  <div className={`meter ${strength.toLowerCase()}`}><div><i /><i /><i /></div><span>{strength}</span></div>
                )}
              </div>
            ))}
            {again && <p className={`match ${again === next ? 'yes' : 'no'}`}>{again === next ? '✓ Passwords match' : 'Passwords do not match yet'}</p>}
            <label className="switch"><input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} /> Show passwords</label>
            <button disabled={f.busy}>{f.busy ? 'Saving…' : 'Change password'}</button>
          </form>
        </div>
        <aside className="hero-banner pw-tips fade">
          <span className="call-av"><Icon name="users" /></span>
          <h2>Strong password</h2>
          <ul>
            {checks.map(([label, ok]) => <li key={label} className={ok ? 'ok' : ''}><i>{ok ? '✓' : ''}</i>{label}</li>)}
          </ul>
          <p>Common passwords and ones close to your username are also rejected when you save.</p>
        </aside>
      </div>
    </>
  )
}
