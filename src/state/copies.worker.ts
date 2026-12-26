/// <reference lib="webworker" />
/** Makes the copies of a recording that high notes read, away from the page and from the sound. See src/dsp/copies.ts. */
import { copies } from '../dsp/copies.ts'

self.onmessage = (e: MessageEvent<{ id: number; data: Float32Array<ArrayBuffer> }>) => {
  const levels = copies(e.data.data)
  ;(self as unknown as DedicatedWorkerGlobalScope).postMessage({ id: e.data.id, levels }, [...new Set(levels.map((d) => d.buffer as ArrayBuffer))])
}
