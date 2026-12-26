/** What the editor does to an instrument. Every one of these is one step of Undo, and none of them makes a sound. */
import type { Made } from '../../sampling/change.ts'
import { follow } from '../../sampling/change.ts'
import { beginnings, cutAt, equalParts, phraseOf, strayed, tempoParts } from '../../sampling/slices.ts'
import { type Sampling, type Source, type Zone, tidyAll, wholeZone } from '../../sampling/zone.ts'
import { emptyPattern, MAX_PATTERNS, type ProjectPart } from '../../project/schema.ts'
import { unswung } from '../../dsp/score.ts'
import { hearRecording, stopPreview } from '../../state/engine.ts'
import { addRecording } from '../../state/recordings.ts'
import { setSampling } from '../../state/sampling.ts'
import { carry, endGesture, notify, patternName, placeOf, say, state } from '../../state/store.ts'
import { useUi } from '../ui.ts'
import type { Loaded } from './sound.ts'

const sameZones = (a: Sampling | undefined, b: Sampling) => !!a && JSON.stringify(a) === JSON.stringify(b)
/** The instrument an editor belongs to. By its seat, because the list may change while something is being worked out. */
export const mine = (slot: number): ProjectPart | undefined => state().project.parts[placeOf(slot)]
/** The project as the last movement of a hand left it. When it is another by now, somebody pressed Undo or edited elsewhere, and going on would change that without a step. */
let held: unknown = null
/**
 * Gives the instrument other zones. `go` says which part of a movement of the hand this is: without it the change stands for itself, `first` begins
 * a step of Undo, and `more` goes on with it, however long the hand rests in between.
 */
export function put(slot: number, to: Sampling, go?: 'first' | 'more') {
  const at = placeOf(slot), next = tidyAll(to), was = mine(slot)
  if (!was || sameZones(was.sampling, next)) return false
  if (go === 'more' && held === state().project) carry(at, (p) => ({ ...p, sampling: next }))
  else { endGesture(); setSampling(next, '', at) }
  held = go ? state().project : null
  return true
}
/** For sliders, which end their own steps of Undo as knobs do. */
export function slide(slot: number, to: Sampling, what: string) { const at = placeOf(slot); if (at >= 0) setSampling(tidyAll(to), what, at) }
export const withZone = (s: Sampling, id: number, change: Partial<Zone>): Sampling => ({ ...s, zones: s.zones.map((z) => (z.id === id ? { ...z, ...change } : z)) })

// ---- hearing -------------------------------------------------------------------------

/** Plays a stretch as it was recorded, or stops it when it is what is playing. */
export async function hear(id: string, sound: Pick<Loaded, 'data' | 'rate'>, from: number, to: number, loop: boolean) {
  if (state().previewing === id) return stopPreview()
  if (useUi.getState().muted) return notify('info', 'The speakers are muted. Turn them on in the top bar to hear it.')
  const asked = await hearRecording(id, sound, { from, to, loop, level: useUi.getState().previewLevel })
  if (!asked && state().previewing === null && !useUi.getState().muted) say('No sound came out. Try again.')
}

// ---- slices --------------------------------------------------------------------------

export type Cutting = { by: 'sound'; sense: number } | { by: 'parts'; parts: number } | { by: 'beat'; steps: number }
/** Where a stretch is cut. Without a single beginning in it, sound that has none, it stays whole. */
export function marksFor(c: Cutting, x: Loaded, from: number, to: number, tempo: number): number[] {
  return c.by === 'sound' ? beginnings(x.mono, x.rate, from, to, c.sense) : c.by === 'parts' ? equalParts(from, to, c.parts) : tempoParts(from, to, x.rate, tempo, c.steps).at
}
/** The part of a recording that its zones play, from the first to the last. */
export function used(zones: readonly Zone[], key: string): [number, number] {
  const all = zones.filter((z) => z.key === key)
  return [Math.min(...all.map((z) => z.from)), Math.max(...all.map((z) => z.to))]
}
/** Slices the stretch in use anew. Slices that stay where they are keep what was set on them, and zones of other recordings give way. */
export function sliced(s: Sampling, chosen: Zone, marks: readonly number[]): Sampling {
  const [, to] = used(s.zones, chosen.key), old = s.zones.length > 1 ? s.zones : []
  return { pick: 'turn', zones: cutAt(marks, to, chosen, old) }
}
/** How many written notes would play another sound with these zones, and in how many patterns. */
export function wouldStray(p: ProjectPart, to: Sampling): { notes: number; patterns: number } {
  const keys = strayed(p.sampling?.zones ?? [], to.zones), each = p.patterns.map((q) => q.notes.filter((n) => keys.has(n.pitch)).length)
  return { notes: each.reduce((a, b) => a + b, 0), patterns: each.filter(Boolean).length }
}
/** Changes the slices, and with `along` moves the notes in every pattern to the keys their sounds have now. One step of Undo brings slices, keys and notes back. */
export function recut(slot: number, to: Sampling, along: boolean) {
  const p = mine(slot), keys = strayed(p?.sampling?.zones ?? [], tidyAll(to).zones)
  if (!p || !put(slot, to)) return
  if (along) carry(placeOf(slot), (x) => ({ ...x, patterns: x.patterns.map((q) => (q.notes.some((n) => keys.has(n.pitch)) ? { ...q, notes: q.notes.map((n) => (keys.has(n.pitch) ? { ...n, pitch: keys.get(n.pitch)! } : n)) } : q)) }))
  endGesture()
}
/** Writes one note for each slice, so that they play the loop again. The zones are given with it, so that new slices and their notes are one step of Undo. */
export function writePhrase(slot: number, s: Sampling, steps: number, into: 'open' | 'new'): boolean {
  const at = placeOf(slot), { project } = state(), p = project.parts[at]
  if (!p) return false
  const full = into === 'new' && p.patterns.length >= MAX_PATTERNS
  if (full) { notify('info', `An instrument holds ${MAX_PATTERNS} patterns. Delete one to make room.`); return false }
  const n = into === 'new' ? p.patterns.length : p.active
  const notes = phraseOf(tidyAll(s).zones, steps).map((x, i) => ({ ...x, id: i + 1, start: unswung(x.start, project.swing) }))
  endGesture()
  setSampling(tidyAll(s), '', at)
  carry(at, (x) => { const patterns = into === 'new' ? [...x.patterns, emptyPattern(steps)] : [...x.patterns]; patterns[n] = { ...patterns[n], length: steps, notes }; return { ...x, patterns, active: n } })
  endGesture()
  notify('info', `${notes.length} notes written into ${patternName(mine(slot)!, n)}.${project.mode === 'song' ? ' The project is set to play the song. Choose Pattern beside Play to hear this one.' : ' Press Play to hear them.'} Undo takes them back.`)
  return true
}

// ---- new recordings ------------------------------------------------------------------

/**
 * Makes a new recording and lets zones play it in place of the first one. When the project was changed for another meanwhile, or the instrument is gone,
 * the recording is kept and nothing else happens.
 */
export async function remake(slot: number, s: Sampling, x: Loaded, ids: ReadonlySet<number>, name: string, make: () => Made | Promise<Made>): Promise<boolean> {
  const { loads } = state(), made = await make()
  const { recording } = await addRecording(made.data, x.rate, name)
  const now = mine(slot)
  if (state().loads !== loads || !now) { notify('info', `${recording.name} is in the library. It was not put into an instrument, because the project was changed meanwhile.`); return false }
  const from = now.sampling ?? s
  put(slot, { ...from, zones: from.zones.map((z) => (z.key === x.key && ids.has(z.id) ? { ...follow(z, made, recording.key), name: z.name === x.name ? recording.name : z.name } : z)) })
  return true
}
export const only = (r: Source): Sampling => ({ pick: 'turn', zones: [wholeZone(r)] })
/** Puts the Sample control on the recordings again, after a built-in sample was chosen. */
export function wake(slot: number, s: Sampling) { const at = placeOf(slot); if (at >= 0) { endGesture(); setSampling(s, '', at); endGesture() } }
