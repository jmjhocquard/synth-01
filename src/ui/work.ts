import { create } from 'zustand'
import { db, getSetting, putSetting } from '../state/db.ts'
import { setUi, useUi } from './ui.ts'
import { type Mode, type State, say, setState, state } from '../state/store.ts'
import { DEFAULTS, type Kept, type Layout, PANELS, type PanelId, VERSION, type ViewId, isOpen, isShown, latch, maximise, readKept, show } from '../workspace/layout.ts'

/** Where the panels are, for each view, on this device. It belongs to the device and never to a project. */
interface Work { views: Record<ViewId, Layout>; own: Kept['own']; arrange: boolean; /** What was asked for, the last first: where a small window put several panels behind each other, that decides which is in front. */ recent: PanelId[] }
export const useWork = create<Work>()(() => ({ views: DEFAULTS, own: [], arrange: false, recent: [] }))
/** Names of layouts this tab has saved (true) or taken away (false) and not written yet. */
const mine = new Map<string, boolean>()
export const viewNow = (): ViewId => state().mode

/** Fingers and mice want different sizes, so a tablet keeps layouts of its own, also when it is used with a mouse now and then. */
const key = () => (matchMedia('(any-pointer: coarse)').matches ? 'panels:touch' : 'panels:desk')
export function change(f: (l: Layout) => Layout, view: ViewId = viewNow()) {
  const l = useWork.getState().views[view], to = f(l)
  if (to !== l) useWork.setState((w) => ({ views: { ...w.views, [view]: to } }))
}
export const asked = (p: PanelId) => useWork.setState((w) => ({ recent: [p, ...w.recent.filter((x) => x !== p)] }))
export function showPanel(p: PanelId, view?: ViewId) { asked(p); change((l) => show(l, p), view) }
/** Opens a view with the panel it is about in front, also when that panel was closed or lies behind another. */
export function goTo(mode: Mode, more: Partial<State> = {}) {
  setState({ ...more, mode })
  const { section } = useUi.getState()
  if (mode === 'sequence' && (section === 'mix' || section === 'song')) setUi({ section: 'steps' })
}
/** What a key adds to any view, each at a place of its own. */
export const BESIDE = [{ id: 'sounds', name: 'Sounds' }, { id: 'roll', name: 'Notes' }, { id: 'mixer', name: 'Mixer' }] as const satisfies { id: PanelId; name: string }[]
export function toggleBeside(p: PanelId) {
  const view = viewNow(), shown = () => isShown(useWork.getState().views[view], p)
  if (!shown()) asked(p)
  change((l) => latch(l, p, DEFAULTS[view]), view)
  say(`${PANELS[p].name} ${shown() ? 'shown beside this view' : 'put away'}`)
}
/** After a choice from its menu the bar may be another element, so the focus is put where it was: on the menu of that panel, or on Panels where it has none. */
export const backTo = (p: PanelId) => requestAnimationFrame(() => (document.querySelector<HTMLElement>(`[data-bar="${p}"] .panel-tools > button.icon`) ?? document.querySelector<HTMLElement>('.who-keep [title="Panels"]'))?.focus({ preventScroll: true }))
/** Ends the panel that fills the page, if there is one. */
export function unfill() {
  const { max } = useWork.getState().views[viewNow()]
  if (!max) return
  change((l) => maximise(l, null))
  say(`${PANELS[max].name} back in its place`)
  backTo(max)
}
export function resetView(view: ViewId = viewNow()) { change(() => DEFAULTS[view], view); say('Panels back in their first places') }
export function resetAll() { useWork.setState({ views: DEFAULTS, arrange: false }); say('The panels of every view are back in their first places') }
export function saveOwn(name: string) {
  mine.set(name, true)
  const layout = useWork.getState().views[viewNow()], view = viewNow()
  useWork.setState((w) => ({ own: [...w.own.filter((o) => o.name !== name), { name, view, layout }].slice(-24) }))
}
export const removeOwn = (name: string) => { mine.set(name, false); useWork.setState((w) => ({ own: w.own.filter((o) => o.name !== name) })) }
export const renameOwn = (name: string, to: string) => { mine.set(name, false); mine.set(to, true); useWork.setState((w) => ({ own: w.own.map((o) => (o.name === name ? { ...o, name: to } : o)) })) }
export { isOpen }

export async function restorePanels() {
  // Once for the visit: a mouse or a touch screen plugged in later must not write its layouts over those of the other.
  const at = key(), changed = new Set<ViewId>()
  let kept = readKept(await getSetting<unknown>(at).catch(() => null))
  for (const [note, c] of notes(at)) { kept = joined(kept, c); void keep(at, c).then(() => drop(note)).catch(() => {}) }
  // What was moved before the answer came stays moved.
  for (const [v, l] of Object.entries(useWork.getState().views)) if (l !== DEFAULTS[v as ViewId]) changed.add(v as ViewId)
  useWork.setState((w) => ({ views: { ...DEFAULTS, ...kept.views, ...Object.fromEntries(Object.entries(w.views).filter(([v, l]) => l !== DEFAULTS[v as ViewId])) }, own: kept.own }))
  let timer = 0
  const write = (leaving = false) => {
    clearTimeout(timer)
    if (!changed.size && !mine.size) return
    const { views, own } = useWork.getState()
    const c: Change = { reset: [...changed].filter((v) => views[v] === DEFAULTS[v]), gone: [...mine.keys()], kept: { version: VERSION, views: Object.fromEntries([...changed].filter((v) => views[v] !== DEFAULTS[v]).map((v) => [v, views[v]])), own: own.filter((o) => mine.get(o.name)) } }
    changed.clear()
    mine.clear()
    // A page that closes may not live to see the database answer. Firefox gives up at once.
    const note = `${NOTE}${at}:${crypto.randomUUID()}`
    if (leaving) try { localStorage.setItem(note, JSON.stringify(c)) } catch { /* Storage is full or blocked: the database is all there is. */ }
    void keep(at, c).then(() => { if (leaving) drop(note) }).catch(() => {})
  }
  useWork.subscribe((w, was) => {
    for (const v of Object.keys(w.views) as ViewId[]) if (w.views[v] !== was.views[v]) changed.add(v)
    if (!changed.size && !mine.size) return
    clearTimeout(timer)
    timer = window.setTimeout(write, 250)
  })
  addEventListener('pagehide', () => write(true))
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') write(true) })
}

/** What one tab changed: views put back to their first layout, names of layouts saved or taken away, and what is new. */
interface Change { reset: ViewId[]; gone: string[]; kept: Kept }
const NOTE = `${db.name}:layout:`
const drop = (note: string) => { try { localStorage.removeItem(note) } catch { /* Blocked: there was no note either. */ } }
/** Changes of a page that closed before they were in the database. */
function notes(at: string): [string, Change][] {
  try {
    return Object.keys(localStorage).filter((k) => k.startsWith(`${NOTE}${at}:`)).flatMap((k): [string, Change][] => {
      try { const c = JSON.parse(localStorage.getItem(k)!) as Change; return [[k, { reset: c.reset.filter((v) => v in DEFAULTS), gone: c.gone.map(String), kept: readKept(c.kept) }]] } catch { drop(k); return [] }
    })
  } catch { return [] }
}
/** Only what a tab changed goes into what is there by now, so that two open tabs do not undo each other. */
const joined = (now: Kept, c: Change): Kept => ({ ...now, views: { ...Object.fromEntries(Object.entries(now.views).filter(([v]) => !c.reset.includes(v as ViewId))), ...c.kept.views }, own: [...now.own.filter((o) => !c.gone.includes(o.name)), ...c.kept.own].slice(-24) })
const keep = (at: string, c: Change) => db.transaction('rw', db.settings, async () => { await putSetting(at, joined(readKept(await getSetting<unknown>(at)), c)) })
