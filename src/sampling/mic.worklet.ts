/// <reference types="@types/audioworklet" />
/** Hands the sound of the microphone to the page in blocks. Its output stays silent: it is only there so that browsers keep it running. */
const SIZE = 2048
class Mic extends AudioWorkletProcessor {
  private pool: Float32Array[] = Array.from({ length: 16 }, () => new Float32Array(SIZE))
  private l: Float32Array | null = null
  private r: Float32Array | null = null
  private n = 0
  constructor() {
    super()
    this.port.onmessage = (e: MessageEvent<Float32Array[]>) => { for (const b of e.data) if (this.pool.length < 32) this.pool.push(b) }
  }
  process(inputs: Float32Array[][]) {
    const [a, b = a] = inputs[0]
    if (!a) return true
    if (!this.l || !this.r) { this.l = this.pool.pop() ?? new Float32Array(SIZE); this.r = this.pool.pop() ?? new Float32Array(SIZE); this.n = 0 }
    this.l.set(a, this.n)
    this.r.set(b, this.n)
    this.n += a.length
    if (this.n >= SIZE) {
      this.port.postMessage([this.l, this.r], [this.l.buffer, this.r.buffer])
      this.l = this.r = null
    }
    return true
  }
}
registerProcessor('synth-01-mic', Mic)
