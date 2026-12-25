import { create } from 'zustand'
import { subscribeWithSelector } from 'zustand/middleware'
import type { Note, Pattern } from '../dsp/score.ts'
import type { ChordId, ScaleId } from '../music/theory.ts'
import { type Cable, cableId, checkConnection, cleanCables, connect } from '../patch/rules.ts'
import { type Patch, type Project, type ProjectPart, MAX_NOTES, MAX_PATTERNS, emptyPattern, newProject } from '../project/schema.ts'
import { PARAMS, mustParam } from '../spec/instrument.ts'
import { sanitize } from '../spec/values.ts'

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
  recording: boolean
  chord: ChordId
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
    hover: null, pending: null, cable: null, probe: null, page: 0, playing: false, recording: false, chord: 'off', lock: false,
    octave: 0, hold: false, touchVelocity: 0.8, notices: [], announce: '', learn: null, ccMap: {},
  })),
)
const get = useStore.getState
const set = useStore.setState

const HISTORY = 100
let lastKey = '', lastAt = 0
/**
 * Every change to the project goes through here. Edits sharing a key within 700 ms fold into one
 * undo step, so a knob turn is undone as a turn and not as two hundred values.
 */
export function edit(key: string, fn: (p: Project) => Project) {
  const s = get(), next = fn(s.project)
  if (next === s.project) return
  const now = performance.now(), fold = key !== '' && key === lastKey && now - lastAt < 700
  lastKey = key
  lastAt = now
  set({
    project: next, future: [],
    past: fold ? s.past : [...s.past.slice(-(HISTORY - 1)), s.project],
  })
}
/** Closes the current undo step, called when a gesture ends. */
export const endGesture = () => { lastKey = '' }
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
  const v = sanitize(mustParam(id), value)
  editPart(`param:${id}`, (p) => (p.params[id] === v ? p : { ...p, params: { ...p.params, [id]: v } }), i)
}
export function setFocus(focus: number) {
  endGesture()
  set({ focus, page: 0, pending: null, cable: null })
}
export function loadPatch(x: Patch) {
  endGesture()
  editPart('', (p) => ({ ...p, name: x.name.slice(0, 40), params: { ...x.params }, quick: x.quick && [...x.quick], cables: x.cables.map((c) => ({ ...c, id: cableId() })) }))
  set({ pending: null, cable: null, announce: `Loaded ${x.name} into part ${'ABCD'[get().focus]}` })
}
export function openProject(project: Project, projectId: string | null) {
  endGesture()
  set((s) => ({
    loads: s.loads + 1, project, projectId, past: [], future: [], focus: 0, page: 0, pending: null, cable: null, probe: null, playing: false, recording: false, saved: 'clean',
  }))
}

// ---- cables -------------------------------------------------------------------

const COLORS = 6
export function plug(from: string, to: string) {
  const v = checkConnection(from, to, part().cables)
  if (!v.ok) {
    notify('error', v.reason)
    set({ pending: null, announce: aloud(v.reason) })
    return false
  }
  const c: Cable = { id: cableId(), from, to, amount: 1, color: part().cables.length % COLORS }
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
export function addNote(n: Partial<Note> & Pick<Note, 'start' | 'pitch'>, key = ''): number {
  const cur = pattern()
  if (cur.notes.length >= MAX_NOTES) {
    notify('error', `A pattern holds ${MAX_NOTES} notes.`)
    return -1
  }
  const id = nextNoteId(cur)
  editPattern(key, (p) => ({ ...p, notes: [...p.notes, { length: 1, velocity: 0.8, accent: false, probability: 1, ...n, id }] }))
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
export function choosePattern(i: number) {
  editPart('', (p) => {
    const patterns = [...p.patterns]
    while (patterns.length <= Math.min(i, MAX_PATTERNS - 1)) patterns.push(emptyPattern(p.patterns[p.active].length))
    return { ...p, patterns, active: Math.min(i, MAX_PATTERNS - 1) }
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
