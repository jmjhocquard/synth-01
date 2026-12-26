/** Times, sizes and rates of recordings, as people say them. */
const two = (n: number) => String(n).padStart(2, '0')
/** "3.2 s", "1:05", "1:02:05". */
export function time(s: number): string {
  if (s < 9.95) return `${s.toFixed(s < 0.95 ? 2 : 1)} s`
  const t = Math.round(s), h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60
  return h ? `${h}:${two(m)}:${two(t % 60)}` : `${m}:${two(t % 60)}`
}
/** A place in a file, to a hundredth: "1:05.50". What `place` reads back. */
export function clock(s: number): string {
  const t = Math.round(s * 100), h = Math.floor(t / 360000), m = Math.floor(t / 6000) % 60, r = two(Math.floor(t / 100) % 60) + (t % 100 ? `.${two(t % 100)}` : '')
  return h ? `${h}:${two(m)}:${r}` : `${m}:${r}`
}
/** Seconds of "1:05.5", "65.5" or "1:02:05". Null for anything else, "10:005:04" and "1:75" too. */
export function place(text: string): number | null {
  const x = text.trim().replace(',', '.')
  if (!/^(\d+(\.\d*)?|\d+:[0-5]?\d(\.\d*)?|\d+:[0-5]?\d:[0-5]?\d(\.\d*)?)$/.test(x)) return null
  return x.split(':').reduce((n, p) => n * 60 + Number(p), 0)
}
export const size = (n: number) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`)
export const rate = (hz: number) => `${Number((hz / 1000).toFixed(2))} kHz`
export const sides = (n: number) => (n === 1 ? 'mono' : n === 2 ? 'stereo' : `${n} channels`)
/** The name of a file without its ending. */
export const bare = (name: string) => name.replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_+/g, ' ').trim() || 'Recording'
export const count = (n: number, one: string, more = `${one}s`) => `${n} ${n === 1 ? one : more}`
