import { Check } from '@phosphor-icons/react/dist/csr/Check'
import { useId, useState } from 'react'
import { CHORDS, HELD, KBPS, LOOPS, type Out, PEAKS, type Plan, type Stretch, audible, barsOf, bytesFor, lengthText, meets, noteOf, planOf, ringsOn, settled, sizeText } from '../audio/plan.ts'
import type { End } from '../audio/finish.ts'
import type { WavFormat } from '../audio/wav.ts'
import { LETTERS, MAX_PARTS, barSteps, slotOf } from '../dsp/score.ts'
import { type Format, RATES } from '../files/formats.ts'
import { toMidi } from '../music/midi.ts'
import { noteName } from '../music/theory.ts'
import { quickFor } from '../project/schema.ts'
import { holders, projectFile, soundFile, wanted } from '../state/bundle.ts'
import { download, fileName } from '../state/engine.ts'
import { called, notify, part, useStore } from '../state/store.ts'
import { type Keep, type Order, cancelExport, dropTake, exportSound, longestKept, saveTake, tape } from './jobs.ts'
import { Dialog, Field, Slide } from './parts.tsx'
import { landOn, setUi, useUi } from './ui.ts'
import { giveFile } from './samples/import.ts'
import './exports.css'

const FORMATS: Record<Format, string> = { wav: 'WAV', aiff: 'AIFF', flac: 'FLAC', mp3: 'MP3' }
/** Measured with FFmpeg on tones of 700 and 1000 Hz at half of full level: 0.95 and 0.97 of what went in, and all of it from 256 kbit/s on. */
const QUIETER: Readonly<Record<number, string>> = { 128: ' At 128 kbit/s it comes out about 5 % quieter.', 192: ' At 192 kbit/s it comes out about 3 % quieter.' }
const about = (o: Out) => o.format === 'wav' ? `An exact copy that every program reads. Large files.${o.bits === 32 ? ' With 32 bits nothing is rounded, and levels may go over full.' : ''}`
  : o.format === 'aiff' ? 'An exact copy like WAV, common on the Mac. 16 or 24 bits.'
    : o.format === 'flac' ? 'An exact copy in a smaller file. 16 or 24 bits. Some music programs cannot open it.'
      : `Small, and plays everywhere, but not an exact copy. 44.1 and 48 kHz only.${QUIETER[o.kbps] ?? ''}${o.end === 'loop' ? ' Many players leave a gap where an MP3 goes round: choose another format for a loop.' : ''}`
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

/** A number that is typed. It counts as soon as it makes sense, and what does not is put right when the field is left. */
function Count({ label, value, min, max, step = 1, onChange }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void }) {
  const [text, setText] = useState<string | null>(null), near = (v: number) => Math.max(min, Math.min(max, step === 1 ? Math.round(v) : v))
  return <Field label={label}>{(id) => <input id={id} type="number" inputMode={step === 1 ? 'numeric' : 'decimal'} min={min} max={max} step={step} value={text ?? value} onChange={(e) => { setText(e.target.value); const v = e.target.valueAsNumber; if (Number.isFinite(v)) onChange(near(v)) }} onBlur={() => setText(null)} />}</Field>
}
function Choice<T extends string | number>({ label, value, all, onChange }: { label: string; value: T; all: readonly (readonly [T, string])[]; onChange: (v: T) => void }) {
  return <Field label={label}>{(id) => <select id={id} value={value} onChange={(e) => onChange(all[e.target.selectedIndex][0])}>{all.map(([v, name]) => <option key={v} value={v}>{name}</option>)}</select>}</Field>
}
function Switch({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  const id = useId()
  return <div className="toggle"><label htmlFor={id}>{label}</label><input id={id} type="checkbox" role="switch" checked={on} onChange={(e) => onChange(e.target.checked)} /></div>
}

export function Exports() {
  const p = useStore((s) => s.project), focus = useStore((s) => s.focus), taping = useUi((u) => u.taping), busy = useUi((u) => u.exporting), phase = useUi((u) => u.phase), done = useUi((u) => u.exported), made = useUi((u) => u.made), silent = useUi((u) => u.silent), stranded = useUi((u) => u.stranded), keeping = useUi((u) => u.keeping)
  const out = settled(useUi((u) => u.out)), set = (x: Partial<Out>) => setUi((u) => ({ out: { ...u.out, ...x } })), { what, format } = out, note = what === 'note', library = out.to === 'library'
  // By seat, so that a choice stays with its instrument when the list changes under the open dialog.
  const [off, setOff] = useState(() => { const on = audible(p); return new Set(p.parts.flatMap((_, i) => (on.includes(i) ? [] : [slotOf(p, i)]))) }), which = p.parts.flatMap((_, i) => (off.has(slotOf(p, i)) ? [] : [i]))
  const [seat, setSeat] = useState(() => slotOf(p, focus)), at = Math.max(0, p.parts.findIndex((_, i) => slotOf(p, i) === seat)), [pitch, setPitch] = useState(60)
  const bars = barsOf(p), [of, setOf] = useState<Stretch['of']>(p.mode), [scene, setScene] = useState(0), [first, setFirst] = useState(1), [last, setLast] = useState(4)
  const [keep, setKeep] = useState<Keep>({ name: '', tag: '', into: 'none' })
  const real = p.scenes.length ? of : 'pattern', from = Math.min(first, bars), to = Math.max(from, Math.min(last, bars))
  const stretch: Stretch = real === 'scene' ? { of: 'scene', scene: Math.min(scene, p.scenes.length - 1) } : real === 'bars' ? { of: 'bars', from, to } : { of: real }
  const plan: Plan = note ? noteOf(p, at, pitch, out) : planOf(p, stretch, out.loops), rings = out.end === 'tail' ? ringsOn(plan, note ? [at] : what === 'mix' ? audible(p) : which) : 0
  const files = what === 'stems' ? which.length : 1, size = bytesFor(out, plan.seconds + rings)
  const order: Order = { out, stretch, which, at, pitch, keep: { ...keep, tag: keep.tag || 'export' } }, title = note ? `${called(p.parts[at])} ${noteName(pitch)}` : p.name
  const base = fileName(p.name), x = part(), round = real === 'pattern' && !note ? meets(p, what === 'mix' ? audible(p) : which, out.loops) : null, float = !library && format === 'wav' && out.bits === 32
  const midi = () => { if (!p.parts.some((q) => q.patterns.some((y) => y.notes.length))) return notify('error', 'There are no notes to export yet.'); try { download(toMidi(p), `${base}.mid`, 'audio/midi') } catch (e) { notify('error', e instanceof Error ? e.message : 'The export failed.') } }
  const khz = (r: number) => `${r / 1000} kHz`
  return <Dialog title="Export">
    <h3>Audio</h3>
    <div className="grid2 out">
      <Choice label="What" value={what} all={[['mix', 'Whole mix'], ['some', 'Chosen instruments, in one file'], ['stems', 'One file for each instrument'], ['note', 'One note or chord of a sound']]} onChange={(v) => set({ what: v })} />
      {note ? <Choice label="Instrument" value={slotOf(p, at)} all={p.parts.map((q, i) => [slotOf(p, i), `${LETTERS[i]} ${called(q)}`] as const)} onChange={setSeat} />
        : p.scenes.length > 0 && <Choice label="Part of the song" value={real} all={[['song', 'All of the song'], ['scene', 'One scene'], ['bars', 'From bar to bar'], ['pattern', 'The open patterns']]} onChange={setOf} />}
      {!note && real === 'scene' && <Choice label="Scene" value={Math.min(scene, p.scenes.length - 1)} all={p.scenes.map((s, i) => { const n = Number((s.steps / barSteps(p)).toFixed(2)); return [i, `Scene ${i + 1}, ${n} ${n === 1 ? 'bar' : 'bars'}`] as const })} onChange={setScene} />}
      {!note && real === 'bars' && <><Count label="First bar" value={from} min={1} max={bars} onChange={(v) => { setFirst(v); setLast(Math.max(v, to)) }} /><Count label={`Last bar, up to ${bars}`} value={to} min={1} max={bars} onChange={(v) => { setLast(v); setFirst(Math.min(v, from)) }} /></>}
      {!note && real === 'pattern' && <Choice label="Repeats" value={out.loops} all={LOOPS.map((n) => [n, `${n}`] as const)} onChange={(loops) => set({ loops })} />}
      {note && <>
        <Choice label="Key" value={pitch} all={range(12, 120).map((n) => [n, noteName(n)] as const)} onChange={setPitch} />
        <Choice label="Plays" value={out.chord} all={Object.entries(CHORDS).map(([k, v]) => [k as Out['chord'], v.name] as const)} onChange={(chord) => set({ chord })} />
        <Count label="Seconds the key is held" value={out.held} min={HELD.min} max={HELD.max} step={0.05} onChange={(held) => set({ held })} />
        <Slide label="How hard it is struck" value={Math.round(out.force * 127)} min={1} max={127} step={1} text={`${Math.round(out.force * 127)}`} onChange={(v) => set({ force: Math.max(0.01, v / 127) })} />
      </>}
      <Choice label="Where to" value={out.to} all={[['file', 'A file'], ['library', 'My samples, to play it again']]} onChange={(v) => set({ to: v })} />
      {!library && <Choice label="Format" value={format} all={Object.entries(FORMATS).map(([k, v]) => [k as Format, v] as const)} onChange={(v) => set({ format: v })} />}
    </div>
    {(what === 'some' || what === 'stems') && <fieldset className="stems"><legend>Instruments</legend>{p.parts.map((q, i) => { const slot = slotOf(p, i); return <label key={slot}><input type="checkbox" checked={!off.has(slot)} onChange={(e) => setOff((was) => { const now = new Set(was); if (e.target.checked) now.delete(slot); else now.add(slot); return now })} /><span>{LETTERS[i]} {called(q)}{q.mute ? ', muted' : ''}</span></label> })}
      <p className="help">{what === 'some' ? 'What you choose is heard also when it is muted.' : `All files start together. Each holds one instrument with its own effects, level and place between left and right. ${float ? out.peak === null ? 'They are made without the limiter at the end of the mix. Added up, they are the mix before that limiter, to within -80 dB.' : 'They are made without the limiter at the end of the mix.' : `Each has a limiter of its own, so added up they come close to the mix but are not exactly it.${library ? '' : ' WAV with 32 bits leaves the limiter out.'}`}${out.peak === null ? '' : ' All are changed by the same amount, so their balance stays.'}`}</p></fieldset>}
    {library ? <>
      <div className="grid2 out">
        {what !== 'stems' && <Field label="Name">{(id) => <input id={id} value={keep.name} maxLength={80} placeholder={title} onChange={(e) => setKeep({ ...keep, name: e.target.value })} />}</Field>}
        <Field label="Words to find it by">{(id) => <input id={id} value={keep.tag} maxLength={300} placeholder="export" onChange={(e) => setKeep({ ...keep, tag: e.target.value })} />}</Field>
        {what !== 'stems' && <Choice label="Then play it with" value={keep.into} all={[['none', 'Nothing yet'], ...(p.parts.length < MAX_PARTS ? [['new', 'A new instrument'] as const] : []), ...p.parts.map((q, i) => [slotOf(p, i), `Instrument ${LETTERS[i]}, ${called(q)}`] as const)]} onChange={(into) => setKeep({ ...keep, into })} />}
      </div>
      <p className="help">Kept exactly as it is rendered, on this device. {what === 'stems' ? 'Each instrument becomes a recording.' : typeof keep.into === 'number' ? 'It takes the place of what that instrument plays now. Undo brings that back.' : ''} Recordings are kept up to {lengthText(longestKept(out.rate))}.</p>
    </> : <p className="help">{about(out)}</p>}
    <details className="fine"><summary>More settings <span>{[khz(out.rate), library ? '' : format === 'mp3' ? `${out.kbps} kbit/s` : `${out.bits} bits`, out.channels === 1 ? 'mono' : 'stereo', out.end === 'loop' ? 'closed loop' : out.end === 'cut' ? 'cut at the end' : ''].filter(Boolean).join(', ')}</span></summary>
      <div className="grid2 out">
        <Choice label="Sample rate" value={out.rate} all={(library ? RATES.wav : RATES[format]).map((r) => [r, khz(r)] as const)} onChange={(rate) => set({ rate })} />
        {!library && (format === 'mp3' ? <Choice label="Data rate" value={out.kbps} all={KBPS.map((k) => [k, `${k} kbit/s`] as const)} onChange={(kbps) => set({ kbps })} />
          : <Choice<WavFormat> label="Bits" value={out.bits} all={[[16, '16 bits, as on a CD'], [24, '24 bits'], ...(format === 'wav' ? [[32, '32 bits, floating'] as const] : [])]} onChange={(bits) => set({ bits })} />)}
        <Choice<1 | 2> label="Channels" value={out.channels} all={[[2, 'Stereo'], [1, 'Mono']]} onChange={(channels) => set({ channels })} />
        <Choice<End> label="End" value={out.end} all={[['tail', 'Echoes and reverb ring out'], ['cut', note ? 'Cut when the key goes up' : 'Cut at the last bar'], ...(note ? [] : [['loop', 'Closed loop'] as const])]} onChange={(end) => set({ end })} />
        <Choice label="Bring the peak to" value={out.peak ?? 'off'} all={[['off', 'Leave the level as it is'], ...PEAKS.map((v) => [v, `${v} dB`] as const)]} onChange={(v) => set({ peak: v === 'off' ? null : Number(v) })} />
      </div>
      {!library && format !== 'mp3' && out.bits === 16 && <Switch label="Dither: a trace of noise that keeps quiet endings smooth" on={out.dither} onChange={(dither) => set({ dither })} />}
      {what === 'stems' && out.end === 'tail' && <Switch label="All files as long as the longest" on={out.even} onChange={(even) => set({ even })} />}
      {what === 'stems' && !library && <Switch label="All files in one ZIP file" on={out.zip} onChange={(zip) => set({ zip })} />}
      {out.end === 'loop' && <p className="help">What rings on after the end is laid over the beginning, so the file can go round without a gap. Movements that do not follow the tempo may still be heard to jump there.</p>}
      {out.end === 'loop' && round && !round.fits && <p className="help"><b>The open patterns have {round.lengths.join(', ').replace(/, (\d+)$/, ' and $1')} steps and do not end together.</b> {round.after ? `Choose ${round.after} repeats for a loop that closes.` : 'No number of repeats offered here makes them meet.'}</p>}
      <p className="help">The sound is made at the chosen sample rate, not turned into it afterwards.</p>
    </details>
    <p className="size">{plan.seconds > 0 && files > 0 ? <>About {lengthText(plan.seconds)}{out.end === 'tail' ? ' and what rings on after it' : ''}, {sizeText(size)}{files > 1 ? ` each, ${files} ${library ? 'recordings' : 'files'}` : ''}.{size * files > 1.5e9 ? ' This may be more than the browser can hold. Choose a lower sample rate or a shorter stretch.' : ''}</> : files ? 'There is no music in that stretch.' : 'Choose at least one instrument.'}</p>
    {/* One button for both, so keyboard focus stays where it is when the export starts and ends. */}
    <div className="row out-go">
      <button type="button" className={busy === null ? 'primary' : ''} onClick={() => (busy === null ? void exportSound(order) : cancelExport())}>{busy !== null ? 'Cancel export' : library ? 'Make a recording' : `Export ${FORMATS[format]}`}</button>
      {busy !== null && <><progress value={busy} aria-label="Export progress" /><span className="phase">{phase}, {Math.round(busy * 100)}%</span></>}
    </div>
    {silent && busy === null && <div className="warning" role="alert">
      <p><b>{done ? 'One of the files' : 'This export'} would be silent, so it was not saved.</b></p>
      <ul>{silent.why.map((w) => <li key={w}>{w}</li>)}</ul>
      <button type="button" onClick={() => void exportSound(silent.order, true)}>Export silence anyway</button>
    </div>}
    <p role="status" className={made && busy === null ? 'made' : undefined}>{made && busy === null ? <><Check size={20} weight="bold" /><b>{made}</b> <span>{done}</span></> : done}</p>
    <h3>Record a performance</h3>
    <p className="help">Records the song and what you play, including knob moves. The metronome and previews are left out. {taping ? '' : library ? 'It goes into your samples, as chosen above.' : `It is saved as ${FORMATS[format]}, as chosen above, at the sample rate of this device.`}</p>
    {stranded !== null && <div className="warning" role="alert">
      <p><b>The last recording could not be saved, but it is still here.</b> {stranded}</p>
      <div className="row"><button type="button" onClick={(e) => { void saveTake({ to: 'file', format: 'wav' }); landOn(e, '#tape') }}>Save it as WAV</button><button type="button" onClick={(e) => { dropTake(); landOn(e, '#tape') }}>Let it go</button></div>
    </div>}
    <button type="button" id="tape" className={taping ? 'primary' : ''} aria-pressed={taping} onClick={() => void tape({ out, keep: { ...keep, tag: keep.tag || 'take' } })}>{taping ? 'Stop and save' : 'Start recording'}</button>
    {keeping && <p>Saving the recording</p>}
    <h3>Other files</h3>
    <div className="row">
      <button type="button" onClick={midi}>MIDI file</button>
      <button type="button" onClick={() => void giveFile('Writing the project', (w) => projectFile(p, w))}>Project file</button>
      <button type="button" onClick={() => void giveFile('Writing the sound', (w) => soundFile({ name: x.name, params: x.params, cables: x.cables, quick: quickFor(x), ...(x.macros ? { macros: x.macros } : {}), ...(x.sampling ? { sampling: x.sampling } : {}), ...(x.sampleKey ? { sampleKey: x.sampleKey, sampleName: x.sampleName } : {}) }, w))}>Sound file</button>
    </div>
    {wanted(holders(p)).length > 0 && <p className="help">This project plays recordings. They are packed into its file, a ZIP, so that it sounds the same on another device.</p>}
  </Dialog>
}
