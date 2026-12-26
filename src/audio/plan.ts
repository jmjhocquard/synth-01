/** What an export is to hold, worked out from the project before anything sounds. No browser in here, so the dialog, the export and the tests read the same. */
import { LETTERS, type Pattern, type Scene, barSteps, songSteps, unswung } from '../dsp/score.ts'
import { type Format, type Goal, RATES } from '../files/formats.ts'
import { noteName } from '../music/theory.ts'
import type { Project } from '../project/schema.ts'
import type { End } from './finish.ts'
import { LONGEST_JOB, ringOf } from './ring.ts'
import type { WavFormat } from './wav.ts'

/** What is chosen in the export dialog, and remembered on this device. */
export interface Out {
  /** The whole mix, some instruments in one file, a file for each of them, or one note or chord. */
  what: 'mix' | 'some' | 'stems' | 'note'
  to: 'file' | 'library'
  format: Format
  bits: WavFormat
  kbps: number
  rate: number
  channels: 1 | 2
  end: End
  /** The peak wanted, in decibels under full, or null to leave the level alone. */
  peak: number | null
  dither: boolean
  /** Files for single instruments all as long as the longest. */
  even: boolean
  zip: boolean
  loops: number
  chord: ChordId
  /** Length of a single note in seconds, and how hard its key is struck. */
  held: number
  force: number
}
export const OUT: Out = { what: 'mix', to: 'file', format: 'wav', bits: 24, kbps: 256, rate: 48000, channels: 2, end: 'tail', peak: null, dither: true, even: true, zip: false, loops: 2, chord: 'one', held: 2, force: 0.8 }
export const LOOPS = [1, 2, 3, 4, 6, 8, 12, 16] as const, KBPS = [128, 192, 256, 320] as const, PEAKS = [0, -0.3, -1, -3, -6] as const, ALL_RATES = [44100, 48000, 88200, 96000] as const
export const HELD = { min: 0.05, max: 30 }
/** Chords as distances from the lowest note, for a sound taken out by itself: they do not follow the key of the project. */
export const CHORDS = {
  one: { name: 'One note', steps: [0] }, octave: { name: 'Octave', steps: [0, 12] }, fifth: { name: 'Fifth', steps: [0, 7] }, major: { name: 'Major', steps: [0, 4, 7] }, minor: { name: 'Minor', steps: [0, 3, 7] }, sus: { name: 'Suspended', steps: [0, 5, 7] },
  seventh: { name: 'Seventh', steps: [0, 4, 7, 10] }, major7: { name: 'Major seventh', steps: [0, 4, 7, 11] }, minor7: { name: 'Minor seventh', steps: [0, 3, 7, 10] },
} as const
export type ChordId = keyof typeof CHORDS

/** Settings from the database, which another version may have written. Whatever does not fit is as it was at first. */
export function cleanOut(raw: unknown): Out {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof Out, unknown>>, one = <K extends keyof Out>(k: K, all: readonly unknown[]) => (all.includes(r[k]) ? r[k] : OUT[k]) as Out[K]
  const num = (k: 'held' | 'force', lo: number, hi: number) => { const v = r[k]; return typeof v === 'number' && v >= lo && v <= hi ? v : OUT[k] }
  return {
    what: one('what', ['mix', 'some', 'stems', 'note']), to: one('to', ['file', 'library']), format: one('format', Object.keys(RATES)), bits: one('bits', [16, 24, 32]), kbps: one('kbps', KBPS), rate: one('rate', ALL_RATES), channels: one('channels', [1, 2]), end: one('end', ['tail', 'cut', 'loop']),
    peak: one('peak', [null, ...PEAKS]), dither: one('dither', [true, false]), even: one('even', [true, false]), zip: one('zip', [true, false]), loops: one('loops', LOOPS), chord: one('chord', Object.keys(CHORDS)), held: num('held', HELD.min, HELD.max), force: num('force', 0.01, 1),
  }
}
/**
 * The settings as they hold together, which is what the dialog shows and what is made. A format that has no such rate or width shows the
 * nearest it has, and the choice comes back with a format that has it.
 */
export function settled(o: Out): Out {
  const rates = o.to === 'library' ? ALL_RATES : RATES[o.format]
  return { ...o, rate: rates.includes(o.rate as never) ? o.rate : o.rate % 11025 ? 48000 : 44100, bits: o.format === 'wav' || o.bits !== 32 ? o.bits : 24, end: o.what === 'note' && o.end === 'loop' ? 'tail' : o.end }
}
export const goalOf = (o: Out, title?: string): Goal => ({ ...(o.format === 'mp3' ? { format: 'mp3', kbps: o.kbps } : o.format === 'wav' ? { format: 'wav', bits: o.bits } : { format: o.format, bits: o.bits === 16 ? 16 : 24 }), dither: o.dither, ...(title ? { title } : {}) })

/** Which part of the music: all of it, the patterns that are open, one scene, or bars of the song, counted from 1 with both included. */
export type Stretch = { of: 'song' } | { of: 'pattern' } | { of: 'scene'; scene: number } | { of: 'bars'; from: number; to: number }
export interface Plan {
  score: Project
  /** Only what is wanted, to find out beforehand whether anything would be heard. */
  asked: Project
  /** Steps of the song in front of the stretch. */
  start: number
  steps: number
  loops: number
  seconds: number
  /** For the name of the file. */
  suffix: string
}
export const barsOf = (p: Pick<Project, 'scenes' | 'meter'>) => Math.ceil(songSteps(p) / barSteps(p))
/** The scenes from one step of the song to another, the first and the last cut to size. */
function between(scenes: readonly Scene[], from: number, to: number): Scene[] {
  let at = 0
  return scenes.flatMap((s) => { const a = Math.max(from, at), b = Math.min(to, at + s.steps); at += s.steps; return b > a ? [{ ...s, steps: b - a }] : [] })
}
export function planOf(p: Project, s: Stretch, loops: number): Plan {
  const make = (score: Project, asked: Project, start: number, steps: number, n: number, suffix: string): Plan => ({ score, asked, start, steps, loops: n, seconds: (steps * 15) / p.tempo, suffix })
  if (s.of === 'pattern') {
    const score: Project = { ...p, mode: 'pattern' }
    return make(score, score, 0, Math.max(...p.parts.map((x) => x.patterns[x.active]?.length ?? 0)) * loops, loops, p.mode === 'song' ? '-patterns' : '')
  }
  const all = songSteps(p), song: Project = { ...p, mode: 'song' }
  if (s.of === 'song') return make(song, song, 0, all, 1, p.mode === 'song' ? '' : '-song')
  const bar = barSteps(p), before = p.scenes.slice(0, s.of === 'scene' ? s.scene : 0).reduce((n, x) => n + x.steps, 0)
  const [from, to] = s.of === 'scene' ? [before, before + (p.scenes[s.scene]?.steps ?? 0)] : [Math.max(0, (Math.min(s.from, s.to) - 1) * bar), Math.min(all, Math.max(s.from, s.to) * bar)]
  // The scenes in front stay, because chance is drawn from the place in the song.
  return make({ ...song, scenes: between(p.scenes, 0, to) }, { ...song, scenes: between(p.scenes, from, to) }, from, Math.max(0, to - from), 1, s.of === 'scene' ? `-scene-${s.scene + 1}` : `-bars-${Math.min(s.from, s.to)}-${Math.max(s.from, s.to)}`)
}
/** The notes of a chord on a key, as far as there are keys. */
export const notesOf = (pitch: number, chord: ChordId) => CHORDS[chord].steps.map((d) => pitch + d).filter((n) => n <= 127)
/** A song of one note or chord, played by one instrument as it is set now, without the automation of its patterns. */
export function noteOf(p: Project, at: number, pitch: number, o: Pick<Out, 'chord' | 'held' | 'force'>): Plan {
  const steps = (o.held * p.tempo) / 15, length = unswung(steps, p.swing) + 0.04
  const pattern: Pattern = { length: Math.ceil(length) + 1, lanes: [], notes: notesOf(pitch, o.chord).map((n, id) => ({ id, start: 0, length, pitch: n, velocity: o.force, accent: false, probability: 1 })) }
  const score: Project = { ...p, mode: 'song', parts: p.parts.map((x, i) => (i === at ? { ...x, patterns: [pattern], active: 0 } : x)), scenes: [{ steps, patterns: p.parts.map((_, i) => (i === at ? 0 : -1)) }] }
  return { score, asked: score, start: 0, steps, loops: 1, seconds: o.held, suffix: `-${noteName(pitch).replace('#', 's').toLowerCase()}${o.chord === 'one' ? '' : `-${CHORDS[o.chord].name.toLowerCase().replace(/ /g, '-')}`}` }
}
/**
 * Whether open patterns of unlike lengths all begin again together after so many repeats, which a loop needs. If not, `after` says how many it takes,
 * or null when that is more than can be chosen.
 */
export function meets(p: Project, which: readonly number[], loops: number): { fits: boolean; lengths: number[]; after: number | null } {
  const of = (i: number) => p.parts[i]?.patterns[p.parts[i].active]?.length ?? 0, longest = Math.max(...p.parts.map((_, i) => of(i))), lengths = [...new Set(which.map(of).filter((n) => n > 0))].sort((a, b) => a - b), ok = (n: number) => lengths.every((l) => (longest * n) % l === 0)
  return { fits: ok(loops), lengths, after: LOOPS.find(ok) ?? null }
}
export const audible = (p: Project) => p.parts.flatMap((x, i) => (!x.mute && (x.solo || !p.parts.some((q) => q.solo)) ? [i] : []))

/** Seconds that ring on after the stretch, about: some echo, or what is left of a recording that plays to its end. The rates are not known here, and most are this one. */
export function ringsOn(x: Plan, which: readonly number[]): number {
  const s = x.asked, ring = ringOf(s, x.loops, (i) => (which.includes(i) ? s.parts[i].sampling?.zones.map((z) => ({ ...z, rate: 48000 })) : undefined))
  return Math.max(2, Math.min(LONGEST_JOB - x.seconds, ring))
}
/** Bytes of a file of so many seconds. FLAC depends on the sound: two thirds is what music from here usually comes to. */
export function bytesFor(o: Out, seconds: number): number {
  const plain = seconds * o.rate * o.channels
  return o.to === 'library' ? plain * 4 : o.format === 'mp3' ? (seconds * o.kbps * 1000) / 8 : (plain * o.bits * (o.format === 'flac' ? 0.67 : 1)) / 8
}
export const sizeText = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : bytes >= 9.95e6 ? `${Math.round(bytes / 1e6)} MB` : bytes >= 1e5 ? `${(bytes / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} kB`)
export const lengthText = (s: number) => { const n = Math.round(s); return s < 60 ? `${Number(s.toFixed(1))} s` : `${Math.floor(n / 60)} min${n % 60 ? ` ${n % 60} s` : ''}` }
export const dbText = (gain: number) => `${Math.abs(20 * Math.log10(gain)).toFixed(1)} dB`
export const letterOf = (i: number) => LETTERS[i]
