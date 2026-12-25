import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { type RenderJob, jobSeconds } from '../audio/render.ts'
import type { WavFormat } from '../audio/wav.ts'
import { MidiError, readMidi } from '../music/midifile.ts'
import { fromMidi } from '../project/frommidi.ts'
import { USER_SAMPLE } from '../dsp/samples.ts'
import { PARTS, type Score, swung, unswung } from '../dsp/score.ts'
import type { SampleData } from '../dsp/voice.ts'
import { voicing, isScale } from '../music/theory.ts'
import { type Project, ProjectError, parsePatch, parseProject } from '../project/schema.ts'
import { mustParam, outputById } from '../spec/instrument.ts'
import { fromNorm } from '../spec/values.ts'
import { copyName, db, dropUnsaved, keepUnsaved, lastProject, loadSample, restoreUnsaved, saveProject, storeSample, tidySamples } from './db.ts'
import { addNote, edit, editPatternAt, editPart, endGesture, loadPatch, notify, openProject, say, setParam, setState, state, useStore } from './store.ts'

const lean = (p: Project): Score => ({ ...p, parts: p.parts.map((x) => ({ ...x, params: {}, cables: [] })) })

let arrangeTimer = 0
/** At most once a frame: dragging a note sends every pattern, and the audio thread has to unpack it. */
function queueArrange() {
  if (!arrangeTimer) arrangeTimer = window.setTimeout(flushArrange, 16)
}
function flushArrange() {
  if (!arrangeTimer) return
  clearTimeout(arrangeTimer)
  arrangeTimer = 0
  host.send({ t: 'arrange', score: lean(state().project) })
}

/** Sends only what changed, so a knob turn costs one small message. */
function sync(a: Project, b: Project) {
  let arrange = a.tempo !== b.tempo || a.swing !== b.swing || a.volume !== b.volume || a.mode !== b.mode || a.scenes !== b.scenes ||
    a.seed !== b.seed || a.loopSong !== b.loopSong || a.metronome !== b.metronome
  for (let i = 0; i < PARTS; i++) {
    const x = a.parts[i], y = b.parts[i]
    if (x === y) continue
    if (x.params !== y.params) for (const k in y.params) if (x.params[k] !== y.params[k]) host.send({ t: 'param', part: i, index: mustParam(k).index, value: y.params[k] })
    if (x.cables !== y.cables) host.send({ t: 'cables', part: i, cables: y.cables })
    if (x.patterns !== y.patterns || x.active !== y.active || x.level !== y.level || x.pan !== y.pan || x.mute !== y.mute || x.solo !== y.solo) arrange = true
    void sendSample(i)
  }
  if (arrange) queueArrange()
}

async function sampleFor(p: Project, i: number): Promise<SampleData | null> {
  const x = p.parts[i], n = x.params['sampler.sample']
  if (n === USER_SAMPLE) return x.sampleKey ? loadSample(x.sampleKey) : null
  return host.sample(n)
}
const usesSample = (p: Project, i: number) => {
  const x = p.parts[i]
  return x.params['mixer.sampler'] > 0 || x.params['mixer.grains'] > 0 || x.cables.some((c) => c.from === 'sampler.out' || c.from === 'grains.out') ||
    x.patterns.some((q) => q.lanes.some((l) => l.param === 'mixer.sampler' || l.param === 'mixer.grains'))
}
const sent: (string | null)[] = Array(PARTS).fill(null)
async function sendSample(i: number) {
  const p = state().project, x = p.parts[i]
  const tag = `${x.params['sampler.sample']}:${x.sampleKey}`
  if (sent[i] === tag || !usesSample(p, i)) return
  sent[i] = tag
  try {
    const s = await sampleFor(p, i)
    if (sent[i] !== tag) return
    if (!s && x.sampleName) notify('error', `${x.sampleName} is not stored in this browser. Open Sounds and load the file again.`)
    host.send({ t: 'sample', part: i, data: s?.data ?? null, rate: s?.rate ?? 44100, root: s?.root ?? 0, ...(s?.slices ? { slices: s.slices } : {}) })
  } catch (e) {
    sent[i] = null
    notify('error', `The sample could not be prepared. ${e instanceof Error ? e.message : ''}`)
  }
}
const sendAllSamples = () => { for (let i = 0; i < PARTS; i++) void sendSample(i) }

export async function power(): Promise<boolean> {
  return host.start()
}

// ---- transport ------------------------------------------------------------------

/** Where the song was last heard, for an engine that has to be replaced while it plays. */
let songAt = 0
export async function play(from: number | null = 0) {
  if (!(await power())) return
  flushArrange()
  if (from !== null) songAt = from
  host.send({ t: 'play', from, countIn: 0 })
  setState({ playing: true })
}
export function stop() {
  host.send({ t: 'stop' })
  setState({ playing: false, recording: false })
  finishRecording()
}
export const toggle = () => (state().playing ? stop() : void play())
export function panic() {
  host.send({ t: 'panic' })
  heldBy.clear()
  kept.clear()
  tellKeys()
  wheels.bend = 0
  for (const f of turning) f()
  setState({ playing: false, recording: false })
  finishRecording()
  say('All sound stopped')
}
export async function record() {
  if (state().recording) return stop()
  if (!(await power())) return
  const wasPlaying = state().playing
  if (state().project.mode === 'song') edit('', (p) => ({ ...p, mode: 'pattern' }))
  flushArrange()
  if (!wasPlaying) { songAt = 0; host.send({ t: 'play', from: 0, countIn: 16 }) }
  setState({ playing: true, recording: true })
  say(wasPlaying ? 'Recording notes' : 'Recording after a one bar count-in')
}

// ---- live notes -------------------------------------------------------------------

/** What each finger, key or MIDI note is holding, so releases always match their presses. */
const heldBy = new Map<string, { part: number; notes: number[] }>()
/** Notes being recorded, by pitch, with where they were written. */
const open = new Map<number, { id: number; start: number; len: number; part: number; pattern: number }>()
const active = new Set<(notes: ReadonlySet<number>) => void>()
export const soundingNotes = () => new Set([...heldBy.values()].flatMap((h) => h.notes))
const tellKeys = () => { const s = soundingNotes(); for (const f of active) f(s) }
export function onKeys(f: (notes: ReadonlySet<number>) => void) {
  active.add(f)
  return () => void active.delete(f)
}

/** Presses that ended while Hold was on. They sound until the next press by hand. */
const kept = new Set<string>()
const byHand = (source: string) => /^(kb|flat|3d|midi):/.test(source)
const letGo = () => { for (const k of [...kept]) drop(k) }
export function setHold(hold: boolean) {
  setState({ hold })
  if (!hold) letGo()
}
export function noteOn(source: string, note: number, velocity: number) {
  // The first key of a new chord replaces the chord that was held.
  if (kept.size && byHand(source) && ![...heldBy.keys()].some((k) => byHand(k) && !kept.has(k))) letGo()
  if (heldBy.has(source)) drop(source)
  const s = state(), p = s.project
  const notes = voicing(note, s.chord, s.lock, p.key, isScale(p.scale) ? p.scale : 'chromatic')
  const held = { part: s.focus, notes }
  heldBy.set(source, held)
  if (host.state !== 'running') {
    const pressed = performance.now()
    void power().then((ok) => {
      const still = heldBy.get(source) === held
      // A tap already over is still played if the sound was quick to start, unless the finger has slid on.
      if (!ok || (!still && (heldBy.has(source) || performance.now() - pressed > 1500))) return
      for (const n of notes) host.send({ t: 'on', part: held.part, note: n, vel: velocity })
      if (!still) lift(held)
    })
  }
  else for (const n of notes) host.send({ t: 'on', part: s.focus, note: n, vel: velocity })
  if (s.recording && s.playing) recordOn(notes, velocity)
  tellKeys()
}
/** Ends the notes of a press, except those another press is holding. */
function lift(h: { part: number; notes: number[] }) {
  for (const n of h.notes) if (![...heldBy.values()].some((x) => x.part === h.part && x.notes.includes(n))) host.send({ t: 'off', part: h.part, note: n })
}
export function noteOff(source: string) {
  if (state().hold && byHand(source) && heldBy.has(source)) kept.add(source)
  else drop(source)
}
function drop(source: string) {
  kept.delete(source)
  const h = heldBy.get(source)
  if (!h) return
  heldBy.delete(source)
  lift(h)
  if (state().recording) recordOff(h.notes)
  tellKeys()
}
export function releaseSources(prefix: string) {
  for (const k of [...heldBy.keys()]) if (k.startsWith(prefix)) drop(k)
}

let quantize = 1
export const setQuantize = (q: number) => { quantize = q }
function recordOn(notes: number[], velocity: number) {
  const p = state().project, pat = p.parts[state().focus].patterns[p.parts[state().focus].active]
  const at = host.position(p.tempo)
  if (at < -0.5) return
  const len = pat.length
  // Swing is added on playback, so it is taken out here. A note may belong to the step it was a little early for.
  const pass = Math.floor(Math.max(0, at) / len) * len, raw = Math.min(len, unswung(Math.max(0, at) - pass, p.swing))
  const spot = quantize ? Math.round(raw / quantize) * quantize : raw, start = spot % len
  const when = pass + (spot < len ? swung(spot, p.swing) : len), focus = state().focus
  // Pressed before its place: it sounds already, and must not sound again there.
  const once = (id: number) => { if (when > at) host.send({ t: 'skip', part: focus, id, at: when }) }
  for (const pitch of notes) {
    const there = pat.notes.find((n) => n.pitch === pitch && Math.abs(n.start - start) < 0.01)
    if (there) { once(there.id); continue }
    const id = addNote({ start, pitch, velocity: Math.max(0.05, velocity), length: 0.5 }, 'take')
    if (id <= 0) continue
    once(id)
    open.set(pitch, { id, start: Math.max(0, at), len, part: focus, pattern: p.parts[focus].active })
  }
}
function recordOff(notes: number[]) {
  const { tempo, swing } = state().project, now = host.position(tempo)
  for (const pitch of notes) {
    const o = open.get(pitch)
    if (!o) continue
    open.delete(pitch)
    const straight = (x: number) => { const pass = Math.floor(x / o.len) * o.len; return pass + unswung(x - pass, swing) }
    const length = Math.min(64, Math.max(quantize ? quantize * 0.5 : 0.1, straight(Math.max(0, now)) - straight(o.start)))
    editPatternAt(o.part, o.pattern, 'take', (q) => ({ ...q, notes: q.notes.map((n) => (n.id === o.id ? { ...n, length } : n)) }))
  }
}
function finishRecording() {
  if (open.size) recordOff([...open.keys()])
  endGesture()
}

/** Where the two wheels stand. The mod wheel stays put, so each part remembers its own. */
export const wheels = { bend: 0, mod: [0, 0, 0, 0] }
const turning = new Set<() => void>()
export function onWheels(f: () => void) {
  turning.add(f)
  return () => void turning.delete(f)
}
export function bend(value: number) {
  wheels.bend = value
  host.send({ t: 'bend', part: state().focus, value })
  for (const f of turning) f()
}
export function wheel(value: number) {
  wheels.mod[state().focus] = value
  host.send({ t: 'wheel', part: state().focus, value })
  for (const f of turning) f()
}

// ---- samples and files ----------------------------------------------------------------

export async function importSample(file: File) {
  // A compressed file unpacks to ten times its size or more before it can be trimmed.
  const limit = /\.(wav|aiff?)$/i.test(file.name) ? 80 : 20
  if (file.size > limit * 1024 * 1024) return notify('error', `That file is larger than ${limit} MB. Trim it first.`)
  const { focus, loads } = state()
  try {
    const ctx = new OfflineAudioContext(1, 1, 44100)
    const a = await ctx.decodeAudioData(await file.arrayBuffer())
    const n = Math.min(a.length, a.sampleRate * 60)
    const data = new Float32Array(n)
    for (let c = 0; c < a.numberOfChannels; c++) { const d = a.getChannelData(c); for (let i = 0; i < n; i++) if (Number.isFinite(d[i])) data[i] += d[i] / a.numberOfChannels }
    let peak = 0
    for (const x of data) peak = Math.max(peak, Math.abs(x))
    if (n < 64 || peak < 1e-4) return notify('error', 'That file is silent.')
    if (peak > 1) for (let i = 0; i < n; i++) data[i] /= peak
    let key = ''
    try { key = await storeSample(file.name, { data, rate: a.sampleRate, root: 0 }) } catch {
      return notify('error', 'That sound could not be stored. The browser may be out of space or blocking storage.')
    }
    if (state().loads !== loads) return notify('info', `${file.name} was not used, because another project was opened.`)
    endGesture()
    editPart('', (p) => ({
      ...p, sampleKey: key, sampleName: file.name.slice(0, 200),
      params: { ...p.params, 'sampler.sample': USER_SAMPLE, 'mixer.sampler': p.params['mixer.sampler'] || 0.75 },
    }), focus)
    notify('info', `${file.name} loaded${a.length > n ? ', first 60 seconds' : ''}. It stays on this device.`)
  } catch {
    notify('error', 'This browser could not read that audio file. Try WAV or MP3.')
  }
}
export async function renderWav(score: Project, o: { bits: WavFormat; rate: number; loops: number; solo: number }, progress: (f: number) => void) {
  const samples = await Promise.all(score.parts.map((_, i) => (usesSample(score, i) ? sampleFor(score, i) : null)))
  score.parts.forEach((x, i) => { if (!samples[i] && x.sampleName && usesSample(score, i) && o.solo < 0) notify('info', `${x.sampleName} is not stored in this browser, so part ${'ABCD'[i]} is exported without it.`) })
  const job: RenderJob = { score, samples, rate: o.rate, loops: o.loops, solo: o.solo, tail: 12 }
  if (jobSeconds(job) <= 0) throw new Error('There is nothing to render yet. Add a pattern first.')
  if (jobSeconds(job) > 900) throw new Error('That is longer than 15 minutes. Shorten the song.')
  return host.render(job, o.bits, progress)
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
export async function openFile(file: File) {
  if (file.size > 10 * 1024 * 1024) return notify('error', 'That file is too large to be a SYNTH-01 project or sound.')
  try {
    if (/\.midi?$/i.test(file.name)) {
      const { project, left } = fromMidi(readMidi(new Uint8Array(await file.arrayBuffer())), file.name)
      openProject(project, null)
      void saveNow()
      return notify('info', left ? `${file.name} opened as a new project. It did not all fit: left out ${left}.` : `${file.name} opened as a new project.`)
    }
    const raw: unknown = JSON.parse(await file.text())
    if ((raw as { format?: string })?.format === 'synth-01-patch') return loadPatch(parsePatch(raw))
    openProject(parseProject(raw), null)
    void saveNow()
    say('Project opened')
  } catch (e) {
    notify('error', e instanceof ProjectError || e instanceof MidiError ? e.message : 'That file could not be read.')
  }
}

// ---- MIDI control ------------------------------------------------------------------------

export function controlChange(cc: number, v: number) {
  const s = state()
  if (s.learn && cc !== 1 && cc !== 64) {
    setState({ ccMap: { ...Object.fromEntries(Object.entries(s.ccMap).filter(([, id]) => id !== s.learn)), [cc]: s.learn }, learn: null })
    notify('info', `Controller ${cc} now moves ${mustParam(s.learn).name}.`)
    return
  }
  if (cc === 1) return wheel(v)
  if (cc === 120 || cc === 123) return panic()
  const id = s.ccMap[cc]
  if (id) setParam(id, fromNorm(mustParam(id), v))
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

let started = false
export function boot(fallback: () => Project) {
  if (started) return
  started = true
  host.configure({
    score: () => state().project,
    ready: (again) => {
      wheels.mod.forEach((value, part) => { if (value) host.send({ t: 'wheel', part, value }) })
      sent.fill(null)
      host.send({ t: 'score', score: state().project, instant: true })
      host.send({ t: 'focus', part: state().focus })
      const pr = state().probe
      host.send({ t: 'probe', output: pr ? outputById.get(pr)!.index : -1 })
      sendAllSamples()
      // A new engine after a frozen one goes on where the song was.
      if (again && state().playing) host.send({ t: 'play', from: songAt, countIn: 0 })
    },
    failed: () => {
      heldBy.clear()
      kept.clear()
      tellKeys()
      setState({ playing: false, recording: false })
      finishRecording()
    },
  })
  host.onTele(() => { if (host.tele[TELE.playing]) songAt = host.tele[TELE.pos] })
  host.onEnded = () => setState({ playing: false })
  let loads = state().loads
  useStore.subscribe((s) => s.project, (b, a) => {
    if (state().loads !== loads) {
      loads = state().loads
      songAt = 0
      clearTimeout(timer)
      sent.fill(null)
      host.send({ t: 'panic' })
      host.send({ t: 'score', score: b, instant: true })
      sendAllSamples()
      return
    }
    sync(a, b)
    if (state().saved !== 'pending') setState({ saved: 'pending' })
    clearTimeout(timer)
    timer = window.setTimeout(save, 900)
  })
  useStore.subscribe((s) => s.focus, (f, from) => {
    releaseSources('')
    if (wheels.bend) {
      host.send({ t: 'bend', part: from, value: 0 })
      wheels.bend = 0
      for (const g of turning) g()
    }
    host.send({ t: 'focus', part: f })
  })
  useStore.subscribe((s) => s.probe, (p) => host.send({ t: 'probe', output: p ? outputById.get(p)!.index : -1 }))
  window.addEventListener('beforeunload', (e) => { if (state().saved === 'failed') e.preventDefault() })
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
      // A page being left has written its work down already.
      if (state().saved === 'pending' && !left) void saveNow()
    }
  })
  return restoreUnsaved().catch(() => {}).then(tidySamples).then(lastProject)
    .catch((e) => {
      notify('error', e instanceof ProjectError ? `Your last project could not be opened. ${e.message} It is still listed under Projects.` : 'This browser is blocking storage, so projects cannot be kept here.')
      return null
    })
    .then((last) => {
      if (last) openProject(last.project, last.id)
      else openProject(fallback(), null)
    })
}
