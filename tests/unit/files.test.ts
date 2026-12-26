import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { encodeWav } from '../../src/audio/wav.ts'
import { parseMidi, toMidi } from '../../src/music/midi.ts'
import { readMidi } from '../../src/music/midifile.ts'
import { CHORDS, SCALES, type ScaleId, inScale, noteName, snap, voicing } from '../../src/music/theory.ts'
import { four } from '../four.ts'
import { ProjectError, newProject, parsePatch, parseProject, patchJson } from '../../src/project/schema.ts'

const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)
const tag = (b: Uint8Array, at: number) => String.fromCharCode(...b.subarray(at, at + 4))
/** Finds a chunk's data offset and size by walking the file, as a player would. */
function chunkOf(b: Uint8Array, id: string) {
  for (let at = 12; at + 8 <= b.length;) { const n = view(b).getUint32(at + 4, true); if (tag(b, at) === id) return { at: at + 8, n }; at += 8 + n + (n & 1) }
  throw new Error(`no ${id}`)
}
describe('WAV files', () => {
  const l = new Float32Array([0, 0.5, -0.5, 1, -1, 1.5]), r = new Float32Array([0, -0.25, 0.25, 0.1, 0.2, -2])
  it.each([[16, 1, 2], [24, 1, 3], [32, 3, 4]] as const)('%i-bit has a correct header and samples', (bits, format, bytes) => {
    const b = encodeWav([l, r], 48000, bits), v = view(b), f = chunkOf(b, 'fmt '), d = chunkOf(b, 'data')
    expect([tag(b, 0), tag(b, 8)]).toEqual(['RIFF', 'WAVE'])
    expect(v.getUint32(4, true)).toBe(b.length - 8)
    expect([v.getUint16(f.at, true), v.getUint16(f.at + 2, true), v.getUint32(f.at + 4, true), v.getUint16(f.at + 14, true)]).toEqual([format, 2, 48000, bits])
    expect(v.getUint32(f.at + 8, true)).toBe(48000 * 2 * bytes)
    expect(d.n).toBe(6 * 2 * bytes)
    const read = (i: number) => { const o = d.at + i * bytes; return bits === 16 ? v.getInt16(o, true) / 32768 : bits === 24 ? ((v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getInt8(o + 2) << 16)) / 8388608) : v.getFloat32(o, true) }
    expect(read(2)).toBeCloseTo(0.5, 3)
    expect(read(3)).toBeCloseTo(-0.25, 3)
    if (bits !== 32) expect(read(10)).toBeGreaterThan(0.99)
  })
})
describe('note numbers in a file', () => {
  const file = (ids: number[]) => {
    const p = newProject('N')
    p.parts[0].patterns = [{ length: 16, lanes: [], notes: ids.map((id, i) => ({ id, start: i, length: 1, pitch: 60, velocity: 1, accent: false, probability: 1 })) }]
    return parseProject(JSON.parse(JSON.stringify(p))).parts[0].patterns[0].notes.map((n) => n.id)
  }
  it('are kept when they are sound', () => expect(file([3, 9, 4])).toEqual([3, 9, 4]))
  it('are renewed when shared or used up, so that the next note still fits', () => {
    expect(file([5, 5, 2])).toEqual([1, 2, 3])
    expect(file([1, 2 ** 31 - 1])).toEqual([1, 2])
  })
})
describe('MIDI files', () => {
  it('writes note pairs at the right ticks with tempo and swing', () => {
    const p = four('Test')
    p.tempo = 100
    p.parts[1].patterns = [{ length: 16, lanes: [], notes: [{ id: 1, start: 0, length: 1, pitch: 60, velocity: 1, accent: false, probability: 1 }, { id: 2, start: 4, length: 2, pitch: 64, velocity: 0.5, accent: false, probability: 1 }] }]
    const b = toMidi(p), v = view(b)
    expect(tag(b, 0)).toBe('MThd')
    expect([v.getUint16(8), v.getUint16(12)]).toEqual([1, 480])
    let at = 14, tracks = 0
    const notes: [number, number, number, number][] = []
    let tempo = 0
    while (at < b.length) {
      expect(tag(b, at)).toBe('MTrk')
      const end = at + 8 + v.getUint32(at + 4)
      at += 8
      tracks++
      let tick = 0
      while (at < end) {
        let d = 0
        for (;;) { const x = b[at++]; d = (d << 7) | (x & 127); if (x < 128) break }
        tick += d
        const s = b[at++]
        if (s === 0xff) { const kind = b[at++], n = b[at++]; if (kind === 0x51) tempo = (b[at] << 16) | (b[at + 1] << 8) | b[at + 2]; at += n } else { notes.push([tick, s, b[at], b[at + 1]]); at += 2 }
      }
      expect(at).toBe(end)
    }
    expect(tracks).toBe(v.getUint16(10))
    expect(tempo).toBe(600000)
    expect(notes).toEqual([[0, 0x91, 60, 127], [119, 0x81, 60, 0], [480, 0x91, 64, 64], [719, 0x81, 64, 0]])
  })
  it('late notes of an odd pattern stay in their pass under swing, as they are played', () => {
    const p = newProject()
    p.swing = 0.75
    p.parts[0].patterns = [{ length: 5, lanes: [], notes: [{ id: 1, start: 4.75, length: 0.1, pitch: 60, velocity: 1, accent: false, probability: 1 }] }]
    const [{ notes }] = readMidi(toMidi(p)).tracks.filter((t) => t.notes.length)
    expect(notes.map((n) => n.start < 5 && n.start > 4.9)).toEqual([true])
  })
  it('writes every strike of a repeated note', () => {
    const p = newProject('Roll')
    p.parts[0].patterns = [{ length: 16, lanes: [], notes: [{ id: 1, start: 0, length: 1, pitch: 60, velocity: 1, accent: false, probability: 1, repeat: 3 }, { id: 2, start: 15, length: 2, pitch: 62, velocity: 1, accent: false, probability: 1, repeat: 4 }] }]
    const b = [...toMidi(p)], count = (pitch: number) => b.filter((x, i) => x === 0x90 && b[i + 1] === pitch && b[i + 2] === 127).length
    expect([count(60), count(62)]).toEqual([3, 2])
  })
  it('reads channel messages and ignores what it does not know', () => {
    expect(parseMidi([0x92, 60, 127])).toEqual({ type: 'on', channel: 2, a: 60, b: 1 })
    expect(parseMidi([0x90, 60, 0])?.type).toBe('off')
    expect(parseMidi([0xe0, 0, 64])?.b).toBe(0)
    expect(parseMidi([0xe0, 127, 127])?.b).toBe(1)
    expect(parseMidi([0xe0, 0, 0])?.b).toBe(-1)
    // Pressure on one key and on all of them is the same to an engine without modulation per note.
    expect(parseMidi([0xd3, 127])).toEqual({ type: 'pressure', channel: 3, a: 0, b: 1 })
    expect(parseMidi([0xa3, 60, 127])).toEqual({ type: 'pressure', channel: 3, a: 0, b: 1 })
    expect(parseMidi([0xc1, 5])).toEqual({ type: 'program', channel: 1, a: 5, b: 0 })
    for (const x of [[], [0xf0, 1, 2], [0xf1, 5], [60, 60]]) expect(parseMidi(x)).toBeNull()
  })
})
describe('music theory', () => {
  it('names notes the way musicians and MIDI do', () => { expect([noteName(60), noteName(69), noteName(0)]).toEqual(['C4', 'A4', 'C-1']) })
  it('always snaps into the scale, and chords stay there', () => fc.assert(fc.property(
    fc.integer({ min: 24, max: 100 }), fc.integer({ min: 0, max: 11 }), fc.constantFrom(...(Object.keys(SCALES) as ScaleId[])), fc.constantFrom(...(Object.keys(CHORDS) as (keyof typeof CHORDS)[])),
    (n, key, scale, chord) => {
      expect(inScale(snap(n, key, scale), key, scale)).toBe(true)
      const v = voicing(n, chord, true, key, scale)
      expect(v.length).toBeGreaterThan(0)
      expect(v.every((x) => x >= 0 && x <= 127)).toBe(true)
      if (SCALES[scale].steps.length === 7) expect(v.every((x) => inScale(x, key, scale))).toBe(true)
    },
  )))
  it('leaves notes alone when neither chords nor the key lock are on', () => { expect(voicing(61, 'off', false, 0, 'major')).toEqual([61]) })
})
describe('project files', () => {
  it('upgrades version 1 files', () => {
    const { notes: _n, loopSong: _l, metronome: _m, ...old } = JSON.parse(JSON.stringify(four('Old')))
    old.version = 1
    old.swing = 0.5
    old.parts[0].cables = [{ id: 'a', from: 'lfo1.out', to: 'filter.cv', color: 1 }]
    for (const p of old.parts) { delete p.sampleKey; delete p.sampleName }
    const p = parseProject(old)
    expect([p.version, p.swing, p.loopSong]).toEqual([3, 0.625, true])
    expect(p.parts[0].cables[0].amount).toBe(1)
  })
  it('refuses damaged, foreign and newer files with a clear message', () => {
    const good = JSON.parse(JSON.stringify(newProject()))
    for (const bad of [null, 3, {}, { format: 'other' }, { ...good, version: 99 }, { ...good, version: 0 }, { ...good, tempo: 'fast' }, { ...good, tempo: 1e9 }, { ...good, parts: [] }, { ...good, version: 1, parts: 5 }]) expect(() => parseProject(bad)).toThrow(ProjectError)
  })
  it('never accepts values or cables the engine cannot run', () => {
    const p = JSON.parse(JSON.stringify(newProject()))
    p.parts[0].params['filter.cutoff'] = 1e9
    p.parts[0].params.nonsense = 4
    p.parts[0].cables = [{ id: 'x', from: 'nope.out', to: 'filter.cv', amount: 1, color: 0 }, { id: 'y', from: 'lfo1.out', to: 'filter.cv', amount: 1, color: 0 }]
    const q = parseProject(p)
    expect(q.parts[0].params['filter.cutoff']).toBe(18000)
    expect(q.parts[0].params.nonsense).toBeUndefined()
    expect(q.parts[0].cables.map((c) => c.id)).toEqual(['y'])
  })
  it('round-trips a sound file', () => {
    const { name, params, cables } = { ...newProject().parts[0], name: 'Mine' }
    expect(parsePatch(JSON.parse(patchJson({ name, params, cables })))).toEqual({ name, params, cables })
  })
})
