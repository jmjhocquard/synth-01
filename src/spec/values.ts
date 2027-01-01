import { DIVISIONS } from './instrument.ts'
import type { ParamDef } from './types.ts'

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

/** Real value to control travel, 0..1. */
export function toNorm(p: ParamDef, value: number): number {
  const v = clamp(value, p.min, p.max)
  if (p.curve === 'exp') return Math.log(v / p.min) / Math.log(p.max / p.min)
  return (v - p.min) / (p.max - p.min)
}

/** Control travel to real value. Stepped parameters snap. */
export function fromNorm(p: ParamDef, norm: number): number {
  const n = clamp(norm, 0, 1)
  if (p.curve === 'exp') return p.min * (p.max / p.min) ** n
  const v = p.min + n * (p.max - p.min)
  return p.curve === 'lin' ? v : Math.round(v) + 0
}

export function sanitize(p: ParamDef, value: number): number {
  if (!Number.isFinite(value)) return p.def
  const v = clamp(value, p.min, p.max)
  // Rounding up to zero gives -0, which a saved file cannot hold; adding 0 makes it plain 0.
  return (p.curve === 'int' || p.curve === 'enum' ? Math.round(v) : v) + 0
}

export const isStepped = (p: ParamDef) => p.curve === 'int' || p.curve === 'enum'

/** Sync-mode controls reuse their travel to choose a division. */
export const divisionFromNorm = (norm: number) => Math.round(clamp(norm, 0, 1) * (DIVISIONS.length - 1))

/** What a fader all the way up adds to an instrument, and to the whole mix. The sound engine squares the way of the fader and multiplies by this. */
export const FADER_TOP = 1.25, MASTER_TOP = 1.4
/** The way of a fader as what it does to the level: `−1.9 dB`, or `Off` at its foot. */
export function decibels(way: number, top: number): string {
  const db = 20 * Math.log10(way * way * top)
  return way < 0.005 ? 'Off' : `${db < -0.05 ? '−' : db > 0.05 ? '+' : ''}${Math.abs(db).toFixed(Math.abs(db) < 9.95 ? 1 : 0)} dB`
}
export function formatValue(p: ParamDef, value: number, synced = false): string {
  if (synced) return DIVISIONS[divisionFromNorm(toNorm(p, value))] ?? ''
  if (p.options) return p.options[Math.round(value) - p.min] ?? String(value)
  switch (p.unit) {
    case 'Hz':
      return value >= 1000 ? `${(value / 1000).toFixed(value >= 10000 ? 1 : 2)} kHz` : `${value < 10 ? value.toFixed(2) : Math.round(value)} Hz`
    case 's':
      return value < 1 ? `${value < 0.01 ? (value * 1000).toFixed(1) : Math.round(value * 1000)} ms` : `${value.toFixed(2)} s`
    case '%':
      return `${Math.round(value * 100)}%`
    case 'st':
      return `${value > 0 ? '+' : ''}${value} st`
    case 'ct':
      return `${value > 0 ? '+' : ''}${value.toFixed(1)} ct`
    case 'oct':
      return `${value} oct`
    case 'grains/s':
      return `${value.toFixed(value < 10 ? 1 : 0)} /s`
    case 'bpm':
      return `${value.toFixed(1)} BPM`
    default:
      return String(value)
  }
}

/**
 * The next value up or down that is worth hearing, for buttons with a plus and a minus: one per cent, one semitone, one cent, one division,
 * and about two per cent of a frequency or a time, on round numbers.
 */
export function nudge(p: ParamDef, value: number, by: 1 | -1, synced = false): number {
  if (synced) return fromNorm(p, clamp(divisionFromNorm(toNorm(p, value)) + by, 0, DIVISIONS.length - 1) / (DIVISIONS.length - 1))
  if (isStepped(p)) return clamp(Math.round(value) + by, p.min, p.max)
  const grid = (g: number, steps = 1) => Number(clamp(((by > 0 ? Math.floor(value / g + 1e-6) : Math.ceil(value / g - 1e-6)) + by * steps) * g, p.min, p.max).toPrecision(9))
  // From the figure that is shown, which may be rounded: a press always shows the next one.
  if (p.unit === '%' || p.unit === 'ct') { const g = p.unit === '%' ? 0.01 : 1; return Number(clamp((Math.round(value / g) + by) * g, p.min, p.max).toPrecision(9)) }
  // Two figures say most of what is heard. Where the display shows fewer, the step grows until it can be read there.
  const unit = 10 ** (Math.floor(Math.log10(Math.abs(value) || (p.max - p.min) / 100)) - 1), now = formatValue(p, value)
  for (const k of [0.2, 0.5, 1, 2, 5, 10]) for (const steps of [1, 2]) { const v = grid(unit * k, steps); if (Math.abs(v - value) > Math.abs(value) * 0.009 && formatValue(p, v) !== now) return v }
  return by > 0 ? p.max : p.min
}

const SCALE: Record<string, number> = { khz: 1000, k: 1000, hz: 1, ms: 0.001, s: 1, sec: 1, '%': 0.01 }
/**
 * Reads what someone typed for a control: "2.4k", "350 ms", "60%", "-7", "Saw", "1/8". A bare number means what the control shows:
 * per cent where it shows per cent, milliseconds or seconds as it reads now. Null when it makes no sense.
 */
export function parseValue(p: ParamDef, typed: string, now: number, synced = false): number | null {
  const t = typed.trim().toLowerCase().replace(',', '.').replace('\u2212', '-')
  if (!t) return null
  const pick = (list: readonly string[]) => {
    const i = list.findIndex((o) => o.toLowerCase() === t)
    return i >= 0 ? i : list.findIndex((o) => o.toLowerCase().startsWith(t))
  }
  if (synced) {
    const i = pick(DIVISIONS)
    return i < 0 ? null : fromNorm(p, i / (DIVISIONS.length - 1))
  }
  if (p.options) {
    const i = pick(p.options)
    return i < 0 ? null : p.min + i
  }
  const m = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*([a-z%/]*)$/.exec(t)
  if (!m) return null
  const n = Number(m[1]), unit = m[2]
  if (p.unit === '%') return sanitize(p, n / 100)
  if (p.unit === 's') return sanitize(p, n * (SCALE[unit] ?? (unit ? 1 : now < 1 ? 0.001 : 1)))
  // "2.4" where hertz start at 20 can only mean kilohertz, and a phone's number pad has no k.
  if (p.unit === 'Hz') return sanitize(p, n * (SCALE[unit] ?? (n > 0 && n < p.min && n * 1000 <= p.max ? 1000 : 1)))
  return sanitize(p, n)
}
