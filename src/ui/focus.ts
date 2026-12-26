/** Where the keyboard goes in windows and small panels: round inside them, and on to what comes next when the control that has it is taken away. */
const CONTROLS = ':is(button, input, select, textarea, summary, a[href], [tabindex="0"]):not(:disabled, [type="hidden"], [type="file"], [type="radio"]:not(:checked))'
const seen = (e: Element) => e.checkVisibility({ visibilityProperty: true })
const controls = (box: Element) => [...box.querySelectorAll<HTMLElement>(CONTROLS)]
/** Tab goes round in a panel that lies over others. Leaving it would lead to controls that are covered. */
export function round(e: React.KeyboardEvent, box: HTMLElement) {
  if (e.key !== 'Tab' || e.ctrlKey || e.altKey || e.metaKey) return
  const all = controls(box).filter(seen), end = e.shiftKey ? all[0] : all.at(-1)
  if (e.target !== end) return
  e.preventDefault()
  ;(e.shiftKey ? all.at(-1) : all[0])?.focus()
}
const named = (e: HTMLElement) => e.id || e.getAttribute('aria-label') || e.textContent
/** What has the focus, and what is around it, noted while it is still there. */
interface Held { el: HTMLElement; name: string | null; /** The other controls, those after it first and then those before it, the nearest first. */ order: HTMLElement[]; around: Element[] }
/** Where the focus goes in a part of the window: to the same control drawn anew, or what came after it, or before it, or the first of what is new there. */
function next(part: Element, { el, name, order }: Held) {
  const all = controls(part).filter(seen), old = new Set(order)
  return all.find((e) => !old.has(e) && e !== el && named(e) === name) ?? order.find((e) => all.includes(e)) ?? all.find((e) => e !== el)
}
/** In milliseconds: how long an empty place is left without the focus, and how long it may take to be filled. A long recording is read for seconds on a phone. */
const SOON = 250, LATER = 8000
/**
 * In a window or a small panel a press can take away or switch off the very control that was pressed, and the browser then drops the focus.
 * This gives it to the nearest control in the smallest part around it that is still there. When that part is empty for the moment, because a
 * recording is being read or a page of the window is being made, the focus waits beside it and goes in once there is something, unless the
 * player did something else meanwhile. Only for the keyboard: after a mouse or a finger nothing moves.
 */
export function holdFocus() {
  let held: Held | null = null, keyed = false, timer = 0, leave = () => {}
  const drop = () => { held = null; clearTimeout(timer); timer = 0; watch.disconnect() }
  const lost = () => !!held && (!held.el.isConnected || held.el.matches(':disabled'))
  const taken = () => { const now = document.activeElement; return !!now && now !== document.body && now !== held?.el && !now.matches('dialog') }
  const look = () => {
    if (!held || !lost()) return
    if (taken()) return drop()
    const part = held.around.find((p) => p.isConnected), to = part && next(part, held)
    if (to) return to.focus()
    timer ||= window.setTimeout(() => {
      if (!held || !lost() || taken()) return drop()
      const was = held, beside = was.around.reduce<HTMLElement | undefined>((e, p) => e ?? (p.isConnected ? next(p, was) : undefined), undefined)
      if (!beside) return drop()
      beside.focus()
      if (part) follow(part, was, beside)
    }, SOON)
  }
  const follow = (part: Element, was: Held, beside: HTMLElement) => {
    const filled = new MutationObserver(() => {
      if (document.activeElement !== beside) return leave()
      const to = next(part, was)
      if (to) { leave(); to.focus() }
    }), end = window.setTimeout(() => leave(), LATER)
    leave = () => { filled.disconnect(); clearTimeout(end); leave = () => {} }
    filled.observe(part, { subtree: true, childList: true })
  }
  const watch = new MutationObserver(look)
  const note = (el: EventTarget | null) => {
    drop()
    const room = el instanceof HTMLElement ? el.closest('dialog[open], :popover-open') : null
    if (!keyed || !(el instanceof HTMLElement) || !room || room === el) return
    const all = controls(room), i = all.indexOf(el), around: Element[] = []
    for (let p = el.parentElement; p; p = p === room ? null : p.parentElement) around.push(p)
    held = { el, name: named(el), order: [...all.slice(i + 1), ...all.slice(0, Math.max(0, i)).reverse()], around }
    watch.observe(room, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
  }
  addEventListener('keydown', (e: KeyboardEvent) => { keyed = true; leave(); if (!e.repeat && !lost()) note(e.target) }, true)
  addEventListener('pointerdown', () => { keyed = false; leave(); drop() }, true)
  addEventListener('focusin', (e) => note(e.target), true)
}
