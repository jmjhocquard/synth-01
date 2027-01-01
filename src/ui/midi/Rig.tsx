/** Every device that is plugged in or expected, each as a display: whether it is there, what it sends at this moment, and where that goes. */
import { useEffect, useState } from 'react'
import { LETTERS, slotOf } from '../../dsp/score.ts'
import { type MidiConfig, chosen } from '../../input/midi/config.ts'
import { type Line, listeners, log, useMidi } from '../../input/midi/state.ts'
import { rideWords } from '../../input/midi/words.ts'
import { noteName } from '../../music/theory.ts'
import { unride } from '../../state/engine.ts'
import { called, useStore } from '../../state/store.ts'
import { Act } from '../parts.tsx'
import { ArrowCounterClockwise } from '../signs.tsx'
import { landOn } from '../ui.ts'
import { useConfig } from './fields.tsx'
import { said } from './said.ts'

/** A socket with its five pins. The collar is green once something is plugged in. */
export function Socket({ on, size = 34 }: { on: boolean; size?: number }) {
  return <svg className={on ? 'socket on' : 'socket'} width={size} height={size} viewBox="0 0 40 40" aria-hidden="true"><circle className="collar" cx={20} cy={20} r={18} /><circle className="hole" cx={20} cy={20} r={14} /><path className="key" d="M17.5 5h5v4h-5z" />{[0, 45, 90, 135, 180].map((a) => <circle key={a} className="pin" cx={20 + 9 * Math.cos((a * Math.PI) / 180)} cy={20 + 9 * Math.sin((a * Math.PI) / 180)} r={1.9} />)}</svg>
}
const silent = (b: number) => b === 0xf8 || b === 0xfe
/** The last message of one device, or of any, and a number that rises with what comes, at most every 60 ms. The pulses of a clock are no news. */
export function useLast(device?: string): { n: number; line: Line | undefined } {
  const [last, setLast] = useState(() => ({ n: 0, line: log.lines.findLast((l) => device === undefined || l.device === device) }))
  useEffect(() => {
    let line: Line | undefined, timer = 0
    const hear = (l: Line) => {
      if ((device !== undefined && l.device !== device) || silent(l.bytes[0])) return
      line = l
      timer ||= window.setTimeout(() => { timer = 0; setLast((was) => ({ n: was.n + 1, line })) }, 60)
    }
    listeners.add(hear)
    return () => { listeners.delete(hear); clearTimeout(timer) }
  }, [device])
  return last
}
/** How many messages are drawn behind the glass of a device. */
const TRACE = 56
/** How tall a message stands: how hard a key was struck, or how far a knob, a wheel or a pedal is. */
const tall = (b: readonly number[]) => { const k = b[0] & 0xf0; return k === 0x80 || (k === 0x90 && !b[2]) ? 0.06 : k === 0xe0 || k === 0x90 || k === 0xb0 || k === 0xa0 ? (b[2] ?? 0) / 127 : (b[1] ?? 0) / 127 }
/** What came last, in words and as a trace: notes as full bars, everything else as marks. */
function Now({ device }: { device: string }) {
  const { n, line } = useLast(device), x = line && said(line.bytes), came = log.lines.filter((l) => l.device === device && !silent(l.bytes[0])).slice(-TRACE)
  return <div className="rig-now" aria-hidden="true">
    <svg aria-hidden="true" viewBox={`0 0 ${TRACE * 4} 40`} preserveAspectRatio="none"><path className="zero" d={`M0 39.5H${TRACE * 4}`} />{came.map((l, i) => { const h = Math.max(2, tall(l.bytes) * 38), at = (TRACE - came.length + i) * 4; return (l.bytes[0] & 0xe0) === 0x80 ? <rect key={i} className="note" x={at} y={40 - h} width={3} height={h} /> : <rect key={i} className="move" x={at} y={Math.max(0, 38 - h)} width={3} height={2.5} /> })}</svg>
    <p><i key={n} className="lamp" data-hit={n > 0 || undefined} />{x ? <><b>{x.what.replace(/^Note /, '').replace(/ \(.*/, '')}</b><span>{x.value}</span><small>{x.channel && `Ch ${x.channel}`}</small></> : <small>Nothing yet</small>}</p>
  </div>
}
/** Where the notes of one device go. */
function Goes({ id, c }: { id: string; c: MidiConfig }) {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus), at = (seat: number) => (seat < 0 ? focus : parts.findIndex((_, i) => slotOf({ parts }, i) === seat))
  const rides = [...useMidi((s) => s.rides)].map(([seat, r]) => [at(seat), rideWords(r, `${id}:`)] as const).filter(([i, text]) => i >= 0 && text)
  if (c.device && c.device !== id) return <p>Not listened to</p>
  const rows = c.routes.filter((r) => !r.device || r.device === id), knobs = c.mappings.filter((m) => !m.device || m.device === id).length, lead = c.clock.from === id
  return <>
    {!c.routes.length ? <p><b>{LETTERS[focus]}</b>{called(parts[focus])}</p> : rows.length ? rows.map((r) => { const i = at(r.to); return <p key={r.id}><b>{LETTERS[i] ?? '?'}</b>{i < 0 ? 'Not in this project' : `${noteName(r.lo)} to ${noteName(r.hi)}`}</p> }) : <p>Its notes play nothing</p>}
    {rides.map(([i, text]) => <p key={i}><b>{LETTERS[i]}</b>{text}</p>)}
    {(knobs > 0 || lead) && <p>{[lead && 'Sets the tempo', knobs > 0 && `${knobs} ${knobs === 1 ? 'controller' : 'controllers'} assigned`].filter(Boolean).join(', ')}</p>}
  </>
}
export function Rig() {
  const c = useConfig(), inputs = useMidi((s) => s.inputs), outputs = useMidi((s) => s.outputs)
  const gone = chosen(c).filter((id) => id !== c.out.device && !inputs.some((d) => d.id === id) && !outputs.some((d) => d.id === id)), named = (id: string) => c.devices.find((d) => d.id === id)?.name ?? 'Unknown device', out = outputs.find((d) => d.id === c.out.device)
  const sends = [c.out.notes && 'the notes you play', c.out.clock && 'the clock'].filter(Boolean).join(' and ')
  const rides = useMidi((s) => s.rides.size > 0)
  return <div className="rigs">
    <ul className="rig" id="midi-inputs" aria-label="Devices that play this instrument">
      {inputs.map((d) => <li key={d.id} className="glass"><Socket on /><div><b className="rig-name">{d.name}</b>{d.maker && <small>{d.maker}</small>}</div><Now device={d.id} /><div className="goes"><Goes id={d.id} c={c} /></div></li>)}
      {gone.map((id) => <li key={id} className="glass gone"><Socket on={false} /><div><b className="rig-name">{named(id)}</b></div><p className="away">Not plugged in. Its settings are kept.</p></li>)}
      {!inputs.length && !gone.length && <li className="glass gone"><Socket on={false} /><div><b className="rig-name">No device is plugged in</b></div><p>Plug one in and it appears here by itself.</p></li>}
    </ul>
    {c.out.device && <ul className="rig" aria-label="The device that is played from here"><li className={out ? 'glass is-out' : 'glass is-out gone'}><Socket on={!!out} /><div><b className="rig-name">{out?.name ?? named(c.out.device)}</b><small>Out</small></div><p className={out ? undefined : 'away'}>{out ? `Channel ${c.out.channel}. ${sends ? `Gets ${sends}.` : 'Gets nothing yet.'}` : 'Not plugged in. Its settings are kept.'}</p></li></ul>}
    {rides && <div className="acts"><Act icon={<ArrowCounterClockwise size={18} />} onClick={(e) => { unride(); landOn(e, '.midi-top button') }}>Back to the saved mix</Act></div>}
  </div>
}
