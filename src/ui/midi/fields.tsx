import { useState } from 'react'
import { useMidi } from '../../input/midi/state.ts'
import { noteName } from '../../music/theory.ts'
import { useStore } from '../../state/store.ts'
import { Opt } from '../parts.tsx'

export const useConfig = () => useStore((s) => s.midi)
const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1)

/** Chooses one device, or all of them. One that is not plugged in keeps its name here, so that nothing is lost by pulling a cable. */
export function DeviceChoice({ label, value, none, out, onChange }: { label: string; value: string; none: string; out?: boolean; onChange: (id: string) => void }) {
  const here = useMidi((s) => (out ? s.outputs : s.inputs)), known = useStore((s) => s.midi.devices.find((d) => d.id === value)), gone = value && !here.some((d) => d.id === value)
  return <Opt label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{none}</option>{here.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}{gone && <option value={value}>{known?.name ?? 'Unknown device'} (not plugged in)</option>}</select>}</Opt>
}
export const ChannelChoice = ({ value, all = 'All channels', onChange }: { value: number; all?: string; onChange: (n: number) => void }) => <Opt label="Channel">{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{all && <option value={0}>{all}</option>}{CHANNELS.map((n) => <option key={n} value={n}>{n}</option>)}</select>}</Opt>
/** A whole number that may be typed. It counts once it makes sense, and shows the last one that did when left. */
export function Whole({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <Opt label={label}>{(id) => <input id={id} type="number" inputMode="numeric" min={min} max={max} value={text ?? value} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) onChange(n) }} />}</Opt>
}
export const NoteChoice = ({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) => <Opt label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{Array.from({ length: 128 }, (_, n) => <option key={n} value={n}>{noteName(n)}</option>)}</select>}</Opt>
