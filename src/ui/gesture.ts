import type * as React from 'react'
import { useEffect } from 'react'

/** Pixels a hand moves for the whole way of a control. A finger is less exact than a mouse, so it gets more. */
const WAY = { mouse: 190, touch: 230 }, FINE = 6
/** How far a press may stray and still be a press. A finger rolls a little as it lands. */
const SLACK = { mouse: 3, touch: 7 }
/** Once the hand has clearly turned the other way, that is the direction that counts. */
const TURNED = 22
export const kind = (e: { pointerType: string }) => (e.pointerType === 'touch' ? 'touch' : 'mouse')

/**
 * One hand turning one control. Every movement counts from where the control stood, so touching it changes nothing. The hand goes up and
 * down or left and right as it likes: the direction it mostly moves in is followed, and the other is ignored, so a slanted movement never
 * works against itself. The first pixels, which decide whether this is a press or a movement, are not added to the value.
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
  constructor(id: number, x: number, y: number, n: number, by: 'mouse' | 'touch' = 'mouse', steps = 0) {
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
    const own = this.axis === 'x' ? ax : ay, other = this.axis === 'x' ? ay : ax
    if (other > TURNED && other > own * 2) this.axis = this.axis === 'x' ? 'y' : 'x'
    if (own > TURNED || other > TURNED) { this.ax = x; this.ay = y }
    const d = this.axis === 'x' ? x - this.x : this.y - y
    this.x = x
    this.y = y
    this.n = Math.max(0, Math.min(1, this.n + d / (this.way * (fine || this.fine ? FINE : 1))))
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
