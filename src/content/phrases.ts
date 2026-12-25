import type { PreviewNote } from '../dsp/monitor.ts'

/** What a preview plays, in beats: a figure that suits the kind of sound, on the notes the sound was written for. */
export function phraseFor(e: { category: string; params: Record<string, number>; try: readonly number[] }, as: 'phrase' | 'note' | 'chord' = 'phrase'): { notes: PreviewNote[]; tempo: number } {
  const [root = 60] = e.try, tempo = e.category === 'Drums' ? 116 : 108, beat = 60 / tempo, notes: PreviewNote[] = []
  const add = (at: number, length: number, note: number, velocity = 0.8) => { if (note >= 0 && note < 128) notes.push({ at: at * beat, length: length * beat, note, velocity }) }
  const together = (at: number, length: number, velocity = 0.7) => { for (const n of e.try) add(at, length, n, velocity) }
  /** Slow sounds are held until they have opened up. */
  const slow = Math.min(9, Math.max(4, ((e.params['env2.attack'] ?? 0) * 2.5 + 1) / beat))
  if (as === 'note') add(0, slow > 4 ? slow : 2, root)
  else if (as === 'chord') { for (const n of e.try.length > 2 ? e.try : [root, root + 3, root + 7]) add(0, slow > 4 ? slow : 3, n, 0.7) }
  else if (e.params['arp.on'] > 0) together(0, 8, 0.8)
  else switch (e.category) {
    case 'Bass': {
      const up = e.try[1] ?? root + 7
      for (const [at, len, n, v] of [[0, 0.9, root, 0.9], [1.5, 0.4, root, 0.65], [2, 0.9, up, 0.8], [3.5, 0.4, root, 0.65], [4, 0.45, root, 0.9], [4.75, 0.2, root, 0.6], [5.5, 0.4, up, 0.75], [6, 1.7, root, 0.85]] as const) add(at, len, n, v)
      break
    }
    case 'Lead': [0, 3, 7, 5, 3, 0].forEach((by, i) => { add([0, 1, 1.5, 2.5, 3.5, 4][i], [0.95, 0.45, 0.95, 0.95, 0.45, 2][i], root + by, i === 2 ? 0.95 : 0.8) }); break
    case 'Pluck': [...e.try, ...[...e.try].reverse().slice(1)].forEach((n, i) => { add(i * 0.5, 0.45, n, i % 2 ? 0.6 : 0.85) }); break
    case 'Drums': for (let i = 0; i < 16; i++) if (i % 2 === 0 || i % 5 === 3) add(i * 0.5, 0.4, e.try[(i >> 1) % e.try.length] ?? root, i % 4 ? 0.65 : 0.95); break
    case 'Effect': e.try.forEach((n, i) => { add(i * slow * 0.75, slow * 0.7, n) }); break
    case 'Pad': case 'Texture': together(0, slow); break
    default: e.try.forEach((n, i) => { add(i * 0.5, 0.48, n, 0.65) }); together(e.try.length * 0.5, 2.5)
  }
  return { notes, tempo }
}
