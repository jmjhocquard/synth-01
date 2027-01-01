import { FINISHES, SIGNALS } from '../../../src/spec/finish.ts'

/** What the page shows on the display of the instrument. */
export interface Glass { name: string; label: string; value: string; unit: string; /** How far the filter is open, 0 to 1. */ open: number; /** Where the wave stands, in cycles. */ phase: number; level: number }

const { yellow } = SIGNALS.onDark, INK = FINISHES.signal.onDark, DIM = '#9aa09d', OFF = '#1d2021', LINE = '#3a3f40'
const HARMONICS = 40
/**
 * A sawtooth as the filter lets it through: every overtone above the cutoff grows weaker by 24 dB an octave. So the wave on the glass
 * is the one this knob would really leave.
 */
function wave(x: number, open: number): number {
  const cut = 1.2 * 30 ** open
  let s = 0
  for (let n = 1; n <= HARMONICS; n++) s += Math.sin(2 * Math.PI * n * x) / n / Math.sqrt(1 + (n / cut) ** 8)
  return (s * 2) / Math.PI
}
/** Draws the glass. The sizes are parts of its own, so the model decides how fine it is. */
export function draw(g: CanvasRenderingContext2D, d: Glass) {
  const { width: w, height: h } = g.canvas, u = h / 300
  g.setTransform(u, 0, 0, u, 0, 0)
  const W = w / u, text = (t: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left') => { g.font = font; g.fillStyle = color; g.textAlign = align; g.fillText(t, x, y) }
  g.fillStyle = '#0b0c0d'
  g.fillRect(0, 0, W, 300)
  g.textBaseline = 'alphabetic'
  const x0 = 34, x1 = W * 0.514, mid = 190
  text('A', x0, 70, '56px Engraved', yellow)
  text(d.name.toUpperCase(), x0 + 62, 70, '56px Engraved', INK)
  g.fillStyle = LINE
  g.fillRect(x0, mid - 1, x1 - x0, 2)
  g.strokeStyle = yellow
  g.lineWidth = 6
  g.lineJoin = 'round'
  g.beginPath()
  for (let x = x0; x <= x1; x += 3) g.lineTo(x, mid - wave(((x - x0) / (x1 - x0)) * 2.5 + d.phase, d.open) * 66)
  g.stroke()
  const r0 = W * 0.549, r1 = W * 0.845
  text(d.label, r0, 62, "600 30px 'Synth01 Text', sans-serif", DIM)
  g.font = '150px Segments'
  const cell = g.measureText('8').width, end = r1 - 90
  text('~~~~', end, 190, '150px Segments', OFF, 'right')
  text(d.value, end, 190, '150px Segments', INK, 'right')
  if (cell) text(d.unit, end + 16, 190, '50px Engraved', INK)
  for (let c = 0; c < 2; c++) for (let i = 0; i < 12; i++) {
    g.fillStyle = (i + 0.5) / 12 > d.level * (c ? 0.94 : 1) ? OFF : i > 10 ? SIGNALS.onDark.red : i > 7 ? yellow : INK
    g.fillRect(W * 0.912 + c * 42, 262 - (i + 1) * 17, 36, 13)
  }
}
/** Loads what the glass is lettered with. */
export const letters = () => Promise.all(['56px Engraved', '150px Segments', "600 30px 'Synth01 Text'"].map((f) => document.fonts.load(f)))
