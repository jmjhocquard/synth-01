import type { Page } from '@playwright/test'

/** What is looked at in one go: the case with its places, an open window, or an open menu. Each thing found is one line: what, which, where. */
export interface Found { kind: string; what: string; at: string }

/**
 * Things that are as they are on purpose. Each has a name (of the kind, and of the thing) and a reason. Sizes are never loosened here:
 * what is not named has to meet the numbers.
 */
export const MEANT: { kind: RegExp; what: RegExp; why: string; /** Only on pages narrower than this. */ below?: number; /** Only on pages no higher than this. */ low?: number }[] = [
  { kind: /target|covered|overlap/, what: /^\.keys /, why: 'the keys of a keyboard: an octave has to fit under two hands, and the black keys lie over the white ones' },
  { kind: /target/, what: /^\.(steps|lane|vel) /, why: 'the cells of a grid in time: as many as a bar has; the row on the front edge has the same steps in the size of a finger' },
  { kind: /target|overlap|covered/, what: /^\.roll /, why: 'the notes of the piano roll are as long and as high as the music makes them' },
  { kind: /target|covered|overlap/, what: /^\.diagram /, why: 'the sockets of the drawing of the cables: it is zoomed by hand, and "From a list" has the same in full size' },
  { kind: /target/, what: /^\.stations .*, answers on (2[4-9]|[34]\d)x(4[4-9]|[5-9]\d)$/, below: 360, why: 'all eight places in one press: at 320 they share 320 px; each still has the 24 px that WCAG 2.2 asks for (2.5.8) and the whole height of a finger' },
  { kind: /target/, what: /^\.stations .*, answers on (3[4-9]|4\d)x(4[4-9]|[5-9]\d)$/, below: 430, why: 'eight places, one row, one thumb: from 360 on each has 34 px or more and the whole height of a finger; from 430 on all of them are 44 by 44' },
  { kind: /target/, what: /^\.lip (keys|pads|steps|Octave down|Octave up|All keys\. Now [A-G]#?-?\d+|Hold|Arp|Chord), answers on (2[4-9]|[34]\d)x(4[4-9]|[5-9]\d)$/, below: 600, why: 'one row, one hand: everything that changes the keys stands in the single row over them on a phone; each has the full height of a finger and at least the 24 px of WCAG 2.2 (2.5.8)' },
  { kind: /target/, what: /^\.who (Previous sound|Next sound|About .*|Save sound|More about the sound|3D|Cables|Changed), answers on (2[4-9]|[34]\d)x(4[4-9]|[5-9]\d)$/, below: 600, why: 'one row, one hand: the name of the sound needs the width in the single row that it shares with these keys; each has the full height of a finger and at least the 24 px of WCAG 2.2 (2.5.8)' },
  { kind: /target/, what: /^\.(voices|who|tools) (?!Close)[^“]*, answers on (2[4-9]|[3-9]\d|\d{3})x(3[6-9]|[4-9]\d)$/, low: 480, why: 'one row, one hand: on a phone on its side 375 to 430 px is all the height there is, and the whole head stands in one row; each key has at least 24 by 36' },
  { kind: /target/, what: /^\.stations .*, answers on (4[4-9]|[5-9]\d)x(4\d|[5-9]\d)$/, low: 480, why: 'on a phone on its side nine places share the whole height of the left edge, 375 px at the least; each is at least 44 wide and 40 high' },
  { kind: /target/, what: /^\.pads [A-G]#?-?\d+, answers on (2[4-9]|[34]\d)x(4[4-9]|[5-9]\d)$/, below: 376, why: 'one row, one hand: eight pads side by side are the two hands of the groove box; up to 375 px wide each has 24 px or more and the whole height of a finger' },
  { kind: /overlap/, what: /^\.mixer .* with \.mixer Instrument [A-H], actions/, why: 'the sign with three dots stands on the head of its strip, which is itself the key of the instrument: that each keeps its own middle is looked at under "covered"' },
  { kind: /leaves its parent/, what: /^\.who Previous sound,/, why: 'the arrow before the name hangs in the margin of the page, so that its point and not its box stands on the edge' },
  { kind: /^cut$/, what: /“(Extraordinarily|Nachtspaziergang).* \(whole in its title\)$/, why: 'a name that a person gave may end after two lines: the whole of it is in the title, in About and in the library. The two names are those the test gives; a name that comes with the instrument has to be whole' },
  { kind: /uneven base line/, what: /^\.stations .* beside \.stations .*, -?2(\.\d)? px$/, why: 'the key of the place that is open is latched: it stays 2 px lower than its neighbours, as in a bank of switches' },
  { kind: /sideways/, what: /^dialog Family: /, why: 'the kinds of sounds on a phone: ten keys with a pictogram in one row to push, and the one at the edge is cut, which shows that it goes on' },
  { kind: /small text/, what: /^\.flat /, why: 'the flat drawing is a picture of the whole front, as large as the place lets it be; every control on it stands in its own place with its name and value in full size' },
  { kind: /sideways/, what: /^(\.(roll|lane|vel|steps|song-map|mixer|diagram-wrap|keys|pats|of-stage|snap-row|pictures)|\. nav) /, why: 'a line in time, the strips of eight instruments, a row of words or pictures: they go on sideways, and what is there shows that by being cut in the middle' },
]

/** Looks at everything in the topmost layer. Runs in the page. */
const inspect = ({ coarse, scope }: { coarse: boolean; scope: string }) => {
  type Box = { l: number; t: number; r: number; b: number }
  const out: Found[] = [], W = document.documentElement.clientWidth, H = innerHeight, root = document.querySelector(scope)!, LEAST = coarse ? 44 : 24
  const style = new Map<Element, CSSStyleDeclaration>(), css = (e: Element) => { let s = style.get(e); if (!s) { s = getComputedStyle(e); style.set(e, s) } return s }
  const box = (e: Element | Range): Box => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom } }, w = (b: Box) => b.r - b.l, h = (b: Box) => b.b - b.t
  const says = (b: Box) => `${Math.round(b.l)},${Math.round(b.t)} ${Math.round(w(b))}x${Math.round(h(b))}`
  const PARTS = ['.flat', '.keys', '.steps', '.lane', '.vel', '.roll', '.diagram', '.diagram-wrap', '.six-keys', '.pads', '.voices', '.stations', '.plate-head', '.who', '.machine', '.lip', '.lead', '.sub', '.quick', '.heard', '.of-stage', '.tools', '.cam', '.homeward', '.gate', '.notes-bar', '.notes-tools', '.foot-of', '.mixer', '.scenes', '.song-map', '.scene-tools', '.patch-head', '.rack', '.side', '.panel-bar', '.menu', '.pop', 'dialog']
  const name = (e: Element) => { const part = PARTS.find((q) => e.closest(q)), own = (e.getAttribute('aria-label') ?? (e as HTMLInputElement).labels?.[0]?.textContent ?? e.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 44); return `${part ?? ''} ${own || `${e.tagName.toLowerCase()}.${e.getAttribute('class') ?? ''}`}`.replace(/^ /, '. ') }
  const add = (kind: string, e: Element, b: Box, more = '') => { out.push({ kind, what: name(e) + more, at: says(b) }) }
  /** Words for a screen reader only: cut down to nothing, by the class or by the same rule in a narrow place. */
  const unseen = (e: Element) => { for (let p: Element | null = e; p; p = p.parentElement) if (css(p).clipPath.startsWith('inset(50%')) return true; return false }
  const seen = (e: Element) => !e.closest('[inert]') && e.checkVisibility({ visibilityProperty: true, opacityProperty: true, contentVisibilityAuto: true }) && !e.closest('.sr') && !unseen(e)
  /** What stays where it is while the rest goes by under it. */
  const stuck = (e: Element) => { for (let p: Element | null = e; p; p = p.parentElement) if (css(p).position === 'sticky') return p; return null }
  /** What is left of a box after everything it scrolls or is cut in. */
  const shown = (e: Element, b: Box): Box => { const q = { l: Math.max(b.l, 0), t: Math.max(b.t, 0), r: Math.min(b.r, W), b: Math.min(b.b, H) }; for (let p = e.parentElement; p && p !== document.documentElement; p = p.parentElement) { const s = css(p); if (s.overflowX === 'visible' && s.overflowY === 'visible') { if (s.position === 'fixed') break; continue } const k = box(p); q.l = Math.max(q.l, k.l); q.t = Math.max(q.t, k.t); q.r = Math.min(q.r, k.r); q.b = Math.min(q.b, k.b); if (s.position === 'fixed') break } return q }
  const scrolls = (e: Element, way: 'X' | 'Y') => { for (let p = e.parentElement; p; p = p.parentElement) { const o = way === 'X' ? css(p).overflowX : css(p).overflowY; if ((o === 'auto' || o === 'scroll') && (way === 'X' ? p.scrollWidth > p.clientWidth + 1 : p.scrollHeight > p.clientHeight + 1)) return true } return false }
  const controls = [...root.querySelectorAll<HTMLElement>('button, select, input, textarea, summary, a[href], [role="slider"][tabindex], [role="button"]')].filter((e) => !e.matches('[type="file"], [type="hidden"]') && seen(e) && w(box(e)) > 2 && h(box(e)) > 2)
  /** Whether a place on the page belongs to a control: to itself, to its label, or to the dial it turns. */
  const its = (e: HTMLElement, x: number, y: number) => { const t = document.elementFromPoint(x, y); return !!t && (e === t || e.contains(t) || t.closest('label')?.control === e || (e.matches('input') && !!e.closest('.dial, .fader, .ctl') && e.closest('.dial, .fader, .ctl') === t.closest('.dial, .fader, .ctl') && !t.closest('button'))) }

  // 1 and 5. Texts: whole, inside what they belong to, and large enough to read.
  const texts: [Element, Box, string][] = []
  const pen = document.createElement('canvas').getContext('2d')!
  /** The place the letters take: the box of a line also holds the room above and below them that no letter of this font reaches. */
  const ink = (r: Range, e: Element): Box => { const b = box(r); if (e.closest('svg')) return b; pen.font = css(e).font; const m = pen.measureText('Hhgp'); return { ...b, t: b.t + Math.max(0, m.fontBoundingBoxAscent - m.actualBoundingBoxAscent), b: b.b - Math.max(0, m.fontBoundingBoxDescent - m.actualBoundingBoxDescent) } }
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n: Node | null; (n = walker.nextNode()); ) {
    const e = n.parentElement!
    if (!n.textContent!.trim() || e.closest('option, script, style, title') || !seen(e)) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const b = ink(range, e)
    if (w(b) < 2 || h(b) < 2) continue
    const svg = e.closest('svg') as SVGSVGElement | null, size = Number.parseFloat(css(e).fontSize) * (svg ? ((e as unknown as SVGGraphicsElement).getScreenCTM?.()?.a ?? 1) : 1), words = ` “${n.textContent!.trim().slice(0, 30)}”`
    if (!svg) { const s = css(e), k = box(e), q = shown(e, b); if (s.overflowX !== 'visible' || s.overflowY !== 'visible') { q.l = Math.max(q.l, k.l); q.r = Math.min(q.r, k.r); q.t = Math.max(q.t, k.t); q.b = Math.min(q.b, k.b) } if (w(q) > 2 && h(q) > 2) texts.push([e, q, words]) }
    if (size < 10.95) add('small text', e, b, `${words} ${size.toFixed(1)} px`)
    if ((b.r > W + 1.5 || b.l < -1.5) && !scrolls(e, 'X')) add('leaves the page', e, b, words)
    let whole = true
    const full = e.closest('[title]')?.getAttribute('title')?.includes(n.textContent!.trim()) ? ' (whole in its title)' : ''
    for (let p: Element | null = e; p && p !== root.parentElement; p = p.parentElement) {
      const s = css(p), k = box(p)
      if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && w(k) > 4 && (b.r > k.r + 1.5 || b.l < k.l - 1.5)) { add('cut', e, b, `${words} in ${Math.round(w(k))} px${full}`); whole = false; break }
      if ((s.overflowY === 'hidden' || s.overflowY === 'clip') && h(k) > 4 && (b.b > k.b + 1.5 || b.t < k.t - 1.5)) { add('cut', e, b, `${words} in ${Math.round(h(k))} px of height${full}`); whole = false; break }
      if (/auto|scroll/.test(s.overflowX + s.overflowY)) break
    }
    const key = e.closest('button, summary, .pop, dialog')
    if (key && whole) { const k = box(key); if (b.r > k.r + 1.5 || b.l < k.l - 1.5 || (key.matches('button') && (b.b > k.b + 2 || b.t < k.t - 2))) add('leaves its parent', e, b, `${words} out of ${says(k)}`) }
  }

  // 2. No two words share a place.
  for (const [i, [e, a, u]] of texts.entries()) for (const [f, b, v] of texts.slice(i + 1)) {
    const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t)
    // The box of a line of letters is higher than the letters: a third of it is air.
    if (x > 1.5 && y > Math.min(h(a), h(b)) / 3 && !e.contains(f) && !f.contains(e) && stuck(e) === stuck(f)) add('words overlap', e, a, `${u} with${v} (${Math.round(x)}x${Math.round(y)})`)
  }
  // 1. Nothing goes on sideways but what is meant to.
  for (const e of [root, ...root.querySelectorAll('*')]) if (/auto|scroll/.test(css(e).overflowX) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 4 && seen(e)) add('sideways', e, box(e), `: ${e.scrollWidth - e.clientWidth} px more than there is room`)

  // 1. Controls that leave the page, or the plate they stand on.
  for (const e of controls) {
    const b = box(e)
    if ((b.r > W + 1.5 || b.l < -1.5) && !scrolls(e, 'X')) add('leaves the page', e, b)
    else if ((b.b > H + 1.5 || b.t < -1.5) && !scrolls(e, 'Y')) add('leaves the page', e, b)
    const plate = e.parentElement?.closest('[popover], dialog, .lead, .sub, .inst, fieldset, .panel, .who, .machine, .lip, .plate-head, .voices'), k = plate && box(plate)
    if (plate && k && w(k) > 0 && (b.r > k.r + 1.5 || b.l < k.l - 1.5) && !scrolls(e, 'X')) add('leaves its parent', e, b, `, out of ${says(k)}`)
  }

  // 2. No two controls share a place, and no message lies on one.
  const free = controls.filter((e) => !e.matches('.dial input, .fader input, .ctl input[type=range]')).map((e) => [e, shown(e, box(e))] as const).filter(([, b]) => w(b) > 3 && h(b) > 3)
  for (const [i, [e, a]] of free.entries()) for (const [f, b] of free.slice(i + 1)) {
    const x = Math.min(a.r, b.r) - Math.max(a.l, b.l), y = Math.min(a.b, b.b) - Math.max(a.t, b.t)
    if (x > 2 && y > 2 && !e.contains(f) && !f.contains(e) && stuck(e) === stuck(f)) add('overlap', e, a, ` with ${name(f)} (${Math.round(x)}x${Math.round(y)})`)
  }
  for (const m of document.querySelectorAll('.notice')) if (seen(m)) { const a = box(m); for (const [e, b] of free) if (!m.contains(e) && Math.min(a.r, b.r) - Math.max(a.l, b.l) > 2 && Math.min(a.b, b.b) - Math.max(a.t, b.t) > 2) add('notice over', e, b, `: “${m.textContent!.trim().slice(0, 40)}”`) }

  // 4. Neighbours of one kind in a row: one height, one base line.
  const kind = (e: HTMLElement) => `${e.tagName}${e.matches('.icon, .more') ? '.icon' : e.matches('.word-key') ? '.word' : e.matches('.small') ? '.small' : ''}`
  for (const p of new Set(controls.map((e) => e.parentElement!))) {
    if (p.closest('.keys, .steps, .lane, .roll, .diagram, .vel')) continue
    const own = controls.filter((e) => e.parentElement === p)
    for (const [i, e] of own.slice(1).entries()) {
      const d = own[i], a = box(d), b = box(e)
      if (kind(d) !== kind(e) || Math.min(a.b, b.b) - Math.max(a.t, b.t) < Math.min(h(a), h(b)) / 2) continue
      if (Math.abs(h(a) - h(b)) > 1) add('uneven height', e, b, ` beside ${name(d)}, ${Math.round(h(a))} high`)
      const line = (x: HTMLElement) => { const t = document.createTreeWalker(x, NodeFilter.SHOW_TEXT); for (let n: Node | null; (n = t.nextNode()); ) if (n.textContent!.trim() && seen(n.parentElement!)) { const r = document.createRange(); r.selectNodeContents(n); const q = r.getClientRects(), c = css(n.parentElement!); pen.font = c.font; return q.length === 1 ? [q[0].bottom - pen.measureText('x').fontBoundingBoxDescent, c.fontSize] as const : null } return null }, u = line(d), v = line(e)
      if (u && v && u[1] === v[1] && Math.abs(u[0] - v[0]) > 1) add('uneven base line', e, b, ` beside ${name(d)}, ${(v[0] - u[0]).toFixed(1)} px`)
    }
  }

  // 3 and 6. Each control where a hand finds it: brought into sight, its middle is its own, and the place that answers is large enough.
  for (const e of controls) {
    if ((e as HTMLButtonElement).disabled) continue
    // A link may go on in the next line: then its first piece is what is pressed.
    const own = () => { const all = css(e).display === 'inline' ? e.getClientRects() : []; return all.length > 1 ? { l: all[0].left, t: all[0].top, r: all[0].right, b: all[0].bottom } : box(e) }
    let b = own(), s = shown(e, b)
    const inSight = () => { const x = (b.l + b.r) / 2, y = (b.t + b.b) / 2; return x > s.l && x < s.r && y > s.t && y < s.b && its(e, x, y) }
    // Brought whole into sight, as a hand would: to the middle first, then to either end, in case something stays in the way.
    for (const block of ['center', 'end', 'start'] as const) { if (inSight() && w(s) > w(b) - 1 && h(s) > h(b) - 1) break; if (!scrolls(e, 'X') && !scrolls(e, 'Y')) break; e.scrollIntoView({ block, inline: 'center', behavior: 'instant' }); b = own(); s = shown(e, b) }
    if (!inSight()) { e.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }); b = own(); s = shown(e, b) }
    const x = (b.l + b.r) / 2, y = (b.t + b.b) / 2
    if (!inSight()) { const t = document.elementFromPoint(x, y); add('covered', e, b, ` by ${t ? name(t) : 'the edge of the page'}`); continue }
    // From the middle outwards as long as the same control answers: what lies round it (a pseudo element, its label) counts.
    const reach = (dx: number, dy: number) => { let n = 0; while (n < LEAST && its(e, x + dx * (n + 1), y + dy * (n + 1))) n++; return n }
    const wide = w(b) >= LEAST && reach(1, 0) + reach(-1, 0) >= LEAST - 2 ? w(b) : reach(1, 0) + reach(-1, 0) + 1, tall = reach(0, 1) + reach(0, -1) + 1, high = h(b) >= LEAST && tall >= LEAST - 2 ? h(b) : tall
    if (Math.min(wide, high) < LEAST - 0.6) add('small target', e, b, `, answers on ${Math.round(wide)}x${Math.round(high)}`)
  }
  return out
}
/** What is wrong in the topmost layer of the page, without what is meant to be so. */
export async function faults(page: Page, coarse: boolean, scope = '.case') {
  const got = await page.evaluate(inspect, { coarse, scope })
  const { width: wide, height: high } = page.viewportSize()!
  return got.filter((x) => !MEANT.some((m) => wide < (m.below ?? Infinity) && high <= (m.low ?? Infinity) && m.kind.test(x.kind) && m.what.test(x.what)))
}
