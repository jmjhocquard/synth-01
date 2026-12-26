/** The way from a recording in the library to the editor, and back to where the player came from. */
import { USER_SAMPLE } from '../../dsp/samples.ts'
import type { ProjectPart } from '../../project/schema.ts'
import { openDialog, setUi, useUi } from '../ui.ts'

/** The recordings an instrument plays. None while a built-in sample is chosen: they rest then. */
export const playedBy = (p: Pick<ProjectPart, 'params' | 'sampling'>) => new Set(p.params['sampler.sample'] === USER_SAMPLE ? p.sampling?.zones.map((z) => z.key) : [])
let wanted = '', leave = () => {}
/** The recording the editor was opened for, or nothing. */
export const asked = () => wanted
/** Nobody comes back: something else is opened instead. */
export const forgetWay = () => leave()
/** Opens the editor on a recording that the chosen instrument plays. Closing it leads back to the library, where `back` is called. */
export function editRecording(key: string, back: () => void) {
  leave()
  wanted = key
  openDialog('sampling')
  leave = useUi.subscribe((u) => {
    if (u.dialog === 'sampling') return
    leave()
    if (u.dialog) return
    back()
    setUi({ dialog: 'explore', explore: 'samples' })
  })
  const stop = leave
  leave = () => { stop(); wanted = ''; leave = () => {} }
}
