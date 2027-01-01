import { host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { LETTERS, METERS } from '../dsp/score.ts'
import { FINISHES, SIGNALS } from '../spec/finish.ts'
import { mustParam, outputById } from '../spec/instrument.ts'
import { DISPLAY_H, DISPLAY_W } from '../spec/plan.ts'
import { formatValue, isStepped } from '../spec/values.ts'
import { standsAt } from '../state/engine.ts'
import { state, useStore } from '../state/store.ts'
import { drawWave } from './scope.ts'

export { DISPLAY_H, DISPLAY_W }
const INK = FINISHES.signal.onDark, DIM = '#9aa09d', OFF = '#1d2021', LINE = '#3a3f40', GLASS = '#0b0c0d'
const { yellow: TRACE, red: HOT, blue: CV, green: PITCH } = SIGNALS.onDark
/** A wave has the colour of the signal it shows, as its jack has. */
const WAVE = { audio: TRACE, cv: CV, pitch: PITCH, gate: INK }
const HOLD = 1600

/** From which level each lamp of the output meter lights, dB, from the lowest to the highest; and the levels printed beside them. */
export const METER_DB = [-48, -42, -36, -30, -24, -18, -14, -10, -6, -4, -2, 0]
export const METER_MARKS = [-36, -18, -6, 0]
const LAMP = 17, FOOT = 262
/** Top of the lamp that lights at this level, pixels from the top of the glass. */
export const lampAt = (db: number) => FOOT - (METER_DB.indexOf(db) + 1) * LAMP

/** Loads what the glass is lettered with. Until then the words stand in the letters of the system. */
export const displayFonts = () => Promise.all(['72px Segments', '56px Engraved', '600 30px Synth01 Text'].map((f) => document.fonts.load(f)))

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

/** A value as figures and the unit that belongs to them. Words have no unit. */
export const split = (t: string): [string, string] => { const m = /^([+-]?[\d./]+)\s*(%|[a-zA-Z/]+)$/.exec(t); return m ? [m[1], m[2]] : [t, ''] }

/**
 * The instrument's screen, left to right: the instrument and its sound over its wave; the control that moves, or the tempo while none does,
 * with the place in the song under it; the level of the output. Everything on it is read from the engine or the project.
 * Returns how long the value of a moved control stays up, in ms, after which it should be drawn again; 0 when none is shown.
 */
export function drawDisplay(g: CanvasRenderingContext2D): number {
  const s = state(), part = s.project.parts[s.focus], v = part.params, f = host.tele, pad = 34
  const text = (t: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', max?: number) => {
    g.font = font
    g.fillStyle = color
    g.textAlign = align
    g.fillText(t, x, y, max)
  }
  /** Figures of fourteen segments, over the ones that are not lit. Returns where they end. */
  const digits = (t: string, x: number, y: number, size: number, color: string, room: number) => {
    const up = t.toUpperCase().replace('-', '\u2212')
    g.font = `${size}px Segments, monospace`
    const wide = g.measureText(up).width, k = Math.min(size, (size * room) / wide), cells = Math.max(0, Math.floor((room - wide) / (size * 0.554)))
    // Unlit places stand before the figures, so that these end in one line whatever they are.
    const ghost = '~'.repeat(k < size ? 0 : cells) + up.replace(/[^.:]/g, '~'), font = `${k}px Segments, monospace`
    text(ghost, x, y, font, OFF)
    g.font = font
    const start = x + g.measureText(ghost).width - g.measureText(up).width
    text(up, start, y, font, color)
    return start + g.measureText(up).width
  }
  g.fillStyle = GLASS
  g.fillRect(0, 0, DISPLAY_W, DISPLAY_H)
  g.textBaseline = 'alphabetic'

  // The instrument, its sound, and its wave.
  const x0 = pad, x1 = 716, mid = 190, tall = 78
  text(LETTERS[s.focus], x0, 70, '56px Engraved, Synth01 Text, sans-serif', TRACE)
  text(part.name.toUpperCase(), x0 + 62, 70, '56px Engraved, Synth01 Text, sans-serif', INK, 'left', x1 - x0 - 62)
  g.fillStyle = LINE
  g.fillRect(x0, mid - 1, x1 - x0, 2)
  const probed = s.probe ? outputById.get(s.probe) : undefined, wave = WAVE[probed?.type ?? 'audio']
  const node = s.probe ? host.probe : host.scope, live = host.state === 'running' && f[TELE.peakL] + f[TELE.peakR] > 1e-4
  if (live || s.probe) drawWave(g, x0, mid - tall, x1 - x0, tall * 2, node, wave, 6)
  else {
    g.strokeStyle = TRACE
    g.lineWidth = 6
    g.lineJoin = 'round'
    g.beginPath()
    const form = Math.round(v['oscA.wave'])
    for (let x = x0; x <= x1; x += 2) {
      const y = mid - shape(form, v['oscA.width'], ((x - x0) / (x1 - x0)) * 2 % 1) * tall * 0.9
      if (x > x0) g.lineTo(x, y)
      else g.moveTo(x, y)
    }
    g.stroke()
  }
  if (probed) text(probed.name, x0, 288, '600 28px Synth01 Text, system-ui, sans-serif', wave, 'left', x1 - x0)

  // The control that moves, or the tempo.
  const r0 = 764, r1 = 1176, small = '600 30px Synth01 Text, system-ui, sans-serif', left = HOLD - (performance.now() - last.at), moving = left > 0 ? mustParam(last.id) : null
  const beside = synced(moving?.id ?? '', v), word = !!moving && isStepped(moving) && !beside && !!moving.options
  const [figure, unit] = moving ? split(formatValue(moving, v[moving.id], beside)) : [s.project.tempo.toFixed(1), 'BPM']
  text(moving ? moving.name : 'Tempo', r0, 62, small, moving ? INK : DIM, 'left', r1 - r0)
  if (word) text(figure, r0, 160, '64px Engraved, Synth01 Text, sans-serif', INK, 'left', r1 - r0)
  else {
    // The unit has two fifths of the height of the figures and stands clear of the last one.
    const font = '50px Engraved, Synth01 Text, sans-serif', gap = 16
    g.font = font
    const end = digits(figure, r0, 176, 128, INK, r1 - r0 - (unit ? g.measureText(unit).width + gap : 0))
    text(unit, end + gap, 176, font, INK)
  }
  // The place in the song: bar, beat and sixteenth.
  const at = f[TELE.countIn] > 0 ? -1 : f[TELE.playing] > 0 ? Math.max(0, f[TELE.pos]) : standsAt(), { bar, beat } = METERS[s.project.meter ?? '4/4']
  text(at < 0 ? 'Count' : 'Place', r0, 260, small, DIM)
  digits(at < 0 ? String(Math.ceil(f[TELE.countIn] / beat)) : `${Math.floor(at / bar) + 1}.${Math.floor((at % bar) / beat) + 1}.${Math.floor(at % beat) + 1}`, r0 + 104, 260, 58, INK, r1 - r0 - 104)

  // The level of the output, with the levels printed beside the lamps that show them.
  ;[TELE.peakL, TELE.peakR].forEach((k, c) => {
    const db = 20 * Math.log10(f[k] + 1e-6)
    METER_DB.forEach((from, i) => {
      g.fillStyle = db < from ? OFF : i > 10 ? HOT : i > 7 ? TRACE : INK
      g.fillRect(1270 + c * 42, lampAt(from), 36, LAMP - 4)
    })
    text('LR'[c], 1288 + c * 42, 290, '600 22px Synth01 Text, system-ui, sans-serif', DIM, 'center')
  })
  for (const m of METER_MARKS) {
    text(String(m).replace('-', '\u2212'), 1246, lampAt(m) + 15, '600 22px Synth01 Text, system-ui, sans-serif', DIM, 'right')
    g.fillStyle = DIM
    g.fillRect(1253, lampAt(m) + 5, 11, 3)
  }
  text('dB', 1246, 290, '600 22px Synth01 Text, system-ui, sans-serif', DIM, 'right')
  return moving ? left + 20 : 0
}
