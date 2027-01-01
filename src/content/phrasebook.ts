import type { Pattern } from '../dsp/score.ts'
import type { ScaleId } from '../music/theory.ts'
import { drums, lane, line, roots, slurred, spelled } from './notation.ts'
import type { Category } from './presets.ts'

/** What a figure does in a piece, and the families of sounds that can play it. */
export const ROLES = {
  bass: { name: 'Bass line', suits: ['Bass', 'Arp'] }, chords: { name: 'Chords', suits: ['Keys', 'Pad', 'Pluck'] }, melody: { name: 'Melody', suits: ['Lead', 'Pluck', 'Keys'] },
  arpeggio: { name: 'Arpeggio', suits: ['Pluck', 'Keys', 'Arp'] }, beat: { name: 'Beat', suits: ['Drums'] }, fill: { name: 'Fill', suits: ['Drums'] },
} as const satisfies Record<string, { name: string; suits: readonly Category[] }>
export type Role = keyof typeof ROLES
/** One figure of one to four bars in the manner of a genre, with a sound that suits it. Written for SYNTH-01. */
export interface Figure { id: string; name: string; role: Role; genre: string; about: string; sound: string; tempo: number; swing?: number; key: number; scale: ScaleId; pattern: Pattern }
const bars = (n: number) => n * 16
/** Drums have no key: their pitches choose the drum. */
export const isRhythm = (f: Pick<Figure, 'role'>) => f.role === 'beat' || f.role === 'fill'

/** Melodies, chords and bass lines. */
export const PHRASES: readonly Figure[] = [
  { id: 'acid', name: 'Bite and slide', role: 'bass', genre: 'Acid', about: 'Long notes slide into the next, accents bite.', sound: 'squelch', tempo: 126, key: 9, scale: 'minor',
    pattern: line('0:a1/1@.9! 2:a1/1@.6 3:a2/1.3@.7 4:g2/1@.6 6:a1/1@.62 7:c2/1.3@.7 8:a1/1@.8! 10:e2/1.3@.7 11:d2/1.3@.68 12:a1/1@.6 14:g1/1.3@.72 15:a1/1@.6 | 0:a1/1@.9! 2:a2/1@.6 3:a1/1.3@.7 4:c2/1.3@.7 5:d2/1@.66 7:e2/1.3@.72 8:g2/1.3@.8! 9:e2/1@.6 11:a1/1@.62 12:a1/1@.7 13:a2/1@.56 14:g2/1.3@.7 15:e2/1@.6', bars(2)) },
  { id: 'hypnotic', name: 'Seven against sixteen', role: 'arpeggio', genre: 'Techno', about: 'One held note of seven steps that falls differently in every bar. The arpeggiator of its sound makes the figure, so bring that along.', sound: 'conveyor', tempo: 132, key: 0, scale: 'phrygian',
    pattern: { ...line('0:c2/6.5@.7', 7), length: 7 } },
  { id: 'offbeat', name: 'Bass behind the kick', role: 'bass', genre: 'Techno', about: 'The bass stays out of the way of every beat.', sound: 'girder', tempo: 130, key: 5, scale: 'phrygian',
    pattern: line('2:f1/1@.8 3:f1/0.8@.5 6:f1/1@.8 7:ab1/0.8@.56 10:f1/1@.8 11:f1/0.8@.5 14:eb1/1@.76 15:f1/0.8@.5 | 2:f1/1@.8 3:f1/0.8@.5 6:f1/1@.8 7:c2/0.8@.56 10:f1/1@.8 11:gb1/0.8@.52 14:gb1/1@.76 15:f1/0.8@.5', bars(2)) },
  { id: 'neon', name: 'Neon stairs', role: 'arpeggio', genre: 'Synthwave', about: 'Four chords spelled in eighth notes.', sound: 'nightbus', tempo: 100, key: 9, scale: 'minor',
    pattern: line(spelled('a3 c4 e4 a4 | f3 a3 c4 f4 | c4 e4 g4 c5 | g3 b3 d4 g4', '12342343')) },
  { id: 'coastroad', name: 'Coast road bass', role: 'bass', genre: 'Italo disco', about: 'Octaves, one bar on each of four roots.', sound: 'vinylseat', tempo: 116, key: 9, scale: 'minor',
    pattern: line(roots('a1 f1 c2 g1', '0:r/1.4@.84 2:R/1.4@.72 4:r/1.4@.7 6:R/1.4@.76 8:r/1.4@.8 10:R/1.4@.72 12:r/1.4@.7 14:R/1.4@.78')) },
  { id: 'tides', name: 'Four slow tides', role: 'chords', genre: 'Ambient', about: 'Chords that share all notes but one or two.', sound: 'longtide', tempo: 70, key: 2, scale: 'dorian',
    pattern: line('0:d3+a3+c4+e4/16@.6 | 0:g2+b3+d4+e4/16@.6 | 0:c3+g3+b3+e4/16@.6 | 0:a2+g3+c4+e4/16@.6') },
  { id: 'robot', name: 'Robot handshake', role: 'bass', genre: 'Electro', about: 'Stiff, short and full of holes.', sound: 'traffic', tempo: 118, key: 7, scale: 'minor',
    pattern: line('0:g1/0.8@.9 3:g1/0.8@.7 5:g2/0.6@.6 6:g1/0.8@.72 10:bb1/0.8@.74 11:c2/0.8@.7 14:g1/0.8@.66 | 0:g1/0.8@.9 3:g1/0.8@.7 6:f1/0.8@.72 8:f2/0.6@.62 10:f1/0.8@.7 12:d2/0.8@.74 14:f1/0.8@.7 15:f#1/0.8@.66', bars(2)) },
  { id: 'saturday', name: 'Saturday chords', role: 'chords', genre: 'House', about: 'Minor sevenths just off the beat.', sound: 'eleventh', tempo: 122, swing: 0.55, key: 5, scale: 'minor',
    pattern: line('0:f3+ab3+c4+eb4/1@.7 3:f3+ab3+c4+eb4/1.4@.62 6:f3+ab3+c4+eb4/1@.7 11:f3+ab3+c4+eb4/1.6@.6 | 0:f3+ab3+c4+eb4/1@.7 3:f3+ab3+c4+eb4/1.4@.62 6:f3+ab3+c4+eb4/1@.7 11:ab3+c4+eb4+g4/2.6@.64 | 0:db3+f3+ab3+c4/1@.7 3:db3+f3+ab3+c4/1.4@.62 6:db3+f3+ab3+c4/1@.7 11:db3+f3+ab3+c4/1.6@.6 | 0:eb3+g3+bb3+db4/1@.7 3:eb3+g3+bb3+db4/1.4@.62 6:eb3+g3+bb3+db4/1@.7 11:e3+g3+bb3+c4/2.6@.66') },
  { id: 'haze', name: 'Chords in the haze', role: 'chords', genre: 'Shoegaze', about: 'Leave them ringing until the edges go.', sound: 'blanket', tempo: 84, key: 4, scale: 'major',
    pattern: line('0:e3+b3+d#4+g#4/31@.7 | | 0:c#3+b3+e4+g#4/16@.7 | 0:a2+b3+c#4+e4/16@.72') },
  { id: 'press', name: 'Stamping bass', role: 'bass', genre: 'Industrial', about: 'Straight sixteenths with the weight in the wrong place.', sound: 'steelcap', tempo: 112, key: 4, scale: 'phrygian',
    pattern: line('0:e2/0.7@.7 1:e2/0.7@.5 2:e2/0.7@.5 3:e2/0.7@.92! 4:e2/0.7@.6 5:e2/0.7@.5 6:f2/0.7@.92! 7:e2/0.7@.5 8:e2/0.7@.7 9:e2/0.7@.5 10:e2/0.7@.5 11:e2/0.7@.92! 12:d2/0.7@.7 13:d2/0.7@.5 14:f2/0.7@.92! 15:f2/0.7@.6', 16) },
  { id: 'dice', name: 'Loaded dice', role: 'melody', genre: 'IDM', about: 'Chance decides which notes play, the same way each time round.', sound: 'smalltalk', tempo: 140, key: 1, scale: 'minor',
    pattern: line('0:c#4/1@.8 1:e4/0.6@.5?60 3:g#4/1@.7?80 4:c#4/0.6@.5?40*3 6:b3/1@.7 7:e4/0.6@.5?70 9:d#4/1@.7?80 10:g#3/1@.66 12:c#4/1.6@.76*4 14:f#4/0.6@.6?60 15:e4/0.6@.5?50 | 0:a3/1@.8 2:c#4/1@.6?70 3:e4/0.6@.6 5:g#4/1@.7?60 6:a3/0.6@.6?50*2 8:b3/1@.76 10:d#4/1@.7?80 11:f#4/0.6@.6?70 12:g#3/1.6@.7*3 15:b3/0.6@.56', bars(2)) },
  { id: 'glitter', name: 'Glitter walk', role: 'bass', genre: 'Disco', about: 'A walking octave bass with a push at the end of the bar.', sound: 'elastic', tempo: 118, key: 4, scale: 'minor',
    pattern: line('0:e1/1.4@.84 2:e2/0.8@.66 3:e2/0.8@.5 4:e1/1.4@.78 6:e2/1@.68 8:g1/1.4@.8 10:g2/1@.66 12:a1/1.4@.8 14:a2/0.8@.66 15:b1/0.8@.72 | 0:c2/1.4@.84 2:c3/0.8@.66 3:c3/0.8@.5 4:c2/1.4@.78 6:c3/1@.68 8:b1/1.4@.8 10:b2/1@.66 12:b1/1.4@.78 14:d2/0.8@.7 15:d#2/0.8@.74', bars(2)) },
  { id: 'fm', name: 'Soft and hard chords', role: 'chords', genre: 'Soul', about: 'Soft notes are round, hard ones ring. The sound bends to the hand.', sound: 'stage', tempo: 88, swing: 0.55, key: 0, scale: 'minor',
    pattern: line('0:eb3+g3+bb3+d4/5@.45 6:f4/1@.8 7:g4/2.6@.95 12:eb4/1.6@.5 14:d4/1.6@.4 | 0:ab2+c4+eb4+g4/5@.5 6:bb4/1@.86 7:c5/2.6@.98 12:g4/1.6@.5 14:f4/1.6@.4', bars(2)) },
  { id: 'opening', name: 'Bass with an opening filter', role: 'bass', genre: 'Techno', about: 'One bar four times, with the Cutoff drawn from closed to open. Its lane comes along and stands under Automation.', sound: 'reese', tempo: 120, key: 0, scale: 'minor',
    pattern: lane(line(Array(4).fill('0:c2/1.5@.8 2:c2/1@.6 4:c2/1.5@.76 6:eb2/1@.62 8:c2/1.5@.8 10:g1/1@.62 12:bb1/1.5@.76 14:c2/1@.6').join(' | ')), 'filter.cutoff', 0.22, 0.82) },
  { id: 'breathing', name: 'One held chord', role: 'chords', genre: 'Ambient', about: 'Nothing is played but one chord: all that moves is an LFO on a cable. Find it in Cables.', sound: 'harbour', tempo: 90, key: 0, scale: 'minor',
    pattern: line('0:c3+g3+bb3+d4+eb4/62@.6') },
  { id: 'walk', name: 'Walking home', role: 'bass', genre: 'Jazz', about: 'One note on every beat, each on its way to the next chord.', sound: 'longneck', tempo: 112, swing: 0.62, key: 2, scale: 'dorian',
    pattern: line('0:d2/3.4@.8 4:f2/3.4@.7 8:a2/3.4@.76 12:c3/3.4@.7 | 0:b2/3.4@.8 4:g2/3@.7 7:g2/0.8@.42 8:f2/3.4@.74 12:d2/3.4@.7 | 0:c2/3.4@.8 4:e2/3.4@.7 8:g2/3.4@.76 12:b1/3.4@.7 | 0:a1/3.4@.8 4:e2/3@.7 7:e2/0.8@.42 8:c2/3.4@.74 12:c#2/3.4@.72') },
  { id: 'growl', name: 'Growl and gaps', role: 'bass', genre: 'Drum & bass', about: 'Long notes that growl, then room for the snare.', sound: 'wasp', tempo: 172, key: 2, scale: 'minor',
    pattern: line('0:d2/3@.86! 6:f2/1.6@.72 10:c2/4.6@.78 | 0:d2/2@.84 3:a1/1.6@.7 6:bb1/3@.74 10:c2/2@.72 13:d2/2@.6*2', bars(2)) },
  { id: 'backbeat', name: 'Chords on the backbeat', role: 'chords', genre: 'Dub', about: 'Two short chords in a bar. The echo plays the rest.', sound: 'fogchord', tempo: 74, key: 7, scale: 'minor',
    pattern: line('4:g3+bb3+d4/0.9@.7 12:g3+bb3+d4/0.9@.62 | 4:f3+a3+c4/0.9@.7 12:f3+a3+d4/0.9@.6', bars(2)) },
  { id: 'horizon', name: 'Slow horizon', role: 'melody', genre: 'Cinematic', about: 'One line in one breath. Every note is held into the next.', sound: 'rosin', tempo: 72, key: 4, scale: 'minor',
    pattern: slurred(line('0:e4/6@.6 6:g4/2@.6 8:b4/8@.7 | 0:a4/6@.66 6:g4/2@.58 8:f#4/8@.6 | 0:g4/6@.64 6:b4/2@.66 8:d5/8@.78 | 0:c5/6@.72 6:a4/2@.6 8:b4/8@.62')) },
  { id: 'exitramp', name: 'Exit ramp', role: 'melody', genre: 'Synthwave', about: 'A tune that falls, waits and climbs back.', sound: 'motorway', tempo: 100, key: 9, scale: 'minor',
    pattern: line('0:e5/2.8@.76 3:d5/0.9@.6 4:c5/5.6@.7 10:a4/1.8@.6 12:c5/3.6@.66 | 0:d5/7.4@.76 8:c5/1.8@.6 10:b4/1.8@.6 12:g4/3.6@.66 | 0:a4/2.8@.7 3:c5/0.9@.6 4:e5/7.4@.78 12:g5/1.8@.72 14:e5/1.8@.64 | 0:d5/7.4@.74 8:b4/7@.62') },
  { id: 'windowseat', name: 'Window seat', role: 'melody', genre: 'Lo-fi', about: 'A few notes behind the beat, and time to look outside.', sound: 'motel', tempo: 84, swing: 0.58, key: 10, scale: 'major',
    pattern: line('2:d5/1.8@.6 5:f5/1.8@.66 8:g5/3@.72 13:f5/1.4@.54 | 0:c5/6@.66 9:bb4/1.4@.5 11:c5/3@.58 | 2:eb5/1.8@.62 5:d5/1.8@.6 8:bb4/3@.66 13:g4/1.4@.5 | 0:a4/5@.62 7:c5/1.4@.56 9:f4/5@.54') },
  { id: 'twovoices', name: 'Two voices', role: 'melody', genre: 'Classical', about: 'A small invention: the lower hand walks while the upper one runs.', sound: 'quill', tempo: 96, key: 7, scale: 'major',
    pattern: line('0:g3/3.8@.66 0:g4/1.8@.7 2:b4/1.8@.6 4:b3/3.8@.62 4:d5/1.8@.7 6:c5/1.8@.6 8:g3/3.8@.62 8:b4/1.8@.7 10:a4/1.8@.6 12:e3/3.8@.62 12:b4/1.8@.7 14:g4/1.8@.6 | 0:f#3/3.8@.66 0:a4/3.8@.7 4:d3/3.8@.62 4:d5/3.8@.7 8:f#3/3.8@.62 8:c5/1.8@.7 10:b4/1.8@.6 12:d4/3.8@.62 12:a4/3.8@.7 | 0:g3/3.8@.66 0:b4/1.8@.7 2:a4/1.8@.6 4:e3/3.8@.62 4:g4/1.8@.7 6:b4/1.8@.6 8:c4/3.8@.62 8:e5/1.8@.7 10:d5/1.8@.6 12:a3/3.8@.62 12:c5/1.8@.7 14:a4/1.8@.6 | 0:d4/3.8@.66 0:b4/3.8@.7 4:d3/3.8@.62 4:a4/2.8@.7 7:f#4/0.9@.56 8:g3/7@.66 8:g4/7@.7') },
  { id: 'elbow', name: 'Elbows on the keys', role: 'chords', genre: 'Funk', about: 'Short sixteenths, half of them barely touched.', sound: 'clav', tempo: 104, swing: 0.54, key: 4, scale: 'dorian',
    pattern: line('0:e3+b3/0.7@.92! 2:e3/0.4@.42 3:g3+d4/0.7@.72 5:e3/0.4@.4 6:a3+e4/0.7@.8 7:e3/0.4@.42 10:g3+d4/0.7@.8 11:e3/0.4@.4 13:b3+e4/0.7@.74 14:e3/0.4@.42 | 0:e3+b3/0.7@.92! 2:e3/0.4@.42 3:g3+d4/0.7@.72 5:e3/0.4@.4 6:a3+c#4/0.7@.8 8:a3+e4/1.4@.8 11:e3/0.4@.42 12:g3+d4/0.7@.76 14:f#3+c#4/0.7@.76 15:e3/0.4@.4', bars(2)) },
  { id: 'daylight', name: 'Almost daylight', role: 'arpeggio', genre: 'Trance', about: 'Four chords in running sixteenths, with the weight moving by threes.', sound: 'bluehour', tempo: 134, key: 5, scale: 'minor',
    pattern: line(spelled('f4 ab4 c5 eb5 | db4 f4 ab4 c5 | ab3 c4 eb4 g4 | eb4 g4 bb4 db5', '1423142314231423', 1, 3)) },
]
/** Drum patterns, written for the twelve drums of a kit. */
export const RHYTHMS: readonly Figure[] = [
  { id: 'fourfloor', name: 'Four on the floor', role: 'beat', genre: 'House', about: 'A kick on every beat, the open hat between them, claps on two and four.', sound: 'kit', tempo: 122, swing: 0.54, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- X--- X--- X---', clap: '---- X--- ---- X---', open: '--x- --x- --x- --x-', hat: 'o--o o--o o--o o--o', shaker: 'o-oo o-oo o-oo o-oo' }) },
  { id: 'rolling', name: 'Rolling hats', role: 'beat', genre: 'Techno', about: 'Sixteenths that lean on the offbeat, and a rim that wanders over two bars.', sound: 'concrete', tempo: 132, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- X--- X--- X--- X--- X--- X--- X--x', hat: 'ooxo ooxo ooxo ooxo ooxo ooxo ooxo ooxo', rim: '---x --x- ---- x--- ---x ---- -x-- x---', clap: '---- ---- ---- ---- ---- ---- ---- x---' }, bars(2)) },
  { id: 'stiff', name: 'Stiff and syncopated', role: 'beat', genre: 'Electro', about: 'No swing at all. The kick avoids the beats that the snare holds.', sound: 'kit', tempo: 116, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---X --X- ---- X--X ---- --X- -x--', snare: '---- X--- ---- X--- ---- X--- ---- X---', hat: 'x-x- x-x- x-x- x-xx x-x- x-x- x-x- x-xx', bell: '---- ---- ---x --x- ---- ---- ---- ----' }, bars(2)) },
  { id: 'secondkick', name: 'Late second kick', role: 'beat', genre: 'Drum & bass', about: 'Two kicks and two snares in a bar, with ghosts to keep it running.', sound: 'kit', tempo: 172, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- --X- ---- X--- ---- --X- ----', snare: '---- X--o -o-- X--- ---- X--o -o-- X--o', hat: 'x-o- x-o- x-o- x-o- x-o- x-o- x-o- x-x-', shaker: 'o-oo o-oo o-oo o-oo o-oo o-oo o-oo o-oo' }, bars(2)) },
  { id: 'twostep', name: 'Two-step', role: 'beat', genre: 'UK garage', about: 'The kick skips beats two and four. Leave the swing on.', sound: 'kit', tempo: 130, swing: 0.62, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- --X- ---- X--- ---- -xX- ----', clap: '---- X--- ---- X--- ---- X--- ---- X---', hat: '--x- x-xo --xo x-x- --x- x-xo --xo x-xo', rim: '---- ---o -o-- ---x ---- ---o -o-- -x--' }, bars(2)) },
  { id: 'openhats', name: 'Open hats all night', role: 'beat', genre: 'Disco', about: 'Bright offbeats and a snare that never misses.', sound: 'kit', tempo: 118, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- X--- X--- X--- X--- X--- X--- X---', snare: '---- X--- ---- X--- ---- X--- ---- X-xx', open: '--X- --X- --X- --X- --X- --X- --X- ----', hat: 'x--- x--- x--- x--- x--- x--- x--- x---', shaker: 'oooo oooo oooo oooo oooo oooo oooo oooo' }, bars(2)) },
  { id: 'backroom', name: 'Big backbeat', role: 'beat', genre: 'Synthwave', about: 'Kick, snare and eighths, plain enough to sing over. Toms answer at the end.', sound: 'kit', tempo: 98, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- X--- ---- X--- ---- X-x- ----', snare: '---- X--- ---- X--- ---- X--- ---- X---', hat: 'x-o- x-o- x-o- x-o- x-o- x-o- x-o- ----', mid: '---- ---- ---- ---- ---- ---- ---- -x--', low: '---- ---- ---- ---- ---- ---- ---- --xx' }, bars(2)) },
  { id: 'onedrop', name: 'Nothing on the one', role: 'beat', genre: 'Dub', about: 'Kick and rim fall together on beat three. The first beat stays empty.', sound: 'sleeve', tempo: 74, swing: 0.58, key: 0, scale: 'chromatic',
    pattern: drums({ kick: '---- ---- x--- ---- ---- ---- x--- --o-', rim: '---- ---- x--- ---- ---- ---- x--- ----', hat: 'o-x- o-x- o-x- o-x- o-x- o-xo o-x- ----', open: '---- ---- ---- ---- ---- ---- ---- --x-' }, bars(2)) },
  { id: 'feathers', name: 'Ride and feathers', role: 'beat', genre: 'Jazz', about: 'The bell keeps time, the hat closes on two and four, the kick is only felt.', sound: 'sleeve', tempo: 126, swing: 0.66, key: 0, scale: 'chromatic',
    pattern: drums({ bell: 'x--- x-o- x--- x-o- x--- x-o- x--- x-o-', hat: '---- x--- ---- x--- ---- x--- ---- x---', kick: 'o--- o--- o--- o--- o--- o--- o--- o---', rim: '---- ---- --o- ---- ---- --o- ---- --o-' }, bars(2)) },
  { id: 'stamped', name: 'Stamped steel', role: 'beat', genre: 'Industrial', about: 'Kick and crash hit together, then the machine goes on without you.', sound: 'concrete', tempo: 112, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- X-x- X--- X-x-', snare: '---- X--- ---- X--x', crash: 'x--- ---- ---- ----', low: '--x- ---x --x- ----', hat: 'xoxo xoxo xoxo xoxo' }) },
  { id: 'gaps', name: 'Ghosts in the gaps', role: 'beat', genre: 'Funk', about: 'Loud notes make the beat, quiet ones make it move.', sound: 'sleeve', tempo: 100, swing: 0.55, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X-x- ---- --X- -x-- X-x- ---x --X- ----', snare: '-o-- X--o -o-o X--o -o-- X--o -o-- X-oo', hat: 'x-x- x-x- x-x- x-x- x-x- x-x- x-x- x---', open: '---- ---- ---- ---- ---- ---- ---- --x-' }, bars(2)) },
  { id: 'hatrolls', name: 'Half time, hats in rolls', role: 'beat', genre: 'Hip-hop', about: 'One clap in a bar and hats that burst into three and four.', sound: 'kit', tempo: 140, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- ---- --X- ---X ---- --X- ----', clap: '---- ---- X--- ---- ---- ---- X--- ----', hat: 'x-x- x-3- x-x- x-x- x-x- 4-x- x-x- 3-6-' }, bars(2)) },
  { id: 'downtoms', name: 'Fill: down the toms', role: 'fill', genre: 'Pop', about: 'One bar to end a section. Put it in a pattern of its own and use it once.', sound: 'kit', tempo: 112, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'x--- ---- o--- o---', snare: 'x-xx ---- ---- ----', high: '---- X-xx ---- ----', mid: '---- ---- X-xx ----', low: '---- ---- ---- X-xx' }) },
  { id: 'snarebuild', name: 'Fill: snare build', role: 'fill', genre: 'House', about: 'Strikes that come closer and closer for one bar, then nothing.', sound: 'kit', tempo: 124, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- X--- X--- ----', snare: 'o--- o--- x-x- 2-4-', shaker: 'o-oo o-oo o-oo ----' }) },
  { id: 'halfbar', name: 'Fill: kick against snare', role: 'fill', genre: 'Funk', about: 'The beat holds for half a bar, then kick and snare answer each other into the next one.', sound: 'sleeve', tempo: 100, swing: 0.55, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- --x- -X-- X-x-', snare: '---- X--- X-o- -X-X', hat: 'x-x- x-x- ---- ----' }) },
  { id: 'broken', name: 'Broken floor', role: 'beat', genre: 'Breakbeat', about: 'A kick that arrives late, ghosts around the snare.', sound: 'kit', tempo: 138, swing: 0.54, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---- --X- ---- X--- ---- -xX- ----', snare: '---- X--o -o-- X--- ---- X--o -o-o X-o-', hat: 'x-x- x-xo x-x- x-xo x-x- x-xo x-x- x-3-', rim: '--r- ---- r--- --r- --r- ---- r--- ----' }, bars(2)) },
  { id: 'dustbeat', name: 'Late and dusty', role: 'beat', genre: 'Hip-hop', about: 'The swing does the work. Try 60% and more.', sound: 'kit', tempo: 86, swing: 0.61, key: 0, scale: 'chromatic',
    pattern: drums({ kick: 'X--- ---x --X- ---- X--- ---- -xX- ---x', snare: '---- X--- ---- X--r ---- X--- ---- X---', hat: 'x-x- x-x- x-xo x-x- x-x- x-xo x-x- x-o-', open: '---- ---- ---- ---- ---- ---- ---- --o-' }, bars(2)) },
]
export const FIGURES: readonly Figure[] = [...PHRASES, ...RHYTHMS]
