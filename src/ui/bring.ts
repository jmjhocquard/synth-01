/** What the library writes into the open project: phrases, rhythms and movements. Each is one step of Undo. */
import { type Bed, type Movement, type Plan, holds } from '../content/movements.ts'
import { type Figure, isRhythm } from '../content/phrasebook.ts'
import { presetById } from '../content/presets.ts'
import { type Note, type Pattern, swung } from '../dsp/score.ts'
import { type ScaleId, inScale, isScale } from '../music/theory.ts'
import { NEW_COLORS } from '../patch/colors.ts'
import { cableId, checkConnection, connect } from '../patch/rules.ts'
import { MAX_NOTES, MAX_PATTERNS, type Project, type ProjectPart } from '../project/schema.ts'
import { preview, stopPreview } from '../state/engine.ts'
import { edit, endGesture, notify, state } from '../state/store.ts'
import { letter, originOf } from './library.ts'
import { useUi } from './ui.ts'

/** A pattern holds at most this many steps. */
const MOST = 64
export type How = 'add' | 'replace' | 'new'
export const isFree = (x?: Pattern) => !x || (!x.notes.length && !x.lanes.length)
export const isFresh = (p: Project) => p.parts.every((x) => x.patterns.every((q) => !q.notes.length))
/** Whether a sound plays a drum on every key, as rhythms expect. */
export const isKit = (params: Readonly<Record<string, number>>) => params['mixer.sampler'] > 0 && params['sampler.sample'] === 4

/** The shortest length in which both come out whole, or the longer of the two if that is too long for a pattern. */
export function together(a: number, b: number): number {
  const most = Math.max(a, b), least = Math.min(a, b)
  for (let n = most; n <= MOST; n += most) if (n % least === 0) return n
  return most
}
/** A pattern played again and again until it fills `length` steps. */
export function filled(p: Pattern, length: number): Pattern {
  if (p.length === length) return p
  const whole = length % p.length === 0, notes: Note[] = []
  for (let from = 0; from < length; from += p.length) for (const n of p.notes) {
    const start = n.start + from
    if (n.start < p.length && start < length) notes.push({ ...n, id: notes.length + 1, start, length: whole ? n.length : Math.max(0.05, Math.min(n.length, length - start)) })
  }
  return { length, notes, lanes: p.lanes.map((l) => ({ ...l, values: Array.from({ length: MOST }, (_, i) => (i < length ? (l.values[i % p.length] ?? null) : null)) })) }
}
/** Two notes of the same pitch at the same time cannot both be played. A tied note may reach a hair into the next. */
const clash = (a: Note, b: Note) => a.pitch === b.pitch && (a.start === b.start || (a.start < b.start + b.length - 0.1 && b.start < a.start + a.length - 0.1))
/** What is there with a figure beside it. What is there wins wherever the two want the same note or the same lane. */
export function beside(mine: Pattern, figure: Pattern): { pattern: Pattern; dropped: number; lanes: number } {
  const length = together(mine.length, figure.length), a = filled(mine, length), b = filled(figure, length)
  const extra = b.notes.filter((n) => !a.notes.some((m) => clash(m, n))), first = a.notes.reduce((m, n) => Math.max(m, n.id), 0) + 1, lanes = b.lanes.filter((l) => !a.lanes.some((x) => x.param === l.param))
  return { pattern: { length, notes: [...a.notes, ...extra.map((n, i) => ({ ...n, id: first + i }))], lanes: [...a.lanes, ...lanes] }, dropped: b.notes.length - extra.length, lanes: b.lanes.length - lanes.length }
}
/** Semitones from the key of a figure to that of the song, the shorter way round, but never down to where a bass is no longer heard. */
export function shift(f: Figure, key: number): number {
  if (isRhythm(f)) return 0
  const by = ((key - f.key + 18) % 12) - 6
  return Math.min(...f.pattern.notes.map((n) => n.pitch)) + by < 26 ? by + 12 : by
}
/** The empty pattern to write into: the open one, or else one the song does not count on as a rest, or else a new one. */
function emptyOf(project: Project, focus: number): number {
  const { patterns, active } = project.parts[focus], rests = new Set(project.scenes.map((s) => s.patterns[focus]))
  if (isFree(patterns[active])) return active
  const spare = patterns.findIndex((q, i) => isFree(q) && !rests.has(i))
  return spare >= 0 ? spare : patterns.length < MAX_PATTERNS || !patterns.some(isFree) ? patterns.length : patterns.findIndex(isFree)
}
export interface Fit { /** Pattern it goes into, and what that pattern becomes. */ at: number; pattern: Pattern; by: number; /** The song has no notes, so it takes tempo and key. */ fresh: boolean; dropped: number; lanes: number; /** Share of its notes in the scale of the song. */ inKey: number }
/** Works out what choosing a figure would do, without doing it. A string says why it cannot be done. */
export function fitting(f: Figure, how: How, project: Project = state().project, focus = state().focus): Fit | string {
  const p = project.parts[focus], fresh = isFresh(project), by = fresh ? 0 : shift(f, project.key), scale: ScaleId = isScale(project.scale) ? project.scale : 'chromatic'
  const figure = { ...f.pattern, notes: f.pattern.notes.map((n) => ({ ...n, pitch: n.pitch + by })) }, at = how === 'new' ? emptyOf(project, focus) : p.active
  if (at >= MAX_PATTERNS) return `All ${MAX_PATTERNS} patterns of instrument ${letter(focus)} are in use. Clear one, or choose another instrument.`
  const { pattern, dropped, lanes } = how === 'add' && !isFree(p.patterns[at]) ? beside(p.patterns[at], figure) : { pattern: figure, dropped: 0, lanes: 0 }
  if (pattern.notes.length > MAX_NOTES) return `Together that is ${pattern.notes.length} notes, and a pattern holds ${MAX_NOTES}. Put it in a new pattern instead.`
  return { at, pattern, by, fresh, dropped, lanes, inKey: fresh || isRhythm(f) ? 1 : figure.notes.filter((n) => inScale(n.pitch, project.key, scale)).length / figure.notes.length }
}
/** Writes a figure into the selected part. With `bring`, the part gets the sound the figure was made for. */
export function place(f: Figure, how: How, bring: boolean): boolean {
  const { project, focus } = state(), to = fitting(f, how)
  if (typeof to === 'string') { notify('error', to); return false }
  const s = presetById.get(f.sound)!
  endGesture()
  edit('', (x) => ({
    ...x, mode: 'pattern', ...(to.fresh ? { tempo: f.tempo, swing: f.swing ?? 0.5, ...(isRhythm(f) ? {} : { key: f.key, scale: f.scale }) } : {}),
    parts: x.parts.map((q, i): ProjectPart => {
      if (i !== focus) return q
      const patterns = [...q.patterns]
      const { name } = patterns[to.at] ?? {}
      patterns[to.at] = name ? { ...to.pattern, name } : to.pattern
      return { ...q, patterns, active: to.at, ...(bring ? { name: s.name, params: { ...s.params }, quick: s.quick && [...s.quick], macros: undefined, cables: s.cables.map((c) => ({ ...c, id: cableId() })) } : {}) }
    }),
  }))
  const done = how === 'add' && !isFree(project.parts[focus].patterns[to.at]) ? 'added to' : how === 'replace' && !isFree(project.parts[focus].patterns[to.at]) ? 'took the place of' : 'written into', gone = bring && project.parts[focus].name !== s.name ? ` It plays ${s.name} instead of ${project.parts[focus].name}.` : ''
  notify('info', `${f.name} ${done} pattern ${to.at + 1} of instrument ${letter(focus)}.${gone}${project.mode === 'song' ? ' Play now loops the open patterns instead of the song.' : ''} Undo takes it back.`)
  return true
}
/** Plays a figure beside the project, with its own sound or with that of the selected part. */
export function hearFigure(f: Figure, mine = false) {
  const { project, focus, previewing } = state(), id = `figure:${f.id}${mine ? ':mine' : ''}`, own = project.parts[focus], p = mine ? own : presetById.get(f.sound)!, len = f.pattern.length, step = 15 / f.tempo
  if (previewing === id) return stopPreview()
  const laps = Array.from({ length: Math.ceil(32 / len) }, (_, i) => f.pattern.notes.map((n) => ({ ...n, start: n.start + i * len }))).flat()
  const notes = laps.filter((n) => n.probability > 0.5).flatMap((n) => {
    const hits = n.repeat ?? 1, gap = n.length / hits
    return Array.from({ length: hits }, (_, k) => ({ at: swung(n.start + k * gap, f.swing ?? 0.5) * step, length: (n.length / hits) * (hits > 1 ? 0.9 : 1) * step, note: n.pitch, velocity: Math.min(1, n.velocity + (n.accent ? 0.2 : 0)) }))
  })
  void preview(id, { params: p.params, cables: p.cables, level: useUi.getState().previewLevel, tempo: f.tempo, notes }, mine ? own : undefined)
}

export const bedOf = (project: Project, focus: number): Bed => { const p = project.parts[focus]; return { params: p.params, cables: p.cables, pattern: p.patterns[p.active], tempo: project.tempo } }
/** The sound of the selected part with a movement in it. */
function moved(p: ProjectPart, m: Plan): Pick<ProjectPart, 'params' | 'cables'> {
  return { params: { ...p.params, ...m.values }, cables: m.cable ? connect(p.cables, { ...m.cable, id: cableId(), color: NEW_COLORS[p.cables.length % NEW_COLORS.length] }) : p.cables }
}
/** Adds a movement to the selected part, and to its open pattern if it is a lane. Returns the plan that was carried out. */
export function move(m: Movement): Plan | null {
  const { project, focus } = state(), bed = bedOf(project, focus), plan = m.plan(bed)
  if (holds(bed, plan)) return plan
  const ok = plan.cable ? checkConnection(plan.cable.from, plan.cable.to, bed.cables) : null
  if (ok && !ok.ok) { notify('error', ok.reason); return null }
  endGesture()
  edit('', (x) => ({
    ...x, parts: x.parts.map((q, i) => (i !== focus ? q : {
      ...q, ...moved(q, plan), patterns: plan.lane ? q.patterns.map((y, k) => (k === q.active ? { ...y, lanes: [...y.lanes.filter((l) => l.param !== plan.lane!.param), plan.lane!] } : y)) : q.patterns,
    })),
  }))
  notify('info', `${m.name} added to ${plan.lane ? `pattern ${project.parts[focus].active + 1} of ` : ''}instrument ${letter(focus)}. Undo takes it back.`)
  return plan
}
/** A held chord with the movement in it. Lanes belong to a pattern, and a preview has none, so those cannot be heard this way. */
export function hearMovement(m: Movement) {
  const { project, focus, previewing } = state(), id = `motion:${m.id}`, p = project.parts[focus]
  if (previewing === id) return stopPreview()
  const plan = m.plan(bedOf(project, focus)), e = originOf(p.name), notes = (e?.try ?? [48, 60, 64, 67]).map((note) => ({ at: 0, length: Math.min(8.5, Math.max(4, plan.seconds)), note, velocity: 0.75 }))
  if (!plan.lane) void preview(id, { ...moved(p, plan), level: useUi.getState().previewLevel, tempo: project.tempo, notes }, p)
}
