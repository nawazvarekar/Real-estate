// Project covers and amenity photos. Files are in public/photos (sources listed in CREDITS.txt).
// They are representative stock photos. To use your own, replace a file with the same name.

const COVERS = {
  'Wow Heights': 'heights', 'Wow Greens': 'greens', 'Wow Plaza': 'plaza', 'Wow Sea View': 'seaview',
  'Wow Enclave': 'enclave', 'Wow Residency': 'residency', 'Wow Meadows': 'meadows', 'Wow Business Park': 'business',
}
const SPARE = Object.values(COVERS)

export const PHOTO_NOTE = 'Photos are representative stock images, not of the actual project.'

/** Cover photo of a project. Projects added later borrow one of the spare covers. */
export function Scene({ project }) {
  const name = COVERS[project.name] || SPARE[project.id % SPARE.length]
  return <img className="scene" src={`/photos/cover-${name}.jpg`} alt="" />
}
const MATCH = [
  [/pool|swim/, 'pool'], [/gym|fitness/, 'gym'], [/spa|sauna/, 'spa'], [/amphi/, 'amphi'], [/theatre|cinema/, 'theatre'],
  [/club/, 'club'], [/conference|meeting/, 'conference'], [/lounge/, 'lounge'], [/food|cafe/, 'food'], [/lift|elevator/, 'lift'],
  [/play area|kids|children/, 'play'], [/ev charg/, 'ev'], [/parking/, 'parking'], [/security|cctv/, 'security'], [/power/, 'power'],
  [/jogging|walking/, 'track'], [/cycl/, 'cycle'], [/indoor/, 'indoor'], [/court|sports/, 'court'], [/senior/, 'senior'],
  [/temple|mandir/, 'temple'], [/yoga|meditation/, 'yoga'], [/library|reading/, 'library'], [/garden|park/, 'garden'],
]

export const amenityList = (text) => text.split(',').map((a) => a.trim()).filter(Boolean)

export function AmenityArt({ name }) {
  const key = MATCH.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] || 'garden'
  return <img src={`/photos/${key}.jpg`} alt={name} />
}

export function Amenities({ text }) {
  return (
    <div className="amenities">
      {amenityList(text).map((name) => (
        <figure key={name}><div className="pic"><AmenityArt name={name} /></div><figcaption>{name}</figcaption></figure>
      ))}
    </div>
  )
}
