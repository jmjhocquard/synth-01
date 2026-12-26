import { type Project, emptyPattern, newProject } from '../project/schema.ts'
import { starter, voice } from './demos.ts'
import { presetById } from './presets.ts'

/** A project to begin with. None of them holds a note: Play and Record are silent until somebody writes or plays some. */
export interface Template { id: string; name: string; about: string; /** What stands ready, one line for each instrument. */ ready: string[]; build: () => Project }
/** Sound, level, place between left and right, and steps of its first pattern. */
type Seat = [preset: string, level: number, pan: number, steps: number]
function band(id: string, name: string, about: string, o: Partial<Project>, seats: Seat[]): Template {
  return {
    id, name, about, ready: seats.map(([s]) => presetById.get(s)!.name),
    build: () => {
      const parts = seats.map(([s, level, pan, steps]) => voice(s, presetById.get(s)!.name, level, pan, [emptyPattern(steps)]))
      return { ...newProject(), ...o, parts }
    },
  }
}
export const TEMPLATES: readonly Template[] = [
  { id: 'blank', name: 'Empty project', about: 'An electric piano, ready to play. Add others when you need them, up to eight.', ready: [presetById.get('stage')!.name], build: starter },
  band('club', 'Beat, bass and chords', 'For house, techno and anything with a kick on every beat. 122 BPM, patterns of two bars.', { tempo: 122, swing: 0.54, key: 5 }, [['kit', 0.7, 0, 32], ['cellar', 0.8, 0, 32], ['eleventh', 0.66, 0.08, 32], ['kite', 0.6, -0.1, 32]]),
  band('song', 'Song with a tune', 'A small band for verses and choruses. 98 BPM, patterns of four bars.', { tempo: 98, key: 9 }, [['kit', 0.66, 0, 64], ['longneck', 0.76, 0, 64], ['stage', 0.74, -0.1, 64], ['tinsoldier', 0.62, 0.12, 64]]),
  band('air', 'Slow and wide', 'Pads, voices and a soft piano, with nothing that marks a beat. 66 BPM, patterns of four bars.', { tempo: 66, key: 2, scale: 'dorian' }, [['longtide', 0.74, 0, 64], ['cloud', 0.62, 0, 64], ['felt', 0.84, -0.1, 64], ['floor', 0.66, 0, 64]]),
  band('drums', 'Four drums, one each', 'Kick, snare and hats made from oscillators and noise, every one with its own knobs. 112 BPM, patterns of one bar.', { tempo: 112 }, [['boom', 0.8, 0, 16], ['snare', 0.64, 0.04, 16], ['hats', 0.5, -0.16, 16], ['openhat', 0.48, 0.16, 16]]),
]
