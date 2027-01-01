import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { FINISHES, SIGNALS } from '../spec/finish.ts'
import { cableColor } from '../patch/colors.ts'
import { ARROWS, BAY, BODY, BRACKET, CAP_MOD, INPUTS, MODULES, OUTPUTS, STAGES, WAYS, mustParam, traces } from '../spec/instrument.ts'
import type { ParamDef, PortDef } from '../spec/types.ts'
import { formatValue, fromNorm, isStepped, toNorm } from '../spec/values.ts'
import { aloud, endGesture, setParam, setState, state, touchJack, useStore } from '../state/store.ts'
import { DISPLAY_H, DISPLAY_W, displayFonts, drawDisplay } from './display.ts'
import { Turn, kind, hub } from './gesture.ts'
import { useParam, useSynced } from './parts.tsx'
import { setUi } from './ui.ts'

const H = BODY.panel.h
const F = FINISHES.signal
/** The colours of the finish that is on, or of the aluminium one where the page names none. */
const PLATE = `var(--plate, ${F.plate})`, RAISED = `var(--face, ${F.raised})`, GRAPHITE = `var(--graphite, ${F.graphite})`, INK = `var(--ink, ${F.ink})`, LIGHT = `var(--on-dark, ${F.onDark})`, SHELL = `var(--shell, ${F.shell})`
const YELLOW = `var(--yellow-0, ${SIGNALS.yellow})`, BLUE = SIGNALS.onDark.blue, SLOT = '#0b0c0d'
const LINE: Record<PortDef['type'], string> = { audio: YELLOW, cv: BLUE, pitch: SIGNALS.onDark.green, gate: F.onDark }
/** Everything behind the light plates stands on graphite. */
const isDark = (y: number) => y >= BODY.display.y - BODY.display.bezel
/** Print: the height of its capitals in millimetres, and where their middle stands. */
const print = (cap: number): React.CSSProperties => ({ font: `400 ${cap * 1.42}px var(--print, Engraved, sans-serif)` })
const path = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${H - y}`).join('')
/** The collar of a jack says what runs through it, by shape as well as by colour. */
const COLLAR: Record<PortDef['type'], string> = { audio: 'M5 0A5 5 0 1 1-5 0A5 5 0 1 1 5 0', cv: 'M5.5 0 2.75 4.76H-2.75L-5.5 0-2.75-4.76H2.75Z', gate: 'M-4.5-4.5H4.5V4.5H-4.5Z', pitch: 'M0-6.4 6.4 0 0 6.4-6.4 0Z' }
const arc = (r: number, a: number) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)] as const

function Control({ p, ink }: { p: ParamDef; ink: string }) {
  const v = useParam(p.id), synced = useSynced(p.id), n = toNorm(p, v)
  const drag = useRef<Turn | null>(null)
  const two = p.options?.length === 2
  const cycle = () => { endGesture(); setParam(p.id, v >= p.max ? p.min : v + 1); endGesture() }
  const hand = {
    onPointerDown: (e: React.PointerEvent<SVGGElement>) => {
      e.stopPropagation()
      if (drag.current) return
      e.currentTarget.setPointerCapture(e.pointerId)
      setState({ module: p.module })
      endGesture()
      drag.current = new Turn(e.pointerId, e.clientX, e.clientY, n, kind(e), isStepped(p) ? p.max - p.min + 1 : 0, p.kind === 'fader' ? undefined : hub(e.currentTarget.querySelector('circle') ?? e.currentTarget))
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      const to = d.to(e.clientX, e.clientY, e.shiftKey)
      if (to !== null && !two) setParam(p.id, fromNorm(p, to))
    },
    onPointerUp: (e: React.PointerEvent<SVGGElement>) => {
      const d = drag.current
      if (!d || d.id !== e.pointerId) return
      drag.current = null
      if (!d.moved && (two || (isStepped(p) && p.options))) cycle(); else if (!d.moved && e.pointerType === 'touch') setUi({ adjust: { id: p.id, name: p.name, by: e.currentTarget.getBoundingClientRect() } })
      endGesture()
    },
    onPointerCancel: (e: React.PointerEvent) => { if (drag.current?.id === e.pointerId) { drag.current = null; endGesture() } },
    onLostPointerCapture: (e: React.PointerEvent) => { if (drag.current?.id === e.pointerId) { drag.current = null; endGesture() } },
    onDoubleClick: () => { if (!p.options) { setParam(p.id, p.def); endGesture() } },
  }
  const big = p.kind === 'knobL', r = big ? 12.3 : 5.9, a = -135 + 270 * n, [x1, y1] = arc(big ? 3.2 : 0.6, a), [x2, y2] = arc(big ? 10.9 : 4.9, a), mod = CAP_MOD.has(p.id)
  const label = (y: number, cap = 3.5) => <text y={y + cap / 2} className="fp-t" style={print(cap)} fill={ink}>{p.label}</text>
  return (
    <g transform={`translate(${p.x} ${H - p.y})`} className="fp-ctl" data-tip={p.id} {...hand}>
      <title>{`${p.name}: ${formatValue(p, v, synced)}`}</title>
      {p.kind === 'fader' ? <>
        <rect x={-8} y={-16} width={16} height={32} fill="transparent" />
        <path d={Array.from({ length: 11 }, (_, i) => `M-7 ${12 - i * 2.4}h${i % 5 ? -1.4 : -2.3}`).join('')} stroke={ink} strokeWidth={0.4} />
        <rect x={-1.1} y={-13.7} width={2.2} height={27.4} rx={1.1} fill={SLOT} />
        <rect x={-5.3} y={12 - n * 24 - 3.5} width={10.6} height={7} rx={0.8} fill={GRAPHITE} stroke="#fff3" strokeWidth={0.3} /><rect x={-5.3} y={12 - n * 24 - 0.45} width={10.6} height={0.9} fill={F.onDark} />
        {label(21.4)}
      </> : p.kind === 'button' || p.kind === 'switch' ? <>
        {/* A slide: the block covers the letter that does not hold. */}
        <rect x={-6} y={-2.9} width={12} height={5.8} rx={1.5} fill={SLOT} />
        {v > 0.5 ? <><rect x={-5.8} y={-2.7} width={5.8} height={5.4} rx={1} fill={YELLOW} /><path d="M-3.05-1.35v2.7" stroke="#17191a" strokeWidth={0.6} /></> : <ellipse cx={3.05} rx={0.95} ry={1.3} fill="none" stroke={F.onDark} strokeWidth={0.5} />}
        <rect x={(v > 0.5 ? 3.05 : -3.05) - 2.75} y={-2.5} width={5.5} height={5} rx={0.9} fill={RAISED} />
        {p.kind === 'switch' && label(9.7)}
      </> : <>
        <path d={Array.from({ length: big ? 21 : 11 }, (_, i) => { const at = -135 + (270 * i) / (big ? 20 : 10), [u, w] = arc(r + 0.9, at), [q, s] = arc(r + 1.9, at); return `M${u} ${w}L${q} ${s}` }).join('')} stroke={ink} strokeWidth={0.4} />
        {mod ? <path d={COLLAR.cv} transform="scale(1.2)" fill={BLUE} /> : <circle r={r} fill={GRAPHITE} stroke="#fff3" strokeWidth={0.3} />}
        {p.kind === 'selector' ? <rect x={-2.1} y={-5.2} width={4.2} height={10.3} rx={1.3} transform={`rotate(${a})`} fill="#3d4142" /> : <circle r={big ? 10 : 4.2} fill={big ? YELLOW : RAISED} stroke={GRAPHITE} strokeWidth={big ? 1.4 : 0.9} />}
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.kind === 'selector' ? F.onDark : mod ? SIGNALS.blue : big ? '#17191a' : INK} strokeWidth={big ? 1.25 : 0.95} />
        {big ? label(18.4, 4.1) : label(p.kind === 'selector' ? 11.4 : 9.7)}
      </>}
    </g>
  )
}
/** Finishes a cable dragged from one jack to another. A press without a drag leaves the cable in hand. */
function drop(e: React.PointerEvent, from: string) {
  const to = document.elementFromPoint(e.clientX, e.clientY)?.closest<SVGElement>('[data-jack]')?.dataset.jack
  if (!state().pending || to === from) return
  if (to?.startsWith('in:')) touchJack('in', to.slice(3))
  else setState({ pending: null, announce: aloud('Cable put down') })
}
function Jack({ j }: { j: PortDef }) {
  const held = useStore((s) => s.pending === j.id && j.dir === 'out')
  return (
    <g transform={`translate(${j.x} ${H - j.y})`} className="fp-ctl" data-tip={`${j.dir}:${j.id}`} data-jack={`${j.dir}:${j.id}`} onPointerUp={(e) => drop(e, `${j.dir}:${j.id}`)} onPointerDown={(e) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setState({ module: j.module, ...(j.dir === 'out' ? { probe: j.id } : {}) })
      touchJack(j.dir, j.id)
    }}>
      <title>{`${j.name}, ${j.dir === 'in' ? 'input' : 'output'}`}</title>
      <circle r={6.4} fill="transparent" /><path d={COLLAR[j.type]} fill={j.dir === 'out' ? LINE[j.type] : GRAPHITE} stroke={LINE[j.type]} strokeWidth={j.dir === 'out' ? 0 : 1} strokeLinejoin="round" />
      {held && <circle r={7.1} fill="none" stroke={F.onDark} strokeWidth={0.8} />}
      <circle r={3.5} fill="#c4c6c5" /><circle r={1.9} fill={SLOT} />
      <text y={(j.dir === 'in' ? 7.9 : -7.6) + 1.35} className="fp-t" style={print(2.7)} fill={LIGHT}>{j.label}</text>
    </g>
  )
}
const SHORTS: Record<string, string> = { OSCILLATOR: 'OSC', ENVELOPE: 'ENV', PHASER: 'PHAS', CHORUS: 'CHOR', DELAY: 'DLY', REVERB: 'REV', OUTPUT: 'OUT' }
/** The name of a group of jacks, as the bay has room for it. */
const short = (title: string) => title.replace(/^[A-Z]+/, (w) => SHORTS[w] ?? w)
/** What is printed across the plates: the way of the sound, and the wires that are there before anyone plugs a cable. */
const WIRES = traces(INPUTS, OUTPUTS)
function Print() {
  const from = mustParam(BRACKET.from), to = BRACKET.to.map(mustParam), x = to[0].x - 9.4, mid = (from.x + 16.3 + x) / 2, ys = to.map((p) => p.y)
  return (
    <g pointerEvents="none" fill="none" strokeLinejoin="round">
      <g strokeWidth={0.55} opacity={0.5}>{WIRES.map((w) => <path key={w.from} stroke={LINE[w.type]} d={w.to.map((t) => path([[w.x, BAY.out - 5], [w.x, w.y], [t.x, w.y], [t.x, BAY.in + 5]])).join('')} />)}</g>
      {WAYS.map((w) => <path key={w.type} d={path(w.pts)} stroke={LINE[w.type]} strokeWidth={0.75} />)}
      {ARROWS.map(({ at: [u, v], dir: [a, b] }) => <path key={`${u},${v}`} d={`${path([[u + a * 2.6, v + b * 2.6], [u - a - b * 1.5, v - b + a * 1.5], [u - a + b * 1.5, v - b - a * 1.5]])}Z`} fill={YELLOW} />)}
      <path d={`${path([[x, Math.max(...ys)], [mid, Math.max(...ys)], [mid, Math.min(...ys)], [x, Math.min(...ys)]])}${path([[from.x + 16.3, from.y], [mid, from.y]])}`} stroke={INK} strokeWidth={0.5} />
    </g>
  )
}
const PORTS: ReadonlyMap<string, PortDef> = new Map(MODULES.flatMap((m) => [...m.inputs, ...m.outputs]).map((j) => [`${j.dir}:${j.id}`, j] as const))
const D = BODY.display, share = (n: number, of: number) => `${(n / of) * 100}%`
/** The same live display the 3D instrument carries. */
function Display() {
  const canvas = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let at = 0, timer = 0
    const paint = () => {
      const g = canvas.current?.getContext('2d'), again = g ? drawDisplay(g) : 0
      at = performance.now()
      clearTimeout(timer)
      if (again) timer = window.setTimeout(paint, again)
    }
    const live = () => { if (document.visibilityState === 'visible' && performance.now() - at > 40) paint() }
    paint()
    displayFonts().then(paint, () => {})
    const offs = [host.onTele(live), useStore.subscribe((s) => [s.project, s.focus, s.module, s.probe] as const, paint, { equalityFn: (a, b) => a.every((v, i) => v === b[i]) })]
    return () => { for (const f of offs) f(); clearTimeout(timer) }
  }, [])
  return (
    <div className="fp-screen" aria-hidden="true" style={{ left: share(D.x, BODY.panel.w), top: share(H - D.y - D.h, H), width: share(D.w, BODY.panel.w), height: share(D.h, H) }}>
      <canvas ref={canvas} width={DISPLAY_W} height={DISPLAY_H} />
    </div>
  )
}
/** The lettering of the drawing is as small as on the hardware, so what is under the pointer says its name at the size of the page. */
function Tip({ id }: { id: string }) {
  const jack = id.includes(':'), at = jack ? PORTS.get(id)! : mustParam(id)
  return <p className="fp-tip" aria-hidden="true" style={{ left: `clamp(70px, ${share(at.x, BODY.panel.w)}, calc(100% - 70px))`, top: share(H - at.y - (jack ? 7 : 'kind' in at && at.kind === 'fader' ? 24 : 'kind' in at && at.kind === 'knobL' ? 13 : 8.5), H) }}>{jack ? `${at.name}, ${id.startsWith('in') ? 'in' : 'out'}` : <TipValue p={at as ParamDef} />}</p>
}
function TipValue({ p }: { p: ParamDef }) {
  const v = useParam(p.id), synced = useSynced(p.id)
  return <>{p.name} <b>{formatValue(p, v, synced)}</b></>
}
/** The whole panel as a drawing, from the same measurements the hardware is built from. */
export function FlatPanel() {
  const [over, setOver] = useState<string | null>(null)
  const cables = useStore((s) => s.project.parts[s.focus].cables), chosen = useStore((s) => s.module), lit = useStore((s) => s.cable)
  const pending = useStore((s) => s.pending), [tip, setTip] = useState<{ x: number; y: number } | null>(null)
  const held = pending && tip ? MODULES.flatMap((m) => m.outputs).find((o) => o.id === pending) : undefined
  const port = (id: string, dir: 'inputs' | 'outputs') => MODULES.flatMap((m) => m[dir]).find((x) => x.id === id)!
  return (
    <div className="flat-scroll">
      <div className="flat">
      <svg viewBox={`0 0 ${BODY.panel.w} ${H}`} role="img" aria-label="Drawing of the instrument panel. Every control is also in the list beside it."
        onPointerOver={(e) => setOver((e.target as Element).closest<SVGElement>('[data-tip]')?.dataset.tip ?? null)} onPointerLeave={() => setOver(null)}
        onPointerMove={(e) => { if (e.buttons && pending) { const r = e.currentTarget.getBoundingClientRect(); setTip({ x: ((e.clientX - r.left) / r.width) * BODY.panel.w, y: ((e.clientY - r.top) / r.height) * H }) } }}
        onPointerUp={() => setTip(null)} onPointerCancel={() => setTip(null)}
        onPointerDown={() => { if (state().pending) setState({ pending: null }) }}>
        <rect width={BODY.panel.w} height={H} rx={2} fill={SHELL} />
        <rect x={BAY.x} y={H - BAY.y - BAY.h} width={BAY.w} height={BAY.h} rx={1.2} fill={GRAPHITE} /><rect x={D.x - D.bezel} y={H - D.y - D.h - D.bezel} width={D.w + 2 * D.bezel} height={D.h + 2 * D.bezel} rx={1.2} fill={GRAPHITE} />
        {MODULES.map((m) => <rect key={m.id} x={m.x} y={H - m.y - m.h} width={m.w} height={m.h} rx={1.2} fill={isDark(m.y) ? GRAPHITE : PLATE} onPointerDown={() => setState({ module: m.id })} />)}
        <Print />
        {MODULES.map((m) => {
          const dark = isDark(m.y), ink = dark ? LIGHT : INK, stage = STAGES.find((s) => s.at === m.id), top = H - m.y - 53.5
          return (
            <g key={m.id}>
              {chosen === m.id && <rect x={m.x - 0.7} y={H - m.y - m.h - 0.7} width={m.w + 1.4} height={m.h + 1.4} rx={1.8} fill="none" stroke={ink} strokeWidth={0.9} pointerEvents="none" />}
              {stage && <><rect x={m.x + 4.6} y={top - 3} width={5.4} height={6} rx={0.9} fill={ink} pointerEvents="none" /><text x={m.x + 7.3} y={top + 2} className="fp-t" style={print(4)} fill={dark ? GRAPHITE : PLATE}>{stage.n}</text></>}
              <text x={m.x + (stage ? 12.6 : 5)} y={top + 2.3} className="fp-t" style={{ ...print(4.6), textAnchor: 'start' }} fill={ink}>{m.title}</text>
              {m.params.map((p) => <Control key={p.id} p={p} ink={ink} />)}
              {[...m.inputs, ...m.outputs].map((j) => <Jack key={j.dir + j.id} j={j} />)}
              {[m.inputs, m.outputs].map((js, k) => js.length > 0 && <text key={k ? 'out' : 'in'} x={(js[0].x + js[js.length - 1].x) / 2} y={H - js[0].y + (k ? -12.3 : 12.7) + 1.4} className="fp-t" style={print(2.8)} fill={LIGHT}>{short(m.title)}</text>)}
            </g>
          )
        })}
        {/* They hang inside the patch bay, not over the glass and the knobs in front of it, and not all at one height. */}
        {cables.map((c, i) => {
          const a = port(c.from, 'outputs'), b = port(c.to, 'inputs'), ya = H - a.y, yb = H - b.y, sag = Math.min(10 + Math.hypot(a.x - b.x, ya - yb) * 0.22, 11 + (i % 4) * 2.5)
          return <path key={c.id} d={`M${a.x} ${ya}C${a.x} ${ya + sag} ${b.x} ${yb + sag} ${b.x} ${yb}`} fill="none" stroke={cableColor(c)} strokeWidth={lit === c.id ? 4.2 : 3} strokeLinecap="round" pointerEvents="none" />
        })}
        {held && tip && <path d={`M${held.x} ${H - held.y}Q${(held.x + tip.x) / 2} ${Math.max(H - held.y, tip.y) + 20} ${tip.x} ${tip.y}`} fill="none" stroke={LINE[held.type]} strokeWidth={3} strokeLinecap="round" pointerEvents="none" />}
      </svg>
      <Display />
      {over && <Tip id={over} />}
      </div>
    </div>
  )
}
