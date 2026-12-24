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
