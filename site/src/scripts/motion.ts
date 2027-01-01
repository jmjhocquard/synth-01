import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Lenis from 'lenis'
import type { Stage } from './stage.ts'

const $ = <T extends HTMLElement>(q: string) => document.querySelector<T>(q)!
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
const BAR = () => $('.bar').offsetHeight

/**
 * Smooth scrolling, the printed line that follows the reader, and the instrument behind the story. One clock drives all three, so the
 * camera never lags behind the page by a frame. Everything is taken back when the reader asks for less motion.
 */
export function start() {
  gsap.registerPlugin(ScrollTrigger)
  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    const lenis = new Lenis({ anchors: { offset: -64 }, lerp: 0.14 }), line = $('.way i'), root = document.documentElement
    lenis.on('scroll', ScrollTrigger.update)
    gsap.fromTo(line, { '--at': 0 }, { '--at': 1, ease: 'none', scrollTrigger: { trigger: '.story', start: 'top center', end: 'bottom center', scrub: true } })

    const scenes = [...document.querySelectorAll<HTMLElement>('.scene')], room = $('#stage')
    let low = false, stage: Stage | null = null, over = false, seen = false, busy = true, at = 0, goal = 0, free = false, middles: number[] = []
    /** The scroll position at which the words of each stop stand in the middle of the part that is free for them. */
    const measure = () => {
      const h = innerHeight, head = BAR()
      low = root.classList.contains('live') && getComputedStyle(room).marginLeft === '0px'
      const mid = low ? (head + room.offsetHeight + h) / 2 : (head + h) / 2
      middles = scenes.map((s) => { const b = s.getBoundingClientRect(); return b.top + b.height / 2 + scrollY - mid })
      busy = true
    }
    /** From the scroll position to the number of the stop. Near a stop the camera rests, so that there is time to read. */
    const where = (y: number) => {
      const from = [middles[0] - innerHeight * 0.85, ...middles]
      let i = 0
      while (i < from.length - 2 && y > from[i + 1]) i++
      // Where the words wait below the picture, the camera waits with them for longer.
      const rest = low ? 0.27 : 0.16
      return i + clamp(((y - from[i]) / (from[i + 1] - from[i]) - rest) / (1 - 2 * rest))
    }
    const tick = (time: number, delta: number) => {
      lenis.raf(time * 1000)
      if (!stage || !(seen || free) || document.hidden) return
      goal = where(scrollY)
      const dt = Math.min(0.1, delta / 1000), from = at
      at = Math.abs(goal - at) < 0.0005 ? goal : at + (goal - at) * (1 - Math.exp(-9 * dt))
      if (at !== from || busy) busy = stage.show(at, time, dt)
    }
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    const near = new IntersectionObserver(([e]) => { if (!e.isIntersecting) return; near.disconnect(); void build() }, { rootMargin: '100% 0px' })
    near.observe($('.story'))
    const inView = new IntersectionObserver(([e]) => { seen = e.isIntersecting; busy = true })
    inView.observe($('.story'))
    const size = new ResizeObserver(() => { stage?.resize(); ScrollTrigger.refresh() })
    ScrollTrigger.addEventListener('refresh', measure)

    async function build() {
      // A reader who saves data, or whose processor would have to draw everything, keeps the pictures: they show the same.
      if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
      const [{ openDrawing }, { Stage }] = await Promise.all([import('../../../src/three/room.ts'), import('./stage.ts')])
      const drawing = await openDrawing()
      if (over || (drawing.soft && !location.search.includes('draw'))) { drawing.context.getExtension('WEBGL_lose_context')?.loseContext(); return }
      const made = new Stage(room, drawing, scenes.map((s) => s.dataset.scene!))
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
      // What the reader is looking at stays where it is while the pictures give way to the instrument.
      const here = scenes.find((s) => s.getBoundingClientRect().bottom > innerHeight / 2), before = here?.getBoundingClientRect().top ?? 0, inside = $('.story').getBoundingClientRect().top < innerHeight
      stage = made
      root.classList.add('live')
      $('.free').hidden = false
      if (inside && here) lenis.scrollTo(scrollY + here.getBoundingClientRect().top - before, { immediate: true, force: true })
      made.resize()
      size.observe(room)
      ScrollTrigger.refresh()
      at = where(scrollY)
      gsap.fromTo(made.renderer.domElement, { opacity: 0 }, { opacity: 1, duration: 0.5, clearProps: 'opacity' })
    }
    function drop() {
      stage?.dispose()
      stage = null
      root.classList.remove('live')
      $('.free').hidden = true
      size.disconnect()
      ScrollTrigger.refresh()
    }

    // ---- the instrument in the hand
    const viewer = $<HTMLDialogElement>('#viewer'), hands = new AbortController(), on = { signal: hands.signal }
    $('#free').addEventListener('click', () => {
      if (!stage) return
      free = true
      lenis.stop()
      viewer.showModal()
      const c = stage.renderer.domElement
      stage.hand($('#room'), true, () => { busy = true })
      size.observe($('#room'))
      c.tabIndex = 0
      c.setAttribute('role', 'application')
      c.setAttribute('aria-label', 'The instrument. Arrow keys turn it, plus and minus bring it closer.')
      c.focus()
      busy = true
    }, on)
    $('#reset').addEventListener('click', () => { stage?.reset(); busy = true }, on)
    $('#leave').addEventListener('click', () => viewer.close(), on)
    viewer.addEventListener('keydown', (e) => {
      const turn = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08], '+': [0, 0, 0.9], '=': [0, 0, 0.9], '-': [0, 0, 1.1] }[e.key]
      if (!turn || !stage || e.ctrlKey || e.metaKey) return
      e.preventDefault()
      stage.nudge(turn[0], turn[1], turn[2])
      busy = true
    }, on)
    viewer.addEventListener('close', () => {
      free = false
      lenis.start()
      size.unobserve($('#room'))
      const c = stage?.renderer.domElement
      if (c) { c.removeAttribute('role'); c.removeAttribute('aria-label'); c.removeAttribute('tabindex') }
      stage?.hand(room, false, () => {})
      stage?.resize()
      busy = true
    }, on)

    return () => {
      over = true
      hands.abort()
      if (viewer.open) viewer.close()
      near.disconnect()
      inView.disconnect()
      drop()
      ScrollTrigger.removeEventListener('refresh', measure)
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  })
}
