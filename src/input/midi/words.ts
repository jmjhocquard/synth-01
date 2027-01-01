import { noteName } from '../../music/theory.ts'
import { DEEDS, type Mapping, deedOf } from './config.ts'

const CONTROLLERS: Record<number, string> = { 1: 'mod wheel', 7: 'volume', 10: 'pan', 11: 'expression', 64: 'sustain pedal', 66: 'sostenuto pedal', 67: 'soft pedal', 74: 'brightness', 120: 'all sound off', 121: 'reset controllers', 123: 'all notes off' }
const SYSTEM: Record<number, string> = { 242: 'song position', 248: 'clock', 250: 'start', 251: 'continue', 252: 'stop', 254: 'active sensing', 255: 'reset' }

/** What a message says, in words. */
export function inWords(d: ArrayLike<number>): string {
  const s = d[0], a = d[1] ?? 0, b = d[2] ?? 0
  if (s >= 0xf0) return `${SYSTEM[s] ?? 'system message'}${s === 0xf2 ? `, step ${(a | (b << 7)) + 1}` : ''}`
  const what = () => {
    switch (s & 0xf0) {
      case 0x90: return b ? `note ${noteName(a)}, velocity ${b}` : `note ${noteName(a)} let go`
      case 0x80: return `note ${noteName(a)} let go`
      case 0xa0: return `pressure on ${noteName(a)}, ${b}`
      case 0xb0: return `CC ${a}${CONTROLLERS[a] ? ` (${CONTROLLERS[a]})` : ''}, ${b}`
      case 0xc0: return `program ${a + 1}`
      case 0xd0: return `aftertouch, ${a}`
      case 0xe0: return `pitch bend, ${((b << 7) | a) - 8192}`
      default: return 'unknown data'
    }
  }
  return `${what()}, channel ${(s & 15) + 1}`
}
/** The knob or button of a mapping, as short as it goes. */
export function sourceName(m: Pick<Mapping, 'source' | 'number'>): string {
  switch (m.source) {
    case 'cc': return `CC ${m.number}`
    case 'cc14': return `CC ${m.number} (14 bits)`
    case 'nrpn': return `NRPN ${m.number}`
    case 'note': return `Key ${noteName(m.number)}`
    case 'pressure': return 'Aftertouch'
    case 'bend': return 'Pitch bend'
  }
}
export const deedName = (to: string) => { const d = deedOf(to); return d ? DEEDS[d] : null }
