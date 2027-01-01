import { useEffect, useRef, useState } from 'react'
import { FIREFOX, host } from '../audio/host.ts'
import { TELE } from '../audio/protocol.ts'
import { OUTPUTS } from '../spec/instrument.ts'
import { useForm } from '../three/form.ts'
import type { LayerId } from '../three/model.ts'
import { Slide, portName } from './parts.tsx'
import { landOn, setUi, useUi, view } from './ui.ts'

const LAYERS: { id: LayerId; name: string; text: string }[] = [
  { id: 'panel', name: 'Control panel', text: 'Knobs, faders, switches and jacks. Each one moves a value in the sound engine directly; nothing here is painted on.' },
  { id: 'board', name: 'Main board', text: 'Carries the shafts, slide tracks and sockets behind every control. In the app this is the patch: twenty-one modules, wired by default and rewired by your cables.' },
  { id: 'deck', name: 'Playing deck', text: 'Transport, sixteen step buttons, buttons for the instruments A to D and for pages, tempo, swing and the two wheels.' },
  { id: 'deckboard', name: 'Sequencer board', text: 'Switches under the deck. The real sequencer counts audio samples, so its timing does not depend on the screen.' },
  { id: 'keys', name: 'Keybed', text: 'Thirty-seven keys on rear hinges. Pressing nearer the front edge plays louder.' },
  { id: 'power', name: 'Power supply', text: 'A transformer and rectifier, as a real instrument would need. The software needs none of it.' },
  { id: 'chassis', name: 'Enclosure', text: 'Folded base, its feet and the rear connector plate. Its sockets are design only: your device plays the sound.' },
]
const PADS: (typeof LAYERS)[number] = { id: 'keys', name: 'Pad tray', text: 'Sixteen pads in the place of the keys. The tray is screwed into the same opening; everything else stays as it is.' }
export function Inside() {
  const [open, setOpen] = useState(1), [layer, setLayer] = useState<LayerId | null>(null)
  const form = useForm(), list = useRef<HTMLUListElement>(null), stats = useRef<HTMLDListElement>(null), three = useUi((u) => u.stage === 'ready' && !u.flat)
  // Set once the camera has been told to look inside, which opens everything.
  useEffect(() => { view.stage?.setOpen(open) }, [open])
  useEffect(() => { view.stage?.only(layer) }, [layer])
  useEffect(() => {
    let last = 0
    const show = () => {
      const f = host.tele
      list.current?.querySelectorAll<HTMLElement>('i').forEach((el, i) => { el.style.setProperty('--v', String(Math.min(1, Math.sqrt(f[TELE.jacks + i])))) })
      const now = performance.now()
      if (now - last < 400) return
      last = now
      const s = view.stage?.stats, on = host.state === 'running'
      const text = [on ? String(f[TELE.voices]) : 'Audio is off', on ? `${(f[TELE.load] * 100).toFixed(0)}% of one core` : 'Audio is off', on ? (FIREFOX ? 'Not available in Firefox' : `${(host.latency * 1000).toFixed(1)} ms`) : 'Audio is off', on ? `${(host.rate / 1000).toFixed(1)} kHz` : 'Audio is off', s ? `${s.ms.toFixed(1)} ms, ${s.calls} draw calls` : 'No 3D view']
      stats.current?.querySelectorAll('dd').forEach((d, i) => { d.textContent = text[i] })
    }
    show()
    const id = setInterval(show, 500), off = host.onTele(show)
    return () => { clearInterval(id); off() }
  }, [])
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: a scrolling region must be reachable by keyboard
    <section className="side inside" aria-label="Inside the instrument" tabIndex={0}>
      <div className="inside-top"><h2>Inside the instrument</h2><button type="button" onClick={(e) => { setUi({ inside: false }); landOn(e, '.cam [aria-pressed]', '#main') }}>Close it up</button></div>
      {three && <div className="inside-open"><Slide label="Take apart" value={open} min={0} max={1} step={0.01} text={`${Math.round(open * 100)}%`} onChange={setOpen} /></div>}
      <div className="layers" role="group" aria-label="Show one layer">
        {three && <button type="button" aria-pressed={layer === null} onClick={() => setLayer(null)}>Everything</button>}
        {LAYERS.map((q) => (q.id === 'keys' && form === 'pads' ? PADS : q)).map((l) => <div key={l.id} className={layer === l.id ? 'on' : ''}>{three ? <button type="button" aria-pressed={layer === l.id} onClick={() => setLayer(layer === l.id ? null : l.id)}>{l.name}</button> : <h3>{l.name}</h3>}{(layer === l.id || !three) && <p>{l.text}</p>}</div>)}
      </div>
      <h3>Live signals</h3>
      <ul ref={list} className="signals glass">{OUTPUTS.map((o) => <li key={o.id}><span>{portName(o.name)}</span><i /></li>)}</ul>
      <details><summary>Technical details</summary><dl ref={stats} className="stats"><dt>Voices sounding</dt><dd /><dt>Audio processing</dt><dd /><dt>Output latency</dt><dd /><dt>Sample rate</dt><dd /><dt>Last frame</dt><dd /></dl></details>
    </section>
  )
}
