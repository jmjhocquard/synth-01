import { FIREFOX } from '../audio/host.ts'
import { getSetting, putSetting } from './db.ts'

let tried = false
/**
 * Browsers may clear the storage of a page that nobody asked to keep, so this asks for it to last. Whatever the answer, all goes on.
 * Most decide by themselves without a word, and may say yes at a later visit. Firefox shows a question: that comes once, and only for something done `byHand`.
 */
export async function askToKeep(byHand: boolean) {
  const s = globalThis.navigator?.storage
  if (tried || !s?.persist || (FIREFOX && !byHand)) return
  tried = true
  if (await s.persisted?.()) return
  if (FIREFOX) {
    if (await getSetting('askedToKeep')) return
    await putSetting('askedToKeep', true)
  }
  await s.persist()
}
