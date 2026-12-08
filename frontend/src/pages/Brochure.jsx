import { useParams } from 'react-router-dom'
import { priceLabel, useApi } from '../api'
import { Loaded, useSession, useTitle } from '../ui'
import { Amenities, PHOTO_NOTE, Scene } from '../art'

const ORDER = ['1bhk', '2bhk', '3bhk', 'duplex', 'shop', 'office']
const HOMES = ['1bhk', '2bhk', '3bhk', 'duplex']
const FLAT = [['living', 'Living room'], ['dining', 'Dining area'], ['kitchen', 'Kitchen'], ['bedroom', 'Bedroom'], ['bathroom', 'Bathroom']]

function Gallery({ title, photos }) {
  return (
    <section>
      <h2>{title}</h2>
      <div className={`gallery n${photos.length}`}>
        {photos.map(([key, label]) => (
          <figure key={key}><img src={`/photos/flat-${key}.jpg`} alt={`Sample ${label.toLowerCase()}`} /><figcaption>{label}</figcaption></figure>
        ))}
      </div>
      <p className="note">Sample interiors for illustration only. Not the actual unit; furniture and fittings are not included.</p>
    </section>
  )
}

/** One row per unit type, worked out from the live inventory. */
function configurations(units) {
  return ORDER.map((type) => {
    const list = units.filter((u) => u.type === type)
    if (!list.length) return null
    const areas = list.map((u) => u.carpet)
    const open = list.filter((u) => u.status === 'available')
    const [min, max] = [Math.min(...areas), Math.max(...areas)]
    return {
      type,
      label: list[0].type_label,
      area: min === max ? `${min}` : `${min} – ${max}`,
      price: open.length ? Math.min(...open.map((u) => u.price)) : null,
      available: open.length,
    }
  }).filter(Boolean)
}

export default function Brochure() {
  const { id } = useParams()
  const state = useApi(`projects/${id}`)
  useTitle(state.data ? `${state.data.project.name} brochure` : 'Brochure')
  return <Loaded {...state}>{(d) => <Sheet {...d} />}</Loaded>
}

function Sheet({ project, units }) {
  const { company, contact, user } = useSession()
  const rows = configurations(units)
  const has = (type) => rows.some((r) => r.type === type)
  const commercial = [['shop', 'Shop'], ['office', 'Office']].filter(([type]) => has(type))
  const towers = new Set(units.map((u) => u.tower).filter(Boolean)).size
  const possession = project.status === 'ready' ? 'Ready to move'
    : project.possession ? new Date(project.possession).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) : 'To be announced'
  return (
    <>
      <div className="noprint brochure-bar" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn gold" onClick={() => window.print()}>Download / print PDF</button>
      </div>
      <article className="brochure rich">
        <header>
          <Scene project={project} />
          <div className="cover">
            <div className="by">{company}</div>
            <h1>{project.name}</h1>
            <p>{project.location}</p>
            <div className="chips">{rows.map((r) => <span key={r.type}>{r.label}</span>)}</div>
          </div>
        </header>

        <section className="facts">
          <div><span>Starting price</span><b>{priceLabel(project.price_from)}</b></div>
          <div><span>Possession</span><b>{possession}</b></div>
          <div><span>RERA no.</span><b>{project.rera || '-'}</b></div>
          <div><span>Status</span><b>{project.status_label}</b></div>
          <div><span>Towers</span><b>{towers || '-'}</b></div>
          <div><span>Total units</span><b>{units.length}</b></div>
        </section>

        {project.highlights.length > 0 && (
          <section><h2>Why {project.name}</h2>
            <ol className="why">{project.highlights.map((h, i) => <li key={h}><i>{String(i + 1).padStart(2, '0')}</i>{h}</li>)}</ol></section>
        )}

        <section><h2>Homes and spaces</h2>
          <div className="configs">
            {rows.map((r) => (
              <div key={r.type} className={r.available ? '' : 'gone'}>
                <b>{r.label}</b>
                <span>{r.area} sq ft carpet</span>
                <em>{r.price ? priceLabel(r.price) : '-'}</em>
                <small>{r.available ? `onwards · ${r.available} available` : 'Sold out'}</small>
              </div>
            ))}
          </div>
        </section>

        {HOMES.some(has) && <Gallery title="Inside a sample flat" photos={FLAT} />}
        {commercial.length > 0 && <Gallery title="Sample commercial spaces" photos={commercial} />}

        {project.amenities && (
          <section><h2>Amenities</h2><Amenities text={project.amenities} /><p className="note">{PHOTO_NOTE}</p></section>
        )}

        <section className="visit">
          <div>
            <h3>Come and see {project.name}</h3>
            <p>Book a site visit with {user.name}{contact?.phone ? ` on ${contact.phone}` : ''}.</p>
          </div>
          {project.map_link && <a href={project.map_link} target="_blank" rel="noreferrer">View location map →</a>}
        </section>

        <footer>
          <div><b>{company}</b><br />Your sales advisor: {user.name}
            {contact?.address && <><br />{contact.address}</>}
            {(contact?.phone || contact?.email || contact?.website) && <><br />{[contact.phone, contact.email, contact.website].filter(Boolean).join(' · ')}</>}</div>
          <small>Sample details for demonstration. This is not an offer. Areas, prices, charges and amenities are subject to change and must be verified against RERA-registered documents.</small>
        </footer>
      </article>
    </>
  )
}
