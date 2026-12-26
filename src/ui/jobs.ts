import { SILENT, whySilent } from '../audio/audible.ts'
import type { Which } from '../audio/render.ts'
import { LETTERS } from '../dsp/score.ts'
import { host } from '../audio/host.ts'
import type { WavFormat } from '../audio/wav.ts'
import { download, fileName, power, renderWav } from '../state/engine.ts'
import { called, notify, state } from '../state/store.ts'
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

export interface WavOptions { bits: WavFormat; rate: number; loops: number; /** The whole mix, some instruments in one file, or a file for each of them. */ what: 'mix' | 'some' | 'stems'; which: readonly number[] }
/**
 * Renders to WAV in the background. Its progress lives outside the dialog, which may be closed meanwhile.
 * A file that would be silent is only made when the player has read why and asks for it all the same (`sure`).
 */
export async function exportWav(options: WavOptions, sure = false) {
  const { bits, rate, loops, what, which } = options
  if (useUi.getState().exporting !== null) return
  const p = state().project, base = fileName(p.name)
  const picked = which.filter((i) => p.parts[i]), all: Which[] = what === 'stems' ? picked : [what === 'mix' ? -1 : picked], mute = new Map(all.map((i) => [i, whySilent(p, i, (k) => !!p.parts[k].sampleKey)]))
  if (what !== 'mix' && !picked.length) return notify('error', 'Choose at least one instrument to export.')
  const jobs = sure ? all : all.filter((i) => !mute.get(i)!.length)
  if (!jobs.length) return setUi({ exported: '', silent: { why: [...new Set([...mute.values()].flat())], options } })
  setUi({ exporting: 0, exported: '', silent: null })
  try {
    // Of several files, the silent ones are left out and named.
    const said = all.filter((i) => !jobs.includes(i)).map((i) => `Instrument ${LETTERS[i as number]} would be silent and was left out`), quiet: string[] = []
    for (const [k, solo] of jobs.entries()) {
      // A file of floating numbers holds any level, so there a single instrument needs no limiter, and the files add up to the mix before its own.
      const one = typeof solo === 'number' && solo >= 0, r = await renderWav(p, { bits, rate, loops, solo, open: one && bits === 32 }, (f) => setUi({ exporting: (k + f) / jobs.length }))
      if (r.peak < SILENT && !sure) { quiet.push(one ? `Instrument ${LETTERS[solo]}: the finished file holds no sound.` : 'The finished file holds no sound.'); continue }
      const file = `${base}${one ? `-${LETTERS[solo].toLowerCase()}-${fileName(called(p.parts[solo]))}` : solo === -1 ? '' : `-${picked.map((i) => LETTERS[i].toLowerCase()).join('')}`}.wav`
      download(r.bytes, file, 'audio/wav')
      said.push(`${file}, ${r.seconds.toFixed(1)} s, peak ${(20 * Math.log10(r.peak + 1e-9)).toFixed(1)} dB${one && r.held < 0.999 ? ', held back by the limiter' : ''}`)
    }
    setUi({ exported: said.join('. '), silent: quiet.length ? { why: quiet, options } : null })
    if (useUi.getState().dialog !== 'export') notify('info', 'The WAV export is finished.')
  } catch (e) {
    if (!(e instanceof DOMException && e.name === 'AbortError')) notify('error', e instanceof Error ? e.message : 'The export failed.')
  }
  setUi({ exporting: null })
}
