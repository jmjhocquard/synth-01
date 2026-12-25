import { SILENT, whySilent } from '../audio/audible.ts'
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
host.onTapeCut = () => { if (useUi.getState().taping) { notify('info', 'The sound was interrupted, so the recording ends there.'); void tape() } }

export interface WavOptions { bits: WavFormat; rate: number; loops: number; what: string }
/**
 * Renders to WAV in the background. Its progress lives outside the dialog, which may be closed meanwhile.
 * A file that would be silent is only made when the player has read why and asks for it all the same (`sure`).
 */
export async function exportWav(options: WavOptions, sure = false) {
  const { bits, rate, loops, what } = options
  if (useUi.getState().exporting !== null) return
  const p = state().project, base = fileName(p.name)
  const all = what === 'stems' ? p.parts.map((_, i) => i) : [what === 'mix' ? -1 : Number(what)], mute = new Map(all.map((i) => [i, whySilent(p, i, (k) => !!p.parts[k].sampleKey)]))
  const jobs = sure ? all : all.filter((i) => !mute.get(i)!.length)
  if (!jobs.length) return setUi({ exported: '', silent: { why: [...new Set([...mute.values()].flat())], options } })
  setUi({ exporting: 0, exported: '', silent: null })
  try {
    // Of several files, the silent ones are left out and named.
    const said = all.filter((i) => !jobs.includes(i)).map((i) => `Part ${'ABCD'[i]} would be silent and was left out`), quiet: string[] = []
    for (const [k, solo] of jobs.entries()) {
      const r = await renderWav(p, { bits, rate, loops, solo }, (f) => setUi({ exporting: (k + f) / jobs.length }))
      if (r.peak < SILENT && !sure) { quiet.push(solo < 0 ? 'The finished file holds no sound.' : `Part ${'ABCD'[solo]}: the finished file holds no sound.`); continue }
      const file = `${base}${solo < 0 ? '' : `-${'abcd'[solo]}-${fileName(p.parts[solo].name)}`}.wav`
      download(r.bytes, file, 'audio/wav')
      said.push(`${file}, ${r.seconds.toFixed(1)} s, peak ${(20 * Math.log10(r.peak + 1e-9)).toFixed(1)} dB`)
    }
    setUi({ exported: said.join('. '), silent: quiet.length ? { why: quiet, options } : null })
    if (useUi.getState().dialog !== 'export') notify('info', 'The WAV export is finished.')
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) notify('error', e instanceof Error ? e.message : 'The export failed.')
  }
  setUi({ exporting: null })
}
