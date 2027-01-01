import { useState } from 'react'
import { useMidi } from '../../input/midi/state.ts'
import { noteName } from '../../music/theory.ts'
import { useStore } from '../../state/store.ts'
import { Field } from '../parts.tsx'

export const useConfig = () => useStore((s) => s.midi)
const CHANNELS = Array.from({ length: 16 }, (_, i) => i + 1)

/** Chooses one device, or all of them. One that is not plugged in keeps its name here, so that nothing is lost by pulling a cable. */
export function DeviceChoice({ label, value, none, out, onChange }: { label: string; value: string; none: string; out?: boolean; onChange: (id: string) => void }) {
  const here = useMidi((s) => (out ? s.outputs : s.inputs)), known = useStore((s) => s.midi.devices.find((d) => d.id === value)), gone = value && !here.some((d) => d.id === value)
  return <Field label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}><option value="">{none}</option>{here.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}{gone && <option value={value}>{known?.name ?? 'Unknown device'} (not plugged in)</option>}</select>}</Field>
}
export const ChannelChoice = ({ value, all = 'All channels', onChange }: { value: number; all?: string; onChange: (n: number) => void }) => <Field label="Channel">{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{all && <option value={0}>{all}</option>}{CHANNELS.map((n) => <option key={n} value={n}>{n}</option>)}</select>}</Field>
export const Switch = ({ id, label, on, onChange }: { id: string; label: string; on: boolean; onChange: (on: boolean) => void }) => <div className="toggle"><label htmlFor={id}>{label}</label><input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></div>
/** A whole number that may be typed. It counts once it makes sense, and shows the last one that did when left. */
export function Whole({ label, value, min, max, onChange }: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const [text, setText] = useState<string | null>(null)
  return <Field label={label}>{(id) => <input id={id} type="number" inputMode="numeric" min={min} max={max} value={text ?? value} onBlur={() => setText(null)} onChange={(e) => { setText(e.target.value); const n = Number(e.target.value); if (e.target.value !== '' && Number.isInteger(n) && n >= min && n <= max) onChange(n) }} />}</Field>
}
export const NoteChoice = ({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) => <Field label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(Number(e.target.value))}>{Array.from({ length: 128 }, (_, n) => <option key={n} value={n}>{noteName(n)}</option>)}</select>}</Field>
