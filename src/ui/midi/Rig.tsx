/** The sockets at the back: every device that is plugged in or expected, whether it is there, what it sends at this moment, and where that goes. */
import { useEffect, useState } from 'react'
import { LETTERS, slotOf } from '../../dsp/score.ts'
import { type MidiConfig, chosen } from '../../input/midi/config.ts'
import { type Line, listeners, log, useMidi } from '../../input/midi/state.ts'
import { noteName } from '../../music/theory.ts'
import { called, useStore } from '../../state/store.ts'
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
/** What the last message said, behind glass. */
function Now({ device }: { device: string }) {
  const { n, line } = useLast(device), x = line && said(line.bytes)
  return <span className="rig-now glass" aria-hidden="true"><i key={n} className="lamp" data-hit={n > 0 || undefined} />{x ? <><small>{x.channel && `Ch ${x.channel}`}</small><b>{x.what.replace(/^Note /, '').replace(/ \(.*/, '')}</b><span>{x.value}</span></> : <small>Nothing yet</small>}</span>
}
/** Where the notes of one device go. */
function Goes({ id, c }: { id: string; c: MidiConfig }) {
  const parts = useStore((s) => s.project.parts), focus = useStore((s) => s.focus), at = (seat: number) => (seat < 0 ? focus : parts.findIndex((_, i) => slotOf({ parts }, i) === seat))
  if (c.device && c.device !== id) return <p>Not listened to</p>
  const rows = c.routes.filter((r) => !r.device || r.device === id), knobs = c.mappings.filter((m) => !m.device || m.device === id).length, lead = c.clock.from === id
  return <>
    {!c.routes.length ? <p><b>{LETTERS[focus]}</b>{called(parts[focus])}</p> : rows.length ? rows.map((r) => { const i = at(r.to); return <p key={r.id}><b>{LETTERS[i] ?? '?'}</b>{i < 0 ? 'Not in this project' : `${noteName(r.lo)} to ${noteName(r.hi)}`}</p> }) : <p>Its notes play nothing</p>}
    {(knobs > 0 || lead) && <p>{[lead && 'Sets the tempo', knobs > 0 && `${knobs} ${knobs === 1 ? 'controller' : 'controllers'} assigned`].filter(Boolean).join(', ')}</p>}
  </>
}
export function Rig() {
  const c = useConfig(), inputs = useMidi((s) => s.inputs), outputs = useMidi((s) => s.outputs)
  const gone = chosen(c).filter((id) => id !== c.out.device && !inputs.some((d) => d.id === id) && !outputs.some((d) => d.id === id)), named = (id: string) => c.devices.find((d) => d.id === id)?.name ?? 'Unknown device', out = outputs.find((d) => d.id === c.out.device)
  const sends = [c.out.notes && 'the notes you play', c.out.clock && 'the clock'].filter(Boolean).join(' and ')
  return <>
    <h3>In</h3>
    <ul className="rig" id="midi-inputs">
      {inputs.map((d) => <li key={d.id}><Socket on /><div><b className="rig-name">{d.name}</b>{d.maker && <small>{d.maker}</small>}<Goes id={d.id} c={c} /></div><Now device={d.id} /></li>)}
      {gone.map((id) => <li key={id} className="gone"><Socket on={false} /><div><b className="rig-name">{named(id)}</b><p className="away">Not plugged in. Its settings are kept.</p></div></li>)}
      {!inputs.length && !gone.length && <li className="gone"><Socket on={false} /><div><b className="rig-name">No device is plugged in</b><p>Plug one in and it appears here by itself.</p></div></li>}
    </ul>
    {c.out.device && <><h3>Out</h3><ul className="rig"><li className={out ? '' : 'gone'}><Socket on={!!out} /><div><b className="rig-name">{out?.name ?? named(c.out.device)}</b><p className={out ? undefined : 'away'}>{out ? `Channel ${c.out.channel}. ${sends ? `Gets ${sends}.` : 'Gets nothing yet.'}` : 'Not plugged in. Its settings are kept.'}</p></div></li></ul></>}
  </>
}
