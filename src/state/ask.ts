import { create } from 'zustand'

/** A question that has to be answered before something goes on. `yes` names what then happens. */
export interface Question { title: string; text: string; yes: string }
/** The open question, with what its answer goes to. */
export const useAsk = create<{ open: (Question & { answer: (yes: boolean) => void }) | null }>()(() => ({ open: null }))

/** Asks in a window of the instrument itself. False when it is declined, closed or overtaken by another question. */
export const ask = (q: Question) => new Promise<boolean>((done) => {
  useAsk.getState().open?.answer(false)
  useAsk.setState({ open: { ...q, answer: (yes) => { useAsk.setState({ open: null }); done(yes) } } })
})
