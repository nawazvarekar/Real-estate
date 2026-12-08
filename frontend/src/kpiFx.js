/** Cards and tiles follow the mouse: --mx/--my place the glow, --rx/--ry tilt the card. */
const CARDS = '.kpi, .card, .stat, .stage-strip a, .lead-tiles button, .status-tiles > *, .colm, .tile, .showcase a, .figs > *, .figures > div, .brief > div, .units4 > a, .hero-banner, .dashboard-hero, .brochure .configs > div, .lc, .tile, .person dl div, .price-box, .highlights div, .amenities figure, .types button, .themes button, .cover-hero, .drop-zone, .doc-grid label, .lead-preview dl div, .note-strip, .tl.rich .ev, .brochure .facts div, .brochure .amen div, .brochure .why li, .brochure section.visit, .brochure .gallery > *, .hero li, .msg, .admin-panel .tabs, .schedule li, .plan-bar'
const still = window.matchMedia?.('(prefers-reduced-motion: reduce)')

function reset(card) {
  for (const name of ['--mx', '--my', '--rx', '--ry']) card.style.removeProperty(name)
}

document.addEventListener('pointermove', (e) => {
  const card = e.target.closest?.(CARDS)
  if (!card || e.pointerType !== 'mouse' || still?.matches) return
  const box = card.getBoundingClientRect()
  const x = (e.clientX - box.left) / box.width
  const y = (e.clientY - box.top) / box.height
  card.style.setProperty('--mx', `${x * 100}%`)
  card.style.setProperty('--my', `${y * 100}%`)
  card.style.setProperty('--rx', `${(0.5 - y) * 16}deg`)
  card.style.setProperty('--ry', `${(x - 0.5) * 16}deg`)
}, { passive: true })

document.addEventListener('pointerout', (e) => {
  const card = e.target.closest?.(CARDS)
  if (card && !card.contains(e.relatedTarget)) reset(card)
}, { passive: true })
