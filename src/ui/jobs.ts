import { SILENT, whySilent } from '../audio/audible.ts'
import { gainTo } from '../audio/finish.ts'
import { host } from '../audio/host.ts'
import { type Out, type Plan, type Stretch, audible, dbText, goalOf, lengthText, noteOf, planOf, ringsOn, settled } from '../audio/plan.ts'
import type { Which } from '../audio/render.ts'
import type { Sound } from '../audio/worker.ts'
import { LETTERS, slotOf } from '../dsp/score.ts'
import { packSound, writeFile } from '../files/files.ts'
import { longest } from '../files/limits.ts'
import { KINDS, holds } from '../files/formats.ts'
import { zip } from '../files/zip.ts'
import { noteName } from '../music/theory.ts'
import { type Zone, wholeZone } from '../sampling/zone.ts'
import { type Recording, putRecording } from '../state/recordings.ts'
import { alone, storedKeys, takeOver } from '../state/sampling.ts'
import { download, fileName, power, renderSound } from '../state/engine.ts'
import { addInstrument, called, notify, state } from '../state/store.ts'
import { setUi, useUi } from './ui.ts'

/** The longest sound taken into the library, in seconds: what an instrument of this device can play. */
export const longestKept = (rate: number) => longest({ rate, channels: 2 })
type Data = Float32Array<ArrayBuffer>[]
/** Where a sound goes that is kept as a recording: its name, its tag, and the instrument that plays it at once, by seat. */
export interface Keep { name: string; tag: string; into: 'none' | 'new' | number }
export interface Order {
  out: Out
  stretch: Stretch
  /** Places of the chosen instruments, and the one whose sound plays a single note, on which key. */
  which: readonly number[]
  at: number
  pitch: number
  keep: Keep
}
const aborted = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'
const words = (e: unknown) => (e instanceof Error && e.message ? e.message : 'That did not work.')
const peakText = (p: number) => `peak ${(20 * Math.log10(p + 1e-9)).toFixed(1)} dB`
const changed = (gain: number) => (Math.abs(gain - 1) < 0.005 ? '' : `, ${gain > 1 ? 'raised' : 'lowered'} by ${dbText(gain)}`)

const tooLong = (rate: number) => `Recordings are kept up to ${lengthText(longestKept(rate))}. Save this one as a file, or make it shorter.`
/** Keeps a sound as a recording, and says so. */
async function keepSound(data: Data, rate: number, k: Keep, name = k.name): Promise<{ recording: Recording; said: string }> {
  if (data[0].length > longestKept(rate) * rate) throw new Error(tooLong(rate))
  const { recording, known } = await putRecording(await packSound(data as Float32Array<ArrayBuffer>[], rate, undefined, true), name.trim() || 'Recording', [...new Set(k.tag.split(',').map((t) => t.trim().slice(0, 40)).filter(Boolean))].slice(0, 12))
  return { recording, said: known ? `The same sound is in your samples already, as ${recording.name}` : `${recording.name} is in your samples` }
}
/** Gives a recording to an instrument, or to a new one that plays nothing else. `loads` and the seat tell whether they are still the ones that were meant. */
function playIt(r: Recording, into: Keep['into'], more: Partial<Zone>, loads: number): string {
  if (into === 'none') return ''
  if (state().loads !== loads) return '. It was not given to an instrument, because another project was opened'
  const sampling = { pick: 'turn' as const, zones: [wholeZone(r, more)] }
  if (into === 'new') {
    if (!addInstrument({ name: r.name.slice(0, 40), params: alone(), cables: [], sampling })) return '. There was no room for another instrument'
    return `, and instrument ${LETTERS[state().focus]} plays it`
  }
  const p = state().project, at = p.parts.findIndex((_, i) => slotOf(p, i) === into)
  if (at < 0) return '. It was not given to an instrument, because that one was deleted'
  takeOver(sampling, r.name, at)
  return `, and instrument ${LETTERS[at]} plays it`
}

// ---- recording what is heard ------------------------------------------------------------------

type How = Pick<Order, 'out' | 'keep'>
/** What becomes of the recording that is running, fixed when it starts. */
let wanted: How | null = null
/** A recording that has ended and is not saved yet. It stays until it is, or until the player lets it go. */
let taken: { sound: Sound & { aside: Blob[] }; how: How } | null = null

/** Starts or stops recording what is heard. It is saved on stop, in the way chosen when it began. */
export async function tape(how?: How) {
  if (!useUi.getState().taping) {
    if (useUi.getState().keeping) return notify('info', 'The last recording is still being saved.')
    if (taken) return notify('info', 'The last recording is not saved yet. Save it or let it go first, under Export and record.')
    if (!(await power()) || useUi.getState().taping) return
    const w = how ?? { out: settled(useUi.getState().out), keep: { name: '', tag: 'take', into: 'none' } }
    if (w.out.to === 'file' && !holds(w.out.format, host.rate)) return notify('error', `The sound of this device runs at ${host.rate / 1000} kHz, which ${w.out.format.toUpperCase()} files cannot hold. Choose WAV for this recording.`)
    wanted = w
    host.startTape()
    setUi({ taping: true })
    return
  }
  const w = wanted!
  // From here on no other recording can begin until this one is safe.
  setUi({ taping: false, keeping: true })
  try {
    const take = await host.stopTape()
    if (take.l.length) taken = { sound: await host.gather(take), how: w }
    else notify('error', 'Nothing was recorded.')
  } catch { notify('error', 'The recording could not be saved. The browser may be out of memory.') }
  setUi({ keeping: false })
  if (taken) await saveTake()
}
/** Saves the recording that has ended. When that fails it is still there, and the dialog offers another way. */
export async function saveTake(as?: Partial<Out>) {
  if (!taken || useUi.getState().keeping) return
  const { sound: t, how: w } = taken
  const out = { ...w.out, ...as }, { loads } = state(), base = `${fileName(state().project.name)}-live`
  setUi({ keeping: true, stranded: null })
  try {
    const { data, gain } = await host.polish(t.aside, { frames: t.frames, channels: out.channels, gain: null, peak: out.peak === null ? null : 10 ** (out.peak / 20) }, true), seconds = `${(t.frames / t.rate).toFixed(1)} seconds${changed(gain)}`
    if (out.to === 'library') {
      const { recording, said } = await keepSound(data, t.rate, w.keep, w.keep.name || `${state().project.name}, live`)
      notify('info', `${said}, ${seconds}${playIt(recording, w.keep.into, {}, loads)}.`)
    } else {
      const { ending, mime } = KINDS[out.format]
      download(await writeFile(data, t.rate, goalOf(out, `${state().project.name}, live`)), `${base}.${ending}`, mime)
      notify('info', `Saved ${seconds}.`)
    }
    taken = null
  } catch (e) {
    setUi({ stranded: words(e) })
    notify('error', `${words(e)} The recording is not lost: Export and record offers to save it as WAV.`)
  }
  setUi({ keeping: false })
}
// Not on this device yet, so leaving would lose it: the browser asks.
globalThis.addEventListener?.('beforeunload', (e) => { const u = useUi.getState(); if (taken || u.taping || u.keeping) e.preventDefault() })
export function dropTake() {
  taken = null
  setUi({ stranded: null })
}
host.onTapeFull = () => { notify('info', 'Recording stopped at its fifteen minute limit.'); void tape() }
host.onTapeCut = () => { if (useUi.getState().taping) { notify('info', 'The sound was interrupted, so the recording ends there.'); void tape() } }

// ---- exporting --------------------------------------------------------------------------------

let running: AbortController | null = null
/** The database is being asked which recordings are there. */
let asking = false
/** Ends the export at once, whatever it is doing. */
export function cancelExport() {
  running?.abort()
  host.cancelRender()
}
interface Made { which: Which; name: string; title: string; sound: Sound; aside: Blob[] | null; data: Data | null }
/**
 * Renders in the background, then writes files or recordings. Its progress lives outside the dialog, which may be closed meanwhile.
 * A file that would be silent is only made when the player has read why and asks for it all the same (`sure`).
 */
export async function exportSound(order: Order, sure = false) {
  const { stretch, which, at, keep } = order, out = settled(order.out), { what } = out
  if (useUi.getState().exporting !== null || asking) return
  const p = state().project, { loads } = state(), base = fileName(p.name), picked = which.filter((i) => p.parts[i])
  if ((what === 'some' || what === 'stems') && !picked.length) return notify('error', 'Choose at least one instrument to export.')
  if (what === 'note' && !p.parts[at]) return
  const plan: Plan = what === 'note' ? noteOf(p, at, order.pitch, out) : planOf(p, stretch, out.loops), stored = (k: number) => !!p.parts[k].sampleKey
  // Said before it is rendered for nothing.
  if (out.to === 'library') {
    // A recording that plays to its end counts too. The two seconds of an ordinary echo do not: those are only a guess.
    const rings = out.end === 'tail' ? ringsOn(plan, what === 'note' ? [at] : what === 'mix' ? audible(p) : picked) : 0
    if (plan.seconds + (rings > 2 ? rings : 0) > longestKept(out.rate)) return notify('error', tooLong(out.rate))
  }
  let here = (_: string) => true
  if (p.parts.some((x) => x.sampling)) {
    asking = true
    // Without an answer the export goes on: the finished file is measured as well.
    try { here = await storedKeys(p) } catch {} finally { asking = false }
  }
  const all: Which[] = what === 'stems' ? picked : [what === 'mix' ? -1 : what === 'note' ? at : picked], mute = new Map(all.map((i) => [i, plan.steps > 0 ? whySilent(plan.asked, i, stored, here) : ['There is no music in that stretch.']]))
  const jobs = sure ? all : all.filter((i) => !mute.get(i)!.length)
  if (!jobs.length) return setUi({ exported: '', made: '', silent: { why: [...new Set([...mute.values()].flat())], order } })
  const stop = running = new AbortController(), n = jobs.length, peak = out.peak === null ? null : 10 ** (out.peak / 20), files: { name: string; bytes: Blob; sum: number }[] = [], ends = `${plan.suffix}${out.end === 'loop' ? '-loop' : ''}`
  // Several files keep their balance and one length only when all of them are known before the first is written.
  const gather = n > 1 && ((out.even && out.end === 'tail') || peak !== null)
  // Of several files, the silent ones are left out and named.
  const said = all.filter((i) => !jobs.includes(i)).map((i) => `Instrument ${LETTERS[i as number]} would be silent and was left out`), quiet: string[] = []
  const tell = (k: number, f: number, part: 'render' | 'write', phase: string) => setUi({ exporting: gather ? (part === 'render' ? 0.8 * (k + f) : 0.8 * n + 0.2 * (k + f)) / n : (k + (part === 'render' ? 0.8 * f : 0.8 + 0.2 * f)) / n, phase })
  const write = async (m: Made, k: number, frames: number, gain: number | null) => {
    const { sound } = m, by = gain ?? sound.gain, phase = out.to === 'library' ? 'Keeping the recording' : `Writing ${out.format.toUpperCase()}`
    tell(k, 0, 'write', phase)
    const data = m.data ?? (await host.polish(m.aside!, { frames, gain, peak: null, channels: out.channels })).data
    m.data = null
    const facts = `${(frames / sound.rate).toFixed(1)} s, ${peakText(sound.peak * (gain ?? 1))}${changed(by)}${what === 'stems' && !(out.bits === 32 && out.format === 'wav') && sound.held < 0.999 ? ', held back by the limiter' : ''}`
    if (out.to === 'library') {
      stop.signal.throwIfAborted()
      const r = await keepSound(data, sound.rate, keep, n > 1 || !keep.name.trim() ? m.title : keep.name)
      // A single note is recorded on its own key, and a loop goes round.
      const played = n === 1 ? playIt(r.recording, keep.into, { ...(what === 'note' ? { root: order.pitch } : {}), ...(out.end === 'loop' ? { loop: { from: 0, to: r.recording.frames, fade: 0, way: 'round' as const } } : {}) }, loads) : ''
      said.push(`${r.said}, ${facts}${played}`)
      return
    }
    const { ending, mime } = KINDS[out.format], file = `${m.name}.${ending}`, bytes = await writeFile(data, sound.rate, goalOf(out, m.title), { progress: (f) => tell(k, f, 'write', phase), signal: stop.signal })
    if (out.zip && what === 'stems') { tell(k, 1, 'write', 'Packing'); const s = await host.seal(bytes, mime); files.push({ name: file, bytes: s.blob, sum: s.sum }) } else download(bytes, file, mime)
    said.push(`${file}, ${facts}`)
  }
  setUi({ exporting: 0, phase: 'Getting ready', exported: '', made: '', silent: null })
  try {
    const made: Made[] = []
    for (const [k, i] of jobs.entries()) {
      const one = typeof i === 'number' && i >= 0, phase = `Rendering${n > 1 ? ` instrument ${LETTERS[i as number]}` : ''}`
      tell(k, 0, 'render', phase)
      const sound = await renderSound(plan.score, {
        rate: out.rate, loops: plan.loops, solo: i,
        // A file of floating numbers holds any level, so there a single instrument needs no limiter, and the files add up to the mix before its own.
        open: (one && out.to === 'file' && out.format === 'wav' && out.bits === 32) || (out.end === 'loop'), ...(out.end === 'loop' && plan.start ? { from: plan.start } : {}),
      }, { end: out.end, skip: out.end === 'loop' ? 0 : plan.start, channels: out.channels, peak: gather ? null : peak, limit: !(one && out.to === 'file' && out.format === 'wav' && out.bits === 32), ...(gather ? { aside: true } : {}) }, (f) => tell(k, f, 'render', phase), stop.signal)
      stop.signal.throwIfAborted()
      if (sound.peak < SILENT && !sure) { quiet.push(one && what === 'stems' ? `Instrument ${LETTERS[i]}: the finished file holds no sound.` : 'The finished file holds no sound.'); continue }
      const name = what === 'note' ? `${fileName(called(p.parts[at]))}${ends}` : `${base}${ends}${one ? `-${LETTERS[i].toLowerCase()}-${fileName(called(p.parts[i]))}` : i === -1 ? '' : `-${picked.map((x) => LETTERS[x].toLowerCase()).join('')}`}`
      const title = what === 'note' ? `${called(p.parts[at])} ${noteName(order.pitch)}` : one ? `${p.name}, ${LETTERS[i]} ${called(p.parts[i])}` : p.name
      const m: Made = { which: i, name, title, sound, aside: sound.aside ?? null, data: sound.data ?? null }
      if (gather) made.push(m)
      else await write(m, k, sound.frames, null)
    }
    if (made.length) {
      const frames = out.even ? Math.max(...made.map((m) => m.sound.frames)) : 0, gain = gainTo(Math.max(...made.map((m) => m.sound.peak)), peak)
      for (const [k, m] of made.entries()) await write(m, k, frames || m.sound.frames, gain)
    }
    if (files.length) {
      setUi({ phase: 'Packing' })
      const name = `${base}${ends}-instruments.zip`
      download(zip(files), name, 'application/zip')
      said.unshift(`${name} holds ${files.length} ${files.length === 1 ? 'file' : 'files'}`)
    }
    const written = said.filter((x) => !/^Instrument/.test(x)).length
    setUi({ exported: said.join('. '), made: !written ? '' : out.to === 'library' ? 'In your samples' : 'Saved to your downloads', silent: quiet.length ? { why: quiet, order } : null })
    if (useUi.getState().dialog !== 'export') notify('info', quiet.length ? `The export is finished. ${quiet[0]}` : out.to === 'library' ? `${said.join('. ')}.` : 'The export is finished.')
  } catch (e) {
    const before = out.zip && what === 'stems' ? '' : said.filter((x) => !/^Instrument/.test(x)).join('. ')
    if (aborted(e)) setUi({ exported: before ? `Export cancelled. Made before that: ${before}` : 'Export cancelled.' })
    else { notify('error', words(e)); if (before) setUi({ exported: before }) }
  }
  running = null
  setUi({ exporting: null, phase: '' })
}
