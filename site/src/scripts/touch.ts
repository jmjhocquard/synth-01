import { paramById } from '../../../src/spec/instrument.ts'
import { formatValue, fromNorm } from '../../../src/spec/values.ts'
import { classic, response } from '../../../src/ui/graphs.ts'
import { arc, turned } from './dial.ts'
import { SLOW, hand, touched } from './hand.ts'
import type { Run, sound as Sound } from './sound.ts'

/**
 * What can be touched on the page: keys, steps, a wave, the filter, a slow oscillator, the effects, the mix and a song. All of it is heard
 * from the engine of the studio. Nothing sounds before a press, and the engine is not loaded before it.
 */
const all = <T extends Element = HTMLElement>(q: string, in_: ParentNode = document) => [...in_.querySelectorAll<T>(q)]
const one = <T extends Element = HTMLElement>(q: string, in_: ParentNode = document) => in_.querySelector<T>(q)
const param = (id: string) => paramById.get(id)!

let engine: typeof Sound | null = null, wanted = 0
/** Brings the engine, then does what was asked, unless something newer was asked meanwhile. */
async function heard(then: (s: typeof Sound) => void, always = false) {
  const mine = ++wanted
  try {
    if (!engine) { engine = (await import('./sound.ts')).sound; engine.onMeter = meter; settle() }
    await engine.start()
    say('')
    if (always || mine === wanted) then(engine)
  } catch (e) {
    console.info('No sound:', e instanceof Error ? e.message : e)
    say('This browser did not start the sound. The studio can find out why: open its menu and choose “I hear nothing”.')
  }
}
const say = (t: string) => { const o = one('#heard'); if (o && o.textContent !== t) o.textContent = t }
/** What was set before the engine was there. */
function settle() {
  engine!.param('oscA.wave', hand.wave)
  engine!.param('filter.cutoff', fromNorm(param('filter.cutoff'), hand.cutoff))
  engine!.param('lfo1.rate', SLOW)
  if (swaying) engine!.param('lfo1.depth', hand.depth)
  for (const e of hand.effects) engine!.param(`${e}.on`, 1)
  engine!.setSteps(pitches())
  for (const b of all('.voice[aria-pressed="true"]')) engine!.mute(Number(b.dataset.part), true)
}

/** Runs while the slow oscillator is at the filter. Elsewhere on the page the filter stands still. */
let swaying = 0

// ---- a note of the bare voice while something is turned or chosen
let holding = 0
const ROOT = 45
function hold(ms: number) {
  clearTimeout(holding)
  const was = holding
  holding = window.setTimeout(() => { engine?.off(ROOT, true); holding = 0 }, ms)
  if (!was) void heard((s) => s.on(ROOT, 0.8, true))
}
const TUNE = [57, 60, 64, 67, 72]
let tune: number[] = []
function figure() {
  for (const t of tune) clearTimeout(t)
  engine?.off(ROOT, true)
  for (const n of TUNE) engine?.off(n, true)
  void heard((s) => { tune = TUNE.flatMap((n, i) => [window.setTimeout(() => s.on(n, 0.8, true), i * 150), window.setTimeout(() => s.off(n, true), i * 150 + 130)]) })
}

// ---- keys
const CODES = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL', 'KeyP', 'Semicolon']
function keys() {
  const box = one('#keys')
  if (!box) return
  const keys = all<HTMLButtonElement>('[data-note]', box), shown = () => keys.filter((k) => k.offsetParent), held = new Map<string, number>()
  const down = (src: string, n: number) => {
    up(src)
    held.set(src, n)
    hand.keys.add(n)
    draw()
    void heard((s) => { if (held.get(src) === n) s.on(n) }, true)
  }
  const up = (src: string) => {
    const n = held.get(src)
    if (n === undefined) return
    held.delete(src)
    if (![...held.values()].includes(n)) { hand.keys.delete(n); engine?.off(n) }
    draw()
  }
  const draw = () => { for (const k of keys) k.classList.toggle('on', hand.keys.has(Number(k.dataset.note))); touched() }
  const under = (e: PointerEvent) => { const k = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-note]'); return k && box.contains(k) ? Number(k.dataset.note) : null }
  box.addEventListener('pointerdown', (e) => {
    const n = under(e)
    if (n === null || e.button) return
    e.preventDefault()
    // So that the letters play from here on.
    keys.find((k) => Number(k.dataset.note) === n)?.focus({ preventScroll: true })
    box.setPointerCapture(e.pointerId)
    down(`p${e.pointerId}`, n)
  })
  box.addEventListener('pointermove', (e) => { const src = `p${e.pointerId}`, was = held.get(src); if (was === undefined) return; const n = under(e); if (n !== null && n !== was) down(src, n) })
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) box.addEventListener(t, (e) => up(`p${e.pointerId}`))
  box.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    const here = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-note]'), by = { ArrowRight: 1, ArrowLeft: -1 }[e.key], n = CODES.indexOf(e.code)
    if (by && here) { e.preventDefault(); const row = shown(), to = row[row.indexOf(here) + by]; if (to) { for (const k of keys) k.tabIndex = k === to ? 0 : -1; to.focus() } }
    else if ((e.key === 'Enter' || e.key === ' ') && here) { e.preventDefault(); if (!e.repeat) down('k', Number(here.dataset.note)) }
    else if (n >= 0) { e.preventDefault(); if (!e.repeat) down(e.code, 60 + n) }
  })
  box.addEventListener('keyup', (e) => up(e.key === 'Enter' || e.key === ' ' ? 'k' : e.code))
  box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget as Node)) for (const s of [...held.keys()]) if (!s.startsWith('p')) up(s) })
  // A screen reader may send a click without a pointer.
  box.addEventListener('click', (e) => { const k = (e.target as HTMLElement).closest<HTMLElement>('[data-note]'); if (k && e.detail === 0) { down('c', Number(k.dataset.note)); setTimeout(() => up('c'), 300) } })
}

// ---- steps
const steps = () => all<HTMLButtonElement>('#steps [data-pitch]')
const pitches = () => steps().map((b) => (b.getAttribute('aria-pressed') === 'true' ? Number(b.dataset.pitch) : null))
function stepping() {
  for (const [i, b] of steps().entries()) b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true'
    b.setAttribute('aria-pressed', String(on))
    all('#tape rect')[i]?.classList.toggle('on', on)
    engine?.setSteps(pitches())
  })
}

// ---- a knob
function dial(el: HTMLElement, get: () => number, set: (n: number) => void) {
  const face = one('.dial-face', el)!, input = one<HTMLInputElement>('input', el)!, p = param(el.dataset.param!), home = get()
  let from: { id: number; x: number; y: number; n: number; way: number; axis?: 'x' | 'y' } | null = null, tapped = 0
  const draw = () => {
    const n = get(), text = formatValue(p, fromNorm(p, n))
    one('.dial-fill', el)!.setAttribute('d', arc(Math.max(0.001, n)))
    one('.dial-turn', el)!.setAttribute('transform', turned(n))
    one('.dial-knurl', el)!.setAttribute('transform', `rotate(${(n - 0.5) * 300})`)
    input.value = String(n)
    input.setAttribute('aria-valuetext', text)
    one('.dial-read', el)!.textContent = text
  }
  const go = (n: number) => { set(Math.min(1, Math.max(0, n))); draw() }
  face.addEventListener('pointerdown', (e) => {
    if (e.button) return
    e.preventDefault()
    input.focus({ preventScroll: true })
    face.setPointerCapture(e.pointerId)
    from = { id: e.pointerId, x: e.clientX, y: e.clientY, n: get(), way: e.pointerType === 'touch' ? 364 : 416 }
    face.classList.add('turning')
  })
  face.addEventListener('pointermove', (e) => {
    if (!from || e.pointerId !== from.id) return
    const dx = e.clientX - from.x, dy = from.y - e.clientY
    // The first clear movement decides the direction. A finger that goes up or down scrolls the page.
    if (!from.axis) { if (Math.hypot(dx, dy) < 4) return; from.axis = e.pointerType === 'touch' || Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y'; from.x = e.clientX; from.y = e.clientY; return }
    go(from.n + (from.axis === 'x' ? dx : dy) / (from.way * (e.shiftKey ? 6 : 1)))
  })
  const end = (e: PointerEvent) => {
    if (!from || e.pointerId !== from.id) return
    if (!from.axis && e.type === 'pointerup') { if (e.timeStamp - tapped < 350) go(home); tapped = e.timeStamp }
    from = null
    face.classList.remove('turning')
  }
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) face.addEventListener(t, end)
  input.addEventListener('input', () => go(Number(input.value)))
  input.addEventListener('keydown', (e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); go(home) } })
  draw()
}

// ---- wave, filter, slow oscillator, effects
function shaping() {
  const wave = one('#wave path'), curve = one('#curve path')
  for (const r of all<HTMLInputElement>('.pictures input')) r.addEventListener('change', () => {
    hand.wave = Number(r.value)
    wave?.setAttribute('d', classic(hand.wave, 0.5))
    touched()
    engine?.param('oscA.wave', hand.wave)
    hold(1400)
  })
  const cutoff = one('[data-param="filter.cutoff"]'), depth = one('[data-param="lfo1.depth"]')
  if (cutoff) dial(cutoff, () => hand.cutoff, (n) => {
    const hz = fromNorm(param('filter.cutoff'), n)
    hand.cutoff = n
    curve?.setAttribute('d', response({ 'filter.mode': 0, 'filter.res': 0.15, 'filter.cutoff': hz }))
    touched()
    engine?.param('filter.cutoff', hz)
    hold(900)
  })
  if (depth) dial(depth, () => hand.depth, (n) => {
    hand.depth = n
    touched()
    clearTimeout(swaying)
    swaying = window.setTimeout(() => { swaying = 0; engine?.param('lfo1.depth', 0) }, 4600)
    engine?.param('lfo1.depth', n)
    hold(4000)
  })
  for (const s of all<HTMLInputElement>('input[data-effect]')) s.addEventListener('change', () => {
    const id = s.dataset.effect!
    if (s.checked) hand.effects.add(id); else hand.effects.delete(id)
    touched()
    engine?.param(`${id}.on`, s.checked ? 1 : 0)
    figure()
  })
}

// ---- what runs: the steps, the mix, the song
const plays = () => all<HTMLButtonElement>('[data-run]')
function running(run: Run | null) {
  for (const b of plays()) b.setAttribute('aria-pressed', String(b.dataset.run === run))
  const stop = one('#stop')
  if (stop) stop.hidden = !run
  document.documentElement.classList.toggle('sounding', !!run)
}
function transport() {
  for (const b of plays()) b.addEventListener('click', () => {
    const run = b.dataset.run as Run
    if (engine?.running === run) return engine.stop()
    void heard((s) => { s.play(run); running(run) })
  })
  one('#stop')?.addEventListener('click', () => { engine?.stop(); one<HTMLElement>('#main')?.focus({ preventScroll: true }) })
  for (const b of all<HTMLButtonElement>('.voice')) b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true'
    b.setAttribute('aria-pressed', String(on))
    b.closest('li')!.classList.toggle('quiet', on)
    engine?.mute(Number(b.dataset.part), on)
  })
}
let lit = -1
function meter(m: { run: Run; at: number; scene: number; levels: readonly number[] } | null) {
  if (!m) { running(null); lit = -1; for (const e of all('.now')) e.classList.remove('now'); for (const e of all('[data-level]')) e.style.removeProperty('--level'); one('#map')?.style.removeProperty('--at'); return }
  if (m.run === 'notes') {
    const i = Math.floor(m.at) % 16
    if (i !== lit) { lit = i; for (const [k, b] of steps().entries()) { b.classList.toggle('now', k === i); all('#tape rect')[k]?.classList.toggle('now', k === i) } }
  } else if (m.run === 'mix') for (const e of all('[data-level]')) e.style.setProperty('--level', Math.min(1, Math.sqrt(m.levels[Number(e.dataset.level)] ?? 0) * 1.5).toFixed(2))
  else { const map = one('#map'); map?.style.setProperty('--at', String(Math.min(1, m.at / Number(map.dataset.steps)))) }
}

export function touch() {
  keys()
  stepping()
  shaping()
  transport()
}
