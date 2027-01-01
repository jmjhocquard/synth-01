import type { MidiConfig } from '../../input/midi/config.ts'
import { inWords } from '../../input/midi/words.ts'

export type Kind = 'notes' | 'controls' | 'other'
/** A message taken apart for the columns of a display. */
export interface Said { kind: Kind; /** 1 to 16, or empty for what concerns the whole device. */ channel: string; what: string; value: string }
export function said(bytes: readonly number[]): Said {
  const s = bytes[0], voice = s < 0xf0, all = inWords(bytes), text = voice ? all.slice(0, all.lastIndexOf(', channel ')) : all, cut = text.indexOf(', '), high = s & 0xf0
  const what = (cut < 0 ? text : text.slice(0, cut)).replace(' let go', ''), value = cut < 0 ? (text.endsWith(' let go') ? 'let go' : '') : text.slice(cut + 2).replace('velocity ', '')
  return { kind: high === 0x80 || high === 0x90 || high === 0xa0 ? 'notes' : high === 0xb0 || high === 0xd0 || high === 0xe0 ? 'controls' : 'other', channel: voice ? `${(s & 15) + 1}` : '', what: what[0].toUpperCase() + what.slice(1), value }
}
/**
 * What is heard of a key struck with `raw`, 0 to 1: the line drawn in the window. The engine has the same rule in input/midi/interpret.ts, and
 * tests/unit/midi-said.test.ts holds the two together.
 */
export function heard(v: MidiConfig['velocity'], raw: number): number {
  const x = v.curve === 'fixed' ? v.fixed / 127 : v.lo === 1 && v.hi === 127 ? raw / 127 : Math.max(0, Math.min(1, (raw - v.lo) / (v.hi - v.lo)))
  return Math.max(0.02, v.curve === 'soft' ? Math.sqrt(x) : v.curve === 'hard' ? x * x : v.curve === 'own' ? x ** v.gamma : x)
}
