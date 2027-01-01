import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { DEMOS } from '../content/demos.ts'
import { host } from '../audio/host.ts'
import { mayLeave, play, power } from '../state/engine.ts'
import { dismiss, notify, openProject, state, undo, useStore } from '../state/store.ts'
import type { Project } from '../project/schema.ts'
import { tape } from './jobs.ts'
import { leave } from './motion.ts'
import { useAudio } from './Sound.tsx'
import { isNarrow, landOn, openDialog, setUi, useUi } from './ui.ts'
import { X } from './signs.tsx'

function Taping() {
  const [s, setS] = useState(0)
  useEffect(() => { const t = setInterval(() => setS(Math.floor(host.tapeSeconds)), 250); return () => clearInterval(t) }, [])
  return <div className="notice taping"><i className="lamp" aria-hidden="true" /><p><span className="more-said">Recording what you hear, </span><span className="taped" aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span></p><button type="button" className="word-key" onClick={(e) => { void tape(); landOn(e, '.notice:not(.taping) button', '#tape', 'dialog[open] .dialog-top button', '#main') }}>Stop and save</button></div>
}
/** When something was last said. */
let saidAt = Number.NEGATIVE_INFINITY
useStore.subscribe((s) => s.announce, () => { saidAt = performance.now() })
/** A live region only speaks when it changes, so one that has just appeared starts empty, and then says only what is new. */
function Announcer() {
  const announce = useStore((s) => s.announce), [ready, setReady] = useState(false), old = useRef(performance.now() - saidAt > 1000 ? announce : null)
  useEffect(() => { const t = setTimeout(() => setReady(true), 60); return () => clearTimeout(t) }, [])
  return <div className="sr" style={{ top: 0 }} role="status" aria-live="polite">{ready && announce !== old.current ? announce : ''}</div>
}
/** Opens the first demo song and plays it. What is open is saved first, and only a button that says so calls this. */
export async function playDemo() {
  // The sound has to be asked for in the press itself.
  void power('Play')
  if (!(await mayLeave())) return
  // After "Leave anyway" the latest changes are not kept.
  const kept = !!state().projectId && state().saved === 'clean', name = state().project.name.trim() || 'Untitled'
  openProject(DEMOS[0].build(), null)
  void play()
  if (kept) notify('info', `${name} is kept under Projects.`)
}
/** Whether what Play plays now has any note at all: `none` in the whole project, or only in the patterns that are open. */
export function silence(p: Project): 'none' | 'here' | '' {
  const has = (i: number, k: number) => !!p.parts[i]?.patterns[k]?.notes.some((n) => n.start < p.parts[i].patterns[k].length)
  if (p.parts.some((x, i) => (p.mode === 'song' ? p.scenes.some((s) => has(i, s.patterns[i])) : has(i, x.active)))) return ''
  return p.parts.some((x) => x.patterns.some((q) => q.notes.length)) ? 'here' : 'none'
}
/** Play on music without a note says why nothing sounds, and offers two ways to begin. Neither is taken unasked. */
function NothingYet() {
  const why = useStore((s) => (s.playing && !s.recording && !s.stepIn ? silence(s.project) : '')), playing = useStore((s) => s.playing), click = useUi((u) => u.click.on), shut = useUi((u) => u.hushed)
  // Kept outside, because an open dialog shows a copy of this.
  useEffect(() => { if (!playing) setUi({ hushed: false }) }, [playing])
  // With the metronome on, somebody is playing along to it.
  if (!why || shut || click) return null
  return <div className="notice nothing" role="status">
    <p>{why === 'none' ? <><b>Nothing to play yet.</b><span className="more-said"> This project has no notes.</span></> : <><b>Nothing to play here.</b><span className="more-said"> The open patterns have no notes.</span></>}</p>
    <button type="button" className="word-key" onClick={() => setUi({ dialog: 'explore', explore: 'rhythms' })}>Add a rhythm</button>
    {why === 'none' && <button type="button" className="word-key" title="Opens as a project of its own. This one is saved first." onClick={(e) => { void playDemo(); landOn(e, '.go') }}><span className="more-said">Hear a </span>demo song</button>}
    <button type="button" className="icon" aria-label="Dismiss" onClick={(e) => { setUi({ hushed: true }); landOn(e, '.go') }}><X size={18} /></button>
  </div>
}
/** The least room a message can be read in, and the key that turns the sound on be pressed in. */
const LEAST = 200, LEAST_KEY = 140
/** Messages have a place of their own, where nothing in use is covered and nothing moves: the free part of the line of the sound, or that line itself for the few seconds. In a window it is the free part of the strip with its name, or the line above its foot. */
export function useFreePlace(shown: number) {
  const box = useRef<HTMLDivElement & HTMLElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || !shown) return
    const inside = el.closest('dialog')
    let on: Element | undefined
    const place = () => {
      const now = inside ? void putInside(el, inside) : put(el)
      // When the glass it lies on goes away, it looks for another place.
      if (on && on !== now) sizes.unobserve(on)
      if (now && on !== now) sizes.observe(now)
      on = now
    }
    // What is inside decides by itself whether it shows, and the strip changes with the name of the project, so what is really there is watched.
    const seen = new MutationObserver(place), sizes = new ResizeObserver(place)
    place()
    seen.observe(el, { childList: true })
    const main = document.querySelector('.work-side .main')
    if (main && !inside) seen.observe(main, { childList: true })
    for (const x of inside ? [inside, ...inside.querySelectorAll('.dialog-in > *')] : document.querySelectorAll('.stations, .who, .who-keep, .edge, .work-side')) sizes.observe(x)
    addEventListener('resize', place)
    inside?.addEventListener('transitionend', place)
    return () => { inside?.removeEventListener('transitionend', place); seen.disconnect(); sizes.disconnect(); removeEventListener('resize', place); el.removeAttribute('style'); el.classList.remove(...PLACED); inside?.style.removeProperty('--said'); if (el.classList.contains('gate')) cover(false) }
  }, [shown])
  return box
}
const PLACED = ['in-strip', 'in-row', 'tight', 'least', 'on-glass']
const cover = (on: boolean) => document.querySelector('.machine .window')?.toggleAttribute('inert', on)
/** In a window: between its name and the sign that closes it. Where that is too short, above its foot, and the window can be rolled clear of it. */
function putInside(el: HTMLElement, win: HTMLDialogElement) {
  el.removeAttribute('style')
  el.classList.remove(...PLACED)
  win.style.removeProperty('--said')
  if (!el.childElementCount) return
  const w = win.getBoundingClientRect(), top = win.querySelector('.dialog-top'), all = top ? [...top.children].map((x) => x.getBoundingClientRect()).filter((r) => r.width) : []
  // The widest gap in the strip: most often between the name and the cross, but some windows have keys in it.
  const gap = all.slice(1).map((r, i) => [all[i].right + 16, r.left - 12] as const).sort((a, b) => b[1] - b[0] - (a[1] - a[0]))[0]
  if (top && gap && gap[1] - gap[0] >= 280) {
    const r = top.getBoundingClientRect()
    el.classList.add('in-strip')
    Object.assign(el.style, { right: `${innerWidth - gap[1]}px`, maxWidth: `${Math.min(520, gap[1] - gap[0])}px`, top: `${r.top}px`, height: `${r.height}px` })
    if (el.scrollHeight <= r.height + 1) return
    el.classList.remove('in-strip')
    el.removeAttribute('style')
  }
  // What stands at the foot of the window and stays there while the rest rolls.
  const low = Math.min(innerHeight, w.bottom), foot = [...win.querySelectorAll('.dialog-in > *, .dialog-in > * > *')].filter((x) => x !== top && getComputedStyle(x).position === 'sticky').map((x) => x.getBoundingClientRect()).filter((r) => r.height && r.bottom > low - 24 && r.top > w.top + w.height / 2)
  el.classList.add('in-row')
  Object.assign(el.style, { left: `${w.left + 12}px`, right: `${innerWidth - w.right + 12}px`, bottom: `${innerHeight - Math.min(low, ...foot.map((r) => r.top)) + 8}px` })
  win.style.setProperty('--said', `${el.offsetHeight + 16}px`)
}
function put(el: HTMLElement): Element | undefined {
  const rect = (q: string) => { const e = document.querySelector(q); return e?.checkVisibility() ? e.getBoundingClientRect() : undefined }, narrow = isNarrow(), gate = document.querySelector<HTMLElement>('.gate')
  /** The one yellow key is no message: it stays until it is pressed, and has a place where it is never in the way. */
  const key = el === gate && !el.classList.contains('on')
  el.removeAttribute('style')
  el.classList.remove(...PLACED)
  delete el.dataset.slot
  if (el === gate) cover(false)
  if (!el.childElementCount) return
  const row = rect('.stations'), last = rect('.at-studio'), who = rect('.who'), kept = rect('.who-keep'), note = rect('.flat-note'), dials = rect('.who .quick-one > .dial') ?? rect('.who > .pop-key') ?? (note && who && note.top < who.bottom && note.bottom > who.top ? note : undefined)
  // Two places on a wide page are free: behind the last of the places, beside the key that starts the music, and behind the name of the sound. What turns the sound on takes the first, so that it stands in the same place whatever is open.
  const slots = narrow ? [] : key ? [row && last && { id: 'front', from: last.right + 12, to: row.right - 12, r: row }] : [who && kept && { id: 'who', from: kept.right + 16, to: (dials?.left ?? who.right) - 12, r: who }, !gate && row && last && { id: 'front', from: last.right + 12, to: row.right - 12, r: row }]
  for (const s of slots) {
    if (!s || s.to - s.from < (key ? LEAST_KEY : LEAST)) continue
    const { id, from, to, r } = s
    el.classList.add('in-strip')
    el.dataset.slot = id
    Object.assign(el.style, { right: `${innerWidth - to}px`, maxWidth: `${to - from}px`, top: `${key || el !== gate ? r.top : r.top + (r.height - 40) / 2}px`, height: `${key || el !== gate ? r.height : 40}px` })
    // What is too wide runs out at the left, where no scroll width tells of it, so each part is looked at.
    const fits = () => el.scrollHeight <= r.height + 1 && [...el.children].every((c) => { const b = c.getBoundingClientRect(); return b.width < 2 || (b.left >= from - 1 && b.right <= to + 1 && c.scrollWidth <= c.clientWidth + 1) })
    if (fits()) return
    // What is on the key says enough where the sentence beside it has no room.
    el.classList.add('tight')
    if (fits()) return
    el.classList.add('least')
    if (fits()) return
    el.removeAttribute('style')
    el.classList.remove(...PLACED)
    delete el.dataset.slot
  }
  // Where that is not free, and on every small screen, the key lies on the glass of the transport: before the first sound there is nothing to read there, and no control is covered.
  // On a phone that stands upright so does the word that follows it, so that the sound can be chosen and saved meanwhile.
  const glass = key || (el === gate && narrow && innerHeight > 480) ? document.querySelector('.machine .window') : null
  if (glass) {
    const r = glass.getBoundingClientRect()
    el.classList.add('on-glass')
    // What lies under it can be neither seen nor pressed, so the keyboard passes it by as well.
    cover(true)
    Object.assign(el.style, { left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px` })
    return glass
  }
  // A message that finds no free place takes that of the name of the sound for its few seconds: nothing that is being turned, read or played is there, and nothing moves. On a phone on its side the letters of the instruments stand in the same line. In MIX there is no such line, and every instrument of the strip at the top stands on the desk once more.
  if (el === gate && narrow && who) { el.classList.add('least'); Object.assign(el.style, { left: `${who.left}px`, top: `${who.top + (who.height - 44) / 2}px` }); return }
  const letters = rect('.voices'), line = who && !(narrow && innerHeight <= 480) ? who : letters
  if (line) {
    const low = narrow && innerHeight <= 480, tools = rect('.tools'), to = !narrow && who && dials && dials.left - who.left > 320 ? dials.left - 12 : low ? (el.querySelector('.nothing') ? tools?.right : who?.right) ?? line.right : line.right
    el.classList.add('in-row')
    // At the very edge of the page its rim needs its own room.
    const in4 = line.top < 4 ? 4 : 0
    Object.assign(el.style, { left: `${line.left}px`, top: `${line.top + in4}px`, width: `${Math.min(to - line.left, 620)}px`, minHeight: `${line.height - 2 * in4}px` })
    if (el.offsetHeight > line.height * 1.5) el.style.width = `${Math.min(line.right - line.left, 620)}px`
    return
  }
  Object.assign(el.style, { right: '16px', bottom: `${Math.max(8, innerHeight - (rect('.edge')?.top ?? innerHeight) + 8)}px`, maxWidth: '460px' })
}
/** A message that is over fades where it stood. One that only moves into a window, or out of it, does not. */
const fading = (e: HTMLElement | null) => () => {
  if (e && !useStore.getState().notices.some((n) => String(n.id) === e.dataset.notice)) leave(e.cloneNode(true) as HTMLElement, e.getBoundingClientRect(), false, e.closest('dialog') ?? undefined)
}
/** Messages and spoken announcements. An open dialog shows its own copy, because nothing outside a modal can be seen or read. */
export function Notices() {
  const list = useStore((s) => s.notices), taping = useUi((u) => u.taping), project = useStore((s) => s.project)
  const audio = useAudio(), box = useFreePlace(1)
  return <>
    <Announcer />
    <div className="notices" ref={box}>
      <NothingYet />
      {taping && <Taping />}
      {(audio === 'suspended' || audio === 'interrupted') && <div className="notice"><p>{audio === 'suspended' ? 'The browser paused the sound.' : 'Something else took over the sound.'}</p><button type="button" className="word-key" onClick={() => void power()}>Turn on sound</button></div>}
      {(audio === 'error' || audio === 'unsupported') && <div className="notice err" role="alert"><p>{host.error}</p>{audio === 'error' && <button type="button" className="word-key" onClick={() => void power()}>Try again</button>}<button type="button" className="word-key" onClick={() => openDialog('sound')}>Details</button></div>}
      {list.map((n) => <div key={n.id} ref={fading} className={`notice ${n.kind === 'error' ? 'err' : ''}`} role={n.kind === 'error' ? 'alert' : 'status'} data-notice={n.id}><p>{n.text}</p>{n.after === project && <button type="button" className="word-key" aria-label={`Undo: ${n.text.split('. Undo')[0]}`} onClick={(e) => { undo(); landOn(e, '.notices button', 'dialog[open] .dialog-top button', '#main') }}>Undo</button>}<button type="button" className="icon" aria-label="Dismiss" onClick={(e) => { dismiss(n.id); landOn(e, '.notices button', 'dialog[open] .dialog-top button', '#main') }}><X size={18} /></button></div>)}
    </div>
  </>
}
