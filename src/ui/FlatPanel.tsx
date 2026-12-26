import type * as React from 'react'
import { useEffect, useRef, useState } from 'react'
import { host } from '../audio/host.ts'
import { BODY, MODULES, mustParam } from '../spec/instrument.ts'
import type { ParamDef, PortDef } from '../spec/types.ts'
import { formatValue, fromNorm, isStepped, toNorm } from '../spec/values.ts'
import { aloud, endGesture, setParam, setState, state, touchJack, useStore } from '../state/store.ts'
import { CABLE_COLORS } from '../patch/colors.ts'
import { DISPLAY_H, DISPLAY_W, drawDisplay } from './display.ts'
import { Turn, kind, hub } from './gesture.ts'
import { useParam, useSynced } from './parts.tsx'
import { setUi } from './ui.ts'

const H = BODY.panel.h
const MIDDLE = MODULES.find((m) => m.id === 'filter')!.y
const FX = new Set(['drive', 'phaser', 'chorus', 'delay', 'reverb'])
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
  const r = p.kind === 'knobL' ? 11 : 6.4, a = -135 + 270 * n, [x1, y1] = arc(r * 0.35, a), [x2, y2] = arc(r * 0.92, a)
  return (
    <g transform={`translate(${p.x} ${H - p.y})`} className="fp-ctl" data-tip={p.id} {...hand}>
      <title>{`${p.name}: ${formatValue(p, v, synced)}`}</title>
      {p.kind === 'fader' ? <>
        <rect x={-6.5} y={-22} width={13} height={44} fill="transparent" />
        <rect x={-0.8} y={-18} width={1.6} height={36} rx={0.8} fill="#1d1f1c" />
        <rect x={-4.7} y={17 - n * 34 - 3.4} width={9.4} height={6.8} rx={1} fill="#262625" /><rect x={-4.7} y={17 - n * 34 - 0.5} width={9.4} height={1} fill="#de5a16" />
        <text y={26.8} className="fp-t" fill={ink}>{p.label}</text>
      </> : p.kind === 'button' ? <rect x={-3.6} y={-2.6} width={7.2} height={5.2} rx={1.2} fill={v > 0.5 ? '#de5a16' : '#eae4d8'} stroke="#1d1f1c" strokeWidth={0.4} />
        : p.kind === 'switch' ? <>
          <rect x={-3} y={-5} width={6} height={10} rx={3} fill="#262625" /><circle cy={v > 0.5 ? -2 : 2} r={2.3} fill={v > 0.5 ? '#de5a16' : '#d8d5cd'} />
          <text y={13.5} className="fp-t" fill={ink}>{p.label}</text>
        </> : <>
          <circle r={r} fill="#262625" /><circle r={r * 0.68} fill={p.id === 'filter.cutoff' ? '#de5a16' : p.kind === 'selector' ? '#3e3d3b' : '#eae4d8'} />
          <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={p.id === 'filter.cutoff' ? '#fff' : '#de5a16'} strokeWidth={1.3} strokeLinecap="round" />
          <text y={p.kind === 'knobL' ? 19.4 : 13.5} className="fp-t" fill={ink}>{p.label}</text>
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
function Jack({ j, ink }: { j: PortDef; ink: string }) {
  const held = useStore((s) => s.pending === j.id && j.dir === 'out')
  return (
    <g transform={`translate(${j.x} ${H - j.y})`} className="fp-ctl" data-tip={`${j.dir}:${j.id}`} data-jack={`${j.dir}:${j.id}`} onPointerUp={(e) => drop(e, `${j.dir}:${j.id}`)} onPointerDown={(e) => {
      e.stopPropagation()
      e.currentTarget.setPointerCapture(e.pointerId)
      setState({ module: j.module, ...(j.dir === 'out' ? { probe: j.id } : {}) })
      touchJack(j.dir, j.id)
    }}>
      <title>{`${j.name}, ${j.dir === 'in' ? 'input' : 'output'}`}</title>
      <circle r={6.4} fill="transparent" /><circle r={4.6} fill={j.dir === 'out' ? ink : 'none'} stroke={held ? '#4f9a3f' : ink} strokeWidth={held ? 1.2 : 0.4} />
      <circle r={3.4} fill="#c9c7c1" /><circle r={1.8} fill="#111210" />
      <text y={9.3} className="fp-t fp-j" fill={ink}>{j.label}</text>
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
    document.fonts.load('600 34px Ronzino').then(paint, () => {})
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
        <rect width={BODY.panel.w} height={H} rx={3} fill="#e5ddcc" />
        {MODULES.map((m) => {
          const fx = FX.has(m.id), ink = fx ? '#f3ecdf' : '#151311'
          return (
            <g key={m.id}>
              <rect x={m.x} y={H - m.y - m.h} width={m.w} height={m.h} fill={fx ? '#333231' : m.y === MIDDLE ? '#cdc3af' : 'transparent'} stroke={chosen === m.id ? '#de5a16' : '#8a8374'} strokeWidth={chosen === m.id ? 1 : 0.3} onPointerDown={() => setState({ module: m.id })} />
              <text x={m.x + 4} y={H - m.y - m.h + 8.4} fontSize={6.6} fontWeight={600} fill={ink}>{m.title}</text>
              {m.params.map((p) => <Control key={p.id} p={p} ink={ink} />)}
              {[...m.inputs, ...m.outputs].map((j) => <Jack key={j.dir + j.id} j={j} ink={ink} />)}
            </g>
          )
        })}
        {cables.map((c) => {
          const a = port(c.from, 'outputs'), b = port(c.to, 'inputs'), ya = H - a.y, yb = H - b.y, sag = 10 + Math.hypot(a.x - b.x, ya - yb) * 0.22
          return <path key={c.id} d={`M${a.x} ${ya}C${a.x} ${ya + sag} ${b.x} ${yb + sag} ${b.x} ${yb}`} fill="none" stroke={CABLE_COLORS[c.color % 6]} strokeWidth={lit === c.id ? 3.4 : 2.2} strokeLinecap="round" opacity={0.92} pointerEvents="none" />
        })}
        {held && tip && <path d={`M${held.x} ${H - held.y}Q${(held.x + tip.x) / 2} ${Math.max(H - held.y, tip.y) + 20} ${tip.x} ${tip.y}`} fill="none" stroke="#4f9a3f" strokeWidth={2.2} strokeLinecap="round" pointerEvents="none" />}
      </svg>
      <Display />
      {over && <Tip id={over} />}
      </div>
    </div>
  )
}
