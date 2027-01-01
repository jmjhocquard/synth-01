import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { DEMOS } from '../../src/content/demos.ts'
import { METERS } from '../../src/dsp/score.ts'
import { toMidi } from '../../src/music/midi.ts'
import { MidiError, readMidi } from '../../src/music/midifile.ts'
import { fromMidi } from '../../src/project/frommidi.ts'
import { MAX_NOTES, emptyPattern, newPart, newProject, parseProject } from '../../src/project/schema.ts'

const str = (s: string) => [...new TextEncoder().encode(s)], u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
const file = (format: number, division: number, ...tracks: number[][]) => new Uint8Array([...str('MThd'), ...u32(6), 0, format, 0, tracks.length, division >> 8, division & 255, ...tracks.flatMap((t) => [...str('MTrk'), ...u32(t.length), ...t])])
const END = [0, 0xff, 0x2f, 0]

describe('reading MIDI files', () => {
  it('reads notes, tempo and names, with running status and note-on as note-off', () => {
    const s = readMidi(file(0, 96, [0, 0xff, 0x51, 3, 0x07, 0xa1, 0x20, 0, 0xff, 3, 4, ...str('Lead'), 0, 0x90, 60, 100, 24, 60, 0, 0, 64, 127, 48, 0x80, 64, 0, ...END]))
    expect(s.tempo).toBe(120)
    expect(s.tracks).toHaveLength(1)
    expect(s.tracks[0]).toMatchObject({ name: 'Lead', channel: 0 })
    expect(s.tracks[0].notes.map((n) => [n.start, n.length, n.pitch])).toEqual([[0, 1, 60], [1, 2, 64]])
    expect(s.tracks[0].notes[1].velocity).toBe(1)
  })
  it('splits a type 0 file by channel, skips other data, and ends notes left open', () => {
    const s = readMidi(file(0, 96, [0, 0xf0, 2, 1, 0xf7, 0, 0xc0, 5, 0, 0xb0, 7, 100, 0, 0x90, 60, 90, 0, 0x99, 36, 90, 96, 0x89, 36, 0, ...END]))
    expect(s.tracks.map((t) => t.channel)).toEqual([9, 0])
    expect(s.tracks[1].notes[0].length).toBe(4)
  })
  it('gets back exactly what the shipped songs export', () => {
    for (const d of DEMOS) {
      const p = d.build(), s = readMidi(toMidi(p))
      expect(s.tempo).toBeCloseTo(p.tempo, 2)
      expect(s.tracks.length).toBeGreaterThan(1)
      const { project } = fromMidi(s, `${d.id}.mid`)
      expect(parseProject(JSON.parse(JSON.stringify(project)))).toEqual(project)
      // Exported again, the notes that fitted stand where they stood.
      const again = readMidi(toMidi(project)), first = (x: typeof s) => x.tracks[0].notes.filter((n) => n.start < 63.5)
      expect(first(again).map((n) => n.pitch)).toEqual(first(s).map((n) => n.pitch))
      first(again).forEach((n, i) => { expect(n.start).toBeCloseTo(first(s)[i].start, 1) })
    }
  })
  it('refuses what it cannot read, in words', () => {
    for (const [b, words] of [[new Uint8Array(3), /not a MIDI/], [str('RIFFxxxxxxxxxxxx'), /not a MIDI/], [file(2, 96, END), /separate songs/], [file(1, 0xe250, END), /film frames/], [file(1, 96, END), /no notes/], [file(0, 96, [0, 60, 60]), /damaged/]] as const) {
      expect(() => readMidi(new Uint8Array(b))).toThrow(MidiError)
      expect(() => readMidi(new Uint8Array(b))).toThrow(words)
    }
  })
  it('never hangs or fails in another way on broken files', () => fc.assert(fc.property(fc.uint8Array({ maxLength: 120 }), fc.nat(200), fc.nat(255), (noise, at, v) => {
    const good = file(0, 96, [0, 0x90, 60, 100, 24, 60, 0, ...noise, ...END])
    good[at % good.length] = v
    try { fromMidi(readMidi(good), 'x.mid') } catch (e) { expect(e).toBeInstanceOf(MidiError) }
  }), { numRuns: 1500 }))
})
describe('a project from a MIDI file', () => {
  const note = (start: number, pitch = 60, length = 1) => ({ start, length, pitch, velocity: 0.8, accent: false, probability: 1 })
  it('loops a short file in whole bars, and gives drums the kit', () => {
    const { project: p, left } = fromMidi({ tempo: 300, tracks: [{ name: '', channel: 9, notes: [note(0, 36), note(4, 38), note(20, 42)] }] }, 'Beat.MID')
    expect([p.name, p.tempo, p.mode, p.parts[0].patterns[0].length, left]).toEqual(['Beat', 240, 'pattern', 32, 'its tempo of 300 BPM'])
    expect(p.parts[0].patterns[0].notes.map((n) => n.pitch)).toEqual([60, 62, 66])
    expect(p.parts[0].name).toBe('Desk kit')
  })
  it('keeps the time signature both ways, in bars of its own', () => {
    for (const [meter, bytes, page, bars] of [['3/4', [3, 2, 24], 60, 5], ['6/8', [6, 3, 36], 60, 5], ['7/8', [7, 3, 12], 56, 4]] as const) {
      const p = { ...newProject('Waltz'), meter }
      p.parts[0].patterns = [{ ...emptyPattern(48), notes: Array.from({ length: 4 }, (_, i) => ({ id: i + 1, ...note(i * 12) })) }]
      const file = toMidi(p), at = file.findIndex((x, i) => x === 0xff && file[i + 1] === 0x58)
      expect([...file.slice(at + 3, at + 6)], meter).toEqual(bytes)
      const song = readMidi(file), back = fromMidi(song, 'w.mid')
      expect([back.project.meter, back.left]).toEqual([meter, ''])
      const long = fromMidi({ ...song, tracks: [{ name: '', channel: 0, notes: [note(0), note(page)] }] }, 'l.mid').project
      expect([long.scenes.map((s) => s.steps), long.parts[0].patterns[1].notes[0].start]).toEqual([[page, METERS[meter].bar], 0])
      expect(page / METERS[meter].bar).toBe(bars)
    }
  })
  it('says what else the file held', () => {
    const body = [0, 0xff, 0x51, 3, 7, 0xa1, 0x20, 0, 0xff, 0x58, 4, 11, 3, 24, 8, 0, 0xb0, 7, 100, 0, 0x90, 60, 100, 96, 0xe0, 0, 80, 0, 0xb0, 64, 127, 0, 0xb0, 74, 9, 0, 0xff, 0x51, 3, 15, 0x42, 0x40, 0, 0x80, 60, 0, 0, 0xff, 0x2f, 0]
    const file = new Uint8Array([...'MThd'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 6, 0, 0, 0, 1, 0, 96], [...'MTrk'].map((c) => c.charCodeAt(0)), [0, 0, 0, body.length], body))
    expect(fromMidi(readMidi(file), 'x.mid').left).toBe('its time signature, 11/8, later changes of tempo, pitch bends, the sustain pedal, controllers')
  })
  it('cuts a long file into scenes and names what did not fit', () => {
    const long = Array.from({ length: 2100 }, (_, i) => note(i)), t = (k: number) => ({ name: `T${k}`, channel: k, notes: k ? long.slice(0, 100 - k) : long })
    const { project: p, left } = fromMidi({ tempo: 120, tracks: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(t) }, 'Long.mid')
    expect(p.mode).toBe('song')
    expect(p.scenes).toHaveLength(32)
    expect(p.parts[0].patterns).toHaveLength(32)
    expect(p.scenes[31].patterns).toEqual([31, -1, -1, -1, -1, -1, -1, -1])
    // An instrument that rests has no empty patterns for it.
    expect([p.scenes[1].patterns[1], p.scenes[2].patterns[1], p.parts[1].patterns.length]).toEqual([1, -1, 2])
    expect(left).toBe('2 of 10 tracks, everything after bar 128')
    for (const x of p.parts) expect(p.parts.filter((y) => y.name === x.name)).toHaveLength(2)
    expect(p.parts.map((x) => x.label)).toEqual([0, 1, 2, 3, 4, 5, 6, 7].map((k) => `T${k}`))
    expect(parseProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
    expect(p.parts.every((x) => x.patterns.every((q) => q.notes.length <= MAX_NOTES))).toBe(true)
  })
  it('makes as many instruments as there are tracks', () => {
    const { project: p } = fromMidi({ tempo: 120, tracks: [{ name: '', channel: 0, notes: [note(0)] }] }, 'x.mid')
    expect(p.parts).toHaveLength(1)
  })
})

it('eight instruments go out to a MIDI file and come back with their own names, order and notes', () => {
  const p = newProject('Eight')
  p.parts = Array.from({ length: 8 }, (_, i) => ({ ...newPart(i), label: i % 2 ? `Line ${i}` : '', name: `Sound ${i}` }))
  p.parts.forEach((x, i) => { x.patterns[0].notes = [{ id: 1, start: i, length: 1, pitch: 40 + i, velocity: 0.8, accent: false, probability: 1 }] })
  const back = fromMidi(readMidi(toMidi(p)), 'eight.mid').project
  expect(back.parts.map((x) => x.label || x.name)).toEqual(p.parts.map((x) => x.label || x.name))
  expect(back.parts.map((x) => x.patterns[0].notes.map((n) => [n.start, n.pitch]))).toEqual(p.parts.map((_, i) => [[i, 40 + i]]))
  expect(new Set(back.parts.map((x) => x.slot)).size).toBe(8)
})

it('notes that never end are counted too, and many on one key take no longer than others', () => {
  const file = (n: number, off: number) => {
    const body = [...Array.from({ length: n }, () => [0, 0x90, 60, 100]).flat(), ...Array.from({ length: off }, () => [1, 0x80, 60, 0]).flat(), 0, 0xff, 0x2f, 0]
    return new Uint8Array([...'MThd'].map((c) => c.charCodeAt(0)).concat([0, 0, 0, 6, 0, 0, 0, 1, 0, 96], [...'MTrk'].map((c) => c.charCodeAt(0)), [body.length >>> 24, (body.length >> 16) & 255, (body.length >> 8) & 255, body.length & 255], body))
  }
  expect(() => readMidi(file(40001, 0))).toThrow('too many notes')
  const from = performance.now(), notes = readMidi(file(40000, 20000)).tracks[0].notes
  expect(performance.now() - from).toBeLessThan(2000)
  expect(notes).toHaveLength(40000)
  // The first to begin is the first to end.
  expect(notes[1].length).toBeGreaterThan(notes[0].length)
})
