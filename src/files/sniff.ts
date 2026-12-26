/** What a file really is, read from its first bytes. Names and extensions are not trusted. */
export type Container = 'wav' | 'aiff' | 'caf' | 'flac' | 'mp3' | 'ogg' | 'mp4' | 'aac' | 'webm'
/** How much of the start is needed to tell. */
export const HEAD = 64

const text = (b: Uint8Array, at: number, n = 4) => String.fromCharCode(...b.subarray(at, at + n))
/** Bytes of an ID3 tag at the start of a file, which can stand before MP3, AAC and FLAC. */
export const tagSize = (b: Uint8Array) => (b.length >= 10 && text(b, 0, 3) === 'ID3' ? 10 + ((b[6] & 127) << 21) + ((b[7] & 127) << 14) + ((b[8] & 127) << 7) + (b[9] & 127) + (b[5] & 16 ? 10 : 0) : 0)
export function containerOf(b: Uint8Array): Container | null {
  if (b.length < 4) return null
  const a = text(b, 0), c = text(b, 8)
  if ((a === 'RIFF' || a === 'RF64') && c === 'WAVE') return 'wav'
  if (a === 'FORM' && (c === 'AIFF' || c === 'AIFC')) return 'aiff'
  if (a === 'caff') return 'caf'
  if (a === 'fLaC') return 'flac'
  if (a === 'OggS') return 'ogg'
  if (text(b, 4) === 'ftyp') return 'mp4'
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'webm'
  // An MPEG frame starts with eleven set bits. Layer 0 is not a layer: that is how AAC frames are told apart.
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'aac'
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 0x18) !== 0x08 && (b[1] & 6) !== 0 && b[2] >> 4 !== 15 && (b[2] & 12) !== 12) return 'mp3'
  return null
}
/** Reads as much of a file as it takes to tell what it is. */
export async function sniff(file: Blob): Promise<Container | null> {
  const bytes = async (at: number) => new Uint8Array(await file.slice(at, at + HEAD).arrayBuffer())
  const head = await bytes(0), tag = tagSize(head)
  return tag ? (containerOf(await bytes(tag)) ?? 'mp3') : containerOf(head)
}
