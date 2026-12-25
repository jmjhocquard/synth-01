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
export const stepCount = (p: ParamDef) => (isStepped(p) ? p.max - p.min + 1 : 0)

/** Sync-mode controls reuse their travel to choose a division. */
export const divisionFromNorm = (norm: number) => Math.round(clamp(norm, 0, 1) * (DIVISIONS.length - 1))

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
  if (p.unit === 'Hz') return sanitize(p, n * (SCALE[unit] ?? 1))
  return sanitize(p, n)
}
