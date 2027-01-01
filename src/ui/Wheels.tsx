import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { bend, onWheels, wheel, wheels } from '../state/engine.ts'
import { useSolid } from './gesture.ts'

/** Pixels a hand moves for the whole way of a wheel: about what a thumb does on a real one. */
const WAY = 104
/** What the two wheels say now, for the instrument that is played. They are told when that is another one. */
export function useWheels() {
  const [w, set] = useState({ bend: wheels.bend, mod: wheels.mod })
  useEffect(() => { const read = () => set({ bend: wheels.bend, mod: wheels.mod }); read(); return onWheels(read) }, [])
  return w
}
export const bendText = (v: number) => (v ? `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}%` : 'Centre')
export const home = () => { if (wheels.bend) bend(0) }

/** The ribs of the tyre, seen from the side: even on the wheel, and so closer together towards the edges of its slot. `turn` in degrees; the upper edge of each rib is lit. */
const edge = (a: number) => Math.round(1000 * (50 + 52 * Math.sin((Math.max(-90, Math.min(90, a)) * Math.PI) / 180))) / 1000
const ribs = (turn: number, from: number, to: number) => { let d = ''; for (let a = -96 + (((turn % 12) + 12) % 12); a < 90; a += 12) { const y = edge(a + from), z = edge(a + to); if (z > y) d += `M0 ${y}H26V${z}H0Z` } return d }
/** One wheel standing on end. It moves from where it stands, whatever part of it the thumb lands on, and another finger can go on playing. */
function Wheel({ label, short, value, min, step, text, spring, onChange }: { label: string; short: string; value: number; min: -1 | 0; step: number; text: string; spring?: boolean; onChange: (v: number) => void }) {
  const face = useRef<HTMLDivElement>(null), input = useRef<HTMLInputElement>(null), hand = useRef<{ id: number; y: number; from: number; fine: boolean } | null>(null), [held, setHeld] = useState(false)
  useSolid(face)
  const turn = 46 - ((value - min) / (1 - min)) * 92
  const end = (e: React.PointerEvent) => { if (hand.current?.id !== e.pointerId) return; hand.current = null; setHeld(false); if (spring) home() }
  const put = (v: number) => onChange(Math.max(min, Math.min(1, Math.abs(v) < step / 2 ? 0 : v)))
  return <div className={held ? 'wheel held' : 'wheel'}>
    {/* biome-ignore lint/a11y/noStaticElementInteractions: the slider inside is what keyboards and screen readers use */}
    <div className="wheel-face" ref={face} style={{ '--y': `${edge(turn)}%` } as React.CSSProperties} title={spring ? 'Pitch bend. Springs back when you let go' : 'Mod wheel. Stays where you leave it. A double click sets it to zero'}
      onPointerDown={(e) => { if (e.button || hand.current) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); hand.current = { id: e.pointerId, y: e.clientY, from: value, fine: e.shiftKey }; setHeld(true); if (e.pointerType === 'mouse') input.current?.focus({ preventScroll: true }) }}
      onPointerMove={(e) => {
        const h = hand.current
        if (!h || h.id !== e.pointerId) return
        if (h.fine !== e.shiftKey) { h.from = value; h.y = e.clientY; h.fine = e.shiftKey }
        put(h.from + ((h.y - e.clientY) / WAY) * (1 - min) / (h.fine ? 6 : 1))
      }}
      onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} onDoubleClick={() => put(0)}>
      <svg viewBox="0 0 26 100" preserveAspectRatio="none" aria-hidden="true"><path className="wheel-rib" d={ribs(turn, 0, 7)} /><path className="wheel-rib lit" d={ribs(turn, 0, 1.6)} /></svg><i />
      <input ref={input} className="sr" type="range" min={min} max={1} step={step} value={value} aria-label={label} aria-orientation="vertical" aria-valuetext={text} onChange={(e) => onChange(Number(e.target.value))}
        onKeyDown={(e) => { if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); onChange(0) } }} onKeyUp={spring ? home : undefined} onBlur={spring ? home : undefined} />
    </div>
    <span aria-hidden="true">{held || (!spring && value) ? text : short}</span>
  </div>
}
/** The two wheels at the left of the keys, where hands look for them. */
export function StandingWheels() {
  const w = useWheels()
  return <div className="stand" role="group" aria-label="Wheels">
    <Wheel label="Bend" short="Bend" value={w.bend} min={-1} step={0.05} text={bendText(w.bend)} spring onChange={bend} />
    <Wheel label="Mod wheel" short="Mod" value={w.mod} min={0} step={0.01} text={`${Math.round(w.mod * 100)}%`} onChange={wheel} />
  </div>
}
