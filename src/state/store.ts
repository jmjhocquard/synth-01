import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type { Cue } from '../dsp/rack.ts'
import { type MidiConfig, newConfig } from '../input/midi/config.ts'
import { BY_SIGNAL } from '../patch/colors.ts'
import { LETTERS, MAX_PARTS, type Note, type Pattern, slotOf } from '../dsp/score.ts'
import { cellOf } from '../music/phrase.ts'
import type { ChordId, VoicingId, ScaleId } from '../music/theory.ts'
import { type Macro, macrosFor, reached } from '../music/live.ts'
import { type Cable, cableId, checkConnection, cleanCables, connect } from '../patch/rules.ts'
import { type Patch, type Project, type ProjectPart, MAX_NOTES, MAX_PATTERNS, emptyPattern, newPart, newProject, seated } from '../project/schema.ts'
import { PARAMS, moduleById, mustParam } from '../spec/instrument.ts'
import { fromNorm, sanitize, toNorm } from '../spec/values.ts'

/** The view that is open. `studio` is for wide screens alone: every panel in a place of the player's choosing. */
export type Mode = 'perform' | 'shape' | 'patch' | 'sequence' | 'studio'
export interface Notice { id: number; kind: 'info' | 'error'; text: string; /** The project right after what it tells of. While that is still the open one, its button takes the change back. */ after?: Project }
export interface Hover { kind: 'param' | 'port' | 'other'; id: string }

interface State {
  project: Project
  /** Database id of the open project, null until first saved. */
  projectId: string | null
  /** Counts project loads, so the engine can tell a new project from an edit. */
  loads: number
  /** Counts the changes after which the same number may mean another pattern. */
  turns: number
  saved: 'clean' | 'pending' | 'saving' | 'failed'
  /** It was saved by hand a moment ago, so the header says it in a word. */
  told: boolean
  past: Project[]
  future: Project[]
  focus: number
  mode: Mode
  module: string
  hover: Hover | null
  /** Output jack waiting for its other end. */
  pending: string | null
  cable: string | null
  /** Output shown on the scope, or null for the master. */
  probe: string | null
  page: number
  playing: boolean
  /** Playback was held and goes on from the same place. */
  paused: boolean
  /** Id of the library sound being previewed, or null. */
  previewing: string | null
  /** Patterns that take over at a coming place in the song, one entry for each seat in the engine (`seat`). */
  cue: Cue
  /** While a changed sound is compared: the original that is heard in its place, and the changes it stands in for. The project keeps the changes. */
  compare: { part: number; patch: Patch; params: Patch['params']; cables: Patch['cables'] } | null
  recording: boolean
  /** What sounds during a recording into the instrument in seat `slot`, with the notes every pattern had before it, by seat. */
  take: { slot: number; hear: Hear; old: ReadonlyMap<number, readonly (ReadonlySet<number> | undefined)[]> } | null
  chord: ChordId
  voicing: VoicingId
  /** The remembered chord, as distances from its lowest note. */
  own: number[] | null
  /** Keys write into the pattern at the cursor while nothing plays. */
  stepIn: boolean
  lock: boolean
  octave: number
  /** Notes stay down after the key is lifted, until the next press. */
  hold: boolean
  touchVelocity: number
  notices: Notice[]
  announce: string
  learn: string | null
  /** How MIDI devices are understood: routes, assigned controllers, clock. It belongs to this device, not to the project. */
  midi: MidiConfig
}
export type { State }
export const useStore = create<State>()(
  subscribeWithSelector((): State => ({
    project: newProject(), projectId: null, loads: 0, turns: 0, saved: 'clean', told: false, past: [], future: [], focus: 0, mode: 'perform', module: 'filter',
    hover: null, pending: null, cable: null, probe: null, page: 0, playing: false, paused: false, previewing: null, cue: [], compare: null, recording: false, take: null, chord: 'off', voicing: 'root', own: null, stepIn: false, lock: false,
    octave: 0, hold: false, touchVelocity: 0.8, notices: [], announce: '', learn: null, midi: newConfig(),
  })),
)
const get = useStore.getState
const set = useStore.setState

// Whatever changes the sound ends the comparison: a turned knob, another sound, Undo.
useStore.subscribe((s) => s.project, (p) => {
  const c = get().compare
  if (!c || (p.parts[c.part]?.params === c.params && p.parts[c.part].cables === c.cables)) return
  // It may only have another place in the list.
  const at = p.parts.findIndex((x) => x.params === c.params && x.cables === c.cables)
  set({ compare: at < 0 ? null : { ...c, part: at } })
})
let heardFor: [Project, State['compare'], Project] | null = null
/** The project as it sounds: the same, but for a sound that is being compared with its original. */
function compared(): Project {
  const { project, compare: c } = get()
  if (!c) return project
  if (heardFor?.[0] !== project || heardFor[1] !== c) {
    const { name, params, cables, sampleKey, sampleName, sampling } = c.patch
    heardFor = [project, c, { ...project, parts: project.parts.map((x, i) => (i === c.part ? { ...x, name: `${name}, as it was`, params, cables, ...(sampleKey || sampling ? { sampleKey: sampleKey ?? null, sampleName: sampleName ?? null, sampling } : {}) } : x)) }]
  }
  return heardFor[2]
}
/** While recording: everything, only the part that records, or only what is being played now. */
export type Hear = 'all' | 'part' | 'mine'
let quietFor: { take: State['take']; from: Project; to: Project; kept: WeakMap<Pattern, Pattern> } | null = null
/** The project as it sounds: with a comparison in place, and without the notes a recording leaves out. The notes themselves stay in the project. */
export function heard(): Project {
  const from = compared(), { recording, take } = get()
  if (!recording || !take || take.hear === 'all') return from
  if (quietFor?.take !== take) quietFor = { take, from, to: from, kept: new WeakMap() }
  else if (quietFor.from === from) return quietFor.to
  const { kept } = quietFor
  const parts = from.parts.map((x, i) => {
    const slot = slotOf(from, i), old = take.old.get(slot)
    if ((slot === take.slot && take.hear === 'part') || !old) return x
    // The same pattern gives the same quiet one, so that only what changes is sent to the audio thread.
    return { ...x, patterns: x.patterns.map((q, n) => {
      if (!old[n]?.size) return q
      let quiet = kept.get(q)
      if (!quiet) kept.set(q, quiet = { ...q, notes: q.notes.filter((m) => !old[n]!.has(m.id)) })
      return quiet
    }) }
  })
  quietFor.from = from
  return (quietFor.to = { ...from, parts })
}
const HISTORY = 100
/** The gestures under way, and when each last changed something. */
const recent = new Map<string, number>()
const LIVE = 'launch'
/** What made the last step of Undo, while nothing else has made one since. */
let latest = ''
/** Since when a hand or a finger has been on the page without a break. */
let pressed = Number.POSITIVE_INFINITY
export const handOn = (on: boolean) => { pressed = !on ? Number.POSITIVE_INFINITY : Math.min(pressed, performance.now()) }
/**
 * Every change to the project goes through here. Edits sharing a key within 700 ms fold into one
 * undo step, so a knob turn is undone as a turn and not as two hundred values. Two of them at once, such as keys and a wheel, are one step together.
 * A drag is one step however long it pauses, and so are the notes of one recording, unless something else was changed in between.
 */
export function edit(key: string, fn: (p: Project) => Project) {
  const s = get(), next = fn(s.project)
  if (next === s.project) return
  const now = performance.now(), last = recent.get(key) ?? -1e9
  const fold = key !== '' && (now - last < 700 || (latest === key && (key === LIVE || last >= pressed || (s.recording && key.endsWith(':pat:take')))))
  if (key) recent.set(key, now)
  else recent.clear()
  if (!fold) latest = key
  set({
    project: next, future: [], ...stay(s.project, next, s),
    past: fold ? s.past : [...s.past.slice(-(HISTORY - 1)), s.project],
  })
}
/** Where each pattern is after the list was changed, -1 for one that is gone. Null when no pattern has changed places. */
export function went(a: readonly Pattern[], b: readonly Pattern[]): ((n: number) => number) | null {
  if (a === b || (a.length <= b.length && !a.some((q, k) => q !== b[k] && b.includes(q)))) return null
  // One that was changed in its place in the same step is found by that place: nothing from before stands there.
  return (n) => { const at = n < a.length ? b.indexOf(a[n]) : n; return at < 0 && n < b.length && !a.includes(b[n]) ? n : at }
}
/** The chosen instrument stays chosen when the list around it changes. When it is gone, the one in its place is. */
function stay(from: Project, to: Project, s: State): Partial<State> {
  const was = slotOf(from, s.focus), at = to.parts.findIndex((_, i) => slotOf(to, i) === was)
  if (at < 0) return { focus: Math.min(s.focus, to.parts.length - 1), turns: s.turns + 1, page: 0, pending: null, cable: null }
  // Another pattern may be open now, or a shorter one: its steps are shown, not a page it does not have.
  const { patterns, active } = to.parts[at], page = s.page * 16 < patterns[active].length ? {} : { page: 0 }
  return { ...page, ...(at === s.focus ? {} : { focus: at }), ...(went(from.parts[s.focus].patterns, to.parts[at].patterns) ? { turns: s.turns + 1 } : {}) }
}
/** Says which pattern is open, in words that change with it: numbers alone do not, when one before it is deleted. */
export const openPlace = (s: State) => `${s.loads}:${s.turns}:${slotOf(s.project, s.focus)}:${s.project.parts[s.focus].active}`
/** Closes the current undo step, called when a gesture ends. */
export const endGesture = () => recent.clear()
/** Whatever comes next, it is a step of its own: a recording begins or has ended. */
export const newStep = () => { recent.clear(); latest = '' }
/** Goes on with a change that has its step of Undo already, whatever else is edited meanwhile. */
export const carry = (i: number, fn: (p: ProjectPart) => ProjectPart) => set((s) => ({ project: { ...s.project, parts: s.project.parts.map((x, k) => (k === i ? fn(x) : x)) } }))
/**
 * Undo goes back to what was there before a change, and some of that may have been halfway through a glide. Once the glide has arrived, those steps
 * have arrived too: `mids` are the settings on the way.
 */
export const settle = (slot: number, mids: WeakSet<object>, fn: (p: ProjectPart) => ProjectPart) => set((s) => {
  const fix = (p: Project) => { const at = placeOf(slot, p); return at >= 0 && mids.has(p.parts[at].params) ? { ...p, parts: p.parts.map((x, k) => (k === at ? fn(x) : x)) } : p }
  return { past: s.past.map(fix), future: s.future.map(fix) }
})
export function undo() {
  const { past, future, project } = get()
  const p = past.at(-1)
  if (!p) return
  endGesture()
  latest = ''
  set((s) => ({ project: p, ...stay(project, p, s), past: past.slice(0, -1), future: [project, ...future], announce: aloud('Undone'), cable: null, notices: s.notices.filter((n) => n.after !== project) }))
}
export function redo() {
  const { past, future, project } = get()
  const p = future[0]
  if (!p) return
  endGesture()
  latest = ''
  set({ project: p, ...stay(project, p, get()), past: [...past, project], future: future.slice(1), announce: aloud('Redone'), cable: null })
}

let notice = 0
export function notify(kind: Notice['kind'], text: string, after?: Project) {
  const id = ++notice
  set((s) => ({ notices: [...s.notices.filter((n) => n.text !== text && n.kind === 'error').slice(-2), { id, kind, text, ...(after ? { after } : {}) }] }))
  // Not from under a hand or the keyboard focus.
  const go = () => { if (globalThis.document?.querySelector(`[data-notice="${id}"]:is(:hover, :focus-within)`)) setTimeout(go, 1500); else dismiss(id) }
  setTimeout(go, kind === 'error' || after ? 9000 : 4500)
  return id
}
/** After another change Undo takes back something else, so the promise goes. */
useStore.subscribe((s) => s.project, (now) => { if (get().notices.some((n) => n.after && n.after !== now)) set((s) => ({ notices: s.notices.filter((n) => !n.after || n.after === now) })) })
/** Says that something is gone, with a button that brings it back. */
export const gone = (text: string) => notify('info', `${text} Undo brings it back.`, get().project)
export const dismiss = (id: number) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) }))
/** Live regions only speak when their text changes, so a message said twice running needs a difference nobody hears. */
export const aloud = (text: string) => (get().announce === text ? `${text}\u00a0` : text)
export const say = (text: string) => set({ announce: aloud(text) })

// ---- instruments ----------------------------------------------------------------

export const part = () => get().project.parts[get().focus]
/** The seat an instrument has in the engine. It keeps it when the order changes, so whatever lasts longer than a moment is remembered by seat. */
export const seat = (i = get().focus) => slotOf(get().project, i)
/** The place in the list of the instrument in a seat, or -1 when it is gone. */
export const placeOf = (slot: number, p = get().project) => p.parts.findIndex((_, i) => slotOf(p, i) === slot)
/** What the player calls an instrument: its own name, or else that of its sound. */
export const called = (p: Pick<ProjectPart, 'name' | 'label'>) => p.label || p.name
export const letterOf = (i = get().focus) => LETTERS[i]
/** One step of Undo that changes the list of instruments. `from` says for every new place where it came from, -1 for a new one; `scenes` whose patterns it has in the scenes, -1 to rest. */
function relist(from: readonly number[], make: (p: Project) => ProjectPart, scenes = from) {
  endGesture()
  edit('', (q) => {
    const p = seated(q)
    return { ...p, parts: from.map((k) => (k < 0 ? make(p) : p.parts[k])), scenes: p.scenes.map((s) => ({ ...s, patterns: scenes.map((k) => s.patterns[k] ?? -1) })) }
  })
}
const freeSeat = (p: Project) => { const taken = new Set(p.parts.map((_, i) => slotOf(p, i))); return Array.from({ length: MAX_PARTS }, (_, i) => i).find((i) => !taken.has(i))! }
const roomFor = () => {
  if (get().project.parts.length < MAX_PARTS) return true
  notify('info', `A project holds ${MAX_PARTS} instruments. Delete one to make room.`)
  return false
}
/** Puts another instrument at the end of the list and chooses it. It is silent until somebody plays it. */
export function addInstrument(sound?: Patch): boolean {
  if (!roomFor()) return false
  const list = get().project.parts, at = list.length
  relist([...list.keys(), -1], (p) => {
    const x = newPart(freeSeat(p))
    return sound ? { ...x, name: sound.name.slice(0, 40), params: { ...sound.params }, cables: sound.cables.map((c) => ({ ...c, id: cableId() })), ...(sound.quick ? { quick: [...sound.quick] } : {}), ...(sound.macros ? { macros: structuredClone(sound.macros) } : {}), sampleKey: sound.sampleKey ?? null, sampleName: sound.sampleName ?? null, ...(sound.sampling ? { sampling: sound.sampling } : {}) } : x
  })
  setFocus(at)
  set({ announce: aloud(`Instrument ${LETTERS[at]} added, ${called(part())}`) })
  return true
}
/** A second one like it, with its patterns, right after it. It plays in the same scenes. */
export function duplicateInstrument(i: number): boolean {
  if (!roomFor()) return false
  const list = [...get().project.parts.keys()]
  relist([...list.slice(0, i + 1), -1, ...list.slice(i + 1)], (p) => ({ ...structuredClone(p.parts[i]), slot: freeSeat(p), ...(p.parts[i].label ? { label: `${p.parts[i].label.replace(/ copy$/, '').slice(0, 35)} copy` } : {}) }), [...list.slice(0, i + 1), ...list.slice(i)])
  setFocus(i + 1)
  set({ announce: aloud(`Instrument ${LETTERS[i]} duplicated as ${LETTERS[i + 1]}`) })
  return true
}
export function moveInstrument(i: number, by: -1 | 1) {
  const list = [...get().project.parts.keys()], to = i + by
  if (to < 0 || to >= list.length) return
  list.splice(to, 0, ...list.splice(i, 1))
  relist(list, (p) => p.parts[i])
  set({ announce: aloud(`${called(get().project.parts[to])} is instrument ${LETTERS[to]} now`) })
}
/** The last one stays: a project without an instrument has nothing to play. */
export function deleteInstrument(i: number) {
  const list = [...get().project.parts.keys()], name = called(get().project.parts[i])
  if (list.length < 2) return
  relist(list.filter((k) => k !== i), (p) => p.parts[i])
  gone(`${name} deleted.`)
}
export const renameInstrument = (i: number, text: string) => {
  const label = text.trim().slice(0, 40)
  editPart('', (x) => { const { label: _was, ...rest } = x; return label && label !== x.name ? (label === x.label ? x : { ...rest, label }) : x.label ? rest : x }, i)
}
export function editPart(key: string, fn: (p: ProjectPart) => ProjectPart, i = get().focus) {
  edit(key && `${i}:${key}`, (p) => {
    const n = fn(p.parts[i])
    return n === p.parts[i] ? p : { ...p, parts: p.parts.map((x, k) => (k === i ? n : x)) }
  })
}
export function setParam(id: string, value: number, i = get().focus) {
  turn(`param:${id}`, { [id]: value }, undefined, i, true)
}
let taker: ((p: ProjectPart, was: ProjectPart, ids: string[], i: number) => ProjectPart) | null = null
/** Lets the recorder add what is turned to the pattern, in the same step of Undo. */
export const onTurn = (f: typeof taker) => { taker = f }
/** Moves several controls as one. `more` changes something else of the part with them. Only what is turned `live` can be recorded. */
export function turn(key: string, values: Record<string, number>, more?: Partial<ProjectPart>, i = get().focus, live = false) {
  editPart(key, (p) => {
    const ids = Object.keys(values).filter((id) => p.params[id] !== sanitize(mustParam(id), values[id]))
    if (!ids.length) return more ? { ...p, ...more } : p
    const next = { ...p, ...more, params: { ...p.params, ...Object.fromEntries(ids.map((id) => [id, sanitize(mustParam(id), values[id])])) } }
    return live && taker ? taker(next, p, ids, i) : next
  }, i)
}
export const partMacros = (p: ProjectPart) => p.macros ?? macrosFor(p.params)
/** Turns a macro, and with it everything it reaches. The first turn writes the macros down, so that they stay what they are. */
export function setMacro(n: number, value: number, i = get().focus) {
  const v = Math.max(0, Math.min(1, value)), p = get().project.parts[i], all = partMacros(p), to = reached(all[n], v)
  // Where it stands already there is nothing to undo.
  if (all[n].value === v && Object.keys(to).every((id) => p.params[id] === sanitize(mustParam(id), to[id]))) return
  turn(`macro:${n}`, to, { macros: all.map((m, k) => (k === n ? { ...m, value: v } : m)) }, i, true)
}
/** Changes a macro's name or what it reaches. What it already reached stays where it is until the next turn. */
export function editMacro(n: number, change: Partial<Macro>, key = '') {
  editPart(key, (p) => ({ ...p, macros: partMacros(p).map((m, k) => (k === n ? { ...m, ...change } : m)) }))
}
/** A place on the pad, on a controller or anywhere else a control or a macro can be moved from: 0 to 1. */
export function setSpot(spots: readonly (readonly [string, number])[], key: string, i = get().focus) {
  const p = get().project.parts[i], all = partMacros(p), values: Record<string, number> = {}
  let macros = all
  for (const [id, n] of spots) {
    const m = macroOf(id)
    if (m >= 0) { Object.assign(values, reached(all[m], n)); macros = macros.map((x, k) => (k === m ? { ...x, value: n } : x)) } else values[id] = fromNorm(mustParam(id), n)
  }
  turn(key, values, macros === all ? undefined : { macros }, i, true)
}
export const macroOf = (id: string) => (/^macro:[0-3]$/.test(id) ? Number(id[6]) : -1)
/** Where a control or a macro stands, 0 to 1. */
export const spotOf = (p: ProjectPart, id: string) => { const m = macroOf(id); return m >= 0 ? partMacros(p)[m].value : toNorm(mustParam(id), p.params[id]) }
export const spotName = (p: ProjectPart, id: string) => { const m = macroOf(id); return m >= 0 ? partMacros(p)[m].name : `${moduleById.get(mustParam(id).module)!.name}, ${mustParam(id).name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` }
export function setFocus(focus: number) {
  if (!get().project.parts[focus]) return
  endGesture()
  set({ focus, page: 0, pending: null, cable: null })
}
export function loadPatch(x: Patch, at = get().focus) {
  endGesture()
  editPart('', (p) => ({ ...p, name: x.name.slice(0, 40), params: { ...x.params }, quick: x.quick && [...x.quick], macros: x.macros && structuredClone(x.macros), cables: x.cables.map((c) => ({ ...c, id: cableId() })), ...(x.sampleKey || x.sampling ? { sampleKey: x.sampleKey ?? null, sampleName: x.sampleName ?? null, sampling: x.sampling } : {}) }), at)
  set({ pending: null, cable: null, announce: `Loaded ${x.name} into instrument ${letterOf(at)}` })
}
export function openProject(project: Project, projectId: string | null) {
  endGesture()
  set((s) => ({
    loads: s.loads + 1, project: seated(project), projectId, past: [], future: [], focus: 0, page: 0, pending: null, cable: null, probe: null, playing: false, paused: false, previewing: null, cue: [], compare: null, recording: false, take: null, saved: 'clean',
  }))
}

// ---- cables -------------------------------------------------------------------

export function plug(from: string, to: string) {
  const v = checkConnection(from, to, part().cables)
  if (!v.ok) {
    notify('error', v.reason)
    set({ pending: null, announce: aloud(v.reason) })
    return false
  }
  const c: Cable = { id: cableId(), from, to, amount: 1, color: BY_SIGNAL }
  endGesture()
  editPart('', (p) => ({ ...p, cables: connect(p.cables, c) }))
  set({ pending: null, cable: c.id, announce: aloud(v.feedback ? 'Connected as a feedback loop' : 'Connected') })
  if (v.feedback) notify('info', 'Feedback loop made. It runs one block late and is softly limited.')
  return true
}
export function unplug(id: string) {
  endGesture()
  // Without this cable the internal connection returns, and may close a loop through another one.
  const was = part().cables, left = cleanCables(was.filter((c) => c.id !== id))
  editPart('', (p) => ({ ...p, cables: left }))
  if (left.length < was.length - 1) notify('info', 'Another cable was removed too, because it would now have made a loop that cannot play.')
  set({ cable: null, announce: aloud('Cable removed') })
}
export function setCable(id: string, change: Partial<Pick<Cable, 'amount' | 'color'>>) {
  editPart(`cable:${id}`, (p) => ({ ...p, cables: p.cables.map((c) => { const next = { ...c, ...change }; return c.id === id ? { ...next, amount: next.amount + 0 } : c }) }))
}
/** Click-to-patch from either end, shared by the 3D jacks and the 2D list. */
export function touchJack(kind: 'in' | 'out', id: string) {
  const { pending } = get()
  if (kind === 'out') {
    set({ pending: pending === id ? null : id, announce: aloud(pending === id ? 'Cable put down' : 'Output picked. Choose an input.') })
    return
  }
  if (pending) return void plug(pending, id)
  const c = part().cables.find((x) => x.to === id)
  if (c) {
    // Lifting a plug out of an input leaves you holding the other end.
    unplug(c.id)
    set({ pending: c.from, announce: aloud('Cable lifted. Choose another input, or press Escape to drop it.') })
  } else notify('info', 'Start from an output jack, then choose this input.')
}

// ---- patterns -----------------------------------------------------------------

export const pattern = (): Pattern => part().patterns[part().active]
export function editPatternAt(i: number, at: number, key: string, fn: (p: Pattern) => Pattern) {
  editPart(key && `pat:${key}`, (p) => {
    const cur = p.patterns[at], n = cur && fn(cur)
    return n === cur ? p : { ...p, patterns: p.patterns.map((x, k) => (k === at ? n : x)) }
  }, i)
}
export const editPattern = (key: string, fn: (p: Pattern) => Pattern) => editPatternAt(get().focus, part().active, key, fn)
export const nextNoteId = (p: Pattern) => p.notes.reduce((m, n) => Math.max(m, n.id), 0) + 1
/** The same while recording, when some of the old notes may be gone: a new one that took over the number of one of them would be left out with them. */
const freshId = (p: Pattern, at: number) => Math.max(nextNoteId(p), ...[...((get().recording && get().take?.old.get(seat())?.[at]) || [])].map((id) => id + 1))
export function addNote(n: Partial<Note> & Pick<Note, 'start' | 'pitch'>, key = '', at = part().active): number {
  const cur = part().patterns[at]
  if (cur.notes.length >= MAX_NOTES) {
    notify('error', `A pattern holds ${MAX_NOTES} notes.`)
    return -1
  }
  const id = freshId(cur, at)
  editPatternAt(get().focus, at, key, (p) => ({ ...p, notes: [...p.notes, { length: 1, velocity: 0.8, accent: false, probability: 1, ...n, id }] }))
  return id
}
/** Adds several notes in one undo step and returns their ids, or none when the pattern is full. */
export function addNotes(list: readonly Omit<Note, 'id'>[]): number[] {
  const cur = pattern(), first = freshId(cur, part().active)
  if (!list.length) return []
  if (cur.notes.length + list.length > MAX_NOTES) {
    notify('error', `A pattern holds ${MAX_NOTES} notes.`)
    return []
  }
  endGesture()
  editPattern('', (p) => ({ ...p, notes: [...p.notes, ...list.map((n, i) => ({ ...n, id: first + i }))] }))
  return list.map((_, i) => first + i)
}
export const changeNotes = (ids: ReadonlySet<number>, fn: (n: Note) => Note, key: string) =>
  editPattern(key, (p) => ({ ...p, notes: p.notes.map((n) => (ids.has(n.id) ? fn(n) : n)) }))
export const removeNotes = (ids: ReadonlySet<number>) => editPattern('', (p) => ({ ...p, notes: p.notes.filter((n) => !ids.has(n.id)) }))
/** Step buttons: an empty step gets the last used pitch, a filled one is cleared. */
export function toggleStep(step: number, pitch: number) {
  // The buttons of the 3D model are there for steps this pattern does not have, too.
  if (step >= pattern().length) return
  const at = pattern().notes.filter((n) => cellOf(n.start, pattern().length) === step)
  if (at.length) removeNotes(new Set(at.map((n) => n.id)))
  else addNote({ start: step, pitch, length: 0.8 })
}
/** One step of one row: the other notes that sound there stay. */
export function toggleStepOf(step: number, pitch: number) {
  const pat = pattern(), mine = pat.notes.filter((n) => n.pitch === pitch && cellOf(n.start, pat.length) === step)
  if (mine.length) removeNotes(new Set(mine.map((n) => n.id)))
  else addNote({ start: step, pitch, length: 0.8 })
}
export function setPatternLength(length: number) {
  editPattern('len', (p) => ({ ...p, length }))
  if (get().page * 16 >= length) set({ page: 0 })
}
/** The patterns of a part up to number `n`. New ones are as long as the one that is open. */
export function upTo(p: ProjectPart, n: number): Pattern[] {
  return p.patterns.length > n ? p.patterns : [...p.patterns, ...Array.from({ length: n + 1 - p.patterns.length }, () => emptyPattern(p.patterns[p.active].length))]
}
/** Opens a pattern in the part being edited, or several parts at once. */
/** `live`: while the song plays. Such changes in a row are one step of Undo, or a set played by hand would push all the work out of it. */
export function choosePattern(i: number, wanted: ReadonlyMap<number, number> = new Map([[get().focus, i]]), live = false) {
  edit(live ? LIVE : '', (q) => {
    const parts = q.parts.map((p, k) => {
      const n = Math.min(wanted.get(k) ?? -1, MAX_PATTERNS - 1)
      return n < 0 || n === p.active ? p : { ...p, patterns: upTo(p, n), active: n }
    })
    return parts.every((p, k) => p === q.parts[k]) ? q : { ...q, parts }
  })
}
/** One step of Undo that changes the list of patterns of an instrument. Scenes go on naming the same pattern; one that names a deleted pattern rests. */
function repattern(i: number, change: (p: ProjectPart) => { patterns: Pattern[]; from: readonly number[]; active: number }) {
  endGesture()
  edit('', (q) => {
    const { patterns, from, active } = change(q.parts[i])
    return { ...q, parts: q.parts.map((x, k) => (k === i ? { ...x, patterns, active } : x)), scenes: q.scenes.map((s) => (s.patterns[i] < 0 ? s : { ...s, patterns: s.patterns.map((n, k) => (k === i ? from.indexOf(n) : n)) })) }
  })
  if (i === get().focus) set({ page: 0 })
}
const roomForPattern = (i: number) => {
  if (get().project.parts[i].patterns.length < MAX_PATTERNS) return true
  notify('info', `An instrument holds ${MAX_PATTERNS} patterns. Delete one to make room.`)
  return false
}
export const patternName = (p: Pick<ProjectPart, 'patterns'>, n: number) => p.patterns[n]?.name || `Pattern ${n + 1}`
/** An empty pattern at the end, as long as the open one, and opens it. */
export function addPattern(i = get().focus): boolean {
  if (!roomForPattern(i)) return false
  repattern(i, (p) => ({ patterns: [...p.patterns, emptyPattern(p.patterns[p.active].length)], from: [...p.patterns.keys()], active: p.patterns.length }))
  say(`Pattern ${get().project.parts[i].patterns.length} added, empty`)
  return true
}
/** A copy right after it, which opens. */
export function duplicatePattern(at = part().active, i = get().focus): boolean {
  if (!roomForPattern(i)) return false
  repattern(i, (p) => {
    const q = structuredClone(p.patterns[at]), keys = [...p.patterns.keys()]
    if (q.name) q.name = `${q.name.replace(/ copy$/, '').slice(0, 35)} copy`
    return { patterns: p.patterns.toSpliced(at + 1, 0, q), from: keys.toSpliced(at + 1, 0, -2), active: at + 1 }
  })
  say(`Copied to pattern ${at + 2}`)
  return true
}
export function deletePattern(at = part().active, i = get().focus) {
  const p = get().project.parts[i]
  if (p.patterns.length < 2) return
  const name = patternName(p, at)
  repattern(i, (x) => ({ patterns: x.patterns.toSpliced(at, 1), from: [...x.patterns.keys()].toSpliced(at, 1), active: x.active > at || x.active === x.patterns.length - 1 ? x.active - 1 : x.active }))
  gone(`${name} deleted.`)
}
export function movePattern(at: number, by: -1 | 1, i = get().focus) {
  const to = at + by
  if (to < 0 || to >= get().project.parts[i].patterns.length) return
  repattern(i, (p) => {
    const from = [...p.patterns.keys()]
    from.splice(to, 0, ...from.splice(at, 1))
    return { patterns: from.map((k) => p.patterns[k]), from, active: from.indexOf(p.active) }
  })
  say(`Moved to place ${to + 1}`)
}
export const renamePattern = (text: string, at = part().active, i = get().focus) => {
  const name = text.trim().slice(0, 40)
  endGesture()
  editPatternAt(i, at, '', (q) => { const { name: was, ...rest } = q; return name === (was ?? '') ? q : name ? { ...rest, name } : rest })
}
/** Automating the choice of sample would need another file loaded mid-pattern, so it is not offered. */
export const AUTOMATABLE = PARAMS.filter((p) => p.id !== 'sampler.sample')
/** `line`: where the stroke came from, so that a quick one leaves no step out on its way. */
export function setLane(param: string, step: number, value: number | null, line?: { step: number; value: number }) {
  const lo = Math.min(step, line?.step ?? step), hi = Math.max(step, line?.step ?? step)
  const on = (i: number) => (i === step || !line || value === null ? value : line.value + ((value - line.value) * (i - line.step)) / (step - line.step))
  editPattern(`lane:${param}`, (p) => {
    const lane = p.lanes.find((l) => l.param === param) ?? { param, smooth: true, values: Array(64).fill(null) as (number | null)[] }
    const values = Array.from({ length: 64 }, (_, i) => (i === step || (i >= lo && i <= hi && i !== line?.step) ? on(i) : (lane.values[i] ?? null)))
    const rest = p.lanes.filter((l) => l.param !== param)
    return { ...p, lanes: values.every((v) => v === null) ? rest : [...rest, { ...lane, values }] }
  })
}
export { get as state, set as setState }
export type { ScaleId }
