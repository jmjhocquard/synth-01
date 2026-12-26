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
/** How long new contents may take before the focus goes to something else, in milliseconds. */
const PATIENCE = 600
/**
 * In a window or a small panel a press can take away or switch off the very control that was pressed, and the browser then drops the focus.
 * This gives it to the same control where that was only drawn anew, or else to the nearest one that is left in the smallest part around it
 * that is still there. Only for the keyboard: after a mouse or a finger nothing moves.
 */
export function holdFocus() {
  let at: HTMLElement | null = null, name: string | null = '', order: HTMLElement[] = [], around: Element[] = [], keyed = false, timer = 0
  const drop = () => { at = null; order = []; around = []; clearTimeout(timer); timer = 0; watch.disconnect() }
  const lost = () => !!at && (!at.isConnected || at.matches(':disabled'))
  const taken = () => { const now = document.activeElement; return !!now && now !== document.body && now !== at && !now.matches('dialog') }
  /** What is next in a part of the window: after the lost control, before it, or the first of what is new there. */
  const next = (part: Element) => {
    const all = controls(part).filter(seen), old = new Set(order)
    return all.find((e) => !old.has(e) && e !== at && named(e) === name) ?? order.find((e) => all.includes(e)) ?? all.find((e) => e !== at)
  }
  const look = () => {
    if (!lost()) return
    if (taken()) return drop()
    const part = around.find((p) => p.isConnected), to = part && next(part)
    if (to) return to.focus()
    // Its place is empty for the moment: a recording is being read, or a page of the window is being made.
    timer ||= window.setTimeout(() => {
      if (!lost() || taken()) return drop()
      for (const p of around) { const e = p.isConnected && next(p); if (e) return e.focus() }
      drop()
    }, PATIENCE)
  }
  const watch = new MutationObserver(look)
  const note = (el: EventTarget | null) => {
    drop()
    const room = el instanceof HTMLElement ? el.closest('dialog[open], :popover-open') : null
    if (!keyed || !room || room === el) return
    at = el as HTMLElement
    name = named(at)
    const all = controls(room), i = all.indexOf(at)
    order = [...all.slice(i + 1), ...all.slice(0, Math.max(0, i)).reverse()]
    for (let p = at.parentElement; p; p = p === room ? null : p.parentElement) around.push(p)
    watch.observe(room, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
  }
  addEventListener('keydown', (e: KeyboardEvent) => { keyed = true; if (!e.repeat && !lost()) note(e.target) }, true)
  addEventListener('pointerdown', () => { keyed = false; drop() }, true)
  addEventListener('focusin', (e) => note(e.target), true)
}
