import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { PRESETS } from '../content/presets.ts'
import { songSteps } from '../dsp/score.ts'
import { bend, cut, follow, launch, noteOff, noteOn, onLeap, onPlayed, panic, placeSong, play, program, record, releaseKept, onRides, releaseSources, rest, resume, ride, setHold, stop, toggle, touch, unride, wheel } from '../state/engine.ts'
import { loadPatch, notify, part, placeOf, say, setFocus, setParam, setSpot, setState, spotName, spotOf, state, useStore } from '../state/store.ts'
import { tapTempo, useUi } from '../ui/ui.ts'
import { ClockIn, ClockOut, steer } from './midi/clock.ts'
import { type Deed, type MidiConfig, type Source, adopt, deedOf, withLearned } from './midi/config.ts'
import { Echo } from './midi/echo.ts'
import { Interpreter, RIDES } from './midi/interpret.ts'
import { NO_CLOCK, type PortInfo, note as noted, useMidi } from './midi/state.ts'
import { deedName, sourceName } from './midi/words.ts'

let access: MIDIAccess | null = null
const config = () => state().midi

// ---- what a message does ---------------------------------------------------------------

const round = (n: number, by: number, of: number) => (n + by + of) % of
const deeds: Record<Deed, () => void> = {
  play: toggle, stop, record: () => void record(), panic, tap: tapTempo,
  hold: () => setHold(!state().hold),
  'next-pattern': () => step(1), 'previous-pattern': () => step(-1),
  'next-sound': () => sound(1), 'previous-sound': () => sound(-1),
  'next-instrument': () => instrument(1), 'previous-instrument': () => instrument(-1),
}
function step(by: number) { const p = part(); launch(round(p.active, by, p.patterns.length), useUi.getState().launch) }
function instrument(by: number) { const { focus, project } = state(); setFocus(round(focus, by, project.parts.length)); say(part().label || part().name) }
function sound(by: number) {
  const at = PRESETS.findIndex((p) => p.name === part().name), to = PRESETS[at < 0 ? (by > 0 ? 0 : PRESETS.length - 1) : round(at, by, PRESETS.length)]
  loadPatch(to)
  say(to.name)
}
/** News of a device. The MIDI window shows it already, so there it is only spoken and never lies over the settings. */
const report = (text: string) => { if (useUi.getState().dialog === 'midi') say(text); else notify('info', text) }
/** What an assignment moves, in words. */
export const targetName = (to: string) => deedName(to) ?? spotName(part(), to)

/** The place in the list of the instrument on a seat, or of the open one. */
const place = (seat: number) => (seat < 0 ? state().focus : placeOf(seat))
/** A song that is not repeated has an end, and another machine may run on beyond it. */
const over = (at: number) => { const p = state().project; return p.mode === 'song' && !p.loopSong && at >= songSteps(p) }

const clockIn = new ClockIn()
const interpreter = new Interpreter({
  on: noteOn, off: noteOff, rest, cut, touch, bend, wheel, drop: releaseKept,
  range: (semitones, to) => { const at = place(to), p = state().project.parts[at]; if (p && p.params['control.bend'] !== semitones) setParam('control.bend', semitones, at) },
  // Of several instruments on one line the open one gets the sound, or the first: two on one keyboard are not meant to become the same.
  // The library is one bank: a bank that a device names before is not asked for.
  program: (n, to) => {
    if (!PRESETS[n]) return void notify('info', `Your device asked for sound ${n + 1}. The library has ${PRESETS.length}, so nothing has changed.`)
    const at = to.map(place).filter((i) => i >= 0), { focus } = state(); if (at.length) program(n, at.includes(focus) ? focus : at[0])
  },
  ride, unride: (line, to) => unride(line, to),
  set: (to, v) => setSpot([[to, v]], `midi:${to}`),
  read: (to) => spotOf(part(), to),
  deed: (d) => deeds[d](),
  transport(kind, device, at = 0) {
    const { from, transport } = config().clock
    if (from) {
      if (device !== from) return
      if (kind === 'start') { clockIn.start(); void play(0) }
      else if (kind === 'continue') { clockIn.go(); const at = clockIn.position(performance.now()); if (!over(at)) void play(at) }
      else if (kind === 'stop') { clockIn.stop(); stop() }
      else clockIn.place(at)
      return lead()
    }
    if (!transport) return
    if (kind === 'start') void play(0)
    else if (kind === 'continue') void resume()
    else if (kind === 'stop') stop()
    else placeSong(at)
  },
  clock(device, time) { if (device && device === config().clock.from) { clockIn.pulse(time); if (!(++pulses % 3)) lead() } },
  learning: () => state().learn,
  learned(source: { source: Source; number: number }) {
    const to = state().learn!
    setState({ midi: withLearned(config(), source, to), learn: null })
    taken()
    report(`${sourceName(source)} now ${deedOf(to) ? 'does' : 'moves'}: ${targetName(to)}.`)
  },
  endless(number, how) {
    const c = config()
    setState({ midi: { ...c, mappings: c.mappings.map((m) => (m.source === 'cc' && m.number === number && !m.device && !m.channel && ['absolute', 'twos', 'offset'].includes(m.how) ? { ...m, how, pickup: false } : m)) } })
    say(`CC ${number} is an endless knob`)
  },
}, config)

/** What is assigned to something else no longer rides on the mix, and must not stay where it was. */
function taken() { for (const m of config().mappings) if (m.source === 'cc' || m.source === 'cc14') { const what = RIDES[m.number]; if (what) unride('', -1, what) } }
onRides((rides) => useMidi.setState({ rides }))

let heardAt = 0
/** Takes one message. `time` is when the device sent it, in the time of `performance.now()`. */
export function receive(device: string, bytes: ArrayLike<number>, time = performance.now()) {
  const c = config()
  noted({ at: time, device, bytes: Array.from(bytes) })
  const now = performance.now()
  if (now - heardAt > 80 && bytes[0] !== 0xf8 && bytes[0] !== 0xfe) { heardAt = now; useMidi.setState((s) => ({ beat: s.beat + 1 })) }
  if (echo.is(device, bytes, now)) return
  // The device that gives the clock is heard for that alone when another one is chosen for the notes.
  if (c.device && c.device !== device && !(device === c.clock.from && bytes[0] >= 0xf0)) return
  interpreter.receive(device, bytes, time)
}
function letGo(device?: string, stays = false) { interpreter.release(device, stays); releaseSources(device === undefined ? 'midi:' : `midi:${device}:`) }

// ---- a clock from outside ----------------------------------------------------------------

let pulses = 0, shown = 0
/** Brings tempo and place of the song in line with the other machine. */
function lead() {
  const now = performance.now(), kind = clockIn.check(now), { from } = config().clock, { running } = clockIn
  if (!from) return
  // Tenths of a beat, and only when it has really moved: echoes that follow the tempo must not waver with the jitter of a cable.
  if (clockIn.tempo && Math.abs(clockIn.tempo - shown) > 0.08) shown = Math.round(clockIn.tempo * 10) / 10
  const was = useMidi.getState().clock
  if (was.state !== kind || was.tempo !== shown || was.running !== running) useMidi.setState({ clock: { state: kind, tempo: shown, running } })
  if (!shown) return
  let speed = shown
  const s = state()
  if (running && s.playing && kind === 'locked' && host.tele[TELE.playing]) {
    const want = clockIn.position(now), have = host.position(s.project.tempo), all = s.project.mode === 'song' && s.project.loopSong ? songSteps(s.project) : 0
    let off = want - have
    if (all > 0) off -= Math.round(off / all) * all
    // Too far to be caught up with unheard: a slow start of the sound, or a place that was jumped to.
    if (Math.abs(off) > 2) { if (now - jumped > 1000) { jumped = now; const to = want + (host.latency * shown) / 15; if (!over(to)) void play(all > 0 ? to % all : to) } }
    else speed = steer(off, 0, clockIn.tempo)
  }
  if (host.lead?.tempo !== shown || Math.abs((host.lead?.speed ?? 0) - speed) > 0.01) follow({ tempo: shown, speed })
}
let jumped = 0
function noLead() {
  shown = 0
  clockIn.reset()
  if (host.lead) follow(null)
  useMidi.setState({ clock: NO_CLOCK })
}

// ---- out --------------------------------------------------------------------------------

/** What the cable out has been told to play, so that every note there ends as well. */
const out = new Map<string, readonly number[]>()
const port = (): MIDIOutput | null => { const { device } = config().out, p = device && access?.outputs.get(device); return p && p.state === 'connected' ? p : null }
/** An input and an output of one device have ids of their own, but share name and maker. Two devices of one model are numbered alike on both sides. */
const twin = (input: string) => { const { inputs, outputs } = useMidi.getState(), i = inputs.find((d) => d.id === input), o = port() && outputs.find((d) => d.id === config().out.device); return !!i && !!o && i.name === o.name && i.maker === o.maker }
const echo = new Echo((source) => out.has(source))
function tell(bytes: number[], at?: number, source = '') { const p = port(); if (p) echo.told(bytes, source, Math.max(at ?? 0, performance.now())); try { p?.send(bytes, at) } catch { /* pulled out a moment ago; the browser says so next */ } }
const clockOut = new ClockOut((bytes, at) => tell(bytes, at))
const stopClock = () => clockOut.tick(performance.now(), 0, 1, false)
function quiet() {
  const ch = config().out.channel - 1
  for (const notes of out.values()) for (const n of notes) tell([0x80 | ch, n, 0])
  out.clear()
}
onPlayed((what, source, notes, velocity) => {
  const c = config().out, ch = c.channel - 1
  if (what === 'off') { for (const n of out.get(source) ?? []) if (![...out].some(([k, l]) => k !== source && l.includes(n))) tell([0x80 | ch, n, 0]); out.delete(source); return }
  // Never back to the device it came from: that would go round for ever.
  if (!c.notes || !port() || (source.startsWith('midi:') && [...(access?.inputs.keys() ?? [])].some((id) => source.startsWith(`midi:${id}:`) && twin(id)))) return
  // Several presses may play one note, as two instruments in a layer do. There it is one note: begun by the first and ended by the last.
  const before = out.get(source) ?? [], others = new Set([...out].flatMap(([k, l]) => (k === source ? [] : l)))
  for (const n of before) if (!others.has(n)) tell([0x80 | ch, n, 0])
  out.set(source, notes)
  for (const n of notes) if (!others.has(n)) tell([0x90 | ch, n, Math.max(1, Math.round(velocity * 127))], undefined, source)
})
/** Where the song has been sent to, until it is heard there. The other machine is stopped for that long, and then told the new place. */
let leap: { to: number; until: number } | null = null
onLeap((to) => { if (config().out.clock && port()) { stopClock(); leap = { to, until: performance.now() + 1000 } } })
host.onTele(() => {
  const c = config()
  if (leap) { const off = host.position(state().project.tempo) - leap.to; if ((off > -2 && off < 4) || performance.now() > leap.until) leap = null }
  if (c.clock.from && clockIn.state !== 'none') lead()
  const s = state(), playing = !leaving && !leap && s.playing && c.out.clock && !!host.tele[TELE.playing] && !(host.tele[TELE.countIn] > 0) && !(c.clock.from && twin(c.clock.from))
  clockOut.tick(performance.now(), host.position(s.project.tempo), (host.lead?.speed ?? s.project.tempo) / 15000, playing)
})

// The other device cannot see that the page goes away, or that the sound engine has failed: it is told while there is time.
let leaving = false
globalThis.addEventListener?.('pagehide', () => { leaving = true; quiet(); stopClock() })
globalThis.addEventListener?.('pageshow', () => { leaving = false })

// ---- devices -----------------------------------------------------------------------------

const known = new Set<string>()
/** Ports with names of their own: two of a kind are told apart by a number. */
function list(ports: Iterable<MIDIPort>): PortInfo[] {
  const names = new Map<string, number>(), all: PortInfo[] = []
  for (const p of ports) if (p.state === 'connected') {
    const plain = p.name || 'MIDI device', n = (names.get(plain) ?? 0) + 1
    names.set(plain, n)
    all.push({ id: p.id, name: n > 1 ? `${plain} ${n}` : plain, maker: p.manufacturer ?? '' })
  }
  return all
}
function attach() {
  if (!access) return
  // Some browsers drop an unplugged device from the list instead of marking it.
  for (const id of known) if (access.inputs.get(id)?.state !== 'connected') { known.delete(id); letGo(id); if (id === config().clock.from) { clockIn.lose(); lead() } }
  for (const i of access.inputs.values()) {
    if (i.state !== 'connected') continue
    known.add(i.id)
    i.onmidimessage = (e) => { if (e.data) receive(i.id, e.data, e.timeStamp || undefined) }
  }
  const inputs = list(access.inputs.values()), outputs = list(access.outputs?.values() ?? []), now = adopt(config(), [...inputs, ...outputs.map((o) => ({ ...o, out: true }))])
  if (now !== config()) setState({ midi: now })
  const before = useMidi.getState(), lost = before.status === 'on' ? before.inputs.filter((i) => !inputs.some((x) => x.id === i.id)) : []
  useMidi.setState({ status: 'on', inputs, outputs })
  if (lost.length) report(`${lost.map((i) => i.name).join(' and ')} ${lost.length > 1 ? 'were' : 'was'} unplugged.`)
}
/** Changes how MIDI is understood. Whatever is held ends first where the change would lose track of it. */
export function setMidi(change: Partial<MidiConfig>) {
  const was = config(), now = { ...was, ...change }
  if (now.device !== was.device || now.channel !== was.channel || now.mpe !== was.mpe) letGo(undefined, true)
  if (now.out.device !== was.out.device || now.out.channel !== was.out.channel || (was.out.notes && !now.out.notes)) quiet()
  if (now.out.device !== was.out.device || (was.out.clock && !now.out.clock)) stopClock()
  if (now.out.device !== was.out.device) echo.forget()
  setState({ midi: now })
  if (now.mappings !== was.mappings) { interpreter.home(); taken() }
  if (now.routes !== was.routes) interpreter.rerouted(was.routes)
  if (now.clock.from !== was.clock.from) noLead()
}
/** `quietly`: at the start of the page, where the browser has allowed it before and nobody asked for a message. */
export async function connectMidi(quietly = false) {
  if (!('requestMIDIAccess' in navigator)) return useMidi.setState({ status: 'unsupported' })
  if (useMidi.getState().status === 'asking') return
  useMidi.setState({ status: 'asking' })
  try {
    access = await navigator.requestMIDIAccess({ sysex: false })
    access.onstatechange = attach
    attach()
    useUi.setState({ midiAuto: true })
    if (quietly) return
    const { inputs } = useMidi.getState()
    report(inputs.length > 2 ? `Listening to ${inputs.length} devices.` : inputs.length ? `Listening to ${inputs.map((i) => i.name).join(' and ')}.` : 'MIDI is on. Plug in a keyboard and it will be picked up.')
  } catch (e) {
    useMidi.setState({ status: e instanceof DOMException && !['NotAllowedError', 'SecurityError'].includes(e.name) ? 'failed' : 'denied' })
  }
}
export function disconnectMidi() {
  quiet()
  stopClock()
  echo.forget()
  if (access) for (const i of access.inputs.values()) i.onmidimessage = null
  if (access) access.onstatechange = null
  letGo()
  access = null
  known.clear()
  noLead()
  useUi.setState({ midiAuto: false })
  useMidi.setState({ status: 'off', inputs: [], outputs: [] })
}
/** Goes on where the last visit ended, if the browser still allows it without asking. */
export async function resumeMidi() {
  if (!useUi.getState().midiAuto || useMidi.getState().status !== 'off' || !('requestMIDIAccess' in navigator)) return
  const may = await navigator.permissions?.query({ name: 'midi' as PermissionName }).catch(() => null)
  if (may?.state === 'granted') await connectMidi(true)
}
// Stopping by hand stays stopped: the other machine leads again from its next Start.
useStore.subscribe((s) => s.playing, (on) => { if (on) return; stopClock(); if (clockIn.running && config().clock.from) clockIn.stop() })
