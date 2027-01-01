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
  return <div className="notice taping"><i className="lamp" aria-hidden="true" /><p>Recording what you hear, <span className="taped" aria-hidden="true">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span></p><button type="button" onClick={(e) => { void tape(); landOn(e, '.notice:not(.taping) button', '#tape', 'dialog[open] .dialog-top button', '#main') }}>Stop and save</button></div>
}
/** When something was last said. */
let saidAt = Number.NEGATIVE_INFINITY
useStore.subscribe((s) => s.announce, () => { saidAt = performance.now() })
/** A live region only speaks when it changes, so one that has just appeared starts empty, and then says only what is new. */
function Announcer() {
  const announce = useStore((s) => s.announce), [ready, setReady] = useState(false), old = useRef(performance.now() - saidAt > 1000 ? announce : null)
  useEffect(() => { const t = setTimeout(() => setReady(true), 60); return () => clearTimeout(t) }, [])
  return <div className="sr" role="status" aria-live="polite">{ready && announce !== old.current ? announce : ''}</div>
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
    <p>{why === 'none' ? <><b>Nothing to play yet.</b> This project has no notes.</> : <><b>Nothing to play here.</b> The open patterns have no notes.</>}</p>
    <button type="button" onClick={() => setUi({ dialog: 'explore', explore: 'rhythms' })}>Add a rhythm</button>
    {why === 'none' && <button type="button" title="Opens as a project of its own. This one is saved first." onClick={(e) => { void playDemo(); landOn(e, '.go') }}>Hear a demo song</button>}
    <button type="button" className="icon" aria-label="Dismiss" onClick={(e) => { setUi({ hushed: true }); landOn(e, '.go') }}><X size={16} /></button>
  </div>
}
const BUSY = '.lesson, button, input, select, textarea, a, summary, [role="slider"], [role="application"], .keys, .scope, canvas'
/** Messages go where they cover the fewest controls: panels can stand anywhere, so the place is looked for each time some come or go, and when the window changes. */
export function useFreePlace(shown: number) {
  const box = useRef<HTMLDivElement & HTMLElement>(null)
  useLayoutEffect(() => {
    const el = box.current
    if (!el || el.closest('dialog')) return
    const place = () => put(el)
    el.removeAttribute('style')
    if (!shown) return
    place()
    // What is inside decides by itself whether it shows, so what is really there is watched.
    const seen = new MutationObserver(place)
    seen.observe(el, { childList: true })
    addEventListener('resize', place)
    return () => { seen.disconnect(); removeEventListener('resize', place) }
  }, [shown])
  return box
}
function put(el: HTMLElement) {
    el.removeAttribute('style')
    if (!el.childElementCount) return
    const small = isNarrow(), at = el.getBoundingClientRect(), w = Math.ceil(at.width), h = el.offsetHeight, top = (document.getElementById('main')?.getBoundingClientRect().top ?? 97) + 8, deck = document.querySelector('.main > .deck')?.getBoundingClientRect().top ?? innerHeight
    const dock = document.querySelector('.dock')?.getBoundingClientRect(), foot = dock && dock.width > innerWidth / 2 ? dock.top : innerHeight, edge = dock && dock.width < innerWidth / 2 ? dock.right + 8 : 8
    const ys = small ? [at.top, foot - h - 8, at.top + 60, top + 52] : [deck + 6, innerHeight - h - 14, deck - h - 10, top, top + h + 8], xs = small ? [at.left, edge, innerWidth - w - 8] : [innerWidth - w - 18, 18, (innerWidth - w) / 2]
    let best = { x: at.left, y: at.top, cost: Number.POSITIVE_INFINITY }
    el.style.visibility = 'hidden'
    for (const y of ys) for (const x of xs) {
      if (y + h > innerHeight - 4 || x < 0) continue
      const under = new Set<Element>()
      for (let i = 0; i <= 8; i++) for (let k = 0; k <= 3; k++) { const hit = document.elementFromPoint(x + (w * i) / 8, y + (h * k) / 3)?.closest(BUSY); if (hit) under.add(hit) }
      // The keys are played while a message shows.
      const cost = under.size + ([...under].some((e) => e.closest('.keys, .pads, .lesson')) ? 20 : 0)
      if (cost < best.cost) best = { x, y, cost }
    }
    Object.assign(el.style, { visibility: '', left: `${best.x}px`, top: `${best.y}px`, right: 'auto', bottom: 'auto', margin: '0', width: `${w}px` })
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
      {(audio === 'suspended' || audio === 'interrupted') && <div className="notice"><p>{audio === 'suspended' ? 'The browser paused the sound.' : 'Something else took over the sound.'}</p><button type="button" onClick={() => void power()}>Turn on sound</button></div>}
      {(audio === 'error' || audio === 'unsupported') && <div className="notice err" role="alert"><p>{host.error}</p>{audio === 'error' && <button type="button" onClick={() => void power()}>Try again</button>}<button type="button" onClick={() => openDialog('sound')}>Details</button></div>}
      {list.map((n) => <div key={n.id} ref={fading} className={`notice ${n.kind === 'error' ? 'err' : ''}`} role={n.kind === 'error' ? 'alert' : 'status'} data-notice={n.id}><p>{n.text}</p>{n.after === project && <button type="button" aria-label={`Undo: ${n.text.split('. Undo')[0]}`} onClick={(e) => { undo(); landOn(e, '.notices button', 'dialog[open] .dialog-top button', '#main') }}>Undo</button>}<button type="button" className="icon" aria-label="Dismiss" onClick={(e) => { dismiss(n.id); landOn(e, '.notices button', 'dialog[open] .dialog-top button', '#main') }}><X size={16} /></button></div>)}
    </div>
  </>
}
