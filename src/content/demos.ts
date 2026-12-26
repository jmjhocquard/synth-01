import type { Pattern, Scene } from '../dsp/score.ts'
import { NOTE_NAMES, SCALES, type ScaleId } from '../music/theory.ts'
import { type Project, type ProjectPart, emptyPattern, newProject } from '../project/schema.ts'
import { drums, hits, lane, line, roots, slurred, spelled } from './notation.ts'
import { presetById } from './presets.ts'

export const voice = (preset: string, name: string, level: number, pan: number, patterns: Pattern[], over: Record<string, number> = {}): ProjectPart => {
  const p = presetById.get(preset)!
  return { name, params: { ...p.params, ...over }, cables: p.cables.map((c) => ({ ...c })), patterns, active: 0, level, pan, mute: false, solo: false, sampleKey: null, sampleName: null }
}
const NOTES = 'Written for SYNTH-01. CC BY 4.0.'
const song = (name: string, notes: string, o: Partial<Project>, parts: ProjectPart[], scenes: [number, number[]][]): Project => ({
  ...newProject(name), notes, mode: 'song', loopSong: true, ...o, parts, scenes: scenes.map(([steps, patterns]): Scene => ({ steps, patterns })),
})

/** An empty project with an electric piano to play at once. No notes: Play and Record are silent until somebody writes or plays some. */
export function starter(): Project {
  const p = newProject()
  return { ...p, parts: [voice('stage', 'Late stage piano', 0.8, 0, [emptyPattern()]), ...p.parts.slice(1)] }
}

export interface Demo {
  id: string
  style: string
  about: string
  /** What to listen for, and what is worth looking at or changing. */
  listen: string
  look: string
  /** Of a piece that is not new. Every arrangement was made for SYNTH-01. */
  after?: string
  build: () => Project
}
export const DEMO_LICENCE = 'CC BY 4.0'
/** What a card says about a song, read from the song itself. */
export function songFacts(p: Project) {
  const steps = p.scenes.reduce((n, s) => n + s.steps, 0)
  return { name: p.name, tempo: p.tempo, key: `${NOTE_NAMES[p.key]} ${SCALES[p.scale as ScaleId].name.toLowerCase()}`, seconds: Math.round((steps * 15) / p.tempo), sounds: p.parts.map((x) => x.name) }
}
/** The bars of the prelude as its five rising notes, checked against the public-domain Mutopia edition (CC0). */
const PRELUDE = `c4 e4 g4 c5 e5|c4 d4 a4 d5 f5|b3 d4 g4 d5 f5|c4 e4 g4 c5 e5|c4 e4 a4 e5 a5|c4 d4 f#4 a4 d5|b3 d4 g4 d5 g5|b3 c4 e4 g4 c5
a3 c4 e4 g4 c5|d3 a3 d4 f#4 c5|g3 b3 d4 g4 b4|g3 bb3 e4 g4 c#5|f3 a3 d4 a4 d5|f3 ab3 d4 f4 b4|e3 g3 c4 g4 c5|e3 f3 a3 c4 f4
d3 f3 a3 c4 f4|g2 d3 g3 b3 f4|c3 e3 g3 c4 e4|c3 g3 bb3 c4 e4|f2 f3 a3 c4 e4|f#2 c3 a3 c4 eb4|ab2 f3 b3 c4 d4|g2 f3 g3 b3 d4
g2 e3 g3 c4 e4|g2 d3 g3 c4 f4|g2 d3 g3 b3 f4|g2 eb3 a3 c4 f#4|g2 e3 g3 c4 g4|g2 d3 g3 c4 f4|g2 d3 g3 b3 f4|c2 c3 g3 bb3 e4`.split(/[|\n]/).map((b) => b.split(' '))
/** Eight patterns of four bars each, written from the notes of one bar and its place in the piece. */
const prelude = (bar: (n: string[], i: number) => string) => Array.from({ length: 8 }, (_, k) => line(PRELUDE.slice(k * 4, k * 4 + 4).map((n, i) => bar(n, k * 4 + i)).join(' | ')))

export const DEMOS: readonly Demo[] = [
  {
    id: 'lanterns', style: 'Lo-fi', about: 'Electric piano, glass and a lazy kit.',
    listen: 'The glass answers in the holes that the electric piano leaves, and the drummer drags a little.',
    look: 'The swing is at 58%. Pull it down in Sequence and hear the drummer sit up.',
    build: () => song('Paper Lanterns', NOTES, { tempo: 92, swing: 0.58, key: 2, scale: 'dorian', seed: 7 }, [
      voice('stage', 'Late stage piano', 0.78, -0.12, [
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
    id: 'nightbus', style: 'House', about: 'Plucks, a pumping pad and four on the floor.',
    listen: 'The pad ducks under every kick, so the whole room seems to breathe in time.',
    look: 'The plucks get brighter from scene to scene: that is the Cutoff lane under Automation.',
    build: () => {
      const pluck = line('0:a3+e4/1@.8 2:c4/1@.5 3:e4/1@.62 5:a4/1@.7 6:e4/1@.48 8:c5/1@.78 10:a4/1@.52 11:e4/1@.6 13:c4/1@.64 14:b4/1@.55 | 0:a3+f4/1@.8 2:c4/1@.5 3:f4/1@.62 5:a4/1@.7 6:f4/1@.48 8:c5/1@.78 10:a4/1@.52 11:f4/1@.6 13:c4/1@.64 14:e5/1@.58 | 0:g3+e4/1@.8 2:c4/1@.5 3:e4/1@.62 5:g4/1@.7 6:e4/1@.48 8:c5/1@.78 10:g4/1@.52 11:e4/1@.6 13:d4/1@.64 14:g4/1@.55 | 0:g3+d4/1@.8 2:b3/1@.5 3:d4/1@.62 5:g4/1@.7 6:d4/1@.48 8:b4/1@.78 10:g4/1@.52 11:d4/1@.6 13:b3/1@.64 14:d5/1@.6')
      return song('Night Bus', NOTES, { tempo: 118, volume: 0.71, swing: 0.52, key: 9, scale: 'minor', seed: 21 }, [
        voice('nightbus', 'Bus window', 0.78, 0.08, [lane(pluck, 'filter.cutoff', 0.32, 0.55), lane(pluck, 'filter.cutoff', 0.5, 0.62), lane(pluck, 'filter.cutoff', 0.56, 0.36)]),
        voice('reese', 'Slow collision bass', 0.92, 0, [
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
    id: 'glass', style: 'Ambient', about: 'Choir grains, felt piano and a low sine.',
    listen: 'Nothing marks the beat. The piano notes come late, and the choir moves under them only every two bars.',
    look: 'Solo Slow glass and move Position and Spray in Shape.',
    build: () => song('Slow Glass', NOTES, { tempo: 66, volume: 1, swing: 0.5, key: 4, scale: 'lydian', seed: 3 }, [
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
    id: 'basement', style: 'Acid', about: 'A sliding acid bass whose filter opens over the song, dub chords and a dirty kit.',
    listen: 'Two figures of two bars are all the bass ever plays. What changes is how far the filter lets them out.',
    look: 'Notes that overlap slide, accented ones bite. Change either in the piano roll.',
    build: () => {
      const run = line('0:a1/1@.9! 2:a1/1@.6 3:a2/1.3@.7 4:a1/1@.6 6:bb1/1@.7 7:a1/2.2@.6 9:a2/1@.8! 10:g1/1@.6 12:a1/1@.7 13:c2/1.3@.7 14:bb1/1.3@.7 15:a1/1@.6 | 0:a1/1@.9! 2:a1/1@.6 3:e2/1.3@.7 4:a1/1@.6 6:g2/1.3@.72 7:a2/1@.7 9:bb1/2.2@.8! 11:a1/1@.6 12:a1/2@.6*3 14:d2/1.3@.7 15:c2/1@.66', 32)
      const talk = line('0:a1/1@.9! 1:a2/1@.5 3:a1/1.3@.7 4:c2/1@.7 6:a1/1@.6 7:bb2/1.3@.76 8:a2/1.3@.8! 9:e2/1@.6 11:a1/1@.6 12:g1/1.3@.7 13:a1/1@.6 14:a2/2@.6*4 | 0:a1/1@.9! 2:bb1/1.3@.7 3:c2/1.3@.7 4:d2/1@.72 6:a1/1@.6 8:a1/1@.8! 9:a2/1.3@.7 10:g2/1.3@.7 11:e2/1.3@.7 12:bb1/1.3@.76 13:a1/1@.6 15:a1/1@.5', 32)
      return song('Wet Basement', NOTES, { tempo: 128, swing: 0.53, key: 9, scale: 'phrygian', seed: 303 }, [
        voice('squelch', 'Wet cardboard acid', 0.8, 0, [lane(run, 'filter.cutoff', 0.26, 0.38), lane(talk, 'filter.cutoff', 0.4, 0.5), lane(run, 'filter.cutoff', 0.52, 0.42), lane(talk, 'filter.cutoff', 0.46, 0.62)]),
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
        voice('change', 'Loose change clicks', 0.42, -0.28, [
          line('3:e5/0.6@.5 6:a5/0.6@.4?70 11:e5/0.6@.5 14:c6/1@.42?60*2', 16),
          line('1:a5/0.6@.4 3:e5/0.6@.5 5:c6/0.6@.36?60 7:a5/0.6@.46 10:e5/0.6@.5 13:g5/0.6@.4 14:a5/2@.42?70*5', 16),
        ]),
      ], [[64, [0, -1, -1, -1]], [64, [0, 0, -1, 0]], [64, [0, 1, 0, 0]], [64, [1, 1, 0, 1]], [64, [3, 3, 1, 1]], [64, [2, 2, 1, -1]], [64, [1, 1, 1, 0]], [64, [3, 3, 1, 1]], [64, [2, 0, 0, -1]]])
    },
  },
  {
    id: 'parade', style: 'Electro', about: 'Every drum is patched from oscillators and noise, beside a bass that says vowels.',
    listen: 'The bass opens and closes its mouth in eighth notes while the drums, all home-made, keep the parade going.',
    look: 'Choose the kick and open Patch: one sine, one envelope.',
    build: () => song('Tin Parade', NOTES, { tempo: 102, volume: 0.72, swing: 0.56, key: 7, scale: 'minor', seed: 12 }, [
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
      voice('lowtalk', 'Low talk bass', 0.8, 0, [
        line('0:g1/2.6@.85! 3:g1/0.8@.6 6:bb1/1.6@.72 8:c2/2.4@.76 11:bb1/1@.6 14:f1/1.6@.7 | 0:g1/2.6@.85! 3:g2/0.8@.6 6:f2/1.8@.72 8:d2/2.4@.76 11:c2/1.3@.62 12:bb1/3@.7', 32),
        line('0:eb2/2.6@.85! 3:eb2/0.8@.6 6:d2/1.6@.72 8:c2/2.4@.76 11:d2/1@.6 14:bb1/1.6@.7 | 0:c2/2.6@.85! 3:c2/0.8@.6 6:d2/1.8@.72 8:f2/3@.78 12:f#2/3@.74', 32),
        line('0:g1/14@.7 | 0:f1/6@.66 8:eb2/7@.66', 32),
      ]),
    ], [[32, [0, -1, 0, -1]], [32, [0, 0, 0, -1]], [64, [0, 0, 0, 0]], [64, [1, 1, 1, 0]], [64, [1, 1, 1, 1]], [32, [2, -1, 0, 2]], [32, [2, 2, 1, 2]], [64, [1, 1, 1, 0]], [64, [1, 1, 1, 1]], [64, [0, 0, 0, 0]], [16, [2, -1, -1, 2]]]),
  },
  {
    id: 'ferry', style: 'Jazz', about: 'Reed piano chords, a sliding fretless bass and a bottle for a flute.',
    listen: 'The bass slides into its notes, and the flute comes in once the piano has spoken.',
    look: 'Mute the flute and play your own line with Stay in key on.',
    build: () => song('Ferry Timetable', NOTES, { tempo: 84, swing: 0.62, key: 5, scale: 'major', seed: 5 }, [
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
    id: 'relay', style: 'Experimental', about: 'Chance picks the notes, noise moves the filters and a kit is ground to dust.',
    listen: 'No phrase comes back quite the same: soft clicks, a steel drone, and sparks from what was a drum kit.',
    look: 'Every note has a Chance. The dice fall the same way on every pass, so what you like stays.',
    build: () => {
      const cells = line('0:c3+eb3+g3+bb3/15.5@.6 | 0:c3+eb3+g3+bb3/15.5@.5 | 0:ab2+c3+eb3+g3/15.5@.6 | 0:ab2+c3+eb3+g3/11@.5')
      return song('Machine Room, Empty', NOTES, { tempo: 96, volume: 1, swing: 0.5, key: 0, scale: 'minor', seed: 96 }, [
        voice('relay', 'Relay clicks', 0.69, 0.18, [lane(cells, 'filter.cutoff', 0.3, 0.6), lane(cells, 'filter.cutoff', 0.62, 0.4), line('0:c3+g3/6@.5 | 8:c3+bb3/5@.45 | | 4:ab2+eb3/8@.45')]),
        voice('hull', 'Steel hull drone', 0.7, -0.06, [line('0:c2/30@.7 | | 0:ab1/30@.7'), line('0:f2/30@.7 | | 0:g1/30@.7')]),
        voice('machineshop', 'Machine shop', 0.69, -0.2, [line('0:c4/14@.6 | 8:c4/6@.5 | 0:g3/14@.6 | 4:c4/3@.5 10:c5/5@.42?70'), line('0:c4/30@.55 | | 0:eb4/30@.55')]),
        voice('grinder', 'Angle grinder', 0.46, 0.1, [line('8:c3/6@.6 | | 8:eb3/3@.55 12:c3/4@.6 |'), line('0:g3/3@.6 4:f3/3@.56 8:eb3/7@.62 | | 0:c3/2@.6*3 4:g2/11@.62 |')]),
      ], [[64, [2, -1, -1, -1]], [64, [2, 0, -1, -1]], [64, [0, 0, 0, -1]], [64, [1, 1, 0, 0]], [64, [0, 0, 1, 1]], [64, [2, 1, 1, -1]], [64, [1, 0, 0, 1]], [64, [0, 1, 0, 0]], [64, [2, 0, -1, -1]]])
    },
  },
  {
    id: 'coast', style: 'Synthwave', about: 'Octave bass, a string machine that never rests and a melody with the windows down.',
    listen: 'The bass never stops running. The chords change over it, and the melody takes its time.',
    look: 'The bass is one bar written on eight roots. Move a bar up or down with the arrows in Sequence.',
    build: () => {
      const run = '0:r/1.5@.86 2:r/1.4@.58 4:R/1.4@.76 6:r/1.4@.58 8:r/1.5@.82 10:r/1.4@.58 12:R/1.4@.76 14:r/1.4@.62'
      return song('Overnight Coast', NOTES, { tempo: 98, volume: 0.73, swing: 0.5, key: 2, scale: 'minor', seed: 84 }, [
        voice('vinylseat', 'Vinyl seat', 0.76, 0, [line(roots('d2 bb1 f2 c2', run)), line(roots('g1 bb1 c2 a1', run)), line('0:d2/26@.7', 32)]),
        voice('windows', 'Street of windows', 0.88, -0.08, [
          line('0:f3+a3+c4+e4/15.5@.6 | 0:f3+a3+bb3+d4/15.5@.6 | 0:f3+a3+c4+g4/15.5@.6 | 0:e3+g3+c4+d4/15.5@.6'),
          line('0:f3+g3+bb3+d4/15.5@.64 | 0:f3+bb3+c4+d4/15.5@.62 | 0:e3+g3+c4+e4/15.5@.66 | 0:e3+a3+d4+g4/7.5@.66 8:e3+g3+c#4+a4/7.5@.7'),
          line('0:f3+a3+d4+e4/28@.55', 32),
        ]),
        voice('motorway', 'Motorway sunset', 0.7, 0.1, [
          line('0:a4/2.8@.66 3:d5/2.8@.7 6:e5/1.8@.66 8:f5/5.8@.78 14:e5/1.8@.6 | 0:d5/5.8@.7 6:c5/1.8@.58 8:d5/3.8@.66 12:f4/3.6@.56 | 0:a4/2.8@.64 3:c5/2.8@.68 6:d5/1.8@.64 8:c5/5.8@.72 14:a4/1.8@.58 | 0:g4/9.5@.66 12:e4/1.8@.54 14:g4/1.8@.6'),
          line('0:bb4/2.8@.7 3:d5/2.8@.72 6:f5/1.8@.7 8:g5/5.8@.82 14:f5/1.8@.66 | 0:f5/2.8@.72 3:d5/2.8@.66 6:bb4/1.8@.6 8:d5/7@.7 | 0:e5/2.8@.7 3:g5/2.8@.78 6:e5/1.8@.66 8:c5/3.8@.66 12:d5/1.8@.64 14:e5/1.8@.68 | 0:d5/7.6@.74 8:c#5/7@.72'),
          line('8:a4/7@.5 | 8:f4/7@.46 | 8:c5/7@.52 | 8:g4/7@.46'),
          line('0:a4/20@.5', 32),
        ]),
        voice('kit', 'Desk kit', 0.54, 0, [
          drums({ kick: 'X--- ---- X--- ----', hat: 'x-o- x-o- x-o- x-o-' }),
          drums({ kick: 'X--- ---- X--- --x- X--- ---- X-x- ----', snare: '---- X--- ---- X--- ---- X--- ---- X---', hat: 'x-o- x-o- x-o- x-ox x-o- x-o- x-o- x-2-', shaker: 'ooo- ooo- ooo- ooo- ooo- ooo- ooo- ooo-' }, 32),
          drums({ kick: 'X--- ---- X--- --x- X--- ---- X-x- ---- X--- ---- X--- --x- X--- ---- ---- ----', snare: '---- X--- ---- X--- ---- X--- ---- X--- ---- X--- ---- X--- ---- X--- ---- --xX', hat: 'x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-o- x--- ---- ----', high: '---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- --xx ---- ----', mid: '---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- xx-- ----', low: '---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- ---- --x- x---' }, 64),
          drums({ kick: 'X--- ---- ---- ----', crash: 'o--- ---- ---- ----' }, 32),
        ]),
      ], [[64, [-1, 0, 2, -1]], [64, [0, 0, 2, 0]], [64, [0, 0, 0, 1]], [64, [1, 1, 1, 2]], [64, [0, 0, 0, 1]], [64, [1, 1, 1, 2]], [64, [0, 0, 2, 0]], [32, [2, 2, 3, 3]]])
    },
  },
  {
    id: 'shift', style: 'Minimal', about: 'Three short figures of 12, 10 and 16 steps that never meet the same way twice in a row.',
    listen: 'The marimba goes round every 12 steps and the glass every 10. Listen for the bar where they meet the kick again.',
    look: 'Change Steps for one instrument in Sequence: the whole piece turns against itself in a new way.',
    build: () => song('Third Shift', NOTES, { tempo: 124, volume: 0.77, swing: 0.53, key: 0, scale: 'minor', seed: 12 }, [
      voice('steps', 'Wooden steps', 1, -0.2, [
        line('0:c4/1@.7 3:g4/1@.5 5:eb4/1@.58 8:c5/1@.66 10:bb4/1@.46', 12),
        line('0:c4/1@.7 2:eb4/1@.46 3:g4/1@.56 6:f4/1@.6 8:c5/1@.66 9:g4/1@.44', 12),
        line('0:c4/1@.62 6:g4/1@.46', 12),
      ]),
      voice('elastic', 'Elastic band', 0.74, 0, [
        line('0:c2/1.4@.8 3:c2/0.9@.56 6:eb2/1.4@.7 10:c2/0.9@.6 11:bb1/1.4@.7', 16),
        line('0:c2/1.4@.8 3:c2/0.9@.56 6:eb2/1.4@.7 10:c2/0.9@.6 11:bb1/1.4@.7 | 0:ab1/1.4@.8 3:ab1/0.9@.56 6:c2/1.4@.7 10:g1/0.9@.62 11:bb1/1.4@.72 14:b1/1@.6', 32),
      ]),
      voice('icicles', 'Icicles', 0.72, 0.3, [
        line('4:g5/0.8@.72 7:c6/0.8@.62', 10),
        line('1:eb6/0.8@.6 4:g5/0.8@.72 7:c6/0.8@.64', 10),
      ]),
      voice('kit', 'Desk kit', 0.54, 0, [
        drums({ kick: 'X--- X--- X--- X---', shaker: 'o-oo o-oo o-oo o-oo' }),
        drums({ kick: 'X--- X--- X--- X---', hat: '--x- --x- --x- --x-', shaker: 'o-oo o-oo o-oo o-oo', rim: '---x --r- -x-- r---' }),
        drums({ kick: 'X--- X--- X--- X--- X--- X--- X--- X--r', clap: '---- x--- ---- x--- ---- x--- ---- x-r-', open: '--x- --x- --x- --x- --x- --x- --x- --x-', shaker: 'o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo', rim: '---x --r- -x-- r--- ---x --r- -x-- r-x-' }, 32),
        drums({ shaker: 'o-oo o-oo o-oo o-oo', rim: '---x --r- -x-- r---' }),
      ]),
    ], [[64, [2, -1, -1, -1]], [64, [0, -1, -1, 0]], [64, [0, 0, -1, 0]], [64, [0, 0, 0, 1]], [64, [1, 1, 0, 2]], [64, [1, 1, 1, 2]], [64, [1, -1, 1, 3]], [64, [0, 0, 1, 1]], [64, [1, 1, 1, 2]], [64, [0, 0, -1, 0]], [32, [2, -1, 0, -1]]]),
  },
  {
    id: 'thaw', style: 'Cinematic', about: 'Low brass, one bowed string and a plucked section that will not let go. Something large is moving.',
    listen: 'The strings pick every chord apart while the brass holds it whole. The steel hits come from far below.',
    look: 'Play Rosin yourself: overlapping keys slur, the mod wheel is yours. Mute its part first.',
    build: () => song('The Ice Gives Way', NOTES, { tempo: 78, volume: 0.8, swing: 0.5, key: 0, scale: 'minor', seed: 41 }, [
      voice('railing', 'Brass railing', 0.84, 0, [
        line('0:c3+g3+c4+eb4/15@.56 | 0:ab2+eb3+c4+eb4/15@.58 | 0:ab2+f3+c4+f4/15@.6 | 0:g2+d3+g3+b3/14@.6'),
        line('0:eb3+g3+bb3+eb4/15@.68 | 0:bb2+f3+bb3+d4/15@.68 | 0:ab2+eb3+ab3+c4/15@.7 | 0:g2+d3+g3+c4/7.6@.7 8:g2+d3+g3+b3/7@.74'),
        line('0:c3+g3+c4+eb4/26@.5', 32),
      ]),
      voice('pinched', 'Pinched string', 1, 0.22, [
        line(spelled('c4 eb4 g4 c5 | c4 eb4 ab4 c5 | c4 f4 ab4 c5 | b3 d4 g4 b4', '13243234')),
        line(spelled('bb3 eb4 g4 bb4 | bb3 d4 f4 bb4 | c4 eb4 ab4 c5 | b3 d4 g4 b4', '14243424')),
      ]),
      voice('rosin', 'Rosin', 0.76, -0.12, [
        slurred(line('0:g4/9@.62 10:ab4/2@.6 12:g4/4@.58 | 0:eb4/15@.6 | 0:f4/6@.62 6:g4/2@.6 8:ab4/6@.7 14:g4/2@.62 | 0:d4/8@.62 8:g4/8@.6')),
        slurred(line('0:bb4/6@.74 6:c5/2@.7 8:bb4/4@.72 12:g4/4@.64 | 0:f4/8@.68 8:d4/4@.6 12:f4/4@.64 | 0:eb5/8@.82 8:d5/2@.74 10:c5/6@.74 | 0:c5/8@.74 8:b4/8@.72')),
        line('0:g4/22@.5', 32),
      ]),
      voice('bulkhead', 'Bulkhead', 0.7, 0, [
        line('0:c3/6@.7 | | 0:c3/6@.62 | 12:g2/3@.55'),
        line('0:c3/6@.86 10:c3/2@.5 | 0:c3/6@.74 | 0:c3/6@.84 10:c3/2@.5 | 0:g2/6@.76 8:g2/1.6@.6 10:g2/1.6@.66 12:g2/1.6@.74 14:g2/1.6@.84'),
        line('0:c3/8@.8', 32),
      ]),
    ], [[64, [0, -1, -1, -1]], [64, [0, 0, -1, 0]], [64, [0, 0, 0, 0]], [64, [1, 1, 1, 1]], [64, [0, 0, 0, 1]], [64, [1, 1, 1, 1]], [64, [0, -1, 0, -1]], [32, [2, -1, 2, 2]]]),
  },
  {
    id: 'kerb', style: 'Drum & bass', about: 'A broken beat at 172, a growl that never holds still and small metal tongues on top.',
    listen: 'Between the snares the bass never holds still. When it stops, only chords and metal tongues are left.',
    look: 'Hold one note of the bass longer in the piano roll and hear its colour turn.',
    build: () => song('Kerb Drill', NOTES, { tempo: 172, swing: 0.52, key: 11, scale: 'minor', seed: 172 }, [
      voice('wasp', 'Wasp in a jar', 0.68, 0, [
        line('0:b1/5@.86! 6:b1/1@.6 8:d2/1.8@.72 10:b1/5@.78 | 0:b1/3@.82 4:f#1/1.8@.66 10:a1/5@.76 | 0:g1/5@.86! 6:g1/1@.6 8:b1/1.8@.72 10:g1/5@.78 | 0:a1/5@.84 6:a1/1@.6 8:c#2/1.8@.7 10:f#1/5@.8'),
        line('0:b1/2@.86! 3:b1/1@.6 5:b1/1@.66 7:d2/2@.74 10:b1/1@.7*2 12:f#2/3@.78 | 0:b1/2@.84 3:b1/1@.6 6:a1/3@.72 10:f#1/5@.8 | 0:g1/2@.86! 3:g1/1@.6 5:g1/1@.66 7:b1/2@.74 10:g1/1@.7*2 12:d2/3@.78 | 0:a1/2@.84 3:a1/1@.6 6:c#2/3@.74 10:f#1/2@.7 12:f#1/3@.8*3'),
      ]),
      voice('longtide', 'Long tide', 0.86, 0, [
        line('0:b2+f#3+a3+d4/31@.6 | | 0:g2+d3+f#3+b3/15.5@.6 | 0:a2+e3+g3+c#4/15.5@.6'),
        line('0:b2+f#3+a3+c#4/28@.5', 32),
      ]),
      voice('kalimba', 'Tin thumb', 1, 0.18, [
        line('2:f#5/2@.6 5:d5/2@.52 8:e5/2@.58 11:b4/3@.6 | 4:a4/2@.46 8:b4/5@.55 | 2:f#5/2@.6 5:d5/2@.52 8:a5/2@.66 11:f#5/3@.6 | 4:e5/2@.52 8:c#5/5@.56'),
        line('10:b5/2@.42 13:f#5/2@.36?70 | | 10:a5/2@.42 13:e5/2@.36?70 | '),
      ]),
      voice('kit', 'Desk kit', 0.54, 0, [
        drums({ kick: 'X--- ---- --X- ----', snare: '---- X--- ---- X---', hat: 'x-x- x-x- x-x- x-x-' }),
        drums({ kick: 'X--- ---- --X- ---- X--- ---- -xX- ----', snare: '---- X--o -o-- X--- ---- X--o -o-o X-o-', hat: 'x-x- x-xo x-x- x-xo x-x- x-xo x-x- x-4-', open: '---- ---- ---- ---- ---- ---- ---- --x-', rim: '--r- --r- r--- --r- --r- --r- r--- ----' }, 32),
        drums({ kick: 'X--x ---- --X- -x-- X--- ---- x-X- ----', snare: '---- X--o -o-- X--o -o-- X--o -oxo X-3X', hat: 'xox- xoxo xox- xoxo xox- xoxo xox- xo--' }, 32),
        drums({ hat: 'o-o- o-o- o-o- o-o-', rim: '--r- ---r --r- r---' }),
      ]),
    ], [[64, [-1, 0, 1, -1]], [64, [-1, 0, 0, 3]], [64, [0, 0, 0, 0]], [64, [0, 0, 0, 1]], [64, [1, 0, 1, 2]], [64, [1, 0, 0, 1]], [64, [-1, 0, 0, 3]], [64, [0, 0, 1, 1]], [64, [1, 0, 0, 2]], [64, [0, 0, 0, 1]], [32, [-1, 1, -1, -1]]]),
  },
  {
    id: 'prelude', style: 'Classical', about: 'The first prelude of the Well-Tempered Clavier on felt, glass and a pad that breathes underneath.',
    listen: 'One chord in every bar, always spelled in the same order. The tension comes from the chords alone.',
    look: 'Give any part another sound: the piece holds with a harpsichord, bells or a square wave.',
    after: 'Johann Sebastian Bach, Prelude in C major, BWV 846 (1722), public domain',
    build: () => song('Prelude in C, after Bach', 'J. S. Bach, Prelude in C major, BWV 846 (1722), public domain. Arranged for SYNTH-01. CC BY 4.0.', { tempo: 69, volume: 0.9, swing: 0.5, key: 0, scale: 'major', seed: 846, loopSong: false }, [
      voice('felt', 'Felt room', 0.86, -0.12, prelude(([a, b]) => [0, 8].map((t) => `${t}:${a}/7.6@.56 ${t + 1}:${b}/6.6@.48`).join(' '))),
      voice('lantern', 'Paper lantern', 0.74, 0.14, prelude(([, , a, b, c], i) => { const v = i > 14 && i < 24 ? 0.4 : 0.48; return [2, 5, 10, 13].map((t) => `${t}:${a}/1.2@${v} ${t + 1}:${b}/1.2@${v} ${t + 2}:${c}/1.2@${v + 0.1}`).join(' ') })),
      voice('longtide', 'Long tide', 0.64, 0, prelude((n) => `0:${n.slice(0, 3).join('+')}/15.5@.5`)),
      voice('felt', 'Felt room, the end', 0.86, 0, [
        line('0:c2/15@.56 1:c3/14@.5 2:f3/1.4@.46 3:a3/1.4@.46 4:c4/1.4@.5 5:f4/1.4@.54 6:c4/1.4@.48 7:a3/1.4@.46 8:c4/1.4@.48 9:a3/1.4@.44 10:f3/1.4@.44 11:a3/1.4@.44 12:f3/1.4@.42 13:d3/1.4@.42 14:f3/1.4@.42 15:d3/1.4@.42 | 0:c2/15@.56 1:b2/14@.5 2:g4/1.4@.46 3:b4/1.4@.48 4:d5/1.4@.52 5:f5/1.4@.56 6:d5/1.4@.5 7:b4/1.4@.46 8:d5/1.4@.48 9:b4/1.4@.44 10:g4/1.4@.42 11:b4/1.4@.42 12:d4/1.4@.4 13:f4/1.4@.4 14:e4/1.4@.38 15:d4/1.6@.36 | 0:c2+c3+e4+g4+c5/15@.46', 48),
      ]),
    ], [...Array.from({ length: 8 }, (_, i): [number, number[]] => [64, [i, i, i > 1 ? i : -1, -1]]), [48, [-1, -1, -1, 0]]]),
  },
]
