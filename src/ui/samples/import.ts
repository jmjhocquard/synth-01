/** Audio files on their way into the library of recordings, and project files on their way in. One thing at a time, each with an end and a way to stop it. */
import { create } from 'zustand'
import { FileProblem, type Look, type Watch, forgetFile, lookInto, packSound, readStretch, takeStretch } from '../../files/files.ts'
import { longest } from '../../files/limits.ts'
import { withMarks, within } from '../../files/marks.ts'
import { sniff } from '../../files/sniff.ts'
import { Packer } from '../../files/zip.ts'
import { type Packed, type Wanted, listed, oldKey, replaced, room, safe } from '../../state/bundle.ts'
import { ask } from '../../state/ask.ts'
import { db, getSetting, loadSample, putSetting, storeSample } from '../../state/db.ts'
import { download, openFile, power, recordingsCame, hearRecording, stopPreview } from '../../state/engine.ts'
import { askToKeep } from '../../state/keep.ts'
import { type Recording, bytesOf, putRecording, soundOf } from '../../state/recordings.ts'
import { mono } from '../../state/sampling.ts'
import { edit, notify, say, state } from '../../state/store.ts'
import { setUi, useUi } from '../ui.ts'
import { forgetWay } from './editing.ts'
import { bare, count, rate, sides, size, time } from './words.ts'

export const AUDIO = 'audio/*,.wav,.aif,.aiff,.aifc,.caf,.flac,.mp3,.ogg,.oga,.opus,.m4a,.mp4,.aac,.webm'
export interface Said { name: string; text: string }
/** A file too long to be taken in whole, waiting for the player to choose a stretch of it. */
export interface Long { file: File; look: Look; /** Files that wait behind it. */ left: number; done: (x: { from: number; to: number } | 'skip' | 'stop') => void }
interface Bring {
  /** What is being worked on. Shown once it takes longer than a moment. */
  work: { title: string; text: string; f: number | null; shown: boolean; stop: () => void } | null
  long: Long | null
  /** What the last import has to say about single files. */
  report: { problems: Said[]; notes: Said[] } | null
  /** The recordings chosen in the list, in the order they were chosen, which is the order of a kit. */
  chosen: string[]
  /** What has just come in and is to be brought into view. */
  fresh: string[]
  /** The recording the player comes back to from the editor. */
  back: string
  /** Counts changes of the stored recordings, so that the list is read again. */
  turn: number
}
export const useBring = create<Bring>()(() => ({ work: null, long: null, report: null, chosen: [], fresh: [], back: '', turn: 0 }))
const set = useBring.setState
export const changed = () => set((s) => ({ turn: s.turn + 1 }))
export const stopped = (e: unknown) => (e as Error)?.name === 'AbortError'
export const reason = (e: unknown) => (e instanceof FileProblem ? e.message : 'That did not work.')

type Job = Required<Pick<Watch, 'progress' | 'signal'>> & { say: (text: string, f?: number | null) => void }
/** Does something that may take a while. After a moment a window shows how far it is and offers to stop it. Null when something else is still going on. */
export async function busy<T>(title: string, job: (w: Job) => Promise<T>): Promise<T | null> {
  if (useBring.getState().work) { notify('info', 'One thing at a time. Wait until this is done, or cancel it.'); return null }
  const c = new AbortController(), change = (x: Partial<NonNullable<Bring['work']>>) => set((s) => (s.work ? { work: { ...s.work, ...x } } : s))
  set({ work: { title, text: '', f: null, shown: false, stop: () => c.abort() } })
  const t = setTimeout(() => change({ shown: true }), 600)
  try { return await job({ signal: c.signal, progress: (f) => change({ f }), say: (text, f = null) => change({ text, f }) }) } finally { clearTimeout(t); set({ work: null }) }
}
/** The share of one of several, as a share of them all. */
const among = (w: Job, over: () => number, of: number): Job => ({ ...w, progress: (f) => w.progress((over() + f) / of), say: (text, f) => w.say(text, (over() + (f ?? 0)) / of) })
/** Writes a file that may bring recordings along, and says which of them it had to leave out. */
export async function giveFile(title: string, make: (w: Job) => Promise<Packed>) {
  const got = await busy(title, make).catch((e) => { if (!stopped(e)) notify('error', reason(e)); return null })
  if (!got) return
  download(got.data, got.name, got.data.type)
  if (got.missing.length) notify('error', `The file is without ${listed(got.missing)}, which ${got.missing.length > 1 ? 'are' : 'is'} not stored in this browser.`)
}
/** Saves recordings as WAV files, several of them in a ZIP, with the note and the loop they came with. */
export const giveRecordings = (all: readonly Recording[]) => giveFile(all.length === 1 ? `Saving ${all[0].name}` : `Saving ${count(all.length, 'sample')}`, async (w) => {
  const one = async (r: Recording) => { const b = await bytesOf(r.key); return b && withMarks(b, r.marks, r.rate) }, missing: string[] = [], out = new Packer(), names = new Set<string>()
  if (all.length === 1) {
    const b = await one(all[0])
    if (!b) throw new FileProblem('empty', `The sound of ${all[0].name} is not stored in this browser any more. Import its file again.`)
    return { data: new Blob([b], { type: 'audio/wav' }), name: `${safe(all[0].name)}.wav`, missing }
  }
  for (const [i, r] of all.entries()) {
    w.signal.throwIfAborted()
    const b = await one(r)
    let name = safe(r.name)
    // Some systems take Rain and rain for one name.
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${safe(r.name)} ${n}`
    names.add(name.toLowerCase())
    if (b) out.add({ name: `${name}.wav`, bytes: b }); else missing.push(r.name)
    w.progress((i + 1) / all.length)
  }
  return { data: out.blob(), name: 'synth-01-samples.zip', missing }
})
/** Opens a project, song or sound file, which may have many recordings to unpack. */
export const openWith = async (file: File) => { await busy(`Opening ${file.name}`, (w) => openFile(file, w)); changed() }

/** The player has chosen a stretch, or passes this file over, or all that are left. */
const choose = (file: File, look: Look, left: number, signal: AbortSignal) => new Promise<Parameters<Long['done']>[0]>((done) => {
  const end = (x: Parameters<Long['done']>[0]) => { signal.removeEventListener('abort', halt); set({ long: null }); done(x) }, halt = () => end('stop')
  signal.addEventListener('abort', halt)
  set({ long: { file, look, left, done: end } })
})
async function roomFor(look: Look, seconds: number) {
  // Kept as narrow as it came; what was compressed becomes 32 bits.
  const wide = look.channels > 2 ? 4 : Number(/^pcm-[su](8|16|24)$/.exec(look.codec)?.[1] ?? 32) / 8, need = seconds * look.rate * Math.min(2, look.channels) * Math.max(2, wide), free = await room()
  if (need > free) throw new FileProblem('large', `It may need ${size(need)}, and this browser has room for ${size(free)}. Delete some recordings, or free space on the device.`)
}
/** What a player should know of a file that came in, besides that it did. */
function remarks(look: Look, missing: number): string[] {
  const gone = look.cut || missing
  return [
    ...(look.cut !== null || missing ? [gone ? `The file was cut off, and ${time(gone)} at its end could not be read. What is there was kept.` : 'The file seems to be cut off at its end. What is there was kept.'] : []),
    ...(look.channels > 2 ? [`Its ${look.channels} channels were brought down to two.`] : []),
  ]
}
/** Takes what was imported where it was asked for, for instance into an open editor. False when that place is gone by then: the library shows it instead. */
export type Into = (added: Recording[]) => boolean
/** The page that asks for a recording at this moment: what is dropped goes there. */
let asks: Into | undefined
export function dropInto(f: Into) { asks = f; return () => { if (asks === f) asks = undefined } }
/** Takes audio files into the library. Short ones go straight in; of a long one the player chooses a stretch, after the others are done. */
export async function bring(files: readonly File[], into?: Into) {
  if (!files.length) return
  void askToKeep(true).catch(() => {})
  const added: Recording[] = [], problems: Said[] = [], notes: Said[] = [], long: { file: File; look: Look }[] = []
  let halted = false, over = 0
  const went = await busy(files.length === 1 ? `Importing ${files[0].name}` : `Importing ${files.length} files`, async (one) => {
    // The bar goes once through all of the files, not once through each.
    const w = files.length > 1 ? among(one, () => over, files.length) : one
    const take = async (file: File, look: Look, from: number, to: number) => {
      await roomFor(look, to - from)
      const { kept, missing } = await takeStretch(file, look, from, to, w), name = bare(file.name), marks = within(look.marks, Math.round(from * look.rate), kept.frames), { recording, known } = await putRecording(kept, name, [], kept.rate === look.rate ? marks : undefined)
      if (!added.some((r) => r.key === recording.key)) added.push(recording)
      const text = [...(known ? [`It is here already${recording.name === name ? '' : `, as ${recording.name}`}, so it was not stored again.`] : []), ...remarks(look, missing)].join(' ')
      if (text) notes.push({ name: file.name, text })
    }
    const each = async (file: File, work: () => Promise<void>) => { try { await work() } catch (e) { if (stopped(e)) throw e; problems.push({ name: file.name, text: reason(e) }) } }
    try {
      for (const [i, file] of files.entries()) {
        w.say(files.length > 1 ? `${i + 1} of ${files.length}: ${file.name}` : 'Reading the file')
        await each(file, async () => {
          const look = await lookInto(file, w)
          if (look.seconds > longest(look)) long.push({ file, look })
          else await take(file, look, 0, look.seconds)
        })
        if (!long.some((x) => x.file === file)) over++
      }
      for (const [i, x] of long.entries()) {
        const at = await choose(x.file, x.look, long.length - i - 1, w.signal)
        if (at === 'stop') break
        if (at === 'skip') { over++; continue }
        w.say(x.file.name)
        await each(x.file, () => take(x.file, x.look, at.from, at.to))
        over++
        forgetFile()
      }
    } catch (e) { if (!stopped(e)) throw e; halted = true } finally { forgetFile() }
    return true
  }).catch((e) => { notify('error', reason(e)); return null })
  if (!went) return
  changed()
  finish(added, problems, notes, halted, files.length, into)
}
function finish(added: Recording[], problems: Said[], notes: Said[], halted: boolean, of: number, into?: Into) {
  const open = useUi.getState().dialog === 'explore' && useUi.getState().explore === 'samples'
  if (halted) notify('info', added.length ? `Stopped. ${added.length} of ${of} ${added.length === 1 ? 'is' : 'are'} in your samples.` : 'Stopped. Nothing was imported.')
  const faults = () => {
    for (const p of problems.slice(0, 3)) notify('error', `${p.name}: ${p.text}`)
    if (problems.length > 3) notify('error', `${problems.length - 3} more files could not be imported either.`)
  }
  // Not worth a page of its own.
  if (!added.length && !open) return faults()
  if (added.length && into?.(added)) { for (const n of notes.slice(0, 2)) notify('info', `${n.name}: ${n.text}`); return faults() }
  if (!added.length && !problems.length) return
  // Chosen, so that the page offers to play them in the instrument. Nothing is put anywhere before the player says so.
  set((s) => ({ report: problems.length || notes.length ? { problems, notes } : null, chosen: added.length ? added.map((r) => r.key) : s.chosen, fresh: added.map((r) => r.key) }))
  if (added.length) say(`${added.length === 1 ? added[0].name : count(added.length, 'recording')} imported`)
  if (!open) setUi({ dialog: 'explore', explore: 'samples' })
}
/** Files dropped on the page or chosen without saying what they are. Audio goes into the library, everything else opens. */
export async function receive(files: readonly File[]) {
  const audio: File[] = [], others: File[] = []
  for (const f of files) {
    const known = await (f.size ? sniff(f) : null)?.catch(() => null)
    const head = f.size && !known ? new TextDecoder('latin1').decode(await f.slice(0, 64).arrayBuffer().catch(() => new ArrayBuffer(0))) : ''
    ;(known || !(/^(PK|MThd|\s*\{|\xef\xbb\xbf\s*\{)/.test(head) || /\.(json|zip|midi?)$/i.test(f.name)) ? audio : others).push(f)
  }
  for (const f of others) { forgetWay(); setUi({ dialog: null }); await openWith(f) }
  await bring(audio, others.length ? undefined : asks)
}

// ---- hearing ------------------------------------------------------------------------

export const hearId = (key: string) => `rec:${key}`
let asked = 0
/** Lets a recording be heard as it is, or ends it. */
export async function hear(r: Recording) {
  const id = hearId(r.key), mine = ++asked
  if (state().previewing === id) return stopPreview()
  stopPreview()
  // Now, while the press still counts for the browser: it may refuse sound that is asked for later.
  void power()
  const s = await soundOf(r.key).catch(() => null)
  if (mine !== asked) return
  if (!s) return notify('error', `The sound of ${r.name} is not stored in this browser any more. Import its file again.`)
  await hearRecording(id, s, { from: 0, to: r.frames, level: useUi.getState().previewLevel })
}

// ---- audio from before 2.3, and recordings that are missing ---------------------------

const BROUGHT = 'broughtOver'
/** Audio imported before 2.3 that is not in the list. Projects go on playing it from its old place. */
export async function older(): Promise<string[]> {
  const done = new Set((await getSetting<string[]>(BROUGHT)) ?? [])
  return (await db.samples.toCollection().primaryKeys()).filter((k) => !done.has(k))
}
/** Puts a copy of it into the list. The old one stays where it is, for the projects that play it and for a return to version 2.2. */
export async function bringOlder() {
  const added: string[] = [], failed: string[] = []
  await busy('Adding your older samples', async (one) => {
    const keys = await older(), done = (await getSetting<string[]>(BROUGHT)) ?? []
    for (const [i, key] of keys.entries()) {
      const w = among(one, () => i, keys.length)
      w.signal.throwIfAborted()
      const row = await db.samples.get(key), s = await loadSample(key), name = row?.name ?? 'Sample'
      w.say(`${i + 1} of ${keys.length}: ${name}`)
      try { if (s) added.push((await putRecording(await packSound([s.data as Float32Array<ArrayBuffer>], s.rate, w), bare(name))).recording.key) } catch (e) {
        if (stopped(e)) throw e
        failed.push(name)
        // What is silent will not become a sound; everything else may be tried again.
        if (!(e instanceof FileProblem && (e.why === 'silent' || e.why === 'empty'))) continue
      }
      done.push(key)
      await putSetting(BROUGHT, done)
    }
  }).catch((e) => { if (!stopped(e)) notify('error', reason(e)) })
  changed()
  if (failed.length) notify('error', `${listed(failed)} could not be added.`)
  if (added.length) { set({ chosen: added }); say(`${count(added.length, 'sample')} added`) }
}
/** Puts a file in the place of a recording that is missing: at once when it is the same sound, otherwise after a question. */
export async function putInPlace(w: Wanted, file: File) {
  const { loads } = state()
  try {
    const got = await busy(`Reading ${file.name}`, async (watch) => {
      const look = await lookInto(file, watch), most = longest(look), at = look.seconds > most ? await choose(file, look, 0, watch.signal) : { from: 0, to: look.seconds }
      if (typeof at === 'string') return null
      await roomFor(look, at.to - at.from)
      const s = await readStretch(file, look, at.from, at.to, watch), one = w.old ? mono(s.data) : null
      if (one && (await oldKey(one)) === w.key) { await storeSample(w.name, { data: one, rate: s.rate, root: 0 }); return 'same' as const }
      const kept = await packSound(s.data, s.rate, watch)
      if (kept.key !== w.key) return kept
      await putRecording(kept, w.name)
      return 'same' as const
    })
    if (!got) return
    if (got === 'same') { changed(); recordingsCame(); return notify('info', `${w.name} is back.`) }
    if (!(await ask({ title: `Use ${file.name} instead?`, text: `It is not the same sound as the missing ${w.name}. It would take its place everywhere in this project. Undo takes it back.`, yes: 'Use it' }))) return
    const { recording } = await putRecording(got, bare(file.name))
    changed()
    if (state().loads !== loads) return notify('info', `${file.name} is in your samples. It was not used, because another project was opened.`)
    edit('', (p) => replaced(p, w.key, recording))
    notify('info', `${recording.name} plays in place of ${w.name}.`)
  } catch (e) { if (!stopped(e)) notify('error', `${file.name}: ${reason(e)}`) } finally { forgetFile() }
}
/** What a file is, in one line. */
export const about = (file: File, l: Look) => `${time(l.seconds)}, ${sides(l.channels)}, ${rate(l.rate)}, ${size(file.size)}`
