/** Recordings and instruments: which sound a key stands for, and putting recordings into an instrument. */
import { isIos } from '../audio/life.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { type Patch, defaultParams } from '../project/schema.ts'
import { COMPUTER, PHONE, type Room, type Sampling, type Source, keysOf, kitOf, roomFor, wholeZone } from '../sampling/zone.ts'
import { loadSample } from './db.ts'
import { addRecording, recordings, soundOf } from './recordings.ts'
import { editPart, endGesture, part, state } from './store.ts'

/**
 * The sound a key stands for, in as many channels as it was recorded in. The one way from a key to its sound: recordings first, then the audio
 * that was imported before 2.3, whose keys were made in another way.
 */
export async function soundFor(key: string): Promise<{ data: Float32Array[]; rate: number } | null> {
  const now = await soundOf(key)
  if (now) return now
  const old = await loadSample(key)
  return old ? { data: [old.data], rate: old.rate } : null
}
/** What the engine plays: one channel. A single channel is passed on as it is, not copied. */
export function mono(data: readonly Float32Array[]): Float32Array {
  if (data.length < 2) return data[0] ?? new Float32Array(0)
  const out = new Float32Array(data[0].length)
  for (const d of data) for (let i = 0; i < out.length; i++) out[i] += d[i] / data.length
  return out
}
/** What a playing sampler needs besides its zones: the control on User, and its channel open. */
const opened = (params: Record<string, number>) => ({ ...params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': params['mixer.sampler'] || 0.75 })
/** Gives an instrument other zones. `gesture` joins the steps of one drag into one step of Undo, as with knobs; empty stands for itself. */
export function setSampling(to: Sampling, gesture = '', at = state().focus) {
  editPart(gesture && `zones:${gesture}`, (p) => ({ ...p, sampling: to, params: p.params['sampler.sample'] === USER_SAMPLE ? p.params : opened(p.params) }), at)
}
/** The settings of a sound that is nothing but its recordings: no oscillator beside them, an open filter, and an envelope that leaves their shape alone. */
export const alone = (): Record<string, number> => ({
  ...defaultParams(), 'mixer.a': 0, 'mixer.sampler': 0.75, 'sampler.sample': USER_SAMPLE, 'filter.cutoff': 18000, 'filter.res': 0, 'filter.env': 0, 'filter.track': 0, 'filter.drive': 0, 'env2.attack': 0.001, 'env2.sustain': 1, 'env2.release': 0.05, 'vca.spread': 0,
})
/** Whether the sampler of an instrument is on recordings of the player's own, and not on a built-in sample. */
export const samples = (p: Pick<Patch, 'params' | 'sampling' | 'sampleKey'>) => p.params['sampler.sample'] === USER_SAMPLE && !!(p.sampling || p.sampleKey)
/**
 * Recordings chosen as the sound of an instrument. One that plays recordings already keeps its settings. Any other gets a plain sound, or a piano
 * would go on under them and its envelope would cut them short; they are mixed with a sound that is there from the Sampler in Shape. Says
 * whether the sound was replaced. One step of Undo.
 */
export function takeOver(sampling: Sampling, name: string, at = state().focus): boolean {
  const p = state().project.parts[at], keep = samples(p)
  endGesture()
  if (keep) setSampling(sampling, '', at)
  else editPart('', (x) => ({ ...x, name: name.slice(0, 40), params: alone(), cables: [], quick: undefined, macros: undefined, sampleKey: null, sampleName: null, sampling }), at)
  return !keep
}
/** Puts recordings into an instrument: one over the whole keyboard, or each on a key of its own. Silent. */
export function playWith(all: readonly Source[], how: 'keyboard' | 'kit', at = state().focus) {
  if (!all.length) return false
  return takeOver(how === 'kit' ? kitOf(all) : { pick: 'turn', zones: [wholeZone(all[0])] }, how === 'kit' && all.length > 1 ? `Kit with ${all[0].name}` : all[0].name, at)
}
/**
 * The zones of an instrument, to be edited. One with an audio file from before 2.3 gets a zone that plays all of it, and the file goes into
 * the library of recordings, where a return to 2.2 does not delete it. Null when the instrument plays none of its own.
 */
export async function zonesToEdit(at = state().focus): Promise<Sampling | null> {
  const p = state().project.parts[at] ?? part()
  if (p.sampling) return p.sampling
  const old = p.sampleKey ? await loadSample(p.sampleKey) : null
  if (!old) return null
  const { recording } = await addRecording([old.data], old.rate, p.sampleName ?? 'Imported audio')
  return { pick: 'turn', zones: [wholeZone(recording)] }
}
/** What this device can hold. Phones and tablets end a page that takes too much, computers hardly ever do. */
export const roomHere = (): Room => (isIos() || /Android/.test(navigator.userAgent) ? PHONE : COMPUTER)
/** The longest recording, in frames, that still fits beside those the project plays: what an import may offer. `without` is about to be replaced. */
export async function roomLeft(p: { parts: readonly { sampling?: Sampling }[] } = state().project, without: readonly string[] = []): Promise<number> {
  const keys = new Set(p.parts.flatMap((x) => keysOf(x.sampling)))
  for (const k of without) keys.delete(k)
  const held = (await recordings.list.bulkGet([...keys])).reduce((n, r) => n + (r?.frames ?? 0), 0)
  return roomFor(held, roomHere())
}
/** The recordings of a project that are on this device, for `whySilent`, which cannot wait for the database itself. */
export async function storedKeys(p: { parts: readonly { sampling?: Sampling }[] }): Promise<(key: string) => boolean> {
  const lost = new Set((await Promise.all(p.parts.map((x) => missing(x.sampling)))).flat())
  return (key) => !lost.has(key)
}
/** The recordings of an instrument that are not on this device. */
export async function missing(s?: Sampling): Promise<string[]> {
  const keys = [...new Set(s?.zones.map((x) => x.key))], here = new Set(await recordings.sound.where('key').anyOf(keys).primaryKeys())
  return keys.filter((k) => !here.has(k))
}
