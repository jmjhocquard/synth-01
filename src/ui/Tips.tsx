import { useEffect, useRef } from 'react'

const WAIT = 600, AGAIN = 400
/**
 * What a control does, on a small label beside it. It takes the place of the browser's own grey box: while the pointer rests on something, its `title` is put aside and comes back after.
 * A knob says its help the same way where its page has no line for that. The label is for the eye only; readers have the same words on the control itself.
 */
export function Tips() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tip = box.current!
    let on: HTMLElement | null = null, kept = '', timer = 0, left = 0
    const hide = () => {
      clearTimeout(timer)
      if (tip.matches(':popover-open')) { tip.hidePopover(); left = performance.now() }
    }
    const leave = () => { hide(); if (on && kept && !on.hasAttribute('title')) on.title = kept; on = null; kept = '' }
    const show = (at: HTMLElement, text: string) => {
      if (!at.isConnected) return
      tip.textContent = text
      tip.showPopover()
      const r = at.getBoundingClientRect(), { offsetWidth: w, offsetHeight: h } = tip, below = r.bottom + 7 + h <= innerHeight - 4
      tip.style.left = `${Math.round(Math.max(6, Math.min(innerWidth - w - 6, r.left + r.width / 2 - w / 2)))}px`
      tip.style.top = `${Math.round(below ? r.bottom + 7 : Math.max(4, r.top - 7 - h))}px`
    }
    /** What there is to say of an element, and beside what it stands. */
    const words = (e: Element | null): [HTMLElement, string] | null => {
      const t = e?.closest<HTMLElement>('[title]:not(iframe)'), dial = e?.closest<HTMLElement>('.dial')
      if (t?.title && (!dial || dial.contains(t))) return [t, t.title]
      const about = dial?.closest('.stage-work')?.querySelector<HTMLElement>('.about')
      const help = dial?.querySelector('.sr[id$="h"]')?.textContent
      return dial && help && !about?.offsetParent ? [dial, help] : null
    }
    /** Only the pointer calls up the browser's box, so only for it the title is put aside. */
    const point = (e: Element | null, hand: boolean) => {
      if (e && on?.contains(e) && !e.closest('[title]')) return
      leave()
      const w = words(e)
      if (!w) return
      on = w[0]
      if (hand && on.title) { kept = on.title; on.removeAttribute('title') }
      timer = window.setTimeout(show, performance.now() - left < AGAIN ? 0 : WAIT, w[0], w[1])
    }
    const over = (e: PointerEvent) => { if (e.pointerType === 'mouse' && !e.buttons) point(e.target as Element, true) }
    const focus = (e: FocusEvent) => { const t = e.target as Element; if (document.documentElement.dataset.by === 'keys' && t.matches(':focus-visible')) point(t, false); else leave() }
    const c = new AbortController(), o = { signal: c.signal, capture: true, passive: true }
    document.addEventListener('pointerover', over, o)
    document.documentElement.addEventListener('pointerleave', leave, { signal: c.signal })
    document.addEventListener('focusin', focus, o)
    for (const t of ['pointerdown', 'wheel', 'scroll', 'keydown', 'dragstart'] as const) document.addEventListener(t, hide, o)
    window.addEventListener('blur', leave, { signal: c.signal })
    return () => { c.abort(); leave() }
  }, [])
  return <div ref={box} popover="manual" className="label-tip" aria-hidden="true" />
}
