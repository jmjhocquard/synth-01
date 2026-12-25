export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const
export const noteName = (n: number) => `${NOTE_NAMES[((n % 12) + 12) % 12]}${Math.floor(n / 12) - 1}`
/** Spoken form for screen readers. */
export const noteSpoken = (n: number) => noteName(n).replace('#', ' sharp ')

export const SCALES = {
  chromatic: { name: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  major: { name: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { name: 'Minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { name: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  phrygian: { name: 'Phrygian', steps: [0, 1, 3, 5, 7, 8, 10] },
  lydian: { name: 'Lydian', steps: [0, 2, 4, 6, 7, 9, 11] },
  mixolydian: { name: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  harmonic: { name: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  pentaMajor: { name: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  pentaMinor: { name: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  blues: { name: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  whole: { name: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
} as const
export type ScaleId = keyof typeof SCALES
export const isScale = (s: string): s is ScaleId => Object.hasOwn(SCALES, s)

export const inScale = (n: number, key: number, scale: ScaleId) =>
  (SCALES[scale].steps as readonly number[]).includes((((n - key) % 12) + 12) % 12)
/** Nearest scale tone; ties go down. */
export function snap(n: number, key: number, scale: ScaleId): number {
  for (let d = 0; d < 7; d++) {
    if (inScale(n - d, key, scale)) return n - d
    if (inScale(n + d, key, scale)) return n + d
  }
  return n
}
/** Moves by scale degrees, starting from the nearest scale tone. */
export function degree(n: number, by: number, key: number, scale: ScaleId): number {
  const steps = SCALES[scale].steps as readonly number[]
  const s = snap(n, key, scale), rel = s - key
  const oct = Math.floor(rel / 12), i = steps.indexOf(rel - oct * 12) + by
  const o = Math.floor(i / steps.length)
  return key + (oct + o) * 12 + steps[i - o * steps.length]
}

export const CHORDS = {
  off: { name: 'Single notes', degrees: [0] },
  fifth: { name: 'Fifth', degrees: [0, 4] },
  triad: { name: 'Triad', degrees: [0, 2, 4] },
  seventh: { name: 'Seventh', degrees: [0, 2, 4, 6] },
  ninth: { name: 'Ninth', degrees: [0, 2, 6, 8] },
  sus: { name: 'Suspended', degrees: [0, 3, 4] },
  open: { name: 'Open triad', degrees: [0, 4, 9] },
} as const
/** 'own' is a chord the player gave: its distances from its lowest note, the same on every key. */
export type ChordId = keyof typeof CHORDS | 'own'
export const VOICINGS = { root: 'Root position', first: 'First inversion', second: 'Second inversion', spread: 'Spread' } as const
export type VoicingId = keyof typeof VOICINGS
/** Rearranges a chord in its octaves. The notes keep their names. */
export function arranged(notes: readonly number[], how: VoicingId): number[] {
  const up = [...notes].sort((a, b) => a - b), n = how === 'first' ? 1 : how === 'second' ? 2 : 0
  if (up.length < 3) return up
  if (how === 'spread') { up[1] += 12; return up.sort((a, b) => a - b) }
  return [...up.slice(n), ...up.slice(0, n).map((x) => { while (x <= up[up.length - 1]) x += 12; return x })]
}

/** Notes one key should play. Built chords are diatonic, so they change quality with the key pressed. */
export function voicing(n: number, chord: ChordId, lock: boolean, key: number, scale: ScaleId, how: VoicingId = 'root', own: readonly number[] = [0]): number[] {
  const root = lock || (chord !== 'off' && chord !== 'own') ? snap(n, key, scale) : n
  // Six-note and chromatic scales have no thirds to stack, so chords borrow the major or minor scale.
  const s: ScaleId = SCALES[scale].steps.length === 7 ? scale : (SCALES[scale].steps as readonly number[]).includes(3) ? 'minor' : 'major'
  const out = chord === 'own' ? own.map((d) => root + d) : CHORDS[chord].degrees.map((d) => (d === 0 ? root : degree(root, d, key, s)))
  return arranged([...new Set(out)], how).filter((x) => x >= 0 && x <= 127)
}
