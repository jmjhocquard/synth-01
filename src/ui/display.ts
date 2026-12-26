import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS } from '../dsp/score.ts'
import { moduleById, mustParam, outputById } from '../spec/instrument.ts'
import { formatValue } from '../spec/values.ts'
import { state, useStore } from '../state/store.ts'
import { drawSpectrum, drawWave } from './scope.ts'

/** Size of the instrument's display in pixels, six to the millimetre. */
export const DISPLAY_W = 1032, DISPLAY_H = 384
const INK = '#f4ecda', DIM = '#a9a294', LINE = '#33322d', TRACE = '#ff8a3c', SAGE = '#9dc08f', GLASS = '#0c0d0c'
const HOLD = 1600

/** The control that moved last, wherever it was moved from: the panel, the list beside it, a MIDI knob or undo. */
let last = { id: '', at: Number.NEGATIVE_INFINITY }
export const touched = (id: string) => { last = { id, at: performance.now() } }
useStore.subscribe((s) => [s.project.parts[s.focus].params, s.focus] as const, ([now, part], [was, before]) => {
  if (part !== before) return
  const ids = Object.keys(now).filter((k) => now[k] !== was[k])
  // Loading a sound moves everything at once; that is not a control being turned.
  if (ids.length === 1) touched(ids[0])
}, { equalityFn: (a, b) => a[0] === b[0] && a[1] === b[1] })

const synced = (id: string, p: Record<string, number>) => /^(delay\.time|lfo[12]\.rate)$/.test(id) && p[`${id.split('.')[0]}.sync`] > 0.5

/** One cycle of oscillator A as it is set, shown while nothing sounds. */
function shape(wave: number, width: number, t: number): number {
  switch (wave) {
    case 0: return Math.sin(2 * Math.PI * t)
    case 1: return 1 - 4 * Math.abs(((t + 0.25) % 1) - 0.5)
    case 2: return 1 - 2 * ((t + 0.5) % 1)
    default: return t < width ? 1 : -1
  }
}

/**
 * The instrument's screen: what is playing, its waveform and spectrum, and the chosen module's settings.
 * Returns how long the value of a moved control stays up, in ms, after which it should be drawn again; 0 when none is shown.
 */
export function drawDisplay(g: CanvasRenderingContext2D): number {
  const s = state(), part = s.project.parts[s.focus], v = part.params, w = DISPLAY_W, h = DISPLAY_H, pad = 32
  const text = (t: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', max?: number) => {
    g.font = `600 ${size}px Ronzino, system-ui, sans-serif`
    g.fillStyle = color
    g.textAlign = align
    g.fillText(t, x, y, max)
  }
  g.fillStyle = GLASS
  g.fillRect(0, 0, w, h)
  g.textBaseline = 'middle'
  const left = HOLD - (performance.now() - last.at), moving = left > 0 ? mustParam(last.id) : null
  if (moving) {
    text(moving.name, pad, 50, 58, INK, 'left', w * 0.56)
    text(formatValue(moving, v[moving.id], synced(moving.id, v)), w - pad, 50, 66, TRACE, 'right', w * 0.36)
  } else {
    text(LETTERS[s.focus], pad, 50, 58, TRACE)
    text(part.name, pad + 62, 50, 58, INK, 'left', w * 0.52)
    if (s.probe) text(outputById.get(s.probe)!.name, w - pad, 50, 46, SAGE, 'right', w * 0.34)
    else {
      text(s.project.tempo.toFixed(1), w - pad, 50, 58, INK, 'right')
      const mode = mustParam('control.mode')
      text(formatValue(mode, v['control.mode']), w - pad - 172, 53, 36, DIM, 'right')
    }
  }
  // Waveform on the left, spectrum on the right.
  const x0 = pad, x1 = 664, y0 = 100, y1 = 288, mid = (y0 + y1) / 2
  g.strokeStyle = LINE
  g.lineWidth = 2
  g.beginPath()
  for (let i = 0; i <= 8; i++) { const x = x0 + ((x1 - x0) * i) / 8; g.moveTo(x, y0); g.lineTo(x, y1) }
  g.moveTo(x0, mid)
  g.lineTo(x1, mid)
  g.stroke()
  const node = s.probe ? host.probe : host.scope, live = host.state === 'running' && host.tele[TELE.peakL] + host.tele[TELE.peakR] > 1e-4
  if (live || s.probe) drawWave(g, x0, y0 + 4, x1 - x0, y1 - y0 - 8, node, TRACE, 6)
  else {
    g.strokeStyle = TRACE
    g.lineWidth = 6
    g.lineJoin = 'round'
    g.beginPath()
    for (let i = 0; i <= 316; i++) {
      const y = mid - shape(Math.round(v['oscA.wave']), v['oscA.width'], (i / 316) * 2 % 1) * (y1 - y0) * 0.4
      if (i) g.lineTo(x0 + i * 2, y)
      else g.moveTo(x0, y)
    }
    g.stroke()
  }
  g.fillStyle = LINE
  g.fillRect(720, y1 - 2, w - pad - 720, 2)
  drawSpectrum(g, 720, y0, w - pad - 720, y1 - y0 - 2, node, SAGE, 28)
  // Three settings of the chosen module, so the display answers whatever is being worked on.
  const m = moduleById.get(s.module)!, list = m.params.filter((p) => p.label).slice(0, 3)
  list.forEach((p, i) => {
    const x = pad + i * 330
    text(p.name, x, 342, 32, DIM, 'left', 178)
    g.font = '600 32px Ronzino, system-ui, sans-serif'
    text(formatValue(p, v[p.id], synced(p.id, v)), x + Math.min(178, g.measureText(p.name).width) + 14, 342, 36, INK, 'left', 300 - Math.min(178, g.measureText(p.name).width))
  })
  return moving ? left + 20 : 0
}
