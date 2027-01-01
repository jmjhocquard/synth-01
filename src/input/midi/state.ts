import { create } from 'zustand'
import type { Rides } from '../../state/engine.ts'

export type MidiStatus = 'off' | 'asking' | 'on' | 'denied' | 'unsupported' | 'failed'
export interface PortInfo { id: string; name: string; maker: string }
/** What is true of MIDI at this moment. What is chosen is in the main store, and what arrives in `log`. */
interface Live {
  status: MidiStatus
  inputs: PortInfo[]
  outputs: PortInfo[]
  /** Another machine's clock: what is known of it and its tempo. */
  clock: { state: 'none' | 'waiting' | 'locked' | 'lost'; tempo: number; running: boolean }
  /** Rises when something arrives, at most every 80 ms, for the light in the header. */
  beat: number
  /** What faders, pedals and pan knobs of devices do to the mix, by seat. Empty: the mix is heard as it is saved. */
  rides: Rides
}
export const NO_CLOCK: Live['clock'] = { state: 'none', tempo: 0, running: false }
export const useMidi = create<Live>()(() => ({ status: 'off', inputs: [], outputs: [], clock: NO_CLOCK, beat: 0, rides: new Map() }))

export interface Line { at: number; device: string; bytes: readonly number[] }
const ROOM = 200
/** The last messages, newest last. Kept in this page only, and never as part of a project. Clock pulses are counted, not listed. */
export const log = { lines: [] as Line[], pulses: 0, all: 0 }
/** Those that want every message as it comes, however many there are. */
export const listeners = new Set<(line: Line) => void>()
export function note(line: Line) {
  for (const f of listeners) f(line)
  log.all++
  if (line.bytes[0] === 0xf8 || line.bytes[0] === 0xfe) { log.pulses++; return }
  log.lines.push(line)
  if (log.lines.length > ROOM) log.lines.splice(0, log.lines.length - ROOM)
}
export function clearLog() { log.lines = []; log.pulses = log.all = 0 }
