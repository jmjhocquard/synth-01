import type { Pattern } from '../dsp/score.ts'
import type { ScaleId } from '../music/theory.ts'
import { drums, lane, line, roots, spelled } from './notation.ts'

/** One figure of two to four bars in the manner of a genre, with a sound that suits it. Written for SYNTH-01. */
export interface Figure { id: string; name: string; genre: string; about: string; sound: string; tempo: number; swing?: number; key: number; scale: ScaleId; pattern: Pattern }
const bars = (n: number) => n * 16

export const FIGURES: readonly Figure[] = [
  { id: 'acid', name: 'Bite and slide', genre: 'Acid', about: 'Long notes slide into the next, accents bite.', sound: 'squelch', tempo: 126, key: 9, scale: 'minor',
    pattern: line('0:a1/1@.9! 2:a1/1@.6 3:a2/1.3@.7 4:g2/1@.6 6:a1/1@.62 7:c2/1.3@.7 8:a1/1@.8! 10:e2/1.3@.7 11:d2/1.3@.68 12:a1/1@.6 14:g1/1.3@.72 15:a1/1@.6 | 0:a1/1@.9! 2:a2/1@.6 3:a1/1.3@.7 4:c2/1.3@.7 5:d2/1@.66 7:e2/1.3@.72 8:g2/1.3@.8! 9:e2/1@.6 11:a1/1@.62 12:a1/1@.7 13:a2/1@.56 14:g2/1.3@.7 15:e2/1@.6', bars(2)) },
  { id: 'hypnotic', name: 'Seven against sixteen', genre: 'Techno', about: 'A figure of seven steps that falls differently in every bar.', sound: 'conveyor', tempo: 132, key: 0, scale: 'phrygian',
    pattern: { ...line('0:c2/6.5@.7', 7), length: 7 } },
  { id: 'offbeat', name: 'Behind the kick', genre: 'Techno', about: 'The bass stays out of the way of every beat.', sound: 'girder', tempo: 130, key: 5, scale: 'phrygian',
    pattern: line('2:f1/1@.8 3:f1/0.8@.5 6:f1/1@.8 7:ab1/0.8@.56 10:f1/1@.8 11:f1/0.8@.5 14:eb1/1@.76 15:f1/0.8@.5 | 2:f1/1@.8 3:f1/0.8@.5 6:f1/1@.8 7:c2/0.8@.56 10:f1/1@.8 11:gb1/0.8@.52 14:gb1/1@.76 15:f1/0.8@.5', bars(2)) },
  { id: 'neon', name: 'Neon stairs', genre: 'Synthwave', about: 'Four chords spelled in eighth notes.', sound: 'nightbus', tempo: 100, key: 9, scale: 'minor',
    pattern: line(spelled('a3 c4 e4 a4 | f3 a3 c4 f4 | c4 e4 g4 c5 | g3 b3 d4 g4', '12342343')) },
  { id: 'coastroad', name: 'Coast road bass', genre: 'Italo disco', about: 'Octaves, one bar on each of four roots.', sound: 'vinylseat', tempo: 116, key: 9, scale: 'minor',
    pattern: line(roots('a1 f1 c2 g1', '0:r/1.4@.84 2:R/1.4@.72 4:r/1.4@.7 6:R/1.4@.76 8:r/1.4@.8 10:R/1.4@.72 12:r/1.4@.7 14:R/1.4@.78')) },
  { id: 'tides', name: 'Four slow tides', genre: 'Ambient', about: 'Chords that share all notes but one or two.', sound: 'longtide', tempo: 70, key: 2, scale: 'dorian',
    pattern: line('0:d3+a3+c4+e4/16@.6 | 0:g2+b3+d4+e4/16@.6 | 0:c3+g3+b3+e4/16@.6 | 0:a2+g3+c4+e4/16@.6') },
  { id: 'robot', name: 'Robot handshake', genre: 'Electro', about: 'Stiff, short and full of holes.', sound: 'traffic', tempo: 118, key: 7, scale: 'minor',
    pattern: line('0:g1/0.8@.9 3:g1/0.8@.7 5:g2/0.6@.6 6:g1/0.8@.72 10:bb1/0.8@.74 11:c2/0.8@.7 14:g1/0.8@.66 | 0:g1/0.8@.9 3:g1/0.8@.7 6:f1/0.8@.72 8:f2/0.6@.62 10:f1/0.8@.7 12:d2/0.8@.74 14:f1/0.8@.7 15:f#1/0.8@.66', bars(2)) },
  { id: 'saturday', name: 'Saturday chords', genre: 'House', about: 'Minor sevenths just off the beat.', sound: 'eleventh', tempo: 122, swing: 0.55, key: 5, scale: 'minor',
    pattern: line('0:f3+ab3+c4+eb4/1@.7 3:f3+ab3+c4+eb4/1.4@.62 6:f3+ab3+c4+eb4/1@.7 11:f3+ab3+c4+eb4/1.6@.6 | 0:f3+ab3+c4+eb4/1@.7 3:f3+ab3+c4+eb4/1.4@.62 6:f3+ab3+c4+eb4/1@.7 11:ab3+c4+eb4+g4/2.6@.64 | 0:db3+f3+ab3+c4/1@.7 3:db3+f3+ab3+c4/1.4@.62 6:db3+f3+ab3+c4/1@.7 11:db3+f3+ab3+c4/1.6@.6 | 0:eb3+g3+bb3+db4/1@.7 3:eb3+g3+bb3+db4/1.4@.62 6:eb3+g3+bb3+db4/1@.7 11:e3+g3+bb3+c4/2.6@.66') },
  { id: 'haze', name: 'Two chords in the haze', genre: 'Shoegaze', about: 'Leave both ringing until the edges go.', sound: 'blanket', tempo: 84, key: 4, scale: 'major',
    pattern: line('0:e3+b3+d#4+g#4/31@.7 | | 0:c#3+b3+e4+g#4/16@.7 | 0:a2+b3+c#4+e4/16@.72') },
  { id: 'press', name: 'Press line', genre: 'Industrial', about: 'Straight sixteenths with the weight in the wrong place.', sound: 'steelcap', tempo: 112, key: 4, scale: 'phrygian',
    pattern: line('0:e2/0.7@.7 1:e2/0.7@.5 2:e2/0.7@.5 3:e2/0.7@.92! 4:e2/0.7@.6 5:e2/0.7@.5 6:f2/0.7@.92! 7:e2/0.7@.5 8:e2/0.7@.7 9:e2/0.7@.5 10:e2/0.7@.5 11:e2/0.7@.92! 12:d2/0.7@.7 13:d2/0.7@.5 14:f2/0.7@.92! 15:f2/0.7@.6', 16) },
  { id: 'dice', name: 'Loaded dice', genre: 'IDM', about: 'Chance decides which notes play, the same way each time round.', sound: 'smalltalk', tempo: 140, key: 1, scale: 'minor',
    pattern: line('0:c#4/1@.8 1:e4/0.6@.5?60 3:g#4/1@.7?80 4:c#4/0.6@.5?40*3 6:b3/1@.7 7:e4/0.6@.5?70 9:d#4/1@.7?80 10:g#3/1@.66 12:c#4/1.6@.76*4 14:f#4/0.6@.6?60 15:e4/0.6@.5?50 | 0:a3/1@.8 2:c#4/1@.6?70 3:e4/0.6@.6 5:g#4/1@.7?60 6:a3/0.6@.6?50*2 8:b3/1@.76 10:d#4/1@.7?80 11:f#4/0.6@.6?70 12:g#3/1.6@.7*3 15:b3/0.6@.56', bars(2)) },
  { id: 'glitter', name: 'Glitter walk', genre: 'Disco', about: 'A walking octave bass with a push at the end of the bar.', sound: 'elastic', tempo: 118, key: 4, scale: 'minor',
    pattern: line('0:e1/1.4@.84 2:e2/0.8@.66 3:e2/0.8@.5 4:e1/1.4@.78 6:e2/1@.68 8:g1/1.4@.8 10:g2/1@.66 12:a1/1.4@.8 14:a2/0.8@.66 15:b1/0.8@.72 | 0:c2/1.4@.84 2:c3/0.8@.66 3:c3/0.8@.5 4:c2/1.4@.78 6:c3/1@.68 8:b1/1.4@.8 10:b2/1@.66 12:b1/1.4@.78 14:d2/0.8@.7 15:d#2/0.8@.74', bars(2)) },
  { id: 'broken', name: 'Broken floor', genre: 'Breakbeat', about: 'A kick that arrives late, ghosts around the snare.', sound: 'kit', tempo: 138, swing: 0.54, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- --X- ---- X--- ---- -xX- ----', snare: '---- X--o -o-- X--- ---- X--o -o-o X-o-', hat: 'x-x- x-xo x-x- x-xo x-x- x-xo x-x- x-3-', rim: '--r- ---- r--- --r- --r- ---- r--- ----' }, bars(2)) },
  { id: 'dustbeat', name: 'Late and dusty', genre: 'Hip-hop', about: 'The swing does the work. Try 60% and more.', sound: 'kit', tempo: 86, swing: 0.61, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---x --X- ---- X--- ---- -xX- ---x', snare: '---- X--- ---- X--r ---- X--- ---- X---', hat: 'x-x- x-x- x-xo x-x- x-x- x-xo x-x- x-o-', open: '---- ---- ---- ---- ---- ---- ---- --o-' }, bars(2)) },
  { id: 'fm', name: 'Two operators', genre: 'FM', about: 'Soft notes are round, hard ones ring. The sound bends to the hand.', sound: 'stage', tempo: 88, swing: 0.55, key: 0, scale: 'minor',
    pattern: line('0:eb3+g3+bb3+d4/5@.45 6:f4/1@.8 7:g4/2.6@.95 12:eb4/1.6@.5 14:d4/1.6@.4 | 0:ab2+c4+eb4+g4/5@.5 6:bb4/1@.86 7:c5/2.6@.98 12:g4/1.6@.5 14:f4/1.6@.4', bars(2)) },
  { id: 'opening', name: 'The filter opens', genre: 'Filter', about: 'One bar four times, with the Cutoff drawn from closed to open. Its lane stands under Automation.', sound: 'reese', tempo: 120, key: 0, scale: 'minor',
    pattern: lane(line(Array(4).fill('0:c2/1.5@.8 2:c2/1@.6 4:c2/1.5@.76 6:eb2/1@.62 8:c2/1.5@.8 10:g1/1@.62 12:bb1/1.5@.76 14:c2/1@.6').join(' | ')), 'filter.cutoff', 0.22, 0.82) },
  { id: 'breathing', name: 'One held chord', genre: 'Modulation', about: 'Nothing is played but one chord: all that moves is an LFO on a cable. Find it in Patch.', sound: 'harbour', tempo: 90, key: 0, scale: 'minor',
    pattern: line('0:c3+g3+bb3+d4+eb4/62@.6') },
]
