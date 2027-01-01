import { host } from '../audio/host.ts'
import { TELE, type Told, trim } from '../audio/protocol.ts'
import { type RenderJob, jobSeconds, tailOf } from '../audio/render.ts'
import type { Shape } from '../audio/worker.ts'
import { type Watch, FileProblem } from '../files/files.ts'
import { HEAD, sniff } from '../files/sniff.ts'
import { isZip } from '../files/zip.ts'
import { MidiError, readMidi } from '../music/midifile.ts'
import { fromMidi } from '../project/frommidi.ts'
import type { Touch } from '../dsp/part.ts'
import type { Cue } from '../dsp/rack.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { CLICK, type ClickSettings, type PreviewJob } from '../dsp/monitor.ts'
import { LETTERS, MAX_PARTS, type Score, barSteps, slotOf, swung, unswung } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'
import type { ZoneSet } from '../dsp/zones.ts'
import { SNAPS, between } from '../music/live.ts'
import { voicing, isScale } from '../music/theory.ts'
import { MAX_FILE, MAX_PATTERNS, type Patch, type Project, ProjectError, emptyPattern } from '../project/schema.ts'
import type { Sampling } from '../sampling/zone.ts'
import { mustParam, outputById } from '../spec/instrument.ts'
import { isStepped, toNorm } from '../spec/values.ts'
import { restoreBackup } from './backup.ts'
import { lacking, listed, openBundle, readJson, tell } from './bundle.ts'
import { addSounds, copyName, db, dropUnsaved, forgetLast, keepUnsaved, lastProject, restoreUnsaved, present, saveProject } from './db.ts'
import { askToKeep } from './keep.ts'
import { mono, soundFor } from './sampling.ts'
import { clean, giveZones, newEngine, onFound, release, tellAgain, zonesForJob } from './sounds.ts'
import { PRESETS } from '../content/presets.ts'
import { ask } from './ask.ts'
import { AUTOMATABLE, type Hear, addNote, carry, choosePattern, edit, editPatternAt, editPart, dismiss, endGesture, handOn, heard, loadPatch, newStep, notify, onTurn, openProject, part, placeOf, say, seat, setState, settle, state, upTo, useStore, went } from './store.ts'

const lean = (p: Project): Score => ({ ...p, parts: p.parts.map(({ patterns, active, level, pan, mute, solo }, i) => ({ slot: slotOf(p, i), params: {}, cables: [], patterns, active, level, pan, mute, solo })) })
/** The patterns the audio thread has. */
const told: Told = new Map()
const sendScore = (p: Project) => { const score = ridden(p); told.clear(); trim(score, told); host.send({ t: 'score', score, instant: true }) }

let arrangeTimer = 0
/** At most once a frame: dragging a note sends every pattern, and the audio thread has to unpack it. */
function queueArrange() {
  if (!arrangeTimer) arrangeTimer = window.setTimeout(flushArrange, 16)
}
function flushArrange() {
  if (!arrangeTimer) return
  clearTimeout(arrangeTimer)
  arrangeTimer = 0
  host.send({ t: 'arrange', score: trim(lean(ridden(heard())), told) })
}

/** Sends only what changed, so a knob turn costs one small message. */
function sync(a: Project, b: Project) {
  let arrange = a.tempo !== b.tempo || a.swing !== b.swing || a.volume !== b.volume || a.mode !== b.mode || a.scenes !== b.scenes ||
    a.seed !== b.seed || a.loopSong !== b.loopSong || a.meter !== b.meter || a.fine !== b.fine || a.a4 !== b.a4
  const seats = (p: Project) => new Map(p.parts.map((x, i) => [slotOf(p, i), x])), had = seats(a), have = seats(b)
  // Another list of instruments, or another order: that is told at once, and everything else goes by seat.
  const relisted = [...had.keys()].join() !== [...have.keys()].join()
  for (const i of had.keys()) if (!have.has(i)) leave(i)
  for (const [i, y] of have) {
    const x = had.get(i)
    if (x === y) continue
    if (!x) {
      forget(i)
      host.send({ t: 'swap', part: i, params: y.params, cables: y.cables, waits: usesSample(b, i) })
      void sendSample(i)
      continue
    }
    // A sound chosen, opened or brought back by Undo takes the old one's place at once, instead of gliding in over its voices and echoes.
    if (x.name !== y.name && x.params !== y.params) {
      forget(i)
      host.send({ t: 'swap', part: i, params: y.params, cables: y.cables, waits: usesSample(b, i) && sent[i] !== sampleTag(b, i) })
    } else {
      if (x.params !== y.params) for (const k in y.params) if (x.params[k] !== y.params[k]) host.send({ t: 'param', part: i, index: mustParam(k).index, value: y.params[k] })
      if (x.cables !== y.cables) host.send({ t: 'cables', part: i, cables: y.cables })
    }
    if (x.patterns !== y.patterns || x.active !== y.active || x.level !== y.level || x.pan !== y.pan || x.mute !== y.mute || x.solo !== y.solo) arrange = true
    void sendSample(i)
  }
  if (arrange || relisted) queueArrange()
  // The engine takes a pattern under another number for one chosen by hand, and forgets what waits. So it gets the new list first, and then the wait again.
  const turned = [...had].some(([i, x]) => { const y = have.get(i); return y && went(x.patterns, y.patterns) })
  if (relisted || turned) flushArrange()
  // A song chooses its own patterns, and one chosen some other way ends the wait.
  if (b.mode !== a.mode) setCue([])
  else {
    // The pattern that waits may have another place in the list by now, and only choosing another one by hand ends the wait.
    const cue = state().cue.map((c, i) => {
      const x = had.get(i), y = have.get(i)
      if (!c || !x || !y) return null
      const now = went(x.patterns, y.patterns), pattern = now ? now(c.pattern) : c.pattern
      if (now ? pattern < 0 || y.active === pattern : x.active !== y.active) return null
      return pattern === c.pattern ? c : { ...c, pattern }
    })
    if (turned || cue.some((c, i) => c !== state().cue[i])) setCue(cue)
  }
}
/** An instrument is out of the project: its keys, its sample, its wheel and its way to a snapshot go with it. The engine ends its sound. */
function leave(slot: number) {
  forget(slot)
  sent[slot] = null
  noZones(slot)
  clean()
  mods[slot] = 0
  unride('', slot)
  arrive([slot])
}
/** What a recording remembers by pattern follows the patterns. */
function followTake(a: Project, b: Project) {
  const { take } = state()
  if (!take && !open.size) return
  const old = new Map(take?.old)
  let changed = false
  for (const [i, x] of a.parts.entries()) {
    const slot = slotOf(a, i), y = b.parts[placeOf(slot, b)], now = y && went(x.patterns, y.patterns)
    if (y && !now) continue
    for (const o of open) if (o.slot === slot) { const n = now ? now(o.pattern) : -1; if (n < 0) open.delete(o); else o.pattern = n }
    const had = old.get(slot)
    if (!had) continue
    changed = true
    if (now) {
      const next: (ReadonlySet<number> | undefined)[] = y.patterns.map(() => undefined)
      had.forEach((ids, k) => { const n = now(k); if (n >= 0) next[n] = ids })
      old.set(slot, next)
    } else old.delete(slot)
  }
  if (take && changed) setState({ take: { ...take, old } })
}

/** The zones an instrument plays. With a built-in sample chosen they rest. */
const zonesOf = (x: Pick<Patch, 'params' | 'sampling'>): Sampling | undefined => (x.params['sampler.sample'] === USER_SAMPLE ? x.sampling : undefined)
/** Audio imported before 2.3, all of it on every key. */
async function oldSample(key?: string | null): Promise<SampleData | null> {
  const s = key ? await soundFor(key) : null
  return s && { data: mono(s.data), rate: s.rate, root: 0 }
}
/** What an instrument plays, for an export. */
async function sampleFor(p: Project, i: number): Promise<SampleData | ZoneSet | null> {
  const x = p.parts[placeOf(i, p)], n = x.params['sampler.sample'], zones = zonesOf(x)
  return zones ? zonesForJob(zones) : n === USER_SAMPLE ? oldSample(x.sampleKey) : host.sample(n)
}
const wantsSample = (x: Pick<PreviewJob, 'params' | 'cables'>) => x.params['mixer.sampler'] > 0 || x.params['mixer.grains'] > 0 || x.cables.some((c) => c.from === 'sampler.out' || c.from === 'grains.out')
/** From here on, `i` is a seat. */
const usesSample = (p: Project, i: number) => {
  const x = p.parts[placeOf(i, p)]
  return wantsSample(x) || x.patterns.some((q) => q.lanes.some((l) => l.param === 'mixer.sampler' || l.param === 'mixer.grains'))
}
/** What tells one sound of the sampler from another. Zones are never changed in place, so they stand for themselves. */
const sampleTag = (p: Project, i: number): string | Sampling => { const x = p.parts[placeOf(i, p)]; return zonesOf(x) ?? `${x.params['sampler.sample']}:${x.sampleKey}` }
const sent: (string | Sampling | null)[] = Array(MAX_PARTS).fill(null)
/** Seats that have zones in the engine. */
const zoned = new Set<number>()
function noZones(i: number) {
  if (!zoned.delete(i)) return
  host.send({ t: 'zones', part: i, zones: null })
  release(i)
}
async function sendSample(i: number) {
  const p = heard(), x = p.parts[placeOf(i, p)]
  if (!x) return
  const tag = sampleTag(p, i)
  if (sent[i] === tag || !usesSample(p, i)) return
  sent[i] = tag
  if (typeof tag !== 'string') {
    zoned.add(i)
    return giveZones(i, tag, (zones) => host.send({ t: 'zones', part: i, zones }), () => sent[i] === tag)
  }
  if (zoned.has(i)) { noZones(i); clean() }
  try {
    const n = x.params['sampler.sample'], s = await (n === USER_SAMPLE ? oldSample(x.sampleKey) : host.sample(n))
    if (sent[i] !== tag) return
    if (!s && x.sampleName) notify('error', `${x.sampleName} is not stored in this browser. Under Samples in the library you can choose a file for it.`)
    host.send({ t: 'sample', part: i, data: s?.data ?? null, rate: s?.rate ?? 44100, root: s?.root ?? 0, ...(s?.slices ? { slices: s.slices } : {}) })
  } catch (e) {
    sent[i] = null
    notify('error', `The sample could not be prepared. ${e instanceof Error ? e.message : ''}`)
  }
}
const sendAllSamples = () => { for (const i of state().project.parts.keys()) void sendSample(seat(i)) }

/** The project of the last visit is still being opened. The page can be used by then, so what is asked for waits for the project it is meant for. */
let opening: Promise<unknown> | null = null
/** Turns the sound on. False when the browser did not let it out in time: what was asked for is then dropped, not played later. */
export async function power(again = ''): Promise<boolean> {
  const asked = epoch
  if (!(await host.start())) return false
  if (opening) await opening
  if (await host.heard()) return true
  if (again && asked === epoch) notify('info', `The sound took too long to start. Press ${again} again.`)
  return false
}
/** Raised by everything that ends what was asked for, so a request still waiting for the sound to start comes to nothing. */
let epoch = 0
/** Raised by each request to the transport. The last one counts; keys and previews are not its business. */
let order = 0

// ---- transport ------------------------------------------------------------------

/** Where the song was last heard, for an engine that has to be replaced while it plays. */
let songAt = 0
/** From the start, or from where it was paused. */
export async function play(from = state().paused ? songAt : 0) {
  const mine = ++order, asked = epoch
  if (!(await power('Play')) || mine !== order || asked !== epoch) return
  stopPreview()
  flushArrange()
  songAt = from
  setCue([])
  if (state().playing) for (const f of leaps) f(from)
  host.send({ t: 'play', from, countIn: 0 })
  setState({ playing: true, paused: false })
}
/** Where Play begins while the song stands still: where it was paused, or the start. */
export const standsAt = () => (state().paused ? songAt : 0)
/** Where Continue goes on from, in sixteenths. */
export function placeSong(at: number) { if (!state().playing) { songAt = at; setState({ paused: at > 0 }) } }
/** Another machine leads the song, or none does. */
export function follow(lead: { tempo: number; speed: number } | null) {
  host.lead = lead
  host.send({ t: 'follow', lead })
}
/** On from where the song last stood, as a MIDI clock's Continue asks. */
export const resume = () => play(songAt)
const leaps = new Set<(to: number) => void>()
/** Tells when a song that plays is sent to another place, in sixteenths. */
export function onLeap(f: (to: number) => void) {
  leaps.add(f)
  return () => void leaps.delete(f)
}
/** Ends the song, keys left down by Hold, and a preview. Echoes ring out. */
export function stop() {
  epoch++
  host.send({ t: 'stop' })
  setState({ playing: false, paused: false, recording: false })
  finishRecording()
  letGo()
  stopPreview()
}
export function pause() {
  if (!state().playing) return
  stop()
  setState({ paused: true })
}
export const toggle = () => (state().playing ? stop() : void play())
/** Everything sounding is over, so nothing is held any more: in the instrument of one seat, or in all. */
function forget(slot = -1) {
  if (slot < 0) {
    epoch++
    wheels.bend = 0
    for (const f of turning) f()
  }
  for (const [k, h] of heldBy) if (slot < 0 || h.slot === slot) {
    h.over = true
    heldBy.delete(k)
    pass('off', k, h.notes, 0)
    kept.delete(k)
    if (state().recording) recordOff(h)
  }
  tellKeys()
}
export function panic() {
  host.send({ t: 'panic' })
  arrive()
  forget()
  unride()
  stopPreview()
  setState({ playing: false, paused: false, recording: false })
  finishRecording()
  say('All sound stopped')
}
let hear: Hear = 'all', into: Into = 'add', replaces = false
/** The recording that runs: the project it belongs to, what it was told at its start, and whether knobs went in. */
let taking: { loads: number; told: number; knobs: boolean } | null = null
/** Where recorded notes go: to those in the pattern, in their place from the first note on, or into a new pattern. */
export type Into = 'add' | 'replace' | 'new'
export const setTakes = (h: Hear, i: Into) => {
  hear = h
  into = i
  // What is heard may change in the middle of a recording; where its notes go was settled when it began.
  const { recording, take } = state()
  if (recording && take && take.hear !== h) setState({ take: { ...take, hear: h } })
}
/** Ends the recording and lets the music go on. During the count-in there is nothing to go on with. */
function punchOut() {
  if (host.position(state().project.tempo) < 0) return stop()
  setState({ recording: false })
  finishRecording()
  say('Recording has ended. The music goes on.')
}
export async function record() {
  if (state().recording) return punchOut()
  const mine = ++order, asked = epoch
  if (!(await power('Record')) || mine !== order || asked !== epoch) return
  stopPreview()
  const wasPlaying = state().playing
  const song = state().project.mode === 'song'
  if (song) edit('', (p) => ({ ...p, mode: 'pattern' }))
  const i = state().focus
  if (into === 'new' && part().patterns[part().active].notes.length) {
    if (part().patterns.length < MAX_PATTERNS) editPart('', (p) => ({ ...p, patterns: [...p.patterns, emptyPattern(p.patterns[p.active].length)], active: p.patterns.length }), i)
    else notify('info', `This instrument has all of its ${MAX_PATTERNS} patterns, so the notes are added to the one that plays.`)
  }
  const { project: now } = state(), old = new Map(now.parts.map((p, k) => [seat(k), p.patterns.map((q) => new Set(q.notes.map((n) => n.id)))]))
  replaces = into === 'replace' && now.parts[i].patterns[now.parts[i].active].notes.length > 0
  // Nothing plays along by surprise: whoever records over music is told, and where to change it.
  const solo = now.parts.some((p) => p.solo), along = hear !== 'all' ? 0 : now.parts.filter((p, k) => k !== i && (solo ? p.solo : !p.mute) && p.patterns[p.active].notes.length).length
  const others = along === 1 ? 'One other instrument plays' : `${along} other instruments play`
  const told = !along && !song ? 0 : notify('info', [song && 'The open patterns loop now instead of the song.', along && `${others} along; the arrow beside Record can leave ${along === 1 ? 'it' : 'them'} out.`].filter(Boolean).join(' '))
  taking = { loads: state().loads, told, knobs: false }
  newStep()
  setState({ recording: true, take: { slot: seat(i), hear, old } })
  flushArrange()
  if (!wasPlaying) { songAt = 0; host.send({ t: 'play', from: 0, countIn: countBars * barSteps(state().project) }) }
  setState({ playing: true, paused: false, recording: true })
  say(wasPlaying || !countBars ? 'Recording notes' : `Recording after a count-in of ${countBars === 1 ? 'one bar' : `${countBars} bars`}`)
}

/** When a pattern chosen while the song plays takes over: with the next bar, where it starts itself, or at once. */
export type Launch = 'bar' | 'top' | 'now'
export function launch(pattern: number, when: Launch, parts: readonly number[] = [state().focus]) {
  // `cue` goes by seat, `parts` by place in the list.
  const { project: p, playing } = state(), bar = barSteps(p)
  if (!playing || p.mode === 'song' || when === 'now') {
    setCue(state().cue.map((c, k) => (parts.some((i) => seat(i) === k) ? null : c)))
    return choosePattern(pattern, new Map(parts.map((k) => [k, pattern])), playing)
  }
  // Time for the message to arrive before the place does.
  const soon = songAt + ((host.lead?.speed ?? p.tempo) / 15) * 0.06
  setCue(Array.from({ length: Math.max(...p.parts.map((_, i) => seat(i))) + 1 }, (_, k) => {
    const i = placeOf(k), x = p.parts[i]
    if (!parts.includes(i)) return state().cue[k] ?? null
    if (x.active === pattern) return null
    // Its own start, and on a bar where the two fit together.
    const len = x.patterns[pattern]?.length ?? bar, unit = when === 'bar' || bar % len === 0 ? bar : len
    return { at: Math.ceil(soon / unit) * unit, pattern }
  }))
}
function setCue(cue: Cue) {
  const kept = cue.some(Boolean) ? cue : []
  if (!kept.length && !state().cue.length) return
  setState({ cue: kept })
  host.send({ t: 'cue', cue: kept })
}
/** The engine has changed patterns by itself; the project follows. */
function land() {
  const due = new Map(state().cue.flatMap((c, k) => (c && c.at <= songAt ? [[k, c.pattern] as const] : [])))
  if (!due.size) return
  // Not sent: the engine drops what the arrangement confirms.
  const left = state().cue.map((c, k) => (due.has(k) ? null : c))
  setState({ cue: left.some(Boolean) ? left : [] })
  choosePattern(0, new Map([...due].map(([k, n]) => [placeOf(k), n])), true)
}

// ---- metronome, mute and preview ----------------------------------------------------

/** These belong to the device and not to a project. The page's settings set them. */
let click: ClickSettings = CLICK, countBars = 0, muted = false
export function setClick(settings: ClickSettings, bars: number) {
  click = settings
  countBars = bars
  host.send({ t: 'click', settings })
}
export function setMuted(on: boolean) {
  muted = on
  if (on) host.hush()
  host.send({ t: 'mute', on })
}
let previewId = 0
/** Plays a short phrase with a sound, beside the project and without changing it. A new one takes the place of the last. */
export async function preview(id: string, sound: Pick<PreviewJob, 'params' | 'cables' | 'notes' | 'tempo' | 'level'>, own: Pick<Patch, 'sampleKey' | 'sampling'> = part()) {
  const mine = ++previewId, asked = epoch, over = () => mine !== previewId || asked !== epoch
  host.hush()
  setState({ previewing: id })
  if (!(await power())) { if (mine === previewId) setState({ previewing: null }); return }
  if (over()) return
  const n = sound.params['sampler.sample'], sample = wantsSample(sound)
  host.send({ t: 'preview', job: { ...sound, id: mine, sample } })
  if (!sample) return
  // A sound made with an imported file is heard with the file it would play with.
  if (n === USER_SAMPLE && own.sampling) return giveZones('preview', own.sampling, (zones) => host.send({ t: 'previewZones', id: mine, zones }), () => !over(), true)
  const s = await (n !== USER_SAMPLE ? host.sample(n) : oldSample(own.sampleKey)).catch(() => null)
  if (!over()) host.send({ t: 'previewSample', id: mine, data: s?.data ?? null, rate: s?.rate ?? 44100, root: s?.root ?? 0, ...(s?.slices ? { slices: s.slices } : {}) })
}
/**
 * Plays a stretch of a recording as it is, without the instrument. It counts as a preview: another one, Play, Record, Stop and Panic end it.
 * `from` and `to` are frames. False when the browser did not let it out in time, when something else was asked for meanwhile, or while the speakers are muted.
 */
export async function hearRecording(id: string, sound: { data: readonly Float32Array[]; rate: number }, o: { from: number; to: number; loop?: boolean; level: number }): Promise<boolean> {
  const mine = ++previewId, asked = epoch, over = () => mine !== previewId || asked !== epoch
  host.hush()
  host.send({ t: 'previewStop' })
  heardOut()
  setState({ previewing: id })
  const ok = (await power()) && !over() && !muted && host.listen(sound.data, sound.rate, o, () => { if (mine === previewId) setState({ previewing: null }) })
  if (!ok && mine === previewId) setState({ previewing: null })
  return ok
}
export function stopPreview() {
  previewId++
  if (!state().previewing) return
  host.hush()
  host.send({ t: 'previewStop' })
  setState({ previewing: null })
  heardOut()
}
/** The engine keeps what a preview still sounds with until it has faded. */
const heardOut = () => { release('preview'); clean() }
export const previewLevel = (level: number) => host.send({ t: 'previewLevel', level })

// ---- live notes -------------------------------------------------------------------

/** What each finger, key or MIDI note is holding, so releases always match their presses. */
/** `up`: no finger is on it any more, only Hold or the pedal keeps it. `mute`: the sound never came, so there is nothing to keep. */
/** `fixed`: it plays an instrument of its own, whichever is in focus. */
interface Held { slot: number; notes: number[]; over: boolean; velocity: number; up?: boolean; mute?: boolean; fixed?: boolean }
const heldBy = new Map<string, Held>()
/** Notes being recorded: the press they belong to, and where they were written. */
interface Taken { by: Held; pitch: number; id: number; start: number; len: number; slot: number; pattern: number }
const open = new Set<Taken>()
const active = new Set<(notes: ReadonlySet<number>, played: ReadonlySet<number>) => void>()
export const soundingNotes = () => new Set([...heldBy.values()].flatMap((h) => h.notes))
const playedNotes = () => new Set([...heldBy].flatMap(([k, h]) => (byHand(k) ? h.notes : [])))
/** Whether a hand holds this note on the instrument that is open, and not on another one of a split keyboard. */
export const playedHere = (note: number) => [...heldBy].some(([k, h]) => byHand(k) && h.slot === seat() && h.notes.includes(note))
const tellKeys = () => { const s = soundingNotes(), p = playedNotes(); for (const f of active) f(s, p) }
/** How hard a note that is down was struck. */
export const struck = (note: number) => [...heldBy.values()].find((h) => h.notes.includes(note))?.velocity ?? 0.8
/** Tells which notes are down, and which of them a hand is holding rather than an editor that plays what it writes. */
export function onKeys(f: (notes: ReadonlySet<number>, played: ReadonlySet<number>) => void) {
  active.add(f)
  return () => void active.delete(f)
}

/** Follows what hands play, note by note, for a cable that leads out. */
type Follower = (what: 'on' | 'off', source: string, notes: readonly number[], velocity: number) => void
const followers = new Set<Follower>()
export function onPlayed(f: Follower) {
  followers.add(f)
  return () => void followers.delete(f)
}
const pass: Follower = (what, source, notes, velocity) => { if (byHand(source)) for (const f of followers) f(what, source, notes, velocity) }

/** Presses that ended while Hold was on. They sound until the next press by hand. */
const kept = new Set<string>()
const byHand = (source: string) => /^(kb|flat|3d|midi):/.test(source)
const letGo = () => { for (const k of [...kept]) drop(k) }
/** Takes the chord being held as the one every key plays from now on. */
export function rememberChord(): boolean {
  const notes = [...playedNotes()].sort((a, b) => a - b)
  if (notes.length < 2) { notify('info', 'Press Hold, play a chord, then press Remember.'); return false }
  letGo()
  setState({ own: notes.map((n) => n - notes[0]), chord: 'own', voicing: 'root', hold: false })
  say(`Every key now plays this chord of ${notes.length} notes`)
  return true
}
export function setHold(hold: boolean) {
  setState({ hold })
  if (!hold) letGo()
}
/** `to`: the seat of the instrument that plays it, or -1 for the one in focus. */
export function noteOn(source: string, note: number, velocity: number, to = -1, touch?: Touch) {
  if (to >= 0 && placeOf(to) < 0) return
  // The first key of a new chord replaces the chord that was held.
  if (kept.size && byHand(source) && ![...heldBy.keys()].some((k) => byHand(k) && !kept.has(k))) letGo()
  if (heldBy.has(source)) drop(source)
  const s = state(), p = s.project
  const notes = voicing(note, s.chord, s.lock, p.key, isScale(p.scale) ? p.scale : 'chromatic', s.voicing, s.own ?? [0])
  const held: Held = { slot: to < 0 ? seat() : to, notes, over: false, velocity, ...(to < 0 ? {} : { fixed: true }) }
  heldBy.set(source, held)
  if (host.state !== 'running' || opening) {
    const pressed = performance.now(), asked = epoch
    void power().then(async (ok) => {
      // Too late for a tap, but not for a key that a finger is still on.
      const down = () => heldBy.get(source) === held && !held.up
      if (!ok) ok = down() && await host.heard(30000) && down()
      const still = heldBy.get(source) === held
      // A tap already over is still played if the sound was quick to start, unless the finger has slid on.
      // Only Hold or the pedal has it, and it never sounded: it must not stay lit.
      if (!ok) held.mute = true
      if (held.over || asked !== epoch) { if (!ok && still && held.up) drop(source); return }
      if (still ? !ok && held.up : !ok || performance.now() - pressed > 1500) {
        // The finger has gone and nothing was heard: said once the sound is there, unless it slid on or plays again by then.
        // A sound that does not come at all has messages of its own, and another try would not help.
        const slid = !still && heldBy.has(source)
        if (still) drop(source)
        if (byHand(source) && !slid) void host.heard(5000).then((came) => { if (came && asked === epoch && !heldBy.size) notify('info', 'The sound took too long to start. Play the note again.') })
        return
      }
      if (!ok || (!still && heldBy.has(source))) return
      strike(held, touch)
      if (!still) lift(held)
    })
  }
  else strike(held, touch)
  pass('on', source, notes, velocity)
  if (s.recording && s.playing && held.slot === seat()) recordOn(held, velocity)
  tellKeys()
}
const strike = (h: Held, touch?: Touch) => { for (const n of h.notes) host.send({ t: 'on', part: h.slot, note: n, vel: h.velocity, ...(touch ? { touch } : {}) }) }
/** What the finger of a press does while it is down. */
export function touch(source: string, t: Touch) {
  const h = heldBy.get(source)
  if (h) for (const n of h.notes) host.send({ t: 'touch', part: h.slot, note: n, touch: t })
}
/** Ends a press without the release of its sound. */
export function cut(source: string) {
  const h = heldBy.get(source)
  drop(source)
  if (h) for (const n of h.notes) if (![...heldBy.values()].some((x) => x.slot === h.slot && x.notes.includes(n))) host.send({ t: 'cut', part: h.slot, note: n })
}
/** Ends the notes of a press, except those another press is holding. */
function lift(h: { slot: number; notes: number[] }) {
  for (const n of h.notes) if (![...heldBy.values()].some((x) => x.slot === h.slot && x.notes.includes(n))) host.send({ t: 'off', part: h.slot, note: n })
}
/** The finger has gone, while something else keeps the note. */
export function rest(source: string) { const h = heldBy.get(source); if (h) h.up = true }
export function noteOff(source: string) {
  if (state().hold && byHand(source) && heldBy.has(source) && !heldBy.get(source)!.mute) { kept.add(source); rest(source) }
  else drop(source)
}
function drop(source: string) {
  kept.delete(source)
  const h = heldBy.get(source)
  if (!h) return
  heldBy.delete(source)
  lift(h)
  pass('off', source, h.notes, 0)
  if (state().recording) recordOff(h)
  tellKeys()
}
/** Ends what only Hold keeps, among the presses whose names begin like this. */
export function releaseKept(prefix: string, without = false) {
  for (const k of [...kept]) if (k.startsWith(prefix)) { if (without) cut(k); else drop(k) }
}
export function releaseSources(prefix: string) {
  for (const k of [...heldBy.keys()]) if (k.startsWith(prefix)) drop(k)
}

let quantize = 1
export const setQuantize = (q: number) => { quantize = q }
function recordOn(by: Held, velocity: number) {
  const { project: p, focus, cue: { [seat()]: cue } } = state(), x = p.parts[focus], at = host.position(p.tempo)
  // As early as its place on the grid allows: what is nearer to the first step belongs to it.
  if (at < -Math.max(0.5, quantize / 2)) return
  // A pattern that waits may have taken over already.
  let n = cue && at >= cue.at ? cue.pattern : x.active, len = upTo(x, n)[n].length
  // Swing is added on playback, so it is taken out here. A note may belong to the step it was a little early for.
  const pass = Math.floor(Math.max(0, at) / len) * len, raw = Math.min(len, unswung(Math.max(0, at) - pass, p.swing))
  const spot = quantize ? Math.round(raw / quantize) * quantize : raw
  // The grid may be coarser than what is left of the pattern: the next place is its first step then, not one beyond it.
  const next = pass + Math.min(spot, len)
  let start = spot < len ? spot : 0, when = pass + (spot < len ? swung(spot, p.swing) : len)
  if (cue && n !== cue.pattern && next >= cue.at - 1e-6) {
    // A little early for the pattern that is about to take over.
    n = cue.pattern
    len = upTo(x, n)[n].length
    start = next % len
    when = next - start + swung(start, p.swing)
  }
  if (replaces) {
    // Only now, so that a recording without a note loses nothing.
    replaces = false
    const old = state().take?.old.get(seat(focus))?.[n]
    if (old && x.patterns[n]) editPatternAt(focus, n, 'take', (q) => ({ ...q, notes: q.notes.filter((m) => !old.has(m.id)) }))
  }
  if (!x.patterns[n]) editPart('pat:take', (q) => ({ ...q, patterns: upTo(q, n) }), focus)
  const pat = part().patterns[n]
  // Pressed before its place: it sounds already, and must not sound again there.
  const once = (id: number) => { if (when > at) host.send({ t: 'skip', part: seat(focus), pattern: n, id, at: when }) }
  for (const pitch of by.notes) {
    const there = pat.notes.find((m) => m.pitch === pitch && Math.abs(m.start - start) < 0.01)
    if (there) { once(there.id); continue }
    // Two chords may share a key. Struck again it is another note, and the one before it ends here.
    for (const o of [...open]) if (o.pitch === pitch && o.slot === seat(focus)) endNote(o)
    const id = addNote({ start, pitch, velocity: Math.max(0.05, velocity), length: 0.5 }, 'take', n)
    if (id <= 0) continue
    once(id)
    open.add({ by, pitch, id, start: Math.max(0, at), len, slot: seat(focus), pattern: n })
  }
}
/** A key that is let go ends the notes it began, not those of another key that still holds the same ones. */
const recordOff = (by: Held) => { for (const o of [...open]) if (o.by === by) endNote(o) }
function endNote(o: Taken) {
  const { tempo, swing } = state().project, now = host.position(tempo)
  open.delete(o)
  const straight = (x: number) => { const pass = Math.floor(x / o.len) * o.len; return pass + unswung(x - pass, swing) }
  const length = Math.min(64, Math.max(quantize ? quantize * 0.5 : 0.1, straight(Math.max(0, now)) - straight(o.start)))
  if (placeOf(o.slot) >= 0) editPatternAt(placeOf(o.slot), o.pattern, 'take', (q) => (q.notes.some((n) => n.id === o.id) ? { ...q, notes: q.notes.map((n) => (n.id === o.id ? { ...n, length } : n)) } : q))
}
/** Controls turned while recording are written into the pattern, and stay with the place in it. Where nothing was turned, the lane keeps the old place. A switch stays as it was set until the pattern ends. */
let turned = false
onTurn((p, was, all, i) => {
  // Which sample plays cannot follow the steps, so it is not written where nobody would find it.
  const s = state(), ids = all.filter((id) => AUTOMATABLE.some((d) => d.id === id))
  if (!s.recording || !s.playing || s.focus !== i || !ids.length) return p
  const at = host.position(s.project.tempo), pat = p.patterns[p.active], step = Math.floor(Math.max(0, at) % pat.length)
  if (at < -0.5) return p
  if (taking) taking.knobs = true
  if (!turned) { turned = true; notify('info', 'What you turn is recorded too, under Automation in Notes.') }
  const lanes = ids.map((id) => {
    const d = mustParam(id), old = pat.lanes.find((l) => l.param === id), rest = toNorm(d, was.params[id])
    return { param: id, smooth: old?.smooth ?? !isStepped(d), values: Array.from({ length: 64 }, (_, k) => (k === step || (k > step && k < pat.length && isStepped(d)) ? toNorm(d, p.params[id]) : old ? (old.values[k] ?? null) : k < pat.length ? rest : null)) }
  })
  return { ...p, patterns: p.patterns.map((q, k) => (k === p.active ? { ...q, lanes: [...q.lanes.filter((l) => !ids.includes(l.param)), ...lanes] } : q)) }
})
function finishRecording() {
  replaces = false
  turned = false
  for (const o of [...open]) endNote(o)
  newStep()
  const was = taking, { take, loads, project } = state()
  taking = null
  if (!was) return
  // Advice for a recording is of no use after it, and may lie over what comes next.
  if (was.told) dismiss(was.told)
  if (!take || loads !== was.loads) return
  const found = project.parts.flatMap((p, i) => p.patterns.map((q, k) => ({ q, k, i, n: q.notes.filter((x) => !take.old.get(seat(i))?.[k]?.has(x.id)).length }))).filter((x) => x.n)
  const n = found.reduce((sum, x) => sum + x.n, 0), [one] = found
  if (!n) return
  const text = `${n} ${n === 1 ? 'note' : 'notes'} recorded into ${found.length > 1 ? `${found.length} patterns` : one.q.name || `pattern ${one.k + 1}`}.`
  // With knobs in it, one Undo would take back only a part.
  if (was.knobs || found.length > 1) notify('info', text); else notify('info', `${text} Undo takes ${n === 1 ? 'it' : 'them'} out.`, project)
}

/** The mod wheel stays put, so each instrument remembers its own, by seat. */
const mods: number[] = Array(MAX_PARTS).fill(0)
/** Where the two wheels stand for the instrument that is played. */
export const wheels = { bend: 0, get mod() { return mods[seat()] } }
const turning = new Set<() => void>()
export function onWheels(f: () => void) {
  turning.add(f)
  return () => void turning.delete(f)
}
/** `to`: a seat, or -1 for the instrument in focus. */
export function bend(value: number, to = -1) {
  const part = to < 0 ? seat() : to
  if (part === seat()) wheels.bend = value
  host.send({ t: 'bend', part, value })
  for (const f of turning) f()
}
export function wheel(value: number, to = -1) {
  const part = to < 0 ? seat() : to
  mods[part] = value
  host.send({ t: 'wheel', part, value })
  for (const f of turning) f()
}

/**
 * A volume fader, an expression pedal or a pan knob of a device rides on the mix: what it does is heard at once, but never written into the project, its exports or Undo.
 * `volume` and `expression` are 0 to 1, of the level that is saved. `pan` is -1 to 1: from the saved place, in the middle, to either side.
 */
export type Ride = 'volume' | 'expression' | 'pan'
/** By seat. `by`: the line it came from. What stands at its normal place is not in here. Never changed in place. */
export type Rides = ReadonlyMap<number, Readonly<Partial<Record<Ride, { value: number; by: string }>>>>
let rides: Rides = new Map()
const riding = new Set<(r: Rides) => void>()
export function onRides(f: (r: Rides) => void) {
  riding.add(f)
  return () => void riding.delete(f)
}
function setRides(r: Rides) {
  rides = r
  for (const f of riding) f(r)
  queueArrange()
}
/** `to`: a seat, or -1 for the instrument in focus. Each instrument keeps its own, like the mod wheel. */
export function ride(by: string, what: Ride, value: number, to = -1) {
  const at = to < 0 ? seat() : to, { [what]: was, ...rest } = rides.get(at) ?? {}, normal = value === (what === 'pan' ? 0 : 1)
  if (placeOf(at) < 0 || (normal ? !was : was?.value === value && was.by === by)) return
  const next = new Map(rides)
  if (normal && !Object.keys(rest).length) next.delete(at)
  else next.set(at, normal ? rest : { ...rest, [what]: { value, by } })
  setRides(next)
}
/** Back to the saved mix, for lines whose names begin like this, in one seat or in all of them. */
export function unride(by = '', at = -1, what?: Ride) {
  const next = new Map<number, Partial<Record<Ride, { value: number; by: string }>>>()
  let changed = false
  for (const [k, r] of rides) {
    const kept = Object.entries(r).filter(([w, x]) => (at >= 0 && at !== k) || (what && what !== w) || !x.by.startsWith(by))
    if (kept.length !== Object.keys(r).length) changed = true
    if (kept.length) next.set(k, Object.fromEntries(kept))
  }
  if (changed) setRides(next)
}
/** The project as the engine gets it. The engine squares a level, which makes of these the curve that the MIDI makers recommend, 40 log. */
function ridden(p: Project): Project {
  if (!rides.size) return p
  return { ...p, parts: p.parts.map((x, i) => {
    const r = rides.get(slotOf(p, i)), side = r?.pan?.value ?? 0
    return r ? { ...x, level: x.level * (r.volume?.value ?? 1) * (r.expression?.value ?? 1), pan: side < 0 ? x.pan + side * (x.pan + 1) : x.pan + side * (1 - x.pan) } : x
  }) }
}

// ---- snapshots ------------------------------------------------------------------------

/** The instruments on their way to a snapshot, by seat. */
const journeys = new Map<number, ReturnType<typeof setInterval>>()
const arrive = (parts: readonly number[] = [...journeys.keys()]) => { for (const i of parts) { clearInterval(journeys.get(i)); journeys.delete(i) } }
/** Puts the sound as it is now aside. With `over`, in place of one that was put aside before. */
export function keepSnap(over = -1) {
  const p = part(), all = p.snaps ?? []
  if (over < 0 && all.length >= SNAPS) return notify('info', `There is room for ${SNAPS} snapshots. Replace or delete one.`)
  const s = { name: all[over]?.name ?? `Snapshot ${all.length + 1}`, sound: p.name, params: p.params, cables: p.cables, sampleKey: p.sampleKey, sampleName: p.sampleName, ...(p.sampling ? { sampling: p.sampling } : {}) }
  editPart('', (x) => ({ ...x, snaps: over < 0 ? [...all, s] : all.map((o, i) => (i === over ? s : o)) }))
  say(`${s.name} kept`)
}
/** Brings a snapshot back, at once or over a number of beats. Turning anything on the way ends the journey where it is. */
export function recall(n: number, beats: number) {
  const { focus, loads } = state(), slot = seat(focus), from = part(), to = from.snaps?.[n]
  if (!to) return
  arrive([slot])
  endGesture()
  const file = { sampleKey: to.sampleKey, sampleName: to.sampleName, sampling: to.sampling }, name = { ...file, name: to.sound }
  say(to.name)
  if (!beats) return editPart('', (p) => ({ ...p, ...name, params: { ...to.params }, cables: to.cables.map((c) => ({ ...c })) }), focus)
  const began = performance.now(), ms = (beats * 60000) / state().project.tempo, mids = new WeakSet<object>()
  let last = from
  const go = () => {
    const t = Math.min(1, (performance.now() - began) / ms)
    const i = placeOf(slot), at = state().project.parts[i]
    if (state().loads !== loads || !at || ((at.params !== last.params || at.cables !== last.cables) && !(mids.has(at.params) && mids.has(at.cables)))) return arrive([slot])
    const step = (p: typeof from) => ({ ...p, ...(t >= 0.5 ? file : {}), ...between(from, to, t) })
    // One step of Undo, however long it takes and whatever is played meanwhile.
    if (last === from) editPart('', step, i)
    else carry(i, step)
    last = state().project.parts[i]
    mids.add(last.params).add(last.cables)
    if (t < 1) return
    arrive([slot])
    const { params, cables } = last
    settle(slot, mids, (p) => ({ ...p, params, cables, ...name }))
    // The name comes last and alone: a sound that changes name and knobs at once is taken for another sound, and cuts off its notes.
    carry(i, (p) => ({ ...p, ...name }))
  }
  journeys.set(slot, setInterval(go, 40))
}

// ---- samples and files ----------------------------------------------------------------

/** Recordings that an instrument asked for in vain have come: it is asked again what each one plays. */
export function recordingsCame() {
  sent.fill(null)
  sendAllSamples()
}
/** Renders what an export holds. The sounds it needs are fetched first; a signal ends it there too, where no worker is running yet. */
export async function renderSound(score: Project, o: Pick<RenderJob, 'rate' | 'loops' | 'solo' | 'open' | 'from'>, shape: Shape, progress: (f: number) => void, signal?: AbortSignal) {
  const samples = await Promise.all(score.parts.map((_, i) => (usesSample(score, slotOf(score, i)) ? sampleFor(score, slotOf(score, i)) : null)))
  score.parts.forEach((x, i) => { if (!samples[i] && x.sampleName && usesSample(score, slotOf(score, i)) && o.solo === -1) notify('info', `${x.sampleName} is not stored in this browser, so instrument ${LETTERS[i]} is exported without it.`) })
  signal?.throwIfAborted()
  const job: RenderJob = { ...o, score, samples, tail: 0 }
  if (shape.end !== 'cut') job.tail = tailOf(job)
  if (jobSeconds(job) <= 0) throw new Error('There is nothing to render yet. Add a pattern first.')
  if (jobSeconds(job) > 900) throw new Error('An export reaches as far as 15 minutes. Choose fewer repeats, or a stretch that ends earlier.')
  return host.render(job, shape, progress)
}
export function download(bytes: BlobPart, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([bytes], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
export const fileName = (s: string) => s.replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').toLowerCase() || 'synth-01'
/** Opens a project, a MIDI file, a sound or several sounds, with or without their recordings. What it is, its bytes tell and not its name. */
export async function openFile(file: File, watch?: Watch) {
  const { loads } = state(), slot = seat()
  // Not read any further: WebKit gives no answer for an empty file.
  if (!file.size) return notify('error', `${file.name} is empty.`)
  try {
    const head = new Uint8Array(await file.slice(0, HEAD).arrayBuffer()), packed = isZip(head), midi = String.fromCharCode(...head.subarray(0, 4)) === 'MThd' || (!packed && /\.midi?$/i.test(file.name))
    if (!packed && file.size > MAX_FILE) return notify('error', 'That file is too large to be a SYNTH-01 project or sound.')
    if (midi) {
      const { project, left } = fromMidi(readMidi(new Uint8Array(await file.arrayBuffer())), file.name)
      if (!(await mayLeave())) return
      if (state().loads !== loads) return notify('info', `${file.name} was not opened, because another project was opened.`)
      openProject(project, null)
      void saveNow()
      return notify('info', left ? `${file.name} opened as a new project. It did not all fit: left out ${left}.` : `${file.name} opened as a new project.`)
    }
    if (!packed && (await sniff(file))) return notify('info', `${file.name} is an audio file. Import it under Samples in the library.`)
    const back = packed ? await restoreBackup(file, PRESETS.map((p) => p.name), watch) : null
    if (back) {
      const n = (k: number, one: string) => `${k} ${one}${k === 1 ? '' : 's'}`, some = [back.projects && n(back.projects, 'project'), back.sounds && n(back.sounds, 'sound'), back.recordings && n(back.recordings, 'sample')].filter((s) => !!s) as string[]
      return notify(back.bad || back.trouble.length ? 'error' : 'info', `${some.length ? `Brought back: ${listed(some)}.` : 'Everything in this backup is here already.'}${some.length && back.here ? ` ${back.here} of its projects and sounds were here already.` : ''}${back.bad ? ` ${back.bad} could not be read.` : ''}${back.trouble.length ? ` ${tell(back.trouble)}` : ''}`)
    }
    const x = packed ? await openBundle(file, watch) : { ...readJson(JSON.parse(await file.text())), trouble: [] }
    if (x.kind === 'sounds') {
      const added = await addSounds(x.sounds, PRESETS.map((p) => p.name)).catch(() => -1)
      if (added < 0) return notify('error', 'The sounds could not be stored. This browser has no room left, or blocks storage.')
      return notify(x.trouble.length ? 'error' : 'info', `${added} ${added === 1 ? 'sound' : 'sounds'} added under Yours.${added < x.sounds.length ? ` ${x.sounds.length - added} were there already.` : ''}${x.bad ? ` ${x.bad} could not be read.` : ''}${x.trouble.length ? ` ${tell(x.trouble)}` : ''}`)
    }
    // Asked here and not before the file was read, for what is played or changed meanwhile counts too.
    if (x.kind === 'project' && !(await mayLeave())) return
    if (state().loads !== loads) return notify('info', `${file.name} was not opened, because another project was opened.`)
    if (x.kind === 'sound') {
      const at = placeOf(slot)
      if (at < 0) return notify('info', `${file.name} was not used, because its instrument was deleted.`)
      loadPatch(x.sound, at)
    } else {
      openProject(x.project, null)
      void saveNow()
      say('Project opened')
    }
    // Also in a plain file, which may speak of recordings it does not bring.
    const gone = await lacking({ parts: x.kind === 'project' ? x.project.parts : [x.sound] }), why = x.trouble.length ? tell(x.trouble) : gone.length ? `${listed(gone.map((w) => w.name))} ${gone.length > 1 ? 'are' : 'is'} not in the file and not on this device.` : ''
    if (why) notify('error', `${x.kind === 'project' ? 'The project is open' : 'The sound is loaded'}, but not all of its recordings came with it. ${why} Under Samples in the library you can choose a file for ${gone.length > 1 ? 'each of them' : 'it'}.`)
  } catch (e) {
    if ((e as Error)?.name === 'AbortError') return say('Stopped')
    notify('error', e instanceof ProjectError || e instanceof MidiError || e instanceof FileProblem ? e.message : `${file.name} could not be read.`)
  }
}

// ---- MIDI control ------------------------------------------------------------------------

/** Program change: the built-in sounds in the order of the library. `at`: the place of the instrument that gets it. */
export function program(n: number, at = state().focus) {
  const p = PRESETS[n]
  if (p) loadPatch(p, at)
}

// ---- start-up ----------------------------------------------------------------------------

let timer = 0, line: Promise<unknown> = Promise.resolve()
/** Row each opened project was last written to, so a save that finishes late still knows its own. */
const rows = new Map<number, string>()
/** Saves run one after another. Resolves false when the project could not be stored. */
function save(): Promise<boolean> {
  const { project, projectId, loads } = state()
  const run = line.then(async () => {
    const here = () => state().loads === loads
    const data = here() ? state().project : project
    if (here()) setState({ saved: 'saving' })
    try {
      const r = await saveProject(rows.get(loads) ?? projectId, data)
      rows.set(loads, r.id)
      void askToKeep(false).catch(() => {})
      if (r.forked) notify('info', 'Another tab changed this project, so this version was saved as a copy.')
      if (here()) {
        setState({ projectId: r.id, saved: state().project === data ? 'clean' : 'pending' })
        if (state().saved === 'clean') dropUnsaved()
        if (r.forked) rename(r.name)
      }
      return true
    } catch {
      if (here()) setState({ saved: 'failed' })
      notify('error', 'Saving failed. The browser may be out of space or blocking storage. Export the project to keep it.')
      return false
    }
  })
  line = run
  return run
}
/** Gives the project another name, also in the steps Undo goes back to: they belong to the renamed project now. */
const rename = (name: string) => setState((s) => ({ project: { ...s.project, name }, past: s.past.map((p) => ({ ...p, name })), future: s.future.map((p) => ({ ...p, name })) }))
export const saveNow = () => { clearTimeout(timer); return save() }
let shown: ReturnType<typeof setTimeout> | undefined
/** Autosave shows a small mark. Whoever asks for a save reads the word for two seconds. */
function showSaved() {
  clearTimeout(shown)
  setState({ told: true })
  shown = setTimeout(() => setState({ told: false }), 2000)
}
export const saveByHand = () => saveNow().then(() => { if (state().saved !== 'clean') return; say('Saved'); showSaved(); void askToKeep(true).catch(() => {}) })
/** Whether the open project may be left: it is safe on this device, or the player accepts losing the latest changes. */
export async function mayLeave(): Promise<boolean> {
  // Someone may play on while it is being saved.
  for (let i = 0; state().saved !== 'clean' && i < 4; i++) if (!(await saveNow())) return ask({ title: 'Leave without saving?', text: 'This project could not be saved, so leaving it loses its latest changes. To keep them, press Cancel and use Export, Project file.', yes: 'Leave anyway' })
  return true
}

/** Keeps the stored project as it is and goes on in a copy. False when nothing could be stored; the project is then unchanged. */
export async function saveCopy(): Promise<boolean> {
  if (!(await saveNow())) return false
  const { loads, project, projectId, past, future } = state(), old = rows.get(loads) ?? projectId
  const name = copyName(project.name, (await db.projects.toArray()).map((r) => r.name))
  rows.delete(loads)
  setState({ projectId: null })
  rename(name)
  if (await saveNow()) { notify('info', `You are now working in ${name}.`); return true }
  if (old) rows.set(loads, old)
  setState({ projectId: old, project: { ...state().project, name: project.name }, past, future })
  return false
}

/** The device took the sound away. Nothing of it comes back by itself: the song waits where it was, for the player to go on. */
function interrupted() {
  const { playing, paused } = state()
  host.send({ t: 'panic' })
  forget()
  stopPreview()
  setState({ playing: false, paused: playing || paused, recording: false })
  finishRecording()
  if (playing) notify('info', 'The sound was interrupted, so the song is paused. Press Play to go on.')
}

let started = false
export function boot(fallback: () => Project) {
  if (started) return
  started = true
  host.configure({
    score: () => state().project,
    ready: () => {
      mods.forEach((value, part) => { if (value) host.send({ t: 'wheel', part, value }) })
      sent.fill(null)
      zoned.clear()
      newEngine()
      sendScore(heard())
      host.send({ t: 'focus', part: seat() })
      const pr = state().probe
      host.send({ t: 'probe', output: pr ? outputById.get(pr)!.index : -1 })
      host.send({ t: 'click', settings: click })
      host.send({ t: 'mute', on: muted })
      host.send({ t: 'follow', lead: host.lead })
      sendAllSamples()
    },
    failed: () => interrupted(),
  })
  let ran = false
  host.watch(() => {
    const runs = host.state === 'running'
    // The song may have begun before the state was confirmed as running.
    if ((ran && !runs) || (state().playing && (host.state === 'suspended' || host.state === 'interrupted'))) interrupted()
    ran = runs
  })
  host.onTele(() => {
    if (!host.tele[TELE.playing]) return
    songAt = host.tele[TELE.pos]
    if (state().cue.length) land()
  })
  useStore.subscribe((s) => s.playing, (on) => { if (!on) setCue([]) })
  // A recording ends with its song, or the next Play would go on recording.
  host.onEnded = () => { setState({ playing: false, recording: false }); finishRecording() }
  // Scenes choose the patterns of a song, and notes would go into one that may not even play. Undo can lead there too.
  useStore.subscribe((s) => s.recording && s.project.mode === 'song', (song) => {
    if (song) queueMicrotask(() => {
      if (!state().recording || state().project.mode !== 'song') return
      setState({ recording: false })
      finishRecording()
      notify('info', 'Recording has ended, because the song plays its scenes now.')
    })
  })
  // "Only this instrument" means the one that is being recorded.
  useStore.subscribe((s) => (s.recording ? s.focus : -1), (on) => { const { take } = state(); if (on >= 0 && take && take.slot !== seat()) setState({ take: { ...take, slot: seat() } }) })
  host.onPreviewed = (id) => { if (id === previewId) { setState({ previewing: null }); heardOut() } }
  onFound((key) => { for (const i of [...zoned]) { const s = sent[i]; if (s && typeof s !== 'string' && s.zones.some((x) => x.key === key)) { sent[i] = null; void sendSample(i) } } })
  let loads = state().loads
  useStore.subscribe((s) => s.project, (b, a) => {
    if (state().loads === loads) followTake(a, b)
    if (state().loads !== loads) {
      const first = !loads
      loads = state().loads
      if (!state().projectId) void forgetLast().catch(() => {})
      songAt = 0
      clearTimeout(timer)
      sent.fill(null)
      // The first project ends nothing: a press made while it was being opened is meant for it.
      if (!first) { forget(); unride() }
      // A key still down belongs to the take that is gone.
      open.clear()
      turned = false
      arrive()
      previewId++
      host.send({ t: 'panic' })
      sendScore(b)
      for (const i of [...zoned]) noZones(i)
      tellAgain()
      sendAllSamples()
      clean()
      return
    }
    if (state().saved !== 'pending') setState({ saved: 'pending' })
    clearTimeout(timer)
    timer = window.setTimeout(save, 900)
  })
  let sounding = loads
  useStore.subscribe(heard, (b, a) => {
    // A project that was just opened has been sent whole.
    if (sounding === state().loads) sync(a, b)
    sounding = state().loads
  })
  useStore.subscribe((s) => slotOf(s.project, s.focus), (f, from) => {
    for (const [k, h] of [...heldBy]) if (!h.fixed) drop(k)
    if (wheels.bend) {
      host.send({ t: 'bend', part: from, value: 0 })
      wheels.bend = 0
    }
    // The other one has a mod wheel of its own.
    for (const g of turning) g()
    host.send({ t: 'focus', part: f })
  })
  useStore.subscribe((s) => s.probe, (p) => host.send({ t: 'probe', output: p ? outputById.get(p)!.index : -1 }))
  // As long as anything presses on the page, what it moves is one step of Undo.
  const down = new Set<number>()
  window.addEventListener('pointerdown', (e) => { down.add(e.pointerId); handOn(true) }, true)
  for (const t of ['pointerup', 'pointercancel'] as const) window.addEventListener(t, (e) => { down.delete(e.pointerId); if (!down.size) handOn(false) }, true)
  window.addEventListener('blur', () => { down.clear(); handOn(false) })
  window.addEventListener('beforeunload', (e) => {
    const { saved, project, projectId, loads } = state()
    // Too large for the note that is written at leaving: then only waiting a moment saves it.
    if (saved === 'failed' || (saved !== 'clean' && !keepUnsaved(rows.get(loads) ?? projectId, project))) e.preventDefault()
  })
  // Fingers cannot lift keys the page no longer sees.
  window.addEventListener('blur', () => { for (const k of [...heldBy.keys()]) if (k.startsWith('kb:')) noteOff(k) })
  let left = false
  window.addEventListener('pagehide', () => {
    const { saved, project, projectId, loads } = state()
    left = saved !== 'clean' && keepUnsaved(rows.get(loads) ?? projectId, project)
  })
  // Back from the browser's memory, with everything as it was.
  window.addEventListener('pageshow', () => { if (left) { left = false; void saveNow() } })
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      for (const by of ['kb:', 'flat:', '3d:']) releaseSources(by)
      stopPreview()
      // A page being left has written its work down already.
      if (state().saved === 'pending' && !left) void saveNow()
    }
  })
  const opened = restoreUnsaved().catch(() => {}).then(present).then(lastProject)
    .catch((e) => {
      notify('error', e instanceof ProjectError ? `Your last project could not be opened. ${e.message} It is still listed under Projects.` : 'This browser is blocking storage, so projects cannot be kept here.')
      return null
    })
    .then((last) => {
      // Something was opened by hand in the meantime: that is what is wanted.
      if (state().loads) return
      if (last) openProject(last.project, last.id)
      else openProject(fallback(), null)
    })
  opening = opened.catch(() => {}).then(() => { opening = null })
  return opened
}
