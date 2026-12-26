import type * as React from 'react'
import { useEffect } from 'react'
import { useUi } from './ui.ts'

/** Pixels a hand moves for the whole way of a control. A finger is less exact than a mouse, so it gets more. */
const WAY = { mouse: 190, touch: 230 }, FINE = 6
/** How far a press may stray and still be a press. A finger rolls a little as it lands. */
const SLACK = { mouse: 3, touch: 7 }
/** Once the hand has clearly turned the other way, that is the direction that counts. */
const TURNED = 22
/** Degrees a knob turns from one end to the other, and how near its middle a hand has no clear angle. */
export const SWEEP = 300
const HUB = 7
/** The middle of a knob on the screen, for those who chose to turn knobs in a circle. */
export const hub = (el: Element) => { if (useUi.getState().turn !== 'round') return undefined; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 } }
export const kind = (e: { pointerType: string }) => (e.pointerType === 'touch' ? 'touch' : 'mouse')

/**
 * One hand turning one control. Every movement counts from where the control stood, so touching it changes nothing. The hand goes up and
 * down or left and right as it likes: the direction it mostly moves in is followed, and the other is ignored, so a slanted movement never
 * works against itself. The first pixels, which decide whether this is a press or a movement, are not added to the value.
 * With a middle to go round, the hand turns the control in a circle instead, as far as the knob itself turns.
 */
export class Turn {
  moved = false
  /** Slower, for exact values: a second finger, or Shift. */
  fine = false
  private axis: 'x' | 'y' = 'y'
  private readonly way: number
  private readonly slack: number
  readonly id: number
  private n: number
  private x: number
  private y: number
  private ax: number
  private ay: number
  private readonly round: { x: number; y: number } | undefined
  constructor(id: number, x: number, y: number, n: number, by: 'mouse' | 'touch' = 'mouse', steps = 0, round?: { x: number; y: number }) {
    this.round = round
    this.id = id
    this.n = n
    this.x = this.ax = x
    this.y = this.ay = y
    // A control of few positions needs a shorter way, but never so short that a tremble changes it.
    this.way = steps > 1 ? Math.min(WAY[by], Math.max(80, steps * 26)) : WAY[by]
    this.slack = SLACK[by]
  }
  /** Where the control stands now, 0 to 1, or null while this is still a press. */
  to(x: number, y: number, fine = false): number | null {
    const ax = Math.abs(x - this.ax), ay = Math.abs(y - this.ay)
    if (!this.moved) {
      if (Math.hypot(ax, ay) < this.slack) return null
      this.moved = true
      this.axis = ax > ay ? 'x' : 'y'
      this.x = this.ax = x
      this.y = this.ay = y
      return null
    }
    if (this.round) return this.circle(x, y, this.round, fine)
    const own = this.axis === 'x' ? ax : ay, other = this.axis === 'x' ? ay : ax
    if (other > TURNED && other > own * 2) this.axis = this.axis === 'x' ? 'y' : 'x'
    if (own > TURNED || other > TURNED) { this.ax = x; this.ay = y }
    const d = this.axis === 'x' ? x - this.x : this.y - y
    this.x = x
    this.y = y
    this.n = Math.max(0, Math.min(1, this.n + d / (this.way * (fine || this.fine ? FINE : 1))))
    return this.n
  }
  private circle(x: number, y: number, m: { x: number; y: number }, fine: boolean) {
    // Across the middle the angle leaps about, so nothing counts until the hand is out again.
    const near = (px: number, py: number) => Math.hypot(px - m.x, py - m.y) < HUB
    if (!near(x, y) && !near(this.x, this.y)) {
      let d = ((Math.atan2(y - m.y, x - m.x) - Math.atan2(this.y - m.y, this.x - m.x)) * 180) / Math.PI
      if (d > 180) d -= 360
      else if (d < -180) d += 360
      this.n = Math.max(0, Math.min(1, this.n + d / (SWEEP * (fine || this.fine ? FINE : 1))))
    }
    this.x = x
    this.y = y
    return this.n
  }
}

/**
 * Keeps a long press, a double tap or a swipe that starts on this element from becoming a text selection, a magnifier, a menu or a scroll.
 * iOS decides that from the touch itself, whatever the style sheet says, and only a listener that is not passive can answer it. The pointer
 * events still arrive. Only for elements that are played or turned by hand: everything around them scrolls and zooms as usual.
 */
export function useSolid(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const hold = (e: Event) => { if (e.cancelable) e.preventDefault() }
    el.addEventListener('touchstart', hold, { passive: false })
    el.addEventListener('contextmenu', hold)
    return () => { el.removeEventListener('touchstart', hold); el.removeEventListener('contextmenu', hold) }
  }, [ref])
}
