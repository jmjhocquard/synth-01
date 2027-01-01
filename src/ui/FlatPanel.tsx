import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { FINISHES, SIGNALS } from '../spec/finish.ts'
import { cableColor } from '../patch/colors.ts'
import { BAY, BODY, CAP_MOD, INPUTS, LEAD, MODULES, OUTPUTS, STAGES, WAYS, mustParam, traces } from '../spec/instrument.ts'
import { FACE, LEAD_Y, STAGE_Y, LINE_Y, TITLE_X, TITLE_Y } from '../spec/plan.ts'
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
const PLATE = `var(--plate, ${F.plate})`, RAISED = '#eef0ec', INK = `var(--ink, ${F.ink})`
/** The same matter as the controls of the page: see Matter.tsx. */
const M = (name: string) => `url(#m-${name})`
const YELLOW = `var(--yellow-0, ${SIGNALS.yellow})`, BLUE = SIGNALS.blue, SLOT = '#0b0c0d'
/** The colour of a collar. A gate is neutral and takes the ink of the plate. */
const LINE: Record<PortDef['type'], string> = { audio: YELLOW, cv: BLUE, pitch: SIGNALS.green, gate: INK }
/** Print: the height of its capitals in millimetres, and where their middle stands. */
const print = (cap: number): React.CSSProperties => ({ font: `400 ${cap * 1.42}px var(--print, Engraved, sans-serif)` })
const path = (pts: readonly (readonly [number, number])[]) => pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x} ${H - y}`).join('')
/** The collar of a jack says what runs through it, by shape as well as by colour. */
const COLLAR: Record<PortDef['type'], string> = { audio: 'M5 0A5 5 0 1 1-5 0A5 5 0 1 1 5 0', cv: 'M5.5 0 2.75 4.76H-2.75L-5.5 0-2.75-4.76H2.75Z', gate: 'M-4.5-4.5H4.5V4.5H-4.5Z', pitch: 'M0-6.4 6.4 0 0 6.4-6.4 0Z' }
const arc = (r: number, a: number) => [r * Math.sin((a * Math.PI) / 180), -r * Math.cos((a * Math.PI) / 180)] as const

function Control({ p }: { p: ParamDef }) {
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
  const big = p.kind === 'knobL' || LEAD.has(p.id), cap = p.kind === 'knobL' ? YELLOW : RAISED, r = big ? 12.3 : 5.9, a = -135 + 270 * n, [x1, y1] = arc(big ? 3.2 : 0.6, a), [x2, y2] = arc(big ? 10.9 : 4.9, a), mod = CAP_MOD.has(p.id)
  const label = (y: number, cap = 3.3) => <text y={y + cap / 2} className="fp-t" style={print(cap)} fill={INK}>{p.label}</text>
  return (
    <g transform={`translate(${p.x} ${H - p.y})`} className="fp-ctl" data-tip={p.id} {...hand}>
      <title>{`${p.name}: ${formatValue(p, v, synced)}`}</title>
      {p.kind === 'fader' ? <>
        <rect x={-8} y={-16} width={16} height={32} fill="transparent" />
        <path d={Array.from({ length: 7 }, (_, i) => `M-7 ${12 - i * 4}h${i % 3 ? -1.4 : -2.3}`).join('')} stroke={INK} strokeWidth={0.4} />
        <rect x={-1.1} y={-13.7} width={2.2} height={27.4} rx={1.1} fill={SLOT} />
        <rect x={-5.1} y={12 - n * 24 + 1} width={10.4} height={4.6} rx={1} fill={M('soft')} pointerEvents="none" /><rect x={-5.3} y={12 - n * 24 - 3.5} width={10.6} height={7} rx={0.8} fill={M('block')} stroke={SLOT} strokeWidth={0.3} /><rect x={-5.3} y={12 - n * 24 - 0.5} width={10.6} height={1} fill="#17191a" />
        {label(20.8)}
      </> : p.kind === 'button' || p.kind === 'switch' ? <>
        {/* A slide: the block covers the letter that does not hold. */}
        {/* In the head of a module it is smaller and keeps its right edge, so that the title has air; it answers over its whole place. */}
        <rect x={-6} y={-2.9} width={12} height={5.8} fill="transparent" />
        <g transform={p.kind === 'button' ? 'translate(1.2) scale(.8)' : undefined}>
          <rect x={-6} y={-2.9} width={12} height={5.8} rx={1.5} fill={SLOT} />
          {v > 0.5 ? <><rect x={-5.8} y={-2.7} width={5.8} height={5.4} rx={1} fill={YELLOW} /><path d="M-3.05-1.35v2.7" stroke="#17191a" strokeWidth={0.6} /></> : <ellipse cx={3.05} rx={0.95} ry={1.3} fill="none" stroke={F.onDark} strokeWidth={0.5} />}
          <rect x={(v > 0.5 ? 3.05 : -3.05) - 2.75} y={-2.5} width={5.5} height={5} rx={0.9} fill={M('white')} stroke={SLOT} strokeWidth={0.2} />
        </g>
        {p.kind === 'switch' && label(9.7)}
      </> : <>
        <path d={Array.from({ length: 11 }, (_, i) => { const at = -135 + 27 * i, [u, w] = arc(r + 0.9, at), [q, s] = arc(r + 1.9, at); return `M${u} ${w}L${q} ${s}` }).join('')} stroke={INK} strokeWidth={0.4} />
        {/* An ellipse, so that the first circle stays the hub a hand turns about. */}
        <ellipse cx={r * 0.05} cy={r * 0.14} rx={r * 1.17} ry={r * 1.17} fill={M('contact')} pointerEvents="none" />
        {mod ? <><path d={COLLAR.cv} transform="rotate(30) scale(1.3)" fill={BLUE} /><path d={COLLAR.cv} transform="rotate(30) scale(1.3)" fill={M('bevel')} /><circle r={5.7} fill={M('barrel')} /></> : <circle r={r} fill={M('barrel')} />}
        {p.kind === 'selector' ? <rect x={-2.1} y={-5.2} width={4.2} height={10.3} rx={1.3} transform={`rotate(${a})`} fill="#45494b" stroke={SLOT} strokeWidth={0.3} /> : <><circle r={big ? 10 : 4.2} fill={M(cap === YELLOW ? 'yellow' : 'white')} stroke={SLOT} strokeWidth={big ? 0.5 : 0.3} /><circle r={big ? 8.6 : 3.5} fill={M('dish')} pointerEvents="none" /></>}
        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.kind === 'selector' ? F.onDark : mod ? SIGNALS.blue : '#17191a'} strokeWidth={big ? 1.25 : 0.95} />
        {big ? label(18.4, 3.8) : label(p.kind === 'selector' && p.max - p.min > 5 ? 11.2 : 9.7)}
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
      <circle r={6.4} fill="transparent" /><path d={COLLAR[j.type]} fill={j.dir === 'out' ? LINE[j.type] : PLATE} stroke={LINE[j.type]} strokeWidth={j.dir === 'out' ? 0 : 1} strokeLinejoin="round" />
      {held && <circle r={7.1} fill="none" stroke={INK} strokeWidth={0.8} />}
      <circle r={3.5} fill="#b4b7b6" stroke={SLOT} strokeWidth={0.25} /><circle r={3.5} fill={M('rim')} /><circle r={2.5} fill="#8b8f8e" /><circle r={1.9} fill={SLOT} />
      <text y={(j.dir === 'in' ? 7.8 : -7.6) + 1.35} className="fp-t" style={print(2.7)} fill={INK}>{j.label}</text>
    </g>
  )
}
const SHORTS: Record<string, string> = { OSCILLATOR: 'OSC', ENVELOPE: 'ENV', PHASER: 'PHAS', CHORUS: 'CHOR', DELAY: 'DLY', REVERB: 'REV', OUTPUT: 'OUT' }
/** The name of a group of jacks, as the bay has room for it. */
const short = (title: string) => title.replace(/^[A-Z]+/, (w) => SHORTS[w] ?? w)
/** What is printed across the plates: the way of the sound, and the wires that are there before anyone plugs a cable. */
const WIRES = traces(INPUTS, OUTPUTS)
/** The line with its corners turned, as it is printed on the plate. */
const turned = ({ r, pts }: (typeof WAYS)[number]) => pts.map(([x, y], i) => {
  const a = pts[i - 1], b = pts[i + 1]
  if (!a || !b) return `${a ? 'L' : 'M'}${x} ${H - y}`
  const off = ([u, v]: readonly [number, number]) => `${x + Math.sign(u - x) * r} ${H - y - Math.sign(v - y) * r}`
  return `L${off(a)}Q${x} ${H - y} ${off(b)}`
}).join('')
function Print() {
  return (
    <g pointerEvents="none" fill="none" strokeLinejoin="round">
      <g stroke={INK} strokeWidth={0.42} opacity={0.4}>{WIRES.map((w) => <path key={w.from} d={w.to.map((t) => path([[w.x, BAY.out - 5], [w.x, w.y], [t.x, w.y], [t.x, BAY.in + 5]])).join('')} />)}</g>
      {WAYS.map((w) => <path key={w.type} d={turned(w)} stroke={YELLOW} strokeWidth={2.2} />)}
      {STAGES.map((s) => { const last = s.at === 'master'; return <g key={s.name} transform={`translate(${s.x} ${H - s.y})`}><circle r={2.7} fill={PLATE} stroke={INK} strokeWidth={1.4} /><text x={last ? -5.4 : 5.4} y={LINE_Y - STAGE_Y + 2.6} style={{ ...print(5.2), textAnchor: last ? 'end' : 'start' }} fill={INK}>{s.name}</text></g> })}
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
  return <p className="fp-tip" aria-hidden="true" style={{ left: `clamp(70px, ${share(at.x, BODY.panel.w)}, calc(100% - 70px))`, top: share(H - at.y - (jack ? 7 : 'kind' in at && at.kind === 'fader' ? 24 : 'kind' in at && (at.kind === 'knobL' || LEAD.has(at.id)) ? 13 : 8.5), H) }}>{jack ? `${at.name}, ${id.startsWith('in') ? 'in' : 'out'}` : <TipValue p={at as ParamDef} />}</p>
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
        {/* The metal itself lies under the drawing (flat.css), so the brushing runs through: the shell is only a tone of it, and each plate has a machined edge. */}
        <path d={`M0 0H${BODY.panel.w}V${H}H0Z${[BAY, FACE].map((q) => `M${q.x} ${H - q.y - q.h}v${q.h}h${q.w}v${-q.h}Z`).join('')}`} fillRule="evenodd" className="fp-shell" />
        {[BAY, FACE].map((q) => <g key={q.y} fill="none" strokeWidth={0.5}><rect x={q.x} y={H - q.y - q.h} width={q.w} height={q.h} rx={0.8} className="fp-under" /><path d={`M${q.x + 0.6} ${H - q.y - q.h + 0.55}h${q.w - 1.2}`} className="fp-lip" /></g>)}
        <rect x={D.x - D.bezel} y={H - D.y - D.h - D.bezel} width={D.w + 2 * D.bezel} height={D.h + 2 * D.bezel} rx={2.6} fill={M('barrel')} /><path d={`M${D.x - D.bezel + 2} ${H - D.y + D.bezel + 0.35}h${D.w + 2 * D.bezel - 4}`} className="fp-lip" strokeWidth={0.6} />
        {MODULES.map((m) => <rect key={m.id} x={m.x} y={H - m.y - m.h} width={m.w} height={m.h} fill="transparent" onPointerDown={() => setState({ module: m.id })} />)}
        <Print />
        {MODULES.map((m) => {
          const out = m.id === 'master', [u, v] = out ? [m.params[0].x - 12.8, m.y + LEAD_Y - 18.4] : [TITLE_X[m.id] - 3.4, m.y + TITLE_Y]
          return (
            <g key={m.id}>
              {chosen === m.id && <rect x={u - 1.3} y={H - v - 1.3} width={2.6} height={2.6} rx={0.3} fill={YELLOW} stroke={INK} strokeWidth={0.5} pointerEvents="none" />}
              {!out && <text x={TITLE_X[m.id]} y={H - m.y - TITLE_Y + 2.1} className="fp-t" style={{ ...print(4.2), textAnchor: 'start' }} fill={INK}>{m.id === 'arp' ? 'ARP' : m.title}</text>}
              {m.params.map((p) => <Control key={p.id} p={p} />)}
              {[...m.inputs, ...m.outputs].map((j) => <Jack key={j.dir + j.id} j={j} />)}
              {[m.inputs, m.outputs].map((js, k) => js.length > 0 && <text key={k ? 'out' : 'in'} x={(js[0].x + js[js.length - 1].x) / 2} y={H - js[0].y + (k ? -11.7 : 11.9) + 1.35} className="fp-t" style={print(2.7)} fill={INK}>{short(m.title)}</text>)}
            </g>
          )
        })}
        {/* They hang inside the patch bay, not over the glass and the knobs in front of it, and not all at one height. */}
        {cables.map((c, i) => {
          const a = port(c.from, 'outputs'), b = port(c.to, 'inputs'), ya = H - a.y, yb = H - b.y, sag = Math.min(10 + Math.hypot(a.x - b.x, ya - yb) * 0.22, 11 + (i % 4) * 2.5)
          const way = `M${a.x} ${ya}C${a.x} ${ya + sag} ${b.x} ${yb + sag} ${b.x} ${yb}`, thick = lit === c.id ? 4.2 : 3
          return <g key={c.id} fill="none" strokeLinecap="round" pointerEvents="none"><path d={way} transform="translate(.5 1.7)" stroke="#000" strokeOpacity={0.22} strokeWidth={thick} /><path d={way} stroke={cableColor(c)} strokeWidth={thick} /><path d={way} transform="translate(-.2 -.7)" stroke="#fff" strokeOpacity={0.34} strokeWidth={0.6} /></g>
        })}
        {held && tip && <path d={`M${held.x} ${H - held.y}Q${(held.x + tip.x) / 2} ${Math.max(H - held.y, tip.y) + 20} ${tip.x} ${tip.y}`} fill="none" stroke={LINE[held.type]} strokeWidth={3} strokeLinecap="round" pointerEvents="none" />}
      </svg>
      <Display />
      {over && <Tip id={over} />}
      </div>
    </div>
  )
}
