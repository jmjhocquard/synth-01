/**
 * What moves by script takes its times and its curve from the tokens of the style sheet, so there is one place to set them.
 * Nothing waits for a movement: what it stands for has happened before it begins.
 */
const root = () => document.documentElement
/** The reader asked for less motion. */
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches
/** The last thing done was done with a key. Who works with keys repeats it often and looks elsewhere, so what it opens is there at once. */
const byKeys = () => root().dataset.by === 'keys'
/** Milliseconds of a time token. A build may write 200ms as .2s. */
const time = (name: string) => { const v = getComputedStyle(root()).getPropertyValue(name).trim(); return Number.parseFloat(v) * (v.endsWith('ms') ? 1 : 1000) || 0 }
const curve = () => getComputedStyle(root()).getPropertyValue('--ease').trim() || 'ease-out'

/** Tells the style sheet whether keys or a pointer did the last thing. Letters are notes, and playing them says nothing about it. */
export function watchHands() {
  const keys = (e: KeyboardEvent) => { if (!byKeys() && (e.ctrlKey || e.metaKey || e.altKey || e.key.length > 1 || /[ \d/?]/.test(e.key))) root().dataset.by = 'keys' }
  const hand = () => { if (byKeys()) delete root().dataset.by }
  addEventListener('keydown', keys, true)
  addEventListener('pointerdown', hand, true)
  return () => { removeEventListener('keydown', keys, true); removeEventListener('pointerdown', hand, true) }
}

/** Shows `copy` where something stood that is gone already, for the moment it takes to leave. A sheet goes back below the edge it came from. */
export function leave(copy: HTMLElement, { left, top, width, height }: DOMRect, low: boolean, into: Element = document.body) {
  if (!width || calm() || byKeys()) return
  copy.ariaHidden = 'true'
  copy.inert = true
  copy.classList.add('leaving')
  Object.assign(copy.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px` })
  into.append(copy)
  const away = () => copy.remove()
  copy.animate([{ opacity: 1, translate: '0 0' }, { opacity: low ? 1 : 0, translate: low ? '0 100%' : '0 8px' }], { duration: time(low ? '--slide' : '--up'), easing: curve(), fill: 'forwards' }).finished.then(away, away)
}
/** Lets an element glide from where it was to where it is now. Only its place: its size is new at once. */
export function glide(e: Element, was: DOMRect) {
  const b = e.getBoundingClientRect(), x = was.x - b.x, y = was.y - b.y
  if (b.width && Math.abs(x) + Math.abs(y) > 2 && !calm() && !byKeys()) e.animate([{ translate: `${x}px ${y}px` }, { translate: '0 0' }], { duration: time('--open'), easing: curve() })
}
