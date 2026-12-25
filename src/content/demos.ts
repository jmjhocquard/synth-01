import type { Note, Pattern, Scene } from '../dsp/score.ts'
import { type Project, type ProjectPart, newProject } from '../project/schema.ts'
import { presetById } from './presets.ts'

const PC: Record<string, number> = { c: 0, 'c#': 1, db: 1, d: 2, 'd#': 3, eb: 3, e: 4, f: 5, 'f#': 6, gb: 6, g: 7, 'g#': 8, ab: 8, a: 9, 'a#': 10, bb: 10, b: 11 }
const pitch = (s: string) => {
  const m = /^([a-g][#b]?)(-?\d)$/.exec(s)
  if (!m) throw new Error(`Bad note ${s}`)
  return PC[m[1]] + 12 * (Number(m[2]) + 1)
}
/**
 * One token per event: `step:note+note/length@velocity`, with `!` for an accent and `?70` for
 * probability and `*3` for three strikes in the note's length. Times are sixteenths; `|` advances the origin by one bar.
 */
function line(src: string, length = 64, velocity = 0.72): Pattern {
  const notes: Note[] = []
  let bar = 0
  for (const t of src.split(/\s+/).filter(Boolean)) {
    if (t === '|') { bar += 16; continue }
    const m = /^([\d.]+):([a-g#b\d+-]+)(?:\/([\d.]+))?(?:@([\d.]+))?(!)?(?:\?(\d+))?(?:\*([2-8]))?$/.exec(t)
    if (!m) throw new Error(`Bad token ${t}`)
    for (const n of m[2].split('+')) notes.push({
      id: notes.length + 1, start: bar + Number(m[1]), length: Number(m[3] ?? 1), pitch: pitch(n), velocity: Number(m[4] ?? velocity), accent: !!m[5], probability: Number(m[6] ?? 100) / 100, ...(m[7] ? { repeat: Number(m[7]) } : {}),
    })
  }
  return { length, notes, lanes: [] }
}
const lane = (p: Pattern, param: string, from: number, to: number): Pattern => ({
  ...p, lanes: [...p.lanes, { param, smooth: true, values: Array.from({ length: 64 }, (_, i) => (i < p.length ? from + ((to - from) * i) / (p.length - 1) : null)) }],
})
/** Grid drums: one row per hit, `x` normal, `X` strong, `o` soft, `r` now and then, `2` to `8` a roll of that many, `-` rest, spaces ignored. */
const KIT: Record<string, number> = { kick: 60, rim: 61, snare: 62, clap: 63, low: 64, mid: 65, hat: 66, high: 67, shaker: 68, crash: 69, open: 70, bell: 71 }
function drums(rows: Record<string, string>, length = 16, pitches = KIT): Pattern {
  const notes: Note[] = []
  for (const [k, row] of Object.entries(rows)) [...row.replace(/\s/g, '')].forEach((c, i) => {
    if (c === '-' || i >= length) return
    notes.push({ id: notes.length + 1, start: i, length: 0.9, pitch: pitches[k], velocity: c === 'X' ? 0.95 : c === 'x' ? 0.74 : c === 'r' ? 0.4 : c === 'o' ? 0.42 : 0.55, accent: false, probability: c === 'r' ? 0.45 : 1, ...(/[2-8]/.test(c) ? { repeat: Number(c) } : {}) })
  })
  return { length, notes, lanes: [] }
}
/** A sound made from oscillators or noise plays one drum at whatever pitch is written. */
const hits = (rows: Record<string, string>, length = 16) => drums(rows, length, Object.fromEntries(Object.keys(rows).map((k) => [k, pitch(k)])))
const voice = (preset: string, name: string, level: number, pan: number, patterns: Pattern[], over: Record<string, number> = {}): ProjectPart => {
  const p = presetById.get(preset)!
  return { name, params: { ...p.params, ...over }, cables: p.cables.map((c) => ({ ...c })), patterns, active: 0, level, pan, mute: false, solo: false, sampleKey: null, sampleName: null }
}
const song = (name: string, notes: string, o: Partial<Project>, parts: ProjectPart[], scenes: [number, number[]][]): Project => ({
  ...newProject(name), notes, mode: 'song', loopSong: true, ...o, parts, scenes: scenes.map(([steps, patterns]): Scene => ({ steps, patterns })),
})

export interface Demo { id: string; about: string; build: () => Project }

export const DEMOS: readonly Demo[] = [
  {
    id: 'lanterns', about: 'Paper Lanterns. 92 BPM, D dorian. Electric piano, glass and a lazy kit.',
    build: () => song('Paper Lanterns', 'Original demo for SYNTH-01.', { tempo: 92, swing: 0.58, key: 2, scale: 'dorian', seed: 7 }, [
      voice('stage', 'Late stage', 0.78, -0.12, [
        line('0:f4+a4+c5+e5/5@.62 7:f4+a4+c5/1@.4 10:a4+c5+e5/4@.55 | 0:f4+a4+b4+d5/5@.6 7:f4+b4/1@.38 10:f4+a4+d5/5@.52 | 0:f4+a4+c5+d5/6@.62 10:d4+f4+a4+c5/4@.5 | 0:e4+g4+a4+d5/7@.6 8:e4+g4+a4+c#5/7@.55'),
        line('0:f4+a4+c5+e5/3@.6 3:f4+c5/1@.38 6:a4+c5+g5/3@.58 11:f4+a4+e5/4@.52 | 0:f4+a4+b4+d5/3@.6 6:g4+b4+d5+f5/4@.6 12:f4+a4+d5/3@.46 | 0:d4+f4+a4+c5/6@.6 8:f4+a4+d5+f5/5@.6 14:f4+a4/1@.4 | 0:e4+g4+a4+d5/5@.6 6:e4+g4+c#5+e5/8@.62'),
        line('0:f4+a4+c5+e5/15@.5 | 0:f4+a4+b4+d5/15@.48 | 0:f4+a4+c5+d5/15@.48 | 0:e4+g4+a4+d5/15@.46'),
        line('0:d4+f4+a4+c5+e5/28@.5', 32),
      ]),
      voice('cellar', 'Cellar door', 0.79, 0, [
        line('0:d2/3@.85 6:d2/1@.55 7:d3/1@.6 10:d2/2.5@.75 14:f2/1.5@.62 | 0:g1/3@.85 6:g1/1@.5 7:g2/1@.6 10:b1/2.5@.74 14:a1/1.5@.6 | 0:bb1/3@.85 6:bb1/1@.52 7:bb2/1@.6 10:f2/2.5@.72 14:bb1/1.5@.6 | 0:a1/3@.86 7:e2/1@.6 8:a1/2.5@.74 12:c#2/3@.66'),
        line('0:d2/14@.7 | 0:g1/14@.7 | 0:bb1/14@.7 | 0:a1/14@.7'),
        line('0:d2/24@.7', 32),
      ]),
      voice('lantern', 'Paper lantern', 0.8, 0.2, [
        line('4:a5/2@.6 6:c6/1@.5 7:d6/3@.68 12:c6/2@.52 14:a5/1.5@.5 | 2:g5/2@.56 4:a5/3@.62 9:f5/2@.5 12:d5/3@.55 | 4:f5/2@.58 6:a5/1@.5 7:c6/3@.66 11:a5/1@.44 12:bb5/3@.56 | 2:a5/2@.56 4:g5/2@.5 6:e5/5@.6 14:c#5/2@.44?70'),
        line('0:e6/2@.62 3:d6/1@.5 4:c6/2@.56 7:a5/4@.6 14:c6/1@.42 | 0:d6/2@.62 3:b5/1@.5 4:a5/2@.54 7:f5/4@.58 14:g5/1@.42 | 0:a5/2@.6 2:bb5/1@.48 4:c6/2@.58 7:d6/3@.64 11:f6/3@.66 | 0:e6/3@.62 4:d6/1@.5 6:c#6/7@.6'),
        line('8:a5/3@.42?80 | 6:d6/4@.4?70 | 8:c6/4@.42?80 | 10:e5/5@.4'),
        line('4:a5/3@.45 8:d6/3@.4 12:e6/8@.36', 32),
      ], { 'delay.mix': 0.3 }),
      voice('kit', 'Desk kit', 0.6, 0, [
        drums({ kick: 'X--- ---x --x- ----', snare: '---- X--- ---- X--o', hat: 'x-o- x-o- x-ox x-o-', shaker: '--r- --r- --r- --r-' }),
        drums({ kick: 'X--- ---x --x- ---r', snare: '---- X--o ---- X---', hat: 'xoo- xoo- x-ox xoo-', open: '---- ---- ---- --o-', rim: '---r ---- r--- ----' }),
        drums({ kick: 'X--- ---- ---- ----', hat: 'o--- o--- o--- o---' }),
        { ...drums({ kick: 'X--- ---x --x- ---- X--- ---x --x- ---- X--- ---x --x- ---- X--- ---x ---- ----', snare: '---- X--- ---- X--o ---- X--- ---- X--- ---- X--- ---- X--o ---- X--- o-ox 4---', hat: 'x-o- x-o- x-ox x-o- x-o- x-o- x-ox x-3- x-o- x-o- x-ox x-o- x-o- x-o- x--- ----', open: '---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- --x-', shaker: '--r- --r- --r- --r- --r- --r- --r- --r- --r- --r- --r- --r- --r- --r- ---- ----' }, 64) },
      ]),
    ], [[64, [2, -1, 2, -1]], [64, [0, 1, 2, 2]], [64, [0, 0, 0, 0]], [64, [1, 0, 0, 3]], [64, [1, 0, 1, 1]], [64, [2, 1, 2, -1]], [64, [0, 0, 1, 1]], [64, [1, 0, 0, 3]], [64, [2, 1, 2, 2]], [32, [3, 2, 3, -1]]]),
  },
  {
    id: 'nightbus', about: 'Night Bus. 118 BPM, A minor. Plucks, a pumping pad and four on the floor.',
    build: () => {
      const pluck = line('0:a3+e4/1@.8 2:c4/1@.5 3:e4/1@.62 5:a4/1@.7 6:e4/1@.48 8:c5/1@.78 10:a4/1@.52 11:e4/1@.6 13:c4/1@.64 14:b4/1@.55 | 0:a3+f4/1@.8 2:c4/1@.5 3:f4/1@.62 5:a4/1@.7 6:f4/1@.48 8:c5/1@.78 10:a4/1@.52 11:f4/1@.6 13:c4/1@.64 14:e5/1@.58 | 0:g3+e4/1@.8 2:c4/1@.5 3:e4/1@.62 5:g4/1@.7 6:e4/1@.48 8:c5/1@.78 10:g4/1@.52 11:e4/1@.6 13:d4/1@.64 14:g4/1@.55 | 0:g3+d4/1@.8 2:b3/1@.5 3:d4/1@.62 5:g4/1@.7 6:d4/1@.48 8:b4/1@.78 10:g4/1@.52 11:d4/1@.6 13:b3/1@.64 14:d5/1@.6')
      return song('Night Bus', 'Original demo for SYNTH-01.', { tempo: 118, swing: 0.52, key: 9, scale: 'minor', seed: 21 }, [
        voice('nightbus', 'Bus window', 0.78, 0.08, [lane(pluck, 'filter.cutoff', 0.32, 0.55), lane(pluck, 'filter.cutoff', 0.5, 0.62), lane(pluck, 'filter.cutoff', 0.56, 0.36)]),
        voice('reese', 'Slow collision', 0.92, 0, [
          line('2:a1/1.6@.8 6:a1/1.6@.7 10:a1/1.6@.8 14:a2/1.2@.62 | 2:f1/1.6@.8 6:f1/1.6@.7 10:f1/1.6@.8 14:f2/1.2@.62 | 2:c2/1.6@.8 6:c2/1.6@.7 10:c2/1.6@.8 14:g1/1.2@.62 | 2:g1/1.6@.8 6:g1/1.6@.7 10:g1/1.6@.8 13:b1/1@.6 14:g2/1.4@.66'),
          line('0:a1/15@.7 | 0:f1/15@.7 | 0:c2/15@.7 | 0:g1/15@.7'),
        ], { 'filter.cutoff': 520 }),
        voice('pump', 'Tide table', 0.72, 0, [
          line('0:a3+c4+e4+g4/15.5@.6 | 0:f3+a3+c4+e4/15.5@.6 | 0:g3+c4+d4+e4/15.5@.6 | 0:g3+b3+d4+a4/15.5@.6'),
          line('0:a3+c4+e4+b4/15.5@.66 | 0:f3+a3+c4+g4/15.5@.66 | 0:g3+c4+e4+b4/15.5@.66 | 0:g3+b3+d4+f#4/7.5@.66 8:g3+b3+d4+g4/7.5@.66'),
        ]),
        voice('kit', 'Desk kit', 0.57, 0, [
          drums({ kick: 'X--- X--- X--- X---', hat: '--x- --x- --x- --x-', shaker: 'o-oo o-oo o-oo o-oo' }),
          drums({ kick: 'X--- X--- X--- X--r', clap: '---- X--- ---- X---', open: '--x- --x- --x- --x-', hat: 'o--o o--o o--o o--o', shaker: 'o-oo o-oo o-oo o-oo', rim: '---- --r- ---r ----' }),
          drums({ hat: '--o- --o- --o- --o-', shaker: 'o-oo o-oo o-oo o-oo' }),
          { ...drums({ kick: 'X--- X--- X--- X--- X--- X--- X--- X--- X--- X--- X--- X--- X--- X-X- x-x- xxxx', snare: '---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- o--- o-o- o-ox xxXX', shaker: 'o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo' }, 64) },
        ]),
      ], [[64, [0, -1, -1, -1]], [64, [0, 1, 0, 2]], [64, [0, 0, 0, 0]], [64, [1, 0, 0, 1]], [64, [1, 0, 1, 1]], [64, [2, 1, 1, 2]], [64, [0, 1, 1, 3]], [64, [1, 0, 1, 1]], [64, [1, 0, 0, 1]], [64, [2, 1, 0, -1]]])
    },
  },
  {
    id: 'glass', about: 'Slow Glass. 66 BPM, E lydian. Choir grains, felt piano and a low sine.',
    build: () => song('Slow Glass', 'Original demo for SYNTH-01.', { tempo: 66, volume: 0.92, swing: 0.5, key: 4, scale: 'lydian', seed: 3 }, [
      voice('cloud', 'Slow glass', 0.64, 0, [
        line('0:e3+b3+g#4/30@.6 | | 0:c#3+g#3+e4/30@.6'),
        line('0:a2+e3+c#4/30@.6 | | 0:b2+f#3+d#4/30@.6'),
      ]),
      voice('cellar', 'Low sine', 0.6, 0, [line('0:e2/28@.6 | | 0:c#2/28@.6'), line('0:a1/28@.6 | | 0:b1/28@.6')], { 'oscA.wave': 0, 'mixer.sub': 0, 'filter.cutoff': 400, 'filter.env': 0, 'filter.drive': 0.2, 'env2.attack': 0.5, 'env2.release': 1.4, 'control.glide': 0.25 }),
      voice('felt', 'Felt room', 0.98, -0.1, [
        line('0:b4/6@.55 6:g#4/4@.42 10:d#5/6@.5 | 2:b4/4@.44 8:a#4/8@.46 | 0:g#4/6@.52 6:e4/4@.4 10:b4/6@.48 | 4:f#4/10@.44'),
        line('0:c#5/6@.55 6:a4/4@.42 10:e5/6@.52 | 2:d#5/4@.46 8:c#5/8@.46 | 0:d#5/6@.54 6:b4/4@.42 10:f#5/6@.5 | 4:a#4/4@.42 8:b4/8@.46'),
        line('0:e4+b4/12@.4 | 8:g#5/8@.36?80 | 0:e4+g#4/12@.4 | 8:d#5/8@.34?70'),
      ], { 'reverb.size': 0.8, 'reverb.mix': 0.42, 'delay.on': 1, 'delay.mix': 0.16 }),
      voice('shards', 'Broken bottles', 0.7, 0.25, [line('0:b4/14@.4 | 8:e5/16@.34 | | 4:g#4/12@.36'), line('4:e5/12@.36 | | 0:a#4/14@.38 | 6:d#5/10@.34')]),
    ], [[64, [0, -1, -1, -1]], [64, [0, 0, 2, -1]], [64, [1, 1, 2, 0]], [64, [0, 0, 0, -1]], [64, [1, 1, 1, 1]], [64, [0, 0, 0, 0]], [64, [1, 1, 1, -1]], [64, [0, 0, 2, 0]]]),
  },
  {
    id: 'basement', about: 'Wet Basement. 128 BPM, A phrygian. A sliding acid bass whose filter opens over the song, dub chords and a dirty kit.',
    build: () => {
      const run = line('0:a1/1@.9! 2:a1/1@.6 3:a2/1.3@.7 4:a1/1@.6 6:bb1/1@.7 7:a1/2.2@.6 9:a2/1@.8! 10:g1/1@.6 12:a1/1@.7 13:c2/1.3@.7 14:bb1/1.3@.7 15:a1/1@.6 | 0:a1/1@.9! 2:a1/1@.6 3:e2/1.3@.7 4:a1/1@.6 6:g2/1.3@.72 7:a2/1@.7 9:bb1/2.2@.8! 11:a1/1@.6 12:a1/2@.6*3 14:d2/1.3@.7 15:c2/1@.66', 32)
      const talk = line('0:a1/1@.9! 1:a2/1@.5 3:a1/1.3@.7 4:c2/1@.7 6:a1/1@.6 7:bb2/1.3@.76 8:a2/1.3@.8! 9:e2/1@.6 11:a1/1@.6 12:g1/1.3@.7 13:a1/1@.6 14:a2/2@.6*4 | 0:a1/1@.9! 2:bb1/1.3@.7 3:c2/1.3@.7 4:d2/1@.72 6:a1/1@.6 8:a1/1@.8! 9:a2/1.3@.7 10:g2/1.3@.7 11:e2/1.3@.7 12:bb1/1.3@.76 13:a1/1@.6 15:a1/1@.5', 32)
      return song('Wet Basement', 'Original demo for SYNTH-01.', { tempo: 128, swing: 0.53, key: 9, scale: 'phrygian', seed: 303 }, [
        voice('squelch', 'Wet cardboard', 0.8, 0, [lane(run, 'filter.cutoff', 0.26, 0.38), lane(talk, 'filter.cutoff', 0.4, 0.5), lane(run, 'filter.cutoff', 0.52, 0.42), lane(talk, 'filter.cutoff', 0.46, 0.62)]),
        voice('concrete', 'Concrete kit', 0.62, 0, [
          drums({ kick: 'X--- X--- X--- X---', hat: '--x- --x- --x- --xo' }),
          drums({ kick: 'X--- X--- X--- X--r', clap: '---- X--- ---- X---', open: '--x- --x- --x- --x-', hat: 'o--o o--o o--o o--2' }),
          drums({ hat: 'o-oo o-oo o-oo o-o3', rim: '---x --x- ---- x---' }),
          drums({ kick: 'X--- X--- X--- X--- X--- X--- X-x- x-xx', clap: '---- X--- ---- X--- ---- X--- ---- X-4-', open: '--x- --x- --x- --x- --x- --x- --x- ----', hat: 'o--o o--o o--o o--o o--o o--o o--o ----' }, 32),
        ]),
        voice('fogchord', 'Fog signal', 0.62, 0.06, [
          line('6:a3+c4+e4+g4/1@.7 | | 6:bb3+d4+f4+a4/1@.62 | 14:a3+c4+e4+g4/1@.5'),
          line('3:a3+c4+e4+g4/1@.7 10:a3+c4+e4+g4/1@.45 | 6:g3+bb3+d4+f4/1@.62 | 3:bb3+d4+f4+a4/1@.7 10:bb3+d4+f4+a4/1@.45 | 6:g3+bb3+d4+f4/1@.6 14:a3+c4+e4/1@.5'),
        ]),
        voice('change', 'Loose change', 0.42, -0.28, [
          line('3:e5/0.6@.5 6:a5/0.6@.4?70 11:e5/0.6@.5 14:c6/1@.42?60*2', 16),
          line('1:a5/0.6@.4 3:e5/0.6@.5 5:c6/0.6@.36?60 7:a5/0.6@.46 10:e5/0.6@.5 13:g5/0.6@.4 14:a5/2@.42?70*5', 16),
        ]),
      ], [[64, [0, -1, -1, -1]], [64, [0, 0, -1, 0]], [64, [0, 1, 0, 0]], [64, [1, 1, 0, 1]], [64, [3, 3, 1, 1]], [64, [2, 2, 1, -1]], [64, [1, 1, 1, 0]], [64, [3, 3, 1, 1]], [64, [2, 0, 0, -1]]])
    },
  },
  {
    id: 'parade', about: 'Tin Parade. 102 BPM, G minor. Every drum is patched from oscillators and noise, beside a bass that says vowels.',
    build: () => song('Tin Parade', 'Original demo for SYNTH-01.', { tempo: 102, swing: 0.56, key: 7, scale: 'minor', seed: 12 }, [
      voice('boom', 'Patched kick', 0.8, 0, [
        hits({ c3: 'X--- --x- ---x ----' }),
        hits({ c3: 'X--x --x- --x- ---- X--x ---- x-x- ----', g2: '---- ---- ---- --x- ---- --x- ---- x---' }, 32),
        hits({ c3: 'X--- ---- ---- ----' }),
      ]),
      voice('snare', 'Patched snare', 0.62, 0.04, [
        hits({ c4: '---- X--- ---- X---' }),
        hits({ c4: '---- X--o ---- X--- ---- X--- -o-- X-3-', g4: '---- ---- ---- ---- ---- ---- ---- ---x' }, 32),
        hits({ c4: '---- ---- ---- ---- ---- ---- ---- 5-6-' }, 32),
      ]),
      voice('hats', 'Patched hat', 0.5, -0.18, [
        hits({ c4: 'x-o- x-o- x-o- x-o-' }),
        hits({ c4: 'xoo- x-o3 x-oo x-o- xoo- x-oo x-2- x-o-', c5: '---- ---- ---- --x- ---- ---- ---- --x-' }, 32),
      ]),
      voice('lowtalk', 'Low talk', 0.8, 0, [
        line('0:g1/2.6@.85! 3:g1/0.8@.6 6:bb1/1.6@.72 8:c2/2.4@.76 11:bb1/1@.6 14:f1/1.6@.7 | 0:g1/2.6@.85! 3:g2/0.8@.6 6:f2/1.8@.72 8:d2/2.4@.76 11:c2/1.3@.62 12:bb1/3@.7', 32),
        line('0:eb2/2.6@.85! 3:eb2/0.8@.6 6:d2/1.6@.72 8:c2/2.4@.76 11:d2/1@.6 14:bb1/1.6@.7 | 0:c2/2.6@.85! 3:c2/0.8@.6 6:d2/1.8@.72 8:f2/3@.78 12:f#2/3@.74', 32),
        line('0:g1/14@.7 | 0:f1/6@.66 8:eb2/7@.66', 32),
      ]),
    ], [[32, [0, -1, 0, -1]], [32, [0, 0, 0, -1]], [64, [0, 0, 0, 0]], [64, [1, 1, 1, 0]], [64, [1, 1, 1, 1]], [32, [2, -1, 0, 2]], [32, [2, 2, 1, 2]], [64, [1, 1, 1, 0]], [64, [1, 1, 1, 1]], [64, [0, 0, 0, 0]], [16, [2, -1, -1, 2]]]),
  },
  {
    id: 'ferry', about: 'Ferry Timetable. 84 BPM, F major. Reed piano chords, a sliding fretless bass and a bottle for a flute.',
    build: () => song('Ferry Timetable', 'Original demo for SYNTH-01.', { tempo: 84, swing: 0.62, key: 5, scale: 'major', seed: 5 }, [
      voice('reedbox', 'Reed box', 0.74, -0.14, [
        line('0:a3+c4+e4+g4/6@.6 7:a3+c4+e4/1@.4 10:a3+c4+g4/4@.52 | 0:f3+a3+c4+e4/6@.6 7:f3+c4+e4/1@.4 10:f3+a3+d4/4@.5 | 0:f3+bb3+d4+a4/6@.62 10:f3+a3+d4+g4/4@.5 | 0:e3+bb3+d4+g4/6@.6 8:e3+bb3+c4+g4/6@.54'),
        line('0:f3+bb3+d4+a4/7@.62 10:f3+bb3+d4+g4/4@.5 | 0:e3+g3+c4+d4/7@.6 10:e3+bb3+d4/4@.5 | 0:e3+g3+c4+e4/7@.6 8:c#4+e4+g4+bb4/7@.56 | 0:f3+a3+c4+e4/7@.6 8:f3+ab3+c4+d4/7@.52'),
        line('0:a3+c4+e4+g4/30@.5', 32),
      ]),
      voice('longneck', 'Long neck', 0.76, 0.05, [
        line('0:f2/5@.82 6:c2/1.6@.6 8:f2/3@.72 12:a2/3@.66 | 0:d2/5@.82 6:a2/1.6@.6 8:d2/4.4@.72 12:db2/3@.6 | 0:g1/5@.82 6:d2/1.6@.6 8:g2/3@.72 12:f2/3@.62 | 0:c2/5@.82 6:g1/1.6@.6 8:c2/3@.72 12:e2/3@.68'),
        line('0:bb1/5@.82 6:f2/1.6@.6 8:bb1/3@.7 12:b1/3@.62 | 0:c2/5@.82 6:g2/1.6@.6 8:c2/6@.7 | 0:a1/6@.8 8:a1/3@.72 12:c#2/3@.64 | 0:d2/6@.8 8:bb1/4.4@.7 12:c2/3@.68'),
        line('0:f2/28@.7', 32),
      ]),
      voice('bottleflute', 'Green glass', 0.72, 0.16, [
        line('4:c5/2@.6 6:d5/2@.6 8:e5/5@.7 14:d5/1.6@.5 | 0:c5/3@.62 4:a4/8@.6 | 4:bb4/2@.58 6:c5/2@.58 8:d5/5@.7 14:f5/1.6@.56 | 0:e5/4@.64 5:d5/1@.5 6:c5/7@.6'),
        line('0:d5/3@.64 4:f5/3@.68 8:a5/6@.74 | 0:g5/4@.68 5:f5/1@.5 6:e5/7@.62 | 2:e5/2@.58 4:g5/3@.66 8:bb5/3@.72 12:a5/3@.62 | 0:f5/6@.66 8:f5/2@.52 10:e5/1.6@.5 12:d5/3.6@.56'),
        line('0:c5/20@.5', 32),
      ]),
      voice('kit', 'Desk kit', 0.46, 0, [
        drums({ kick: 'x--- ---- --o- ----', rim: '---- o--- ---- o---', hat: 'x--- x-o- x--- x-o-', shaker: '--r- --r- --r- --r-' }),
        drums({ kick: 'x--- ---o --o- ----', snare: '---- x--- ---- x--r', hat: 'x-o- x-o- x-o- x-2-' }),
      ]),
    ], [[64, [0, -1, -1, -1]], [64, [0, 0, 0, 0]], [64, [1, 1, 1, 0]], [64, [0, 0, 0, 1]], [64, [1, 1, 1, 1]], [64, [0, 0, -1, 1]], [64, [1, 1, 1, 1]], [64, [0, 0, 0, 0]], [32, [2, 2, 2, -1]]]),
  },
  {
    id: 'relay', about: 'Machine Room, Empty. 96 BPM. An experiment: chance picks the notes, noise moves the filters and a kit is ground to dust.',
    build: () => {
      const cells = line('0:c3+eb3+g3+bb3/15.5@.6 | 0:c3+eb3+g3+bb3/15.5@.5 | 0:ab2+c3+eb3+g3/15.5@.6 | 0:ab2+c3+eb3+g3/11@.5')
      return song('Machine Room, Empty', 'Original demo for SYNTH-01.', { tempo: 96, volume: 1, swing: 0.5, key: 0, scale: 'minor', seed: 96 }, [
        voice('relay', 'Relay room', 0.6, 0.18, [lane(cells, 'filter.cutoff', 0.3, 0.6), lane(cells, 'filter.cutoff', 0.62, 0.4), line('0:c3+g3/6@.5 | 8:c3+bb3/5@.45 | | 4:ab2+eb3/8@.45')]),
        voice('hull', 'Ship hull', 0.62, -0.06, [line('0:c2/30@.7 | | 0:ab1/30@.7'), line('0:f2/30@.7 | | 0:g1/30@.7')]),
        voice('machineshop', 'Machine shop', 0.6, -0.2, [line('0:c4/14@.6 | 8:c4/6@.5 | 0:g3/14@.6 | 4:c4/3@.5 10:c5/5@.42?70'), line('0:c4/30@.55 | | 0:eb4/30@.55')]),
        voice('grinder', 'Angle grinder', 0.4, 0.1, [line('8:c3/6@.6 | | 8:eb3/3@.55 12:c3/4@.6 |'), line('0:g3/3@.6 4:f3/3@.56 8:eb3/7@.62 | | 0:c3/2@.6*3 4:g2/11@.62 |')]),
      ], [[64, [2, -1, -1, -1]], [64, [2, 0, -1, -1]], [64, [0, 0, 0, -1]], [64, [1, 1, 0, 0]], [64, [0, 0, 1, 1]], [64, [2, 1, 1, -1]], [64, [1, 0, 0, 1]], [64, [0, 1, 0, 0]], [64, [2, 0, -1, -1]]])
    },
  },
]
