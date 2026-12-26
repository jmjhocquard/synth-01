/** The ways to play recordings, in plain words. A way is not stored: it is what the zones say, so whatever is changed by hand shows as what it is. */
import { onKeys } from './slices.ts'
import { FIRST_KEY, MAX_ZONES, type Sampling, type Source, type Zone, nextId, wholeZone } from './zone.ts'

export type WayId = 'keys' | 'shot' | 'loop' | 'slices' | 'kit' | 'side' | 'turn' | 'chance'
export interface Way { id: WayId; name: string; says: string }
export const WAYS: readonly Way[] = [
  { id: 'keys', name: 'One sound over the keys', says: 'Every key plays the sound at its own pitch, for as long as it is held.' },
  { id: 'shot', name: 'One shot', says: 'A short press plays the sound to its end.' },
  { id: 'loop', name: 'Loop', says: 'A stretch goes round for as long as a key is held.' },
  { id: 'slices', name: 'Slices on keys', says: 'The recording is cut into pieces, and each has a key of its own.' },
  { id: 'kit', name: 'Kit', says: 'Every recording has a key of its own and plays to its end.' },
  { id: 'side', name: 'Side by side', says: 'Several recordings share the keyboard, and each plays the keys nearest to its root note.' },
  { id: 'turn', name: 'By turns', says: 'Every press plays the next one in the list, whichever the key.' },
  { id: 'chance', name: 'By chance', says: 'Every press plays one of them by chance. A song and its export draw the same ones.' },
]
const everywhere = (z: Zone) => z.lo === 0 && z.hi === 127
const recordings = (s: Sampling) => new Set(s.zones.map((z) => z.key)).size

/** Which way the zones play, or null for an arrangement of the player's own. */
export function wayOf(s: Sampling): WayId | null {
  const { zones } = s, one = zones[0]
  if (zones.length === 1) return everywhere(one) ? (one.loop ? 'loop' : one.whole ? 'shot' : 'keys') : null
  if (zones.every((z) => everywhere(z) && !z.force)) return s.pick
  const apart = zones.every((z) => z.lo === z.hi) && new Set(zones.map((z) => z.lo)).size === zones.length
  if (recordings(s) === 1) return apart ? 'slices' : null
  if (apart && zones.every((z) => z.whole && z.root === z.lo)) return 'kit'
  return zones.every((z) => !z.force) && same(zones, besides(zones)) ? 'side' : null
}
const same = (a: readonly Zone[], b: readonly Zone[]) => a.every((z, i) => z.lo === b[i].lo && z.hi === b[i].hi)
/** Shares the keyboard out by root notes: the border between two lies half way. */
function besides(zones: readonly Zone[]): Zone[] {
  const by = [...zones].sort((a, b) => a.root - b.root), half = (a: Zone, b: Zone) => Math.floor((a.root + b.root) / 2)
  return zones.map((z) => { const i = by.indexOf(z); return { ...z, lo: i ? half(by[i - 1], z) + 1 : 0, hi: i < by.length - 1 ? half(z, by[i + 1]) : 127 } })
}
/** Why a way cannot be chosen for these zones, in words, or nothing. */
export function whyNot(s: Sampling, to: WayId): string {
  if ((to === 'kit' || to === 'side') && recordings(s) < 2) return 'It needs two recordings or more. Add one first.'
  if (to === 'side' && new Set(s.zones.map((z) => z.root)).size < s.zones.length) return 'Give every recording a root note of its own first.'
  return ''
}
/** Played to its end by every press: a loop would keep it from getting there. */
const struckOnce = ({ force: _f, loop: _l, ...z }: Zone): Zone => ({ ...z, whole: true })
/** A piece of the middle to go round in, as a beginning. */
const middle = (z: Zone) => ({ from: Math.round(z.from + (z.to - z.from) * 0.4), to: Math.round(z.from + (z.to - z.from) * 0.9), fade: 0.02, way: 'round' as const })
/**
 * The zones as a way needs them. Ways with one sound keep the chosen one, and where it was a slice, all the slices of its recording as one again.
 * `slices` is asked for zones when a way needs several and there is only one.
 */
export function goWay(s: Sampling, to: WayId, chosen: number, slices: (z: Zone) => Zone[]): Sampling {
  const at = s.zones.find((z) => z.id === chosen) ?? s.zones[0], { force: _force, loop, ...bare } = at
  if (to === 'keys' || to === 'shot' || to === 'loop') {
    const alike = s.zones.filter((z) => z.key === at.key), many = s.zones.length > 1, from = Math.min(...alike.map((z) => z.from)), end = Math.max(...alike.map((z) => z.to))
    const one: Zone = { ...bare, lo: 0, hi: 127, ...(many ? { from, to: end, root: 60, name: at.name.replace(/^Slice \d+$/, 'Sound') } : {}), whole: to === 'shot' }
    return { pick: 'turn', zones: [to === 'loop' ? { ...one, loop: loop ?? middle(one) } : one] }
  }
  if (to === 'side') return { pick: 'turn', zones: besides(s.zones.map(({ force: _f, ...z }) => z)) }
  const zones = s.zones.length > 1 ? s.zones : slices(at)
  if (to === 'turn' || to === 'chance') return { pick: to, zones: zones.map(({ force: _f, ...z }) => ({ ...z, lo: 0, hi: 127, root: 60 })) }
  if (to === 'kit') return { pick: 'turn', zones: onKeys(zones).map(struckOnce) }
  // Slices of one recording: those of the chosen one, when there are others.
  const mine = zones.filter((z) => z.key === at.key)
  return { pick: 'turn', zones: onKeys(mine.length > 1 ? mine : slices(at)).map(struckOnce) }
}
/** The zones with one more recording, played the way the others are. Beside a single sound it makes a kit of two. Null when there are as many as fit. */
export function withMore(s: Sampling, more: Source): { to: Sampling; id: number } | null {
  if (s.zones.length >= MAX_ZONES) return null
  const way = wayOf(s), id = nextId(s.zones), z = wholeZone(more, { id }), zones = [...s.zones, z]
  if (way === 'turn' || way === 'chance') return { id, to: { ...s, zones } }
  if (way === 'side') return { id, to: goWay({ ...s, zones: [...s.zones, { ...z, root: Math.min(127, Math.max(...s.zones.map((x) => x.root)) + 7) }] }, 'side', id, () => []) }
  if (way && s.zones.length === 1) return { id, to: { pick: 'turn', zones: onKeys(zones.map(({ loop: _l, force: _f, ...x }) => ({ ...x, whole: true }))) } }
  // The keys that are taken stay as they are, and the new one gets the first free key after them.
  const last = Math.max(FIRST_KEY - 1, ...s.zones.map((x) => x.hi)), free = Array.from({ length: 128 }, (_, i) => (last + 1 + i) % 128).find((n) => !s.zones.some((x) => n >= x.lo && n <= x.hi)) ?? FIRST_KEY
  return { id, to: { ...s, zones: [...s.zones, { ...z, lo: free, hi: free, root: free, whole: true }] } }
}
/** The same place on the keys with another recording: what belonged to the old sound goes. */
export function swap(z: Zone, by: Source): Zone {
  const { loop: _loop, ...rest } = z
  return { ...rest, key: by.key, name: by.name.slice(0, 80), from: 0, to: by.frames, fadeIn: 0, fadeOut: 0 }
}
