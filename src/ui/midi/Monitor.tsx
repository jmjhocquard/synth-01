import { useEffect, useState } from 'react'
import { clearLog, log, useMidi } from '../../input/midi/state.ts'
import { Act } from '../parts.tsx'
import { Pause, Play, Trash } from '../signs.tsx'
import { type Kind, said } from './said.ts'

const KINDS = { all: 'All', notes: 'Notes', controls: 'Controls', other: 'Other' } as const
/** How many lines are drawn. The list keeps more, so that a filter still finds some. */
const LINES = 60
export function Monitor() {
  const [, tick] = useState(0), [held, setHeld] = useState(false), inputs = useMidi((s) => s.inputs), [kept, setKept] = useState(log.lines), [kind, setKind] = useState<'all' | Kind>('all'), [from, setFrom] = useState('')
  useEffect(() => {
    if (held) return
    const t = setInterval(() => { setKept([...log.lines]); tick((n) => n + 1) }, 100)
    return () => clearInterval(t)
  }, [held])
  const name = (id: string) => inputs.find((d) => d.id === id)?.name ?? 'MIDI', only = inputs.some((d) => d.id === from) ? from : ''
  const shown = kept.map((l, i) => ({ l, x: said(l.bytes), key: `${l.at} ${i}` })).filter(({ l, x }) => (kind === 'all' || x.kind === kind) && (!only || l.device === only)).slice(-LINES).reverse()
  return <div className="midi-monitor">
    <div className="midi-tools">
      <div className="seg" role="group" aria-label="Show">{(Object.keys(KINDS) as (keyof typeof KINDS)[]).map((k) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{KINDS[k]}</button>)}</div>
      {inputs.length > 1 && <select aria-label="Messages from" value={only} onChange={(e) => setFrom(e.target.value)}><option value="">All devices</option>{inputs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
      <Act icon={held ? <Play size={18} /> : <Pause size={18} />} onClick={() => setHeld(!held)}>{held ? 'Go on' : 'Pause'}</Act><Act icon={<Trash size={18} />} onClick={() => { clearLog(); setKept([]) }}>Clear</Act>
    </div>
    {/* biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, so the keyboard has to reach it */}
    <div className="midi-log glass" role="region" aria-label="Messages, newest first" tabIndex={0}><table><thead><tr><th scope="col">Time</th><th scope="col">Device</th><th scope="col">Ch</th><th scope="col">What</th><th scope="col">Value</th><th scope="col">Data</th></tr></thead>
      <tbody>{shown.map(({ l, x, key }) => <tr key={key} data-kind={x.kind}><td>{(l.at / 1000).toFixed(3)}</td><td>{name(l.device)}</td><td>{x.channel}</td><td>{x.what}</td><td>{x.value}</td><td>{l.bytes.map((b) => b.toString(16).padStart(2, '0')).join(' ')}</td></tr>)}</tbody></table>
      {!shown.length && <p>{kept.length ? 'Nothing of this kind among the last messages.' : 'Press a key or turn a knob on your device.'}</p>}</div>
    <p className="midi-count">{log.all ? `${log.all} messages, ${log.pulses} of them clock.` : 'Nothing received yet.'} What is listed here stays in this page.</p>
  </div>
}
