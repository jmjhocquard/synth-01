/** How long a message sent may take to come back, through a cable or another program. */
const WAY = 200
/** Within this time a note that comes back can be told from one struck by hand, as long as the key that caused it is still down. */
const SURE = 100
const keyOf = (b: ArrayLike<number>) => ((b[0] & 0xf0) === 0x90 && b[2] > 0 ? `${b[0]} ${b[1]} ${b[2]}` : b[0] === 0xf2 ? `${b[0]} ${b[1]} ${b[2]}` : b[0] === 0xfa || b[0] === 0xfb || b[0] === 0xfc ? `${b[0]}` : '')

/**
 * Knows its own messages when they come back. The two ends of one cable can have different names, and a program in between may send on what it hears;
 * a note would then go round for ever. Ends of notes are let through: at worst one comes twice, while a lost one would leave a note sounding.
 */
export class Echo {
  private sent: { key: string; source: string; at: number }[] = []
  /** Devices that have sent something back. For them every equal message counts as an echo, until one does not come. */
  private mirrors = new Set<string>()
  private down: (source: string) => boolean
  /** `down`: whether the press that a note was sent for is still held. */
  constructor(down: (source: string) => boolean) { this.down = down }
  /** To be told before the message goes out. `source`: the press it was sent for, or nothing for the song itself. */
  told(bytes: readonly number[], source: string, at: number) {
    const key = keyOf(bytes)
    if (!key) return
    this.tidy(at)
    this.sent.push({ key, source, at })
  }
  /** Whether what arrives is one of them. Each is taken for an echo once only, so that quick playing is not swallowed. */
  is(device: string, bytes: ArrayLike<number>, now: number): boolean {
    const key = keyOf(bytes)
    if (!key || !this.sent.length) return false
    this.tidy(now)
    const i = this.sent.findIndex((s) => s.key === key && (!this.from(s.source, device) || this.mirrors.has(device) || (this.down(s.source) && now - s.at <= SURE)))
    if (i < 0) return false
    if (this.from(this.sent[i].source, device)) this.mirrors.add(device)
    this.sent.splice(i, 1)
    return true
  }
  /** Another cable, and nothing is known of it. */
  forget() { this.sent = []; this.mirrors.clear() }
  private from = (source: string, device: string) => source.startsWith(`midi:${device}:`)
  private tidy(now: number) {
    if (!this.sent.some((s) => now - s.at > WAY)) return
    this.sent = this.sent.filter((s) => {
      if (now - s.at <= WAY) return true
      for (const d of this.mirrors) if (this.from(s.source, d)) this.mirrors.delete(d)
      return false
    })
  }
}
