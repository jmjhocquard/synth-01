import { isIos } from '../audio/life.ts'
import { COMPUTER, type Room, PHONE as SMALL, roomFor } from '../sampling/zone.ts'

/** How much of a recording this device takes in at once. The one place for it, so that measured numbers can take the place of these. */
export interface Limits {
  /** Longest recording, in seconds. A longer file is not refused: the player chooses a stretch of it. */
  seconds: number
  /** Bytes one recording may take as numbers in memory, four for each sample of each channel. */
  memory: number
}
const MB = 1024 * 1024
export const DESKTOP: Limits = { seconds: 300, memory: 256 * MB }, PHONE: Limits = { seconds: 120, memory: 96 * MB }
/** A phone or a small tablet has less memory for a page, and closes the page when it takes too much. */
export const limits = (): Limits => (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 700 ? PHONE : DESKTOP)
/** What the instruments of this device can hold. Phones and tablets end a page that takes too much, computers hardly ever do. */
export const roomHere = (): Room => (isIos() || /Android/.test(navigator.userAgent) ? SMALL : COMPUTER)
/** The longest stretch of a file that fits, in whole seconds, and that an instrument can then play. More than two channels become two on the way. */
export const longest = (l: { rate: number; channels: number }, most = limits(), here = roomHere()) => Math.min(most.seconds, Math.floor(most.memory / (l.rate * Math.min(2, l.channels) * 4)), Math.floor(roomFor(0, here) / l.rate))
/** Bytes a whole file takes once it is decoded. */
export const decoded = (l: { rate: number; channels: number; seconds: number }) => l.seconds * l.rate * l.channels * 4
