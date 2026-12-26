/** The formats sound can be written in, for the page as well as for the worker that writes them. */
import type { Extras, WavFormat } from '../audio/wav.ts'
import type { Container } from './sniff.ts'

export type Goal = ({ format: 'wav'; bits: WavFormat } | { format: 'aiff' | 'flac'; bits: 16 | 24 } | { format: 'mp3'; kbps: number }) & Pick<Extras, 'dither' | 'title'>
export type Format = Goal['format']
/** Sample rates each format is offered in. The sound is never turned into another one on the way. */
export const RATES: Readonly<Record<Format, readonly number[]>> = {
  wav: [44100, 48000, 88200, 96000], aiff: [44100, 48000, 88200, 96000], flac: [44100, 48000, 88200, 96000], mp3: [44100, 48000],
}
export const KINDS: Readonly<Record<Format, { ending: string; mime: string; container: Container }>> = {
  wav: { ending: 'wav', mime: 'audio/wav', container: 'wav' }, aiff: { ending: 'aiff', mime: 'audio/aiff', container: 'aiff' }, flac: { ending: 'flac', mime: 'audio/flac', container: 'flac' },
  mp3: { ending: 'mp3', mime: 'audio/mpeg', container: 'mp3' },
}

/** WAV and AIFF hold any rate, so a live recording on a device with an odd one can always be saved. */
export const holds = (format: Format, rate: number) => RATES[format].includes(rate) || ((format === 'wav' || format === 'aiff') && Number.isInteger(rate) && rate >= 3000 && rate <= 768000)
/** What sound files are read, in words, for every place that tells it. */
export const READS = 'WAV, AIFF, CAF, FLAC, MP3 and Ogg, and M4A in most browsers'
