/** What the page does beside being read. Without this file everything is there and can be read. */
import { layLine, drawSway, type Piece } from './line.ts'
import { onHand } from './hand.ts'
import { touch } from './touch.ts'

const calm = matchMedia('(prefers-reduced-motion: reduce)'), posed = new URLSearchParams(location.search).get('pose')

/** A row of words with one thing behind each. */
function tabs(box: HTMLElement) {
  const all = [...box.querySelectorAll<HTMLElement>('[data-page]')], row = document.createElement('div')
  row.className = 'seg'
  row.setAttribute('role', 'tablist')
  row.setAttribute('aria-label', box.dataset.tabs!)
  const keys = all.map((f) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.textContent = f.dataset.page!
    b.id = `tab-${f.id}`
    b.setAttribute('role', 'tab')
    b.setAttribute('aria-controls', f.id)
    f.setAttribute('role', 'tabpanel')
    f.setAttribute('aria-labelledby', b.id)
    row.append(b)
    return b
  })
  const show = (i: number, focus = false) => {
    all.forEach((f, k) => { f.hidden = k !== i })
    keys.forEach((b, k) => { b.setAttribute('aria-selected', String(k === i)); b.tabIndex = k === i ? 0 : -1 })
    if (focus) keys[i].focus()
  }
  keys.forEach((b, i) => { b.onclick = () => show(i) })
  row.onkeydown = (e) => {
    const i = keys.indexOf(document.activeElement as HTMLButtonElement), to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: keys.length - 1 }[e.key]
    if (to === undefined || i < 0) return
    e.preventDefault()
    show((to + keys.length) % keys.length, true)
  }
  box.querySelector('.tabs-here')!.replaceWith(row)
  show(0)
}

/** Measures the line again whenever the page has another height or width, and tells who moves it. */
function line() {
  let pieces: Piece[] = [], told: ((p: Piece[]) => void) | null = null, width = 0, height = 0, due = 0
  const lay = () => {
    due = 0
    const w = document.documentElement.clientWidth, h = document.body.offsetHeight
    if (w === width && h === height) return
    width = w
    height = h
    pieces = layLine()
    told?.(pieces)
  }
  new ResizeObserver(() => { due ||= requestAnimationFrame(lay) }).observe(document.body)
  void document.fonts.ready.then(() => { width = 0; lay() })
  lay()
  onHand(() => { if (!told) for (const p of pieces) if (p.sway) drawSway(p.sway, 0.1) })
  return (f: ((p: Piece[]) => void) | null) => { told = f; if (f) f(pieces); else { width = 0; lay() } }
}

if (posed) void import('./pose.ts').then((m) => m.pose(posed))
else {
  for (const t of document.querySelectorAll<HTMLElement>('[data-tabs]')) tabs(t)
  touch()
  // The way into the studio stays in the head as soon as the large one has left the screen.
  const ways = new Set<Element>()
  const away = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) ways.add(e.target); else ways.delete(e.target); document.documentElement.classList.toggle('away', !ways.size) })
  for (const w of document.querySelectorAll('.go-in')) away.observe(w)
  // The place where the reader is, in the head.
  const marks = new Map([...document.querySelectorAll<HTMLAnchorElement>('.stations a')].map((a) => [document.querySelector(a.hash)!, a]))
  const here = new IntersectionObserver((all) => { for (const e of all) if (e.isIntersecting) marks.get(e.target)!.setAttribute('aria-current', 'true'); else marks.get(e.target)!.removeAttribute('aria-current') }, { rootMargin: '-55% 0px -45% 0px' })
  for (const s of marks.keys()) here.observe(s)
  const follow = line()
  // The moving part is large, so it is only asked for where it is wanted.
  const move = () => { if (!calm.matches) void import('./motion.ts').then((m) => m.start(follow)).catch((e) => console.info('The page stays still:', e instanceof Error ? e.message : e)) }
  move()
  calm.addEventListener('change', move)
}
