import { host } from '../audio/host.ts'
import type { WavFormat } from '../audio/wav.ts'
import { download, fileName, power, renderWav } from '../state/engine.ts'
import { notify, state } from '../state/store.ts'
import { setUi, useUi } from './ui.ts'

/** Starts or stops recording what is heard. The file is saved on stop. */
export async function tape(bits: WavFormat = 24) {
  if (!useUi.getState().taping) {
    if (!(await power()) || useUi.getState().taping) return
    host.startTape()
    setUi({ taping: true })
    return
  }
  setUi({ taping: false })
  const take = await host.stopTape()
  if (!take.l.length) return notify('error', 'Nothing was recorded.')
  try {
    const x = await host.encode(take, bits)
    download(x.bytes, `${fileName(state().project.name)}-live.wav`, 'audio/wav')
    notify('info', `Saved ${x.seconds.toFixed(1)} seconds.`)
  } catch {
    notify('error', 'The recording could not be saved. The browser may be out of memory.')
  }
}
host.onTapeFull = () => { notify('info', 'Recording stopped at its fifteen minute limit.'); void tape() }

export interface WavOptions { bits: WavFormat; rate: number; loops: number; what: string }
/** Renders to WAV in the background. Its progress lives outside the dialog, which may be closed meanwhile. */
export async function exportWav({ bits, rate, loops, what }: WavOptions) {
  if (useUi.getState().exporting !== null) return
  const p = state().project, base = fileName(p.name)
  setUi({ exporting: 0, exported: '' })
  try {
    const jobs = what === 'stems' ? p.parts.flatMap((x, i) => (x.patterns.some((q) => q.notes.length) ? [i] : [])) : [what === 'mix' ? -1 : Number(what)]
    if (!jobs.length) throw new Error('There is nothing to render yet. Add a pattern first.')
    const said: string[] = []
    for (const [k, solo] of jobs.entries()) {
      const r = await renderWav(p, { bits, rate, loops, solo }, (f) => setUi({ exporting: (k + f) / jobs.length }))
      const file = `${base}${solo < 0 ? '' : `-${'abcd'[solo]}-${fileName(p.parts[solo].name)}`}.wav`
      download(r.bytes, file, 'audio/wav')
      said.push(`${file}, ${r.seconds.toFixed(1)} s, peak ${(20 * Math.log10(r.peak + 1e-9)).toFixed(1)} dB`)
    }
    setUi({ exported: said.join('. ') })
    if (useUi.getState().dialog !== 'export') notify('info', 'The WAV export is finished.')
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) notify('error', e instanceof Error ? e.message : 'The export failed.')
  }
  setUi({ exporting: null })
}
