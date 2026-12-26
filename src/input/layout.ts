/** What is printed on the keys of the computer keyboard that play notes. Notes follow the place of a key, not its letter, so only the names differ. */
import { create } from 'zustand'

export type LayoutId = 'auto' | 'qwerty' | 'azerty' | 'qwertz'
export const LAYOUTS: Record<LayoutId, string> = { auto: 'Found out by itself', qwerty: 'QWERTY', azerty: 'AZERTY', qwertz: 'QWERTZ' }
const QWERTY = { KeyA: 'A', KeyW: 'W', KeyS: 'S', KeyE: 'E', KeyD: 'D', KeyF: 'F', KeyT: 'T', KeyG: 'G', KeyY: 'Y', KeyH: 'H', KeyU: 'U', KeyJ: 'J', KeyK: 'K', KeyO: 'O', KeyL: 'L', KeyP: 'P', Semicolon: ';', KeyZ: 'Z', KeyX: 'X', KeyC: 'C', KeyV: 'V' }
type Names = Record<string, string>
const NAMES: Record<Exclude<LayoutId, 'auto'>, Names> = {
  qwerty: QWERTY,
  azerty: { ...QWERTY, KeyA: 'Q', KeyW: 'Z', KeyZ: 'W', Semicolon: 'M' },
  qwertz: { ...QWERTY, KeyY: 'Z', KeyZ: 'Y', Semicolon: 'Ö' },
}
/** The likeliest layout for a language, until a key is pressed or the browser tells. */
export const guess = (language: string): Exclude<LayoutId, 'auto'> => (/^fr(-(?!ca|ch)|$)/i.test(language) ? 'azerty' : /^(de|cs|hu|sk|sl|hr|fr-ch|it-ch)/i.test(language) ? 'qwertz' : 'qwerty')

/** What the browser said, or what keys turned out to write when they were pressed. */
export const useLearned = create<{ names: Names }>()(() => ({ names: {} }))
export const legends = (id: LayoutId, learned: Names, language: string): Names => (id === 'auto' ? { ...NAMES[guess(language)], ...learned } : NAMES[id])

const known = (code: string, key: string) => code in QWERTY && key.length === 1 && key.trim() !== ''
/** Learns from a key as it is pressed. One surprise is enough to know that the guess was wrong for that key. */
export function learn(code: string, key: string) {
  const { names } = useLearned.getState(), name = key.toUpperCase()
  if (known(code, key) && names[code] !== name) useLearned.setState({ names: { ...names, [code]: name } })
}
/** Chrome and Edge can tell the layout before anything is pressed. */
export async function askLayout() {
  const map = await (navigator as { keyboard?: { getLayoutMap?: () => Promise<Map<string, string>> } }).keyboard?.getLayoutMap?.().catch(() => undefined)
  if (map) for (const [code, key] of map) learn(code, key)
}
