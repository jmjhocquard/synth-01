import { Trash } from '@phosphor-icons/react/dist/csr/Trash'
import { useEffect, useState } from 'react'
import { slotOf } from '../../dsp/score.ts'
import { connectMidi, disconnectMidi, setMidi, targetName } from '../../input/midi.ts'
import { CURVES, DEEDS, type Deed, type How, type Mapping, type MidiConfig, type Route, bringIn, chosen, configFromFile, configToFile, newConfig, route } from '../../input/midi/config.ts'
import { type Line, clearLog, listeners, log, useMidi } from '../../input/midi/state.ts'
import { inWords, sourceName } from '../../input/midi/words.ts'
import { noteName } from '../../music/theory.ts'
import { MODULES } from '../../spec/instrument.ts'
import { download } from '../../state/engine.ts'
import { listed } from '../../state/bundle.ts'
import { notify, setState, useStore } from '../../state/store.ts'
import { ask } from '../../state/ask.ts'
import { Dialog, Field, Import, Slide } from '../parts.tsx'
import { landOn } from '../ui.ts'
import { useMidiWords } from './Light.tsx'
import './midi.css'

const PAGES = { devices: 'Devices', routes: 'Split and layer', controllers: 'Controllers', clock: 'Clock and out', monitor: 'Monitor' } as const
type Page = keyof typeof PAGES
const useConfig = () => useStore((s) => s.midi)
const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1)

/** Chooses one device, or all of them. One that is not plugged in keeps its name here, so that nothing is lost by pulling a cable. */
function DeviceChoice({ label, value, none, out, onChange }: { label: string; value: string; none: string; out?: boolean; onChange: (id: string) => void }) {
  const here = useMidi((s) => (out ? s.outputs : s.inputs)), known = useStore((s) => s.midi.devices.find((d) => d.id === value)), gone = value && !here.some((d) => d.id === value)
  return <Field label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{none}</option>{here.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}{gone && <option value={value}>{known?.name ?? 'Unknown device'} (not plugged in)</option>}</select>}</Field>
}
const ChannelChoice = ({ value, all = 'All channels', onChange }: { value: number; all?: string; onChange: (n: number) => void }) => <Field label="Channel">{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{all && <option value={0}>{all}</option>}{CHANNELS.map((n) => <option key={n} value={n}>{n}</option>)}</select>}</Field>
const Switch = ({ id, label, on, onChange }: { id: string; label: string; on: boolean; onChange: (on: boolean) => void }) => <div className="toggle"><label htmlFor={id}>{label}</label><input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></div>
/** A whole number that may be typed. It counts once it makes sense, and shows the last one that did when left. */
function Whole({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <Field label={label}>{(id) => <input id={id} type="number" inputMode="numeric" min={min} max={max} value={text ?? value} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) onChange(n) }} />}</Field>
}
const NoteChoice = ({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) => <Field label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{Array.from({ length: 128 }, (_, n) => <option key={n} value={n}>{noteName(n)}</option>)}</select>}</Field>

/** Reads the softest and the hardest touch from what is played while it is open. */
function Measure({ onDone }: { onDone: (lo: number, hi: number) => void }) {
  const [from, setFrom] = useState<number | null>(null), [seen, setSeen] = useState<number[]>([])
  useEffect(() => {
    if (from === null) return
    const hear = (l: Line) => { if (l.at >= from && (l.bytes[0] & 0xf0) === 0x90 && l.bytes[2] > 0) setSeen((was) => [...was, l.bytes[2]]) }
    listeners.add(hear)
    return () => void listeners.delete(hear)
  }, [from])
  if (from === null) return <button type="button" onClick={() => { setSeen([]); setFrom(performance.now()) }}>Measure my keyboard</button>
  const lo = Math.min(...seen), hi = Math.max(...seen), enough = seen.length >= 4 && hi - lo >= 10
  return <div className="midi-measure"><p role="status">{seen.length ? `${seen.length} notes, from ${lo} to ${hi}.` : 'Play a few notes as softly as you can, then a few as hard as you like.'}</p>
    <div className="row"><button type="button" disabled={!enough} onClick={() => { onDone(lo, hi); setFrom(null) }}>Use this range</button><button type="button" onClick={() => setFrom(null)}>Cancel</button></div></div>
}

function Devices() {
  const c = useConfig(), inputs = useMidi((s) => s.inputs), v = c.velocity, vel = (x: Partial<MidiConfig['velocity']>) => setMidi({ velocity: { ...v, ...x } }), mpe = (x: Partial<MidiConfig['mpe']>) => setMidi({ mpe: { ...c.mpe, ...x } })
  return <>
    <ul className="list" id="midi-inputs">{inputs.map((d) => <li key={d.id}><span>{d.name}{d.maker && <small> {d.maker}</small>}</span></li>)}{!inputs.length && <li><span>No device is plugged in. Plug one in and it appears here by itself.</span></li>}</ul>
    <div className="grid2">
      <DeviceChoice label="Listen to" value={c.device} none="All devices" onChange={(device) => setMidi({ device })} />
      <ChannelChoice value={c.channel} onChange={(channel) => setMidi({ channel })} />
    </div>
    <h3>Touch</h3>
    <div className="grid2">
      <Field label="Response">{(id) => <select id={id} value={v.curve} onChange={(e) => vel({ curve: e.target.value as typeof v.curve })}><option value="soft">Light: loud with little force</option><option value="linear">As played</option><option value="hard">Heavy: loud only with force</option><option value="own">My own curve</option><option value="fixed">Always the same</option></select>}</Field>
      {v.curve === 'own' && <Slide label="Curve" value={Math.log2(v.gamma)} min={-2} max={2} step={0.1} def={0} text={v.gamma === 1 ? 'Straight' : v.gamma < 1 ? `Lighter, ${v.gamma.toFixed(2)}` : `Heavier, ${v.gamma.toFixed(2)}`} onChange={(x) => vel({ gamma: 2 ** x })} />}
      {v.curve === 'fixed' && <Slide label="Velocity" value={v.fixed} min={1} max={127} step={1} def={100} text={`${v.fixed}`} onChange={(fixed) => vel({ fixed })} />}
    </div>
    {v.curve !== 'fixed' && <><p className="help">{v.lo === 1 && v.hi === 127 ? 'If your loudest touch stays quiet, or your softest is too loud, let SYNTH-01 measure what your keyboard really sends.' : `Your keyboard sends ${v.lo} to ${v.hi}. That is spread over the whole range.`}</p>
      <div className="row"><Measure onDone={(lo, hi) => vel({ lo, hi })} />{(v.lo !== 1 || v.hi !== 127) && <button type="button" onClick={() => vel({ lo: 1, hi: 127 })}>Forget the range</button>}</div></>}
    <h3>A voice for every finger (MPE)</h3>
    <Switch id="mpe" label="My controller sends each finger on a channel of its own" on={c.mpe.on} onChange={(on) => mpe({ on })} />
    {c.mpe.on && <div className="grid2">
      <Field label="Zone">{(id) => <select id={id} value={c.mpe.zone} onChange={(e) => mpe({ zone: e.target.value === 'upper' ? 'upper' : 'lower' })}><option value="lower">Lower, led by channel 1</option><option value="upper">Upper, led by channel 16</option></select>}</Field>
      <Whole label="Channels for fingers" value={c.mpe.members} min={1} max={15} onChange={(members) => mpe({ members })} />
      <Whole label="Bend of one finger, in semitones" value={c.mpe.range} min={1} max={96} onChange={(range) => mpe({ range })} />
    </div>}
    <p className="help">Bend moves the pitch of that note, pressure comes out of its WHEEL jack, and sliding (CC 74) moves its cutoff. Two fingers on the same key of one instrument share a voice. Most controllers switch this on by themselves.</p>
  </>
}

function Routes() {
  const c = useConfig(), parts = useStore((s) => s.project.parts), set = (id: number, x: Partial<Route>) => setMidi({ routes: c.routes.map((r) => (r.id === id ? { ...r, ...x } : r)) })
  const next = Math.max(0, ...c.routes.map((r) => r.id)) + 1, slot = (i: number) => slotOf({ parts }, i), name = (i: number) => `${String.fromCharCode(65 + i)}  ${parts[i].label || parts[i].name}`
  const second = parts.length > 1 ? slot(1) : slot(0)
  return <>
    <p className="help">{c.routes.length ? 'Every note goes to each row it fits. Rows beside each other split the keyboard, rows over each other layer it.' : 'Every note goes to the instrument that is chosen. Add rows to play several instruments from one keyboard.'}</p>
    <ul className="midi-rows">{c.routes.map((r, k) => <li key={r.id}><fieldset><legend>Row {k + 1}</legend>
      <Field label="Plays">{(id) => <select id={id} value={r.to} onChange={(e) => set(r.id, { to: Number(e.target.value) })}><option value={-1}>The chosen instrument</option>{parts.map((_, i) => <option key={slot(i)} value={slot(i)}>{name(i)}</option>)}{r.to >= 0 && !parts.some((_, i) => slot(i) === r.to) && <option value={r.to}>An instrument this project lacks</option>}</select>}</Field>
      <NoteChoice label="From key" value={r.lo} onChange={(lo) => set(r.id, { lo, hi: Math.max(lo, r.hi) })} />
      <NoteChoice label="To key" value={r.hi} onChange={(hi) => set(r.id, { hi, lo: Math.min(hi, r.lo) })} />
      <Whole label="Transpose, semitones" value={r.transpose} min={-48} max={48} onChange={(transpose) => set(r.id, { transpose })} />
      <Whole label="Softest touch" value={r.soft} min={1} max={r.hard} onChange={(soft) => set(r.id, { soft })} />
      <Whole label="Hardest touch" value={r.hard} min={r.soft} max={127} onChange={(hard) => set(r.id, { hard })} />
      <DeviceChoice label="From device" value={r.device} none="Any device" onChange={(device) => set(r.id, { device })} />
      <ChannelChoice value={r.channel} all="Any channel" onChange={(channel) => set(r.id, { channel })} />
      <button type="button" className="midi-drop" aria-label={`Remove row ${k + 1}`} onClick={(e) => { setMidi({ routes: c.routes.filter((x) => x !== r) }); landOn(e, '.midi-drop', '#midi-add') }}><Trash size={18} /> Remove</button>
    </fieldset></li>)}</ul>
    <div className="row">
      {!c.routes.length && <button type="button" onClick={() => setMidi({ routes: [route({ id: next, hi: 59, to: slot(0) }), route({ id: next + 1, lo: 60, to: second })] })}>Split at C4</button>}
      {!c.routes.length && <button type="button" onClick={() => setMidi({ routes: [route({ id: next, to: slot(0) }), route({ id: next + 1, to: second })] })}>Layer two</button>}
      <button type="button" id="midi-add" disabled={c.routes.length >= 32} onClick={() => setMidi({ routes: [...c.routes, route({ id: next })] })}>Add a row</button>
      {c.routes.length > 0 && <button type="button" onClick={(e) => { setMidi({ routes: [] }); landOn(e, '#midi-add') }}>Remove all</button>}
    </div>
  </>
}

const HOW_NAMES: Record<How, string> = { absolute: 'Knob or slider with an end', twos: 'Endless knob (1 up, 127 down)', offset: 'Endless knob (65 up, 63 down)', sign: 'Endless knob (1 up, 65 down)', toggle: 'Button: on, then off', momentary: 'Button: on while held' }
const same = (a: Mapping, b: Mapping) => a !== b && a.source === b.source && a.number === b.number && (!a.device || !b.device || a.device === b.device) && (!a.channel || !b.channel || a.channel === b.channel)
function Controllers() {
  const c = useConfig(), learn = useStore((s) => s.learn), [to, setTo] = useState('do:play'), waits = learn === to
  // The names of macros belong to the instrument that is chosen.
  useStore((s) => s.project.parts[s.focus].macros)
  useEffect(() => () => setState({ learn: null }), [])
  const set = (m: Mapping, x: Partial<Mapping>) => setMidi({ mappings: c.mappings.map((q) => (q === m ? { ...m, ...x } : q)) }), pct = (n: number) => `${Math.round(n * 100)}%`
  const read = async (f: File) => {
    try { if (f.size > 1e6) throw new Error('This file is too large to hold MIDI settings.'); const x = configFromFile(await f.text()); if (c.mappings.length + c.routes.length && !(await ask({ title: 'Replace your MIDI settings?', text: 'The settings in the file take the place of the ones you have now.', yes: 'Replace' }))) return; const { inputs, outputs, status } = useMidi.getState(), here = new Set([...inputs, ...outputs].map((d) => d.id)), now = bringIn(x, c.devices, here)
      setMidi(now)
      const called = (id: string) => now.devices.find((d) => d.id === id)?.name ?? 'an unknown device', away = status === 'on' ? chosen(now).filter((id) => !here.has(id)) : []
      notify('info', `Opened: ${x.mappings.length} controllers and ${x.routes.length} rows.${away.includes(now.device) ? ` They listen to ${called(now.device)} only, which is not plugged in here. Choose what to listen to under Devices.` : away.length ? ` Some of it belongs to ${listed(away.map(called))}, not plugged in here.` : ''}`)
    }
    catch (e) { notify('error', e instanceof Error ? e.message : 'The file could not be read.') }
  }
  return <>
    <div className="row midi-learn">
      <Field label="Assign">{(id) => <select id={id} value={to} onChange={(e) => { setTo(e.target.value); setState({ learn: null }) }}>
        <optgroup label="Actions">{(Object.keys(DEEDS) as Deed[]).map((d) => <option key={d} value={`do:${d}`}>{DEEDS[d]}</option>)}</optgroup>
        <optgroup label="Macros">{[0, 1, 2, 3].map((n) => <option key={n} value={`macro:${n}`}>{targetName(`macro:${n}`)}</option>)}</optgroup>
        {MODULES.map((m) => <optgroup key={m.id} label={m.name}>{m.params.map((p) => <option key={p.id} value={p.id}>{m.name}, {p.name}</option>)}</optgroup>)}</select>}</Field>
      <button type="button" aria-pressed={waits} onClick={() => setState({ learn: waits ? null : to })}>{waits ? 'Cancel' : 'Learn'}</button>
    </div>
    <p className="help" role="status">{waits ? `Now move a knob or press a button${to.startsWith('do:') ? ' or a pad' : ''} on your device.` : 'Choose what to control, press Learn, then move something on your device. You can also press Assign under any knob in Perform or Shape.'}</p>
    <ul className="midi-maps" id="controllers">{c.mappings.map((m, k) => { const deed = m.to.startsWith('do:'), twin = c.mappings.some((q) => same(m, q)); return <li key={`${m.source}${m.number}${m.to} ${c.mappings.slice(0, k).filter((q) => q.source === m.source && q.number === m.number && q.to === m.to).length}`}><details>
      <summary><b>{sourceName(m)}</b><span>{deed ? targetName(m.to) : `moves ${targetName(m.to)}`}{twin && <small> Also assigned to something else</small>}</span></summary>
      <div className="grid2">
        {!deed && m.source !== 'nrpn' && m.source !== 'cc14' && <Field label="Works as">{(id) => <select id={id} value={m.how} onChange={(e) => set(m, { how: e.target.value as How })}>{(Object.keys(HOW_NAMES) as How[]).filter((h) => m.source === 'cc' || !['twos', 'offset', 'sign'].includes(h)).map((h) => <option key={h} value={h}>{HOW_NAMES[h]}</option>)}</select>}</Field>}
        {!deed && m.how === 'absolute' && <Field label="Curve">{(id) => <select id={id} value={m.curve} onChange={(e) => set(m, { curve: e.target.value as Mapping['curve'] })}>{CURVES.map((x) => <option key={x} value={x}>{{ soft: 'Fast at first', linear: 'Even', hard: 'Slow at first' }[x]}</option>)}</select>}</Field>}
        {!deed && <><Slide label="Lowest" value={m.from} min={0} max={1} step={0.01} def={0} text={pct(m.from)} onChange={(from) => set(m, { from })} /><Slide label="Highest" value={m.till} min={0} max={1} step={0.01} def={1} text={pct(m.till)} onChange={(till) => set(m, { till })} /></>}
        <DeviceChoice label="Device" value={m.device} none="Any device" onChange={(device) => set(m, { device })} />
        <ChannelChoice value={m.channel} all="Any channel" onChange={(channel) => set(m, { channel })} />
      </div>
      {!deed && m.how === 'absolute' && <Switch id={`pick${k}`} label="Wait until the knob reaches the value, so nothing jumps" on={m.pickup} onChange={(pickup) => set(m, { pickup })} />}
      </details><button type="button" className="icon midi-drop" aria-label={`Remove ${sourceName(m)} from ${targetName(m.to)}`} title="Remove" onClick={(e) => { setMidi({ mappings: c.mappings.filter((q) => q !== m) }); landOn(e, '#controllers .midi-drop', '.midi-learn button') }}><Trash size={18} /></button></li> })}</ul>
    {!c.mappings.length && <p className="help">Nothing is assigned yet. The mod wheel, the pedals, pitch bend and program changes work without it.</p>}
    <h3>Keep and share</h3>
    <div className="row"><button type="button" onClick={() => download(configToFile(c), 'synth-01-midi.json', 'application/json')}>Save MIDI settings as a file</button><Import label="Open MIDI settings" accept=".json,application/json" onFile={(f) => void read(f)} />
      <button type="button" onClick={async () => { if (await ask({ title: 'Reset all MIDI settings?', text: 'Rows, controllers, touch, clock and output go back to how they were at first.', yes: 'Reset' })) setMidi({ ...newConfig(), devices: c.devices }) }}>Reset</button></div>
  </>
}

function Clock() {
  const c = useConfig(), { clock, tempo } = useMidiWords(), out = (x: Partial<MidiConfig['out']>) => setMidi({ out: { ...c.out, ...x } }), inputs = useMidi((s) => s.inputs), outputs = useMidi((s) => s.outputs)
  const loop = c.clock.from && c.out.device && inputs.find((d) => d.id === c.clock.from)?.name === outputs.find((d) => d.id === c.out.device)?.name
  return <>
    <h3>Tempo from another machine</h3>
    <DeviceChoice label="Follow the clock of" value={c.clock.from} none="Nobody: SYNTH-01 keeps its own tempo" onChange={(from) => setMidi({ clock: { ...c.clock, from } })} />
    {c.clock.from ? <p className="help"><span role="status">{clock ? `The song ${tempo ? `follows ${tempo} BPM` : `has ${clock}`}.` : ''}</span> It starts, stops and jumps with that device. If the clock goes missing, the song plays on at the last tempo. Your project keeps its own tempo.</p>
      : <Switch id="obey" label="Start and stop buttons of MIDI devices start and stop the song" on={c.clock.transport} onChange={(transport) => setMidi({ clock: { ...c.clock, transport } })} />}
    <h3>To another instrument</h3>
    <div className="grid2">
      <DeviceChoice label="Send to" value={c.out.device} none="Nothing" out onChange={(device) => out({ device })} />
      <ChannelChoice value={c.out.channel} all="" onChange={(channel) => out({ channel })} />
    </div>
    {c.out.device && <>
      <Switch id="thru" label="Send the notes I play" on={c.out.notes} onChange={(notes) => out({ notes })} />
      <Switch id="send-clock" label="Send clock, start and stop with the song" on={c.out.clock} onChange={(on) => out({ clock: on })} />
      <p className="help">{loop ? 'The clock comes from this device, so it is not sent back to it.' : 'Notes are never sent back to the device they came from. The notes of patterns are not sent; export a MIDI file for those.'}</p>
    </>}
  </>
}

function Monitor() {
  const [, tick] = useState(0), [held, setHeld] = useState(false), inputs = useMidi((s) => s.inputs), [kept, setKept] = useState(log.lines)
  useEffect(() => {
    if (held) return
    const t = setInterval(() => { setKept([...log.lines]); tick((n) => n + 1) }, 100)
    return () => clearInterval(t)
  }, [held])
  const name = (id: string) => inputs.find((d) => d.id === id)?.name ?? 'MIDI'
  return <>
    <div className="row"><button type="button" aria-pressed={held} onClick={() => setHeld(!held)}>{held ? 'Go on' : 'Pause'}</button><button type="button" onClick={() => { clearLog(); setKept([]) }}>Clear</button><span className="help">{log.all ? `${log.all} messages, ${log.pulses} of them clock.` : 'Nothing received yet. Press a key on your keyboard.'}</span></div>
    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keyboard has to reach it */}
    <div className="midi-log" role="region" aria-label="Messages, newest first" tabIndex={0}><table><thead><tr><th scope="col">Time</th><th scope="col">Device</th><th scope="col">Message</th><th scope="col">Data</th></tr></thead>
      <tbody>{kept.slice(-60).reverse().map((l, i) => <tr key={kept.length - i}><td>{(l.at / 1000).toFixed(3)}</td><td>{name(l.device)}</td><td>{inWords(l.bytes)}</td><td>{l.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</td></tr>)}</tbody></table></div>
    <p className="help">What is listed here stays in this page and goes nowhere.</p>
  </>
}

const TROUBLE = {
  off: 'Not connected. Your browser asks for permission once.', asking: 'Waiting for permission. Look for a question from your browser.', on: '',
  denied: 'The browser refused access. Allow MIDI for this page in the site settings, then try again.', failed: 'The browser could not open the MIDI devices. Another program may be using them. Close it, then try again.',
  unsupported: 'This browser has no Web MIDI. Chrome, Edge, Opera and Firefox do; Safari does not. The keys on the screen and the letters of your keyboard work everywhere.',
}
export function MidiDialog() {
  const { status, on } = useMidiWords(), [page, setPage] = useState<Page>('devices'), View = { devices: Devices, routes: Routes, controllers: Controllers, clock: Clock, monitor: Monitor }[page]
  return <Dialog title="MIDI" wide>
    <div className="row midi-top"><p role="status">{TROUBLE[status] || `MIDI is ${on}.`}</p>{status === 'on' ? <button type="button" onClick={disconnectMidi}>Disconnect MIDI</button> : status !== 'unsupported' && <button type="button" disabled={status === 'asking'} onClick={() => void connectMidi()}>{status === 'off' || status === 'asking' ? 'Connect MIDI' : 'Try again'}</button>}</div>
    {status === 'on' && <><div className="seg wrap midi-pages" role="group" aria-label="MIDI settings">{(Object.keys(PAGES) as Page[]).map((k) => <button key={k} type="button" aria-pressed={page === k} onClick={() => setPage(k)}>{PAGES[k]}</button>)}</div>
      <div className="midi-page"><View /></div></>}
  </Dialog>
}
