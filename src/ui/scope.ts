import { host } from '../audio/host.ts'

export interface ScopeStyle { ink: string; dim: string; trace: string; bg: string; font: string }
const wave = new Float32Array(4096)
const bins = new Uint8Array(2048)
/** How many samples of the sound the wave shows at once. */
export const SPAN = 1536

/** Draws the live waveform, triggered on a rising zero crossing so periodic sounds stand still. */
export function drawWave(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, node: AnalyserNode | null, color: string, line = 2): number {
  let peak = 0
  g.strokeStyle = color
  g.lineWidth = line
  g.lineJoin = 'round'
  g.beginPath()
  if (!node || host.state !== 'running') {
    g.moveTo(x, y + h / 2)
    g.lineTo(x + w, y + h / 2)
    g.stroke()
    return 0
  }
  node.getFloatTimeDomainData(wave)
  const span = SPAN
  let start = 0, best = 0
  for (let i = 1; i < wave.length - span; i++) {
    if (wave[i - 1] < 0 && wave[i] >= 0) {
      const slope = wave[Math.min(wave.length - 1, i + 6)]
      if (slope > best * 1.05) { best = slope; start = i }
    }
  }
  for (let i = 0; i < span; i++) peak = Math.max(peak, Math.abs(wave[start + i]))
  const gain = 0.92 / Math.max(0.12, peak)
  for (let i = 0; i <= w; i += 2) {
    const v = wave[start + Math.floor((i / w) * (span - 1))]
    const py = y + h / 2 - v * gain * (h / 2)
    if (i) g.lineTo(x + i, py)
    else g.moveTo(x, py)
  }
  g.stroke()
  return peak
}

/** Log-frequency spectrum, 30 Hz to 18 kHz, -90 to -10 dB. */
export function drawSpectrum(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, node: AnalyserNode | null, color: string, bars = 48) {
  if (!node || host.state !== 'running') return
  node.minDecibels = -90
  node.maxDecibels = -10
  node.getByteFrequencyData(bins)
  const hz = host.rate / 2 / bins.length
  g.fillStyle = color
  for (let b = 0; b < bars; b++) {
    const lo = 30 * 600 ** (b / bars), hi = 30 * 600 ** ((b + 1) / bars)
    let m = 0
    for (let i = Math.max(1, Math.floor(lo / hz)); i <= Math.min(bins.length - 1, Math.ceil(hi / hz)); i++) m = Math.max(m, bins[i])
    const bh = Math.max(1, (m / 255) * h)
    g.fillRect(x + (b * w) / bars, y + h - bh, w / bars - Math.max(1, w / bars / 4), bh)
  }
}
