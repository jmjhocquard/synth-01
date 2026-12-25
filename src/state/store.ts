import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type { Cue } from '../dsp/rack.ts'
import { NEW_COLORS } from '../patch/colors.ts'
import type { Note, Pattern } from '../dsp/score.ts'
import type { ChordId, VoicingId, ScaleId } from '../music/theory.ts'
import { type Macro, macrosFor, reached } from '../music/live.ts'
import { type Cable, cableId, checkConnection, cleanCables, connect } from '../patch/rules.ts'
import { type Patch, type Project, type ProjectPart, MAX_NOTES, MAX_PATTERNS, emptyPattern, newProject } from '../project/schema.ts'
import { PARAMS, moduleById, mustParam, paramById } from '../spec/instrument.ts'
import { fromNorm, sanitize, toNorm } from '../spec/values.ts'

export type Mode = 'perform' | 'shape' | 'patch' | 'sequence'
export interface Notice { id: number; kind: 'info' | 'error'; text: string }
export interface Hover { kind: 'param' | 'port' | 'other'; id: string }

interface State {
  project: Project
  /** Database id of the open project, null until first saved. */
  projectId: string | null
  /** Counts project loads, so the engine can tell a new project from an edit. */
  loads: number
  saved: 'clean' | 'pending' | 'saving' | 'failed'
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
  /** Patterns that take over at a coming place in the song, one entry for each part. */
  cue: Cue
  /** While a changed sound is compared: the original that is heard in its place, and the changes it stands in for. The project keeps the changes. */
  compare: { part: number; patch: Patch; params: Patch['params']; cables: Patch['cables'] } | null
  recording: boolean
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
  ccMap: Record<number, string>
}
export const useStore = create<State>()(
  subscribeWithSelector((): State => ({
    project: newProject(), projectId: null, loads: 0, saved: 'clean', past: [], future: [], focus: 0, mode: 'perform', module: 'filter',
    hover: null, pending: null, cable: null, probe: null, page: 0, playing: false, paused: false, previewing: null, cue: [], compare: null, recording: false, chord: 'off', voicing: 'root', own: null, stepIn: false, lock: false,
    octave: 0, hold: false, touchVelocity: 0.8, notices: [], announce: '', learn: null, ccMap: {},
  })),
)
const get = useStore.getState
const set = useStore.setState

// Whatever changes the sound ends the comparison: a turned knob, another sound, Undo.
useStore.subscribe((s) => s.project, (p) => {
  const c = get().compare
  if (c && (p.parts[c.part].params !== c.params || p.parts[c.part].cables !== c.cables)) set({ compare: null })
})
let heardFor: [Project, State['compare'], Project] | null = null
/** The project as it sounds: the same, but for a sound that is being compared with its original. */
export function heard(): Project {
  const { project, compare: c } = get()
  if (!c) return project
  if (heardFor?.[0] !== project || heardFor[1] !== c) {
    const { name, params, cables, sampleKey, sampleName } = c.patch
    heardFor = [project, c, { ...project, parts: project.parts.map((x, i) => (i === c.part ? { ...x, name: `${name}, as it was`, params, cables, ...(sampleKey ? { sampleKey, sampleName: sampleName ?? null } : {}) } : x)) }]
  }
  return heardFor[2]
}
const HISTORY = 100
/** The gestures under way, and when each last changed something. */
const recent = new Map<string, number>()
/**
 * Every change to the project goes through here. Edits sharing a key within 700 ms fold into one
 * undo step, so a knob turn is undone as a turn and not as two hundred values. Two of them at once, such as keys and a wheel, are one step together.
 */
export function edit(key: string, fn: (p: Project) => Project) {
  const s = get(), next = fn(s.project)
  if (next === s.project) return
  const now = performance.now(), fold = key !== '' && now - (recent.get(key) ?? -1e9) < 700
  if (key) recent.set(key, now)
  else recent.clear()
  set({
    project: next, future: [],
    past: fold ? s.past : [...s.past.slice(-(HISTORY - 1)), s.project],
  })
}
/** Closes the current undo step, called when a gesture ends. */
export const endGesture = () => recent.clear()
/** Goes on with a change that has its step of Undo already, whatever else is edited meanwhile. */
export const carry = (i: number, fn: (p: ProjectPart) => ProjectPart) => set((s) => ({ project: { ...s.project, parts: s.project.parts.map((x, k) => (k === i ? fn(x) : x)) } }))
export function undo() {
  const { past, future, project } = get()
  const p = past.at(-1)
  if (!p) return
  endGesture()
  set({ project: p, past: past.slice(0, -1), future: [project, ...future], announce: aloud('Undone'), cable: null })
}
export function redo() {
  const { past, future, project } = get()
  const p = future[0]
  if (!p) return
  endGesture()
  set({ project: p, past: [...past, project], future: future.slice(1), announce: aloud('Redone'), cable: null })
}

let notice = 0
export function notify(kind: Notice['kind'], text: string) {
  const id = ++notice
  set((s) => ({ notices: [...s.notices.filter((n) => n.text !== text).slice(-2), { id, kind, text }] }))
  setTimeout(() => dismiss(id), kind === 'error' ? 9000 : 4500)
}
export const dismiss = (id: number) => set((s) => ({ notices: s.notices.filter((n) => n.id !== id) }))
/** Live regions only speak when their text changes, so a message said twice running needs a difference nobody hears. */
export const aloud = (text: string) => (get().announce === text ? `${text}\u00a0` : text)
export const say = (text: string) => set({ announce: aloud(text) })

// ---- parts --------------------------------------------------------------------

export const part = () => get().project.parts[get().focus]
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
export const canMove = (id: string) => macroOf(id) >= 0 || paramById.has(id)
/** Where a control or a macro stands, 0 to 1. */
export const spotOf = (p: ProjectPart, id: string) => { const m = macroOf(id); return m >= 0 ? partMacros(p)[m].value : toNorm(mustParam(id), p.params[id]) }
export const spotName = (p: ProjectPart, id: string) => { const m = macroOf(id); return m >= 0 ? partMacros(p)[m].name : `${moduleById.get(mustParam(id).module)!.name}, ${mustParam(id).name.replace(/^[A-Z](?=[a-z])/, (c) => c.toLowerCase())}` }
export function setFocus(focus: number) {
  endGesture()
  set({ focus, page: 0, pending: null, cable: null })
}
export function loadPatch(x: Patch) {
  endGesture()
  editPart('', (p) => ({ ...p, name: x.name.slice(0, 40), params: { ...x.params }, quick: x.quick && [...x.quick], macros: x.macros && structuredClone(x.macros), cables: x.cables.map((c) => ({ ...c, id: cableId() })), ...(x.sampleKey ? { sampleKey: x.sampleKey, sampleName: x.sampleName ?? null } : {}) }))
  set({ pending: null, cable: null, announce: `Loaded ${x.name} into part ${'ABCD'[get().focus]}` })
}
export function openProject(project: Project, projectId: string | null) {
  endGesture()
  set((s) => ({
    loads: s.loads + 1, project, projectId, past: [], future: [], focus: 0, page: 0, pending: null, cable: null, probe: null, playing: false, paused: false, previewing: null, cue: [], compare: null, recording: false, saved: 'clean',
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
  const c: Cable = { id: cableId(), from, to, amount: 1, color: NEW_COLORS[part().cables.length % NEW_COLORS.length] }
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
export function addNote(n: Partial<Note> & Pick<Note, 'start' | 'pitch'>, key = '', at = part().active): number {
  const cur = part().patterns[at]
  if (cur.notes.length >= MAX_NOTES) {
    notify('error', `A pattern holds ${MAX_NOTES} notes.`)
    return -1
  }
  const id = nextNoteId(cur)
  editPatternAt(get().focus, at, key, (p) => ({ ...p, notes: [...p.notes, { length: 1, velocity: 0.8, accent: false, probability: 1, ...n, id }] }))
  return id
}
/** Adds several notes in one undo step and returns their ids, or none when the pattern is full. */
export function addNotes(list: readonly Omit<Note, 'id'>[]): number[] {
  const cur = pattern(), first = nextNoteId(cur)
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
  const at = pattern().notes.filter((n) => Math.floor(n.start) === step)
  if (at.length) removeNotes(new Set(at.map((n) => n.id)))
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
export function choosePattern(i: number, wanted: ReadonlyMap<number, number> = new Map([[get().focus, i]])) {
  edit('', (q) => {
    const parts = q.parts.map((p, k) => {
      const n = Math.min(wanted.get(k) ?? -1, MAX_PATTERNS - 1)
      return n < 0 || n === p.active ? p : { ...p, patterns: upTo(p, n), active: n }
    })
    return parts.every((p, k) => p === q.parts[k]) ? q : { ...q, parts }
  })
}
/** Automating the choice of sample would need another file loaded mid-pattern, so it is not offered. */
export const AUTOMATABLE = PARAMS.filter((p) => p.id !== 'sampler.sample')
export function setLane(param: string, step: number, value: number | null) {
  editPattern(`lane:${param}`, (p) => {
    const lane = p.lanes.find((l) => l.param === param) ?? { param, smooth: true, values: Array(64).fill(null) as (number | null)[] }
    const values = Array.from({ length: 64 }, (_, i) => (i === step ? value : (lane.values[i] ?? null)))
    const rest = p.lanes.filter((l) => l.param !== param)
    return { ...p, lanes: values.every((v) => v === null) ? rest : [...rest, { ...lane, values }] }
  })
}
export { get as state, set as setState }
export type { ScaleId }
