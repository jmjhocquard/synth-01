import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import { onHand } from './hand.ts'
import { type Piece, drawSway } from './line.ts'
import type { Stage } from './stage.ts'

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
/** Where on the screen the line has got to: a little below the middle, just ahead of who reads. */
const TIP = 0.64

let on = false
/**
 * Smooth scrolling, the line that runs ahead of the reader, and the instrument in the room that is seen. One clock drives all of it, so
 * nothing lags behind the page by a frame. Everything is taken back when the reader asks for less motion.
 */
export function start(follow: (f: ((p: Piece[]) => void) | null) => void) {
  // The media query below starts it again by itself.
  if (on) return
  on = true
  gsap.registerPlugin(ScrollTrigger)
  ScrollTrigger.config({ ignoreMobileResize: true })
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    const lenis = new Lenis({ anchors: { offset: -72 }, lerp: 0.14 }), root = document.documentElement
    root.classList.add('moves')
    lenis.on('scroll', ScrollTrigger.update)

    // ---- the line
    let wound: gsap.core.Timeline[] = [], sways: Piece[] = []
    const unwind = () => { for (const t of wound) { t.scrollTrigger?.kill(); t.kill() } wound = []; sways = [] }
    follow((pieces) => {
      unwind()
      for (const p of pieces) {
        const { section, dot, stops, run, branch, sway, reached } = p, total = stops[stops.length - 1][1], h = section.offsetHeight, first = section.id === 'top'
        gsap.set(run, { strokeDasharray: `${total} ${total + 40}`, strokeDashoffset: total })
        const t = gsap.timeline({
          defaults: { ease: 'none' },
          // The first piece draws itself when the page opens; after that it keeps up with the page like the others.
          scrollTrigger: { trigger: section, start: first ? 'top top' : `top ${TIP * 100}%`, end: first ? `bottom ${TIP * 100}%` : `bottom ${TIP * 100}%`, scrub: first ? 0.9 : true, onUpdate: (s) => dot?.classList.toggle('on', s.progress * h >= reached - 2) },
        })
        if (first) { const shown = clamp((innerHeight * TIP) / h); t.fromTo(run, { strokeDashoffset: total * (1 - shown * 0.9) }, { strokeDashoffset: 0, duration: h }) } else for (let i = 1; i < stops.length; i++) t.to(run, { strokeDashoffset: total - stops[i][1], duration: stops[i][0] - stops[i - 1][0] }, stops[i - 1][0])
        if (branch) {
          const long = branch.path.getTotalLength()
          gsap.set(branch.path, { strokeDasharray: `${long} ${long + 40}`, strokeDashoffset: long })
          t.to(branch.path, { strokeDashoffset: 0, duration: branch.to - branch.from }, branch.from)
        }
        if (sway) { sway.tip = sway.from; t.to(sway, { tip: sway.end, duration: sway.end - sway.from }, sway.from); sways.push(p) }
        // So that the time of the line is the height of its section.
        t.set({}, {}, h)
        wound.push(t)
      }
      ScrollTrigger.refresh()
    })

    // ---- what runs across a wide picture while the page goes by
    const maps = [...document.querySelectorAll<HTMLElement>('[data-glide]')].map((el) => gsap.fromTo(el, { x: 0 }, { x: () => Math.min(0, el.parentElement!.clientWidth - el.scrollWidth), ease: 'none', scrollTrigger: { trigger: el, start: 'top 85%', end: 'bottom 25%', scrub: true, invalidateOnRefresh: true } }))

    // ---- the instrument
    const rooms = [...document.querySelectorAll<HTMLElement>('.room[data-scene]')]
    let stage: Stage | null = null, over = false, busy = true, here: HTMLElement | null = null, free = false, last = -1
    const seen = new Map<HTMLElement, number>()
    const inView = new IntersectionObserver((all) => { for (const e of all) seen.set(e.target as HTMLElement, e.isIntersecting ? e.intersectionRatio : 0); choose() }, { threshold: [0, 0.1, 0.3, 0.5, 0.7, 0.9] })
    for (const r of rooms) inView.observe(r)
    /** The instrument stands where most of its room is seen. Everywhere else its picture does. */
    function choose() {
      if (!stage || free) return
      const best = rooms.reduce<HTMLElement | null>((a, r) => ((seen.get(r) ?? 0) > (a ? (seen.get(a) ?? 0) : 0.05) ? r : a), null)
      if (best === here || !best) return
      if (here && (seen.get(here) ?? 0) > 0.3) return
      here?.classList.remove('live')
      here = best
      stage.enter(here, here.dataset.scene!)
      last = -1
      busy = true
      draw(gsap.ticker.time, 0)
      here.classList.add('live')
    }
    function draw(time: number, dt: number) {
      if (!stage || !(here || free)) return
      const b = here?.getBoundingClientRect(), f = b ? clamp((innerHeight - b.top) / (innerHeight + b.height)) : 0.5
      if (f !== last || busy) { last = f; busy = stage.show(f, time, dt) }
    }
    const tick = (time: number, delta: number) => {
      lenis.raf(time * 1000)
      for (const p of sways) if (ScrollTrigger.isInViewport(p.section)) drawSway(p.sway!, time)
      if (stage && !document.hidden && (free || (here && (seen.get(here) ?? 0) > 0))) draw(time, Math.min(0.1, delta / 1000))
    }
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    const deaf = onHand(() => { busy = true })
    const near = new IntersectionObserver((all) => { if (!all.some((e) => e.isIntersecting)) return; near.disconnect(); void build() }, { rootMargin: '20% 0px' })
    for (const r of rooms) near.observe(r)
    const size = new ResizeObserver(() => { stage?.resize(); busy = true })

    async function build() {
      // A reader who saves data, or whose processor would have to draw everything, keeps the pictures: they show the same.
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
      const [{ openDrawing }, { Stage }] = await Promise.all([import('../../../src/three/room.ts'), import('./stage.ts')])
      const drawing = await openDrawing().catch((e: Error) => { console.info(e.message); return null })
      if (!drawing) return
      if (over || (drawing.soft && !location.search.includes('draw'))) { drawing.context.getExtension('WEBGL_lose_context')?.loseContext(); return }
      const made = new Stage(drawing)
      made.renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (free) $<HTMLDialogElement>('#viewer').close(); drop() })
      try {
        await made.load(new URL('./models/synth01.glb', document.baseURI).href)
      } catch (e) {
        // The pictures stay, and show the same.
        console.info('The instrument could not be loaded:', e instanceof Error ? e.message : e)
        made.dispose()
        return
      }
      if (over) return made.dispose()
      stage = made
      root.classList.add('live')
      $('.free').hidden = false
      for (const r of rooms) size.observe(r)
      choose()
    }
    function drop() {
      here?.classList.remove('live')
      here = null
      stage?.dispose()
      stage = null
      root.classList.remove('live')
      $('.free').hidden = true
      size.disconnect()
    }

    // ---- the instrument in the hand
    const viewer = $<HTMLDialogElement>('#viewer'), hands = new AbortController(), to = { signal: hands.signal }
    $('#free').addEventListener('click', () => {
      if (!stage) return
      free = true
      here?.classList.remove('live')
      lenis.stop()
      viewer.showModal()
      const c = stage.renderer.domElement
      stage.hold($('#room'), () => { busy = true })
      size.observe($('#room'))
      c.tabIndex = 0
      c.setAttribute('role', 'application')
      c.setAttribute('aria-label', 'The instrument. Arrow keys turn it, plus and minus bring it closer.')
      c.focus()
      busy = true
    }, to)
    $('#reset').addEventListener('click', () => { stage?.reset(); busy = true }, to)
    $('#leave').addEventListener('click', () => viewer.close(), to)
    viewer.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.1] }[e.key]
      if (!turn || !stage || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      stage.nudge(turn[0], turn[1], turn[2])
      busy = true
    }, to)
    viewer.addEventListener('close', () => {
      free = false
      lenis.start()
      size.unobserve($('#room'))
      const c = stage?.renderer.domElement
      if (c) { c.removeAttribute('role'); c.removeAttribute('aria-label'); c.removeAttribute('tabindex') }
      stage?.free()
      here = null
      choose()
    }, to)

    return () => {
      over = true
      hands.abort()
      if (viewer.open) viewer.close()
      near.disconnect()
      inView.disconnect()
      deaf()
      drop()
      unwind()
      for (const m of maps) { m.scrollTrigger?.kill(); m.revert() }
      gsap.ticker.remove(tick)
      lenis.destroy()
      root.classList.remove('moves')
      follow(null)
    }
  })
}
