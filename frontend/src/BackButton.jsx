import { useLocation, useNavigate } from 'react-router-dom'

// Where Back goes when there is no earlier page (the link was opened directly). First match wins.
const PARENTS = [
  [/^\/leads\/(\d+)\/(email|book)$/, (m) => `/leads/${m[1]}`],
  [/^\/leads\/.+/, () => '/leads'],
  [/^\/calls\//, () => '/leads'],
  [/^\/inventory\/project\/(\d+)\/brochure$/, (m) => `/inventory/project/${m[1]}`],
  [/^\/inventory\/unit\/(\d+)\/cost-sheet$/, (m) => `/inventory/unit/${m[1]}`],
  [/^\/inventory\/.+/, () => '/inventory'],
  [/^\/bookings\/.+/, () => '/bookings'],
  [/^\/(signup|password-reset|reset\/)/, () => '/login'],
]

function parentOf(pathname) {
  for (const [pattern, to] of PARENTS) {
    const match = pathname.match(pattern)
    if (match) return to(match)
  }
  return '/'
}

export default function BackButton() {
  const navigate = useNavigate()
  const { pathname } = useLocation()
  if (['/', '/login', '/office/login'].includes(pathname)) return null
  // The router numbers its history entries; above zero means there is an earlier page in this app.
  const back = () => (window.history.state?.idx > 0 ? navigate(-1) : navigate(parentOf(pathname)))
  return (
    <button type="button" className="back-btn noprint" onClick={back}>
      <svg className="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M19 12H5M11 6l-6 6 6 6" /></svg>Back
    </button>
  )
}
