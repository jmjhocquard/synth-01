import { useEffect, useRef, useState } from 'react'
import { LETTERS, slotOf } from '../../dsp/score.ts'
import { connectMidi, disconnectMidi, setMidi, targetName } from '../../input/midi.ts'
import { CURVES, DEEDS, type Deed, type How, type Mapping, type MidiConfig, type Route, bringIn, chosen, configFromFile, configToFile, newConfig, route } from '../../input/midi/config.ts'
import { type Line, type MidiStatus, listeners, useMidi } from '../../input/midi/state.ts'
import { sourceName } from '../../input/midi/words.ts'
import { noteName } from '../../music/theory.ts'
import { MODULES } from '../../spec/instrument.ts'
import { download } from '../../state/engine.ts'
import { listed } from '../../state/bundle.ts'
import { called, notify, setState, state, useStore } from '../../state/store.ts'
import { ask } from '../../state/ask.ts'
import { Part } from '../Part.tsx'
import { Dialog, Field, Import, Slide } from '../parts.tsx'
import { landOn, openDialog } from '../ui.ts'
import { goTo } from '../work.ts'
import { assign } from './Learn.tsx'
import { useMidiWords } from './Light.tsx'
import { Monitor } from './Monitor.tsx'
import { Rig, Socket, useLast } from './Rig.tsx'
import { ChannelChoice, DeviceChoice, NoteChoice, Switch, Whole, useConfig } from './fields.tsx'
import { heard } from './said.ts'
import { Trash } from '../signs.tsx'

const PAGES = { devices: 'Devices', routes: 'Split and layer', controllers: 'Controllers', clock: 'Clock and out', monitor: 'Monitor' } as const
type Page = keyof typeof PAGES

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

/** What becomes of each touch, drawn from the rule itself, with the last key that was struck on it. */
function Touch() {
  const v = useConfig().velocity, { line } = useLast(), raw = line && (line.bytes[0] & 0xf0) === 0x90 ? line.bytes[2] : 0, W = 212, H = 112, x = (r: number) => (r / 127) * W, y = (r: number) => H - heard(v, r) * H
  return <figure className="midi-touch glass"><svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`What becomes of a soft and of a hard touch: 1 becomes ${Math.round(heard(v, 1) * 127)}, 64 becomes ${Math.round(heard(v, 64) * 127)}, 127 becomes ${Math.round(heard(v, 127) * 127)}`}>
    <path className="grid" d={[1, 2, 3].map((k) => `M${(k * W) / 4} 0V${H}M0 ${(k * H) / 4}H${W}`).join('')} /><path className="even" d={`M0 ${H}L${W} 0`} />
    <path className="line" d={Array.from({ length: 128 }, (_, r) => `${r ? 'L' : 'M'}${x(r).toFixed(1)} ${y(r).toFixed(1)}`).join('')} />{raw > 0 && <circle cx={x(raw)} cy={y(raw)} r={5} />}
  </svg><figcaption aria-hidden="true"><span>Soft</span><span>{raw > 0 ? `${raw} becomes ${Math.round(heard(v, raw) * 127)}` : 'How hard you play'}</span><span>Hard</span></figcaption></figure>
}

function Devices() {
  const c = useConfig(), v = c.velocity, vel = (x: Partial<MidiConfig['velocity']>) => setMidi({ velocity: { ...v, ...x } }), mpe = (x: Partial<MidiConfig['mpe']>) => setMidi({ mpe: { ...c.mpe, ...x } })
  return <>
    <Part name="Input"><div className="grid2">
      <DeviceChoice label="Listen to" value={c.device} none="All devices" onChange={(device) => setMidi({ device })} />
      <ChannelChoice value={c.channel} onChange={(channel) => setMidi({ channel })} />
    </div></Part>
    <Part name="Touch"><div className="grid2">
      <div className="midi-feel">
        <Field label="Response">{(id) => <select id={id} value={v.curve} onChange={(e) => vel({ curve: e.target.value as typeof v.curve })}><option value="soft">Light: loud with little force</option><option value="linear">As played</option><option value="hard">Heavy: loud only with force</option><option value="own">My own curve</option><option value="fixed">Always the same</option></select>}</Field>
        {v.curve === 'own' && <Slide label="Curve" value={Math.log2(v.gamma)} min={-2} max={2} step={0.1} def={0} text={v.gamma === 1 ? 'Straight' : v.gamma < 1 ? `Lighter, ${v.gamma.toFixed(2)}` : `Heavier, ${v.gamma.toFixed(2)}`} onChange={(x) => vel({ gamma: 2 ** x })} />}
        {v.curve === 'fixed' ? <Slide label="Velocity" value={v.fixed} min={1} max={127} step={1} def={100} text={`${v.fixed}`} onChange={(fixed) => vel({ fixed })} />
          : <><p className="help">{v.lo === 1 && v.hi === 127 ? 'If your loudest touch stays quiet, or your softest is too loud, let SYNTH-01 measure what your keyboard really sends.' : `Your keyboard sends ${v.lo} to ${v.hi}. That is spread over the whole range.`}</p>
            <div className="row"><Measure onDone={(lo, hi) => vel({ lo, hi })} />{(v.lo !== 1 || v.hi !== 127) && <button type="button" onClick={() => vel({ lo: 1, hi: 127 })}>Forget the range</button>}</div></>}
      </div>
      <Touch />
    </div></Part>
    <Part name="MPE">
      <Switch id="mpe" label="My controller sends each finger on a channel of its own" on={c.mpe.on} onChange={(on) => mpe({ on })} />
      {c.mpe.on && <div className="grid2">
        <Field label="Zone">{(id) => <select id={id} value={c.mpe.zone} onChange={(e) => mpe({ zone: e.target.value === 'upper' ? 'upper' : 'lower' })}><option value="lower">Lower, led by channel 1</option><option value="upper">Upper, led by channel 16</option></select>}</Field>
        <Whole label="Channels for fingers" value={c.mpe.members} min={1} max={15} onChange={(members) => mpe({ members })} />
        <Whole label="Bend of one finger, in semitones" value={c.mpe.range} min={1} max={96} onChange={(range) => mpe({ range })} />
      </div>}
      <p className="help">A voice for every finger: bend moves the pitch of that note, pressure comes out of its WHEEL jack, and sliding (CC 74) moves its cutoff. Two fingers on the same key of one instrument share a voice. Most controllers switch this on by themselves.</p>
    </Part>
  </>
}

/** All 128 keys behind glass, with a band over the ones that each row plays, and a line at the last key that was struck. */
function SplitMap({ routes, letter }: { routes: readonly Route[]; letter: (seat: number) => string }) {
  const { line } = useLast(), last = line && (line.bytes[0] & 0xe0) === 0x80 ? line.bytes[1] : -1, place = (lo: number, hi: number) => ({ left: `${(lo / 128) * 100}%`, width: `${((hi - lo + 1) / 128) * 100}%` })
  return <div className="split-map glass" aria-hidden="true">
    {routes.map((r, k) => <div key={r.id}><span style={place(r.lo, r.hi)}><b>{letter(r.to)}</b>{r.hi - r.lo > 20 && <small>{noteName(r.lo)} to {noteName(r.hi)}</small>}</span>{k === 0 && last >= 0 && <i style={{ left: `${((last + 0.5) / 128) * 100}%` }} />}</div>)}
    <div className="split-keys">{Array.from({ length: 11 }, (_, o) => <span key={o} style={place(o * 12, Math.min(127, o * 12 + 11))}>C{o - 1}</span>)}</div>
  </div>
}
function Routes() {
  const c = useConfig(), parts = useStore((s) => s.project.parts), set = (id: number, x: Partial<Route>) => setMidi({ routes: c.routes.map((r) => (r.id === id ? { ...r, ...x } : r)) })
  const next = Math.max(0, ...c.routes.map((r) => r.id)) + 1, slot = (i: number) => slotOf({ parts }, i), name = (i: number) => `${LETTERS[i]}  ${called(parts[i])}`, focus = useStore((s) => s.focus)
  const second = parts.length > 1 ? slot(1) : slot(0), letter = (seat: number) => LETTERS[seat < 0 ? focus : parts.findIndex((_, i) => slot(i) === seat)] ?? '?'
  return <>
    <div className="midi-tools">
      {!c.routes.length && <button type="button" onClick={() => setMidi({ routes: [route({ id: next, hi: 59, to: slot(0) }), route({ id: next + 1, lo: 60, to: second })] })}>Split at C4</button>}
      {!c.routes.length && <button type="button" onClick={() => setMidi({ routes: [route({ id: next, to: slot(0) }), route({ id: next + 1, to: second })] })}>Layer two</button>}
      <button type="button" id="midi-add" disabled={c.routes.length >= 32} onClick={() => setMidi({ routes: [...c.routes, route({ id: next })] })}>Add a row</button>
      {c.routes.length > 0 && <button type="button" onClick={(e) => { setMidi({ routes: [] }); landOn(e, '#midi-add') }}>Remove all</button>}
    </div>
    <p className="help">{c.routes.length ? 'Every note goes to each row it fits. Rows beside each other split the keyboard, rows over each other layer it.' : 'Every note goes to the instrument that is chosen. Add rows to play several instruments from one keyboard.'}</p>
    {c.routes.length > 0 && <SplitMap routes={c.routes} letter={letter} />}
    <ul className="midi-rows">{c.routes.map((r, k) => <li key={r.id}><fieldset><legend>Row {k + 1}</legend>
      <div className="wide-field"><Field label="Plays">{(id) => <select id={id} value={r.to} onChange={(e) => set(r.id, { to: Number(e.target.value) })}><option value={-1}>The chosen instrument</option>{parts.map((_, i) => <option key={slot(i)} value={slot(i)}>{name(i)}</option>)}{r.to >= 0 && !parts.some((_, i) => slot(i) === r.to) && <option value={r.to}>An instrument this project lacks</option>}</select>}</Field></div>
      <NoteChoice label="From key" value={r.lo} onChange={(lo) => set(r.id, { lo, hi: Math.max(lo, r.hi) })} />
      <NoteChoice label="To key" value={r.hi} onChange={(hi) => set(r.id, { hi, lo: Math.min(hi, r.lo) })} />
      <Whole label="Transpose, semitones" value={r.transpose} min={-48} max={48} onChange={(transpose) => set(r.id, { transpose })} />
      <Whole label="Softest touch" value={r.soft} min={1} max={r.hard} onChange={(soft) => set(r.id, { soft })} />
      <Whole label="Hardest touch" value={r.hard} min={r.soft} max={127} onChange={(hard) => set(r.id, { hard })} />
      <DeviceChoice label="From device" value={r.device} none="Any device" onChange={(device) => set(r.id, { device })} />
      <ChannelChoice value={r.channel} all="Any channel" onChange={(channel) => set(r.id, { channel })} />
      <button type="button" className="icon midi-drop" aria-label={`Remove row ${k + 1}`} title="Remove" onClick={(e) => { setMidi({ routes: c.routes.filter((x) => x !== r) }); landOn(e, '.midi-drop', '#midi-add') }}><Trash size={18} /></button>
    </fieldset></li>)}</ul>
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
    <section className={waits ? 'midi-learn waits' : 'midi-learn'} aria-label="Assign a controller"><div>
      <Field label="Assign">{(id) => <select id={id} value={to} onChange={(e) => { setTo(e.target.value); setState({ learn: null }) }}>
        <optgroup label="Actions">{(Object.keys(DEEDS) as Deed[]).map((d) => <option key={d} value={`do:${d}`}>{DEEDS[d]}</option>)}</optgroup>
        <optgroup label="Macros">{[0, 1, 2, 3].map((n) => <option key={n} value={`macro:${n}`}>{targetName(`macro:${n}`)}</option>)}</optgroup>
        {MODULES.map((m) => <optgroup key={m.id} label={m.name}>{m.params.map((p) => <option key={p.id} value={p.id}>{m.name}, {p.name}</option>)}</optgroup>)}</select>}</Field>
      <button type="button" aria-pressed={waits} onClick={() => setState({ learn: waits ? null : to })}>{waits ? 'Cancel' : 'Learn'}</button></div>
    <p className="glass" role="status"><i className="lamp" aria-hidden="true" />{waits ? `Now move a knob or press a button${to.startsWith('do:') ? ' or a pad' : ''} on your device. It will ${to.startsWith('do:') ? 'do' : 'move'}: ${targetName(to)}.` : 'Choose what to control, press Learn, then move something on your device.'}</p></section>
    <ul className="midi-maps" id="controllers">{c.mappings.map((m, k) => { const deed = m.to.startsWith('do:'), twin = c.mappings.some((q) => same(m, q)); return <li key={`${m.source}${m.number}${m.to} ${c.mappings.slice(0, k).filter((q) => q.source === m.source && q.number === m.number && q.to === m.to).length}`}><details>
      <summary><b>{sourceName(m)}</b><span>{deed ? targetName(m.to) : `moves ${targetName(m.to)}`}{m.device && <small> {c.devices.find((d) => d.id === m.device)?.name ?? 'Unknown device'}{m.channel ? `, channel ${m.channel}` : ''}</small>}{twin && <small className="twin"> Also assigned to something else</small>}</span></summary>
      <div className="midi-map"><div className="grid2">
        {!deed && m.source !== 'nrpn' && m.source !== 'cc14' && <Field label="Works as">{(id) => <select id={id} value={m.how} onChange={(e) => set(m, { how: e.target.value as How })}>{(Object.keys(HOW_NAMES) as How[]).filter((h) => m.source === 'cc' || !['twos', 'offset', 'sign'].includes(h)).map((h) => <option key={h} value={h}>{HOW_NAMES[h]}</option>)}</select>}</Field>}
        {!deed && m.how === 'absolute' && <Field label="Curve">{(id) => <select id={id} value={m.curve} onChange={(e) => set(m, { curve: e.target.value as Mapping['curve'] })}>{CURVES.map((x) => <option key={x} value={x}>{{ soft: 'Fast at first', linear: 'Even', hard: 'Slow at first' }[x]}</option>)}</select>}</Field>}
        {!deed && <><Slide label="Lowest" value={m.from} min={0} max={1} step={0.01} def={0} text={pct(m.from)} onChange={(from) => set(m, { from })} /><Slide label="Highest" value={m.till} min={0} max={1} step={0.01} def={1} text={pct(m.till)} onChange={(till) => set(m, { till })} /></>}
        <DeviceChoice label="Device" value={m.device} none="Any device" onChange={(device) => set(m, { device })} />
        <ChannelChoice value={m.channel} all="Any channel" onChange={(channel) => set(m, { channel })} />
      </div>
      {!deed && m.how === 'absolute' && <Switch id={`pick${k}`} label="Wait until the knob reaches the value, so nothing jumps" on={m.pickup} onChange={(pickup) => set(m, { pickup })} />}</div>
      </details><button type="button" className="icon midi-drop" aria-label={`Remove ${sourceName(m)} from ${targetName(m.to)}`} title="Remove" onClick={(e) => { setMidi({ mappings: c.mappings.filter((q) => q !== m) }); landOn(e, '#controllers .midi-drop', '.midi-learn button') }}><Trash size={18} /></button></li> })}</ul>
    <p className="help">{c.mappings.length ? '' : 'Nothing is assigned yet. '}The mod wheel, the pedals, pitch bend and program changes work without it. </p>
    <div className="row"><button type="button" onClick={() => { assign(true); openDialog(null); if (state().mode === 'patch' || state().mode === 'sequence') goTo('shape') }}>Assign on the instrument</button></div>
    <Part name="Settings file"><p className="help">Everything in this window, to keep or to take to another computer.</p><div className="row"><button type="button" onClick={() => download(configToFile(c), 'synth-01-midi.json', 'application/json')}>Save MIDI settings as a file</button><Import label="Open MIDI settings" accept=".json,application/json" onFile={(f) => void read(f)} />
      <button type="button" onClick={async () => { if (await ask({ title: 'Reset all MIDI settings?', text: 'Rows, controllers, touch, clock and output go back to how they were at first.', yes: 'Reset' })) setMidi({ ...newConfig(), devices: c.devices }) }}>Reset</button></div></Part>
  </>
}

/** The clock that is followed, as a display: whether it is there, and how fast it goes. */
function Pace() {
  const { tempo } = useMidiWords(), { state, tempo: last } = useMidi((s) => s.clock)
  const says = { none: 'No clock has arrived yet. Start the other device.', waiting: 'The first beats are here. Listening for the tempo.', locked: `The song follows ${tempo} BPM.`, lost: last ? `The clock went missing. The song plays on at ${Math.round(last)} BPM.` : 'The clock went missing. The song plays on.' }[state]
  return <div className="midi-pace glass" data-state={state}><i className="lamp" aria-hidden="true" /><b aria-hidden="true">{tempo || '---'}</b><small aria-hidden="true">BPM</small><p role="status">{says}</p></div>
}
function Clock() {
  const c = useConfig(), out = (x: Partial<MidiConfig['out']>) => setMidi({ out: { ...c.out, ...x } }), inputs = useMidi((s) => s.inputs), outputs = useMidi((s) => s.outputs)
  const loop = c.clock.from && c.out.device && inputs.find((d) => d.id === c.clock.from)?.name === outputs.find((d) => d.id === c.out.device)?.name
  return <>
    <Part name="Clock in">
      <DeviceChoice label="Follow the clock of" value={c.clock.from} none="Nobody: SYNTH-01 keeps its own tempo" onChange={(from) => setMidi({ clock: { ...c.clock, from } })} />
      {c.clock.from ? <><Pace /><p className="help">It starts, stops and jumps with that device. If the clock goes missing, the song plays on at the last tempo. Your project keeps its own tempo.</p></>
        : <Switch id="obey" label="Start and stop buttons of MIDI devices start and stop the song" on={c.clock.transport} onChange={(transport) => setMidi({ clock: { ...c.clock, transport } })} />}
    </Part>
    <Part name="Out">
      <div className="grid2">
        <DeviceChoice label="Send to" value={c.out.device} none="Nothing" out onChange={(device) => out({ device })} />
        <ChannelChoice value={c.out.channel} all="" onChange={(channel) => out({ channel })} />
      </div>
      {c.out.device && <>
        <Switch id="thru" label="Send the notes I play" on={c.out.notes} onChange={(notes) => out({ notes })} />
        <Switch id="send-clock" label="Send clock, start and stop with the song" on={c.out.clock} onChange={(on) => out({ clock: on })} />
        <p className="help">{loop ? 'The clock comes from this device, so it is not sent back to it.' : 'Notes are never sent back to the device they came from. The notes of patterns are not sent; export a MIDI file for those.'}</p>
      </>}
    </Part>
  </>
}

/** While MIDI is not on: what is the matter, and what helps. */
const TROUBLE: Record<Exclude<MidiStatus, 'on'>, [string, string, string]> = {
  off: ['Not connected', 'Play from a keyboard, turn the controls with real knobs, or follow the clock of a drum machine.', 'Your browser asks for permission once. What your devices send stays on this computer.'],
  asking: ['Waiting for permission', 'Look for a question from your browser, near the address of this page, and allow it.', ''],
  denied: ['The browser refused access', 'Open the site settings beside the address of this page, allow MIDI, then try again.', ''],
  failed: ['The browser could not open the MIDI devices', 'Another program may be using them. Close it, then try again.', ''],
  unsupported: ['This browser has no Web MIDI', 'Chrome, Edge, Opera and Firefox do; Safari does not.', 'The keys on the screen and the letters of your keyboard work everywhere.'],
}
function Off({ status }: { status: Exclude<MidiStatus, 'on'> }) {
  const [head, help, more] = TROUBLE[status], bad = status === 'denied' || status === 'failed' || status === 'unsupported'
  return <div className="midi-off" data-state={status}><div className="graphite"><Socket on={false} size={116} /></div>
    <div><div role="status"><p className="midi-head"><i className={bad ? 'lamp bad' : 'lamp'} aria-hidden="true" />{head}</p><p>{help}</p></div>
      {status !== 'unsupported' && <button type="button" className="primary" disabled={status === 'asking'} onClick={() => void connectMidi()}>{bad ? 'Try again' : 'Connect MIDI'}</button>}
      {more && <p className="help">{more}</p>}</div></div>
}
export function MidiDialog() {
  const { status, on } = useMidiWords(), [page, setPage] = useState<Page>('devices'), View = { devices: Devices, routes: Routes, controllers: Controllers, clock: Clock, monitor: Monitor }[page]
  // Connecting and disconnecting put another page in place of this one. Who came with the keyboard goes on from the button that takes the place of the one pressed.
  const was = useRef(status)
  useEffect(() => {
    if (was.current === status) return
    was.current = status
    const at = document.activeElement
    if (!at || at === document.body || at.matches('dialog, :disabled')) document.querySelector<HTMLElement>('.midi-off button:not(:disabled), .midi-top button')?.focus({ preventScroll: true })
  }, [status])
  if (status !== 'on') return <Dialog title="MIDI" kind="midi"><Off status={status} /></Dialog>
  return <Dialog title="MIDI" kind="midi is-on">
    <div className="midi-back" data-page={page}>
      <div className="midi-rig graphite"><div className="midi-top"><i className="lamp on" aria-hidden="true" /><p role="status">MIDI is {on}.</p><button type="button" className="small" aria-label="Disconnect MIDI" onClick={disconnectMidi}>Disconnect</button></div><Rig /></div>
      <div className="midi-main"><div className="seg wrap midi-pages" role="group" aria-label="MIDI settings">{(Object.keys(PAGES) as Page[]).map((k) => <button key={k} type="button" aria-pressed={page === k} onClick={() => setPage(k)}>{PAGES[k]}</button>)}</div>
        <div className={`midi-page at-${page}`}><View /></div></div>
    </div>
  </Dialog>
}
