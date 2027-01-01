# Architecture

SYNTH-01 is a static web app. There is no server, no account and no request to any other server. The 3D view, the export worker and the sound engine are loaded from the same site when they are needed.

```mermaid
flowchart LR
  spec[src/spec<br>one description of the instrument] --> dsp & ui & three & blender
  subgraph main[Page]
    ui[src/ui<br>React] --> store[src/state/store<br>project, undo]
    input[src/input<br>keys, MIDI] --> engine
    life[src/audio/life<br>starts and repairs the sound] --> worklet
    three[src/three<br>three.js] --> store
    store --> engine[src/state/engine]
    store --> db[(IndexedDB)]
  end
  engine -- small messages --> worklet
  subgraph audio[Audio thread]
    worklet[AudioWorklet] --> dsp[src/dsp<br>Rack]
  end
  worklet -- levels, position --> three
  engine -- export job --> worker[Web Worker] --> dsp
  blender[blender/scripts] -- GLB --> three
```

## One description
`src/spec/instrument.ts` lists every module, control, jack, range and default, `plan.ts` their places in millimetres, and `finish.ts` the colours of the five finishes. The sound engine, the patch rules, the side panel, the flat
drawing, the 3D view and the Blender scripts all read it. A control cannot exist in one of them and be missing or different in another.

## Views
`App.tsx` shows one view at a time. On a wide screen a view is a layout of panels: `src/workspace/layout.ts` says where they are, as pure functions
without React, and `Workspace.tsx` draws them. Every panel is a sibling with a key of its own, and only its place and size change, so the 3D scene is made once
and stays, whatever is moved. Layouts belong to the device, one set for fingers and one for mice, under a settings key with a version; what cannot be read gives way to the default.

| View | Files | For |
|---|---|---|
| Perform | `Perform.tsx`, `Keys.tsx`, `StageView.tsx` | Choosing a sound, four quick controls, playing; the 3D instrument |
| Shape | `Shape.tsx`, `Knob.tsx`, `graphs.ts` | Every control, in the order the sound passes through them |
| Patch | `Patch.tsx` | Cables, as a diagram or on the 3D panel |
| Sequence | `Sequence.tsx`, `Roll.tsx` | Step grid, piano roll, mixer, automation, song |

Windows up to 900 px wide or 480 px high get a layout of their own, with the views at the lower edge, or at the left on a phone held sideways. `ui.ts` and
the sheets in `src/ui/styles/` use the same query. There the 3D instrument loads only when it is asked for.

## Style sheets
`src/ui/styles/index.css` brings the sheets together in cascade layers: tokens, base, controls, frame, surfaces, adapt. A class belongs to one sheet; only `narrow.css`, for small windows, may shape it again. `finish.css` is written by `scripts/write-tokens.ts` from `finish.ts`. `tests/unit/styles.test.ts` holds both rules and fails when a colour is asked for that nobody defines. What it should look like is in [DESIGN.md](DESIGN.md).

## The presentation page
`site/` is a small Astro project. `pnpm build` builds the studio with Vite, then the page with Astro, and `scripts/join-site.ts` puts them into one folder with relative addresses; it stops when both bring a file of the same name. The page takes the tokens, fonts and the 3D model from the studio and loads three.js only when it is going to draw. Its content security policy is the same (`scripts/csp.ts`).

## Starting the sound
Browsers, and phones most of all, stop, refuse or silently freeze sound output. `src/audio/life.ts` owns the audio context and trusts no promise: the page says
"Sound on" only while the clock moves and the engine reports.

- Every tap or key gives a context that is not running another chance to start.
- iOS mutes web audio with the ring/silent switch unless a page asks for media playback. The page asks through `navigator.audioSession`; where that is missing, a
  silent looping media element has the same purpose. This follows WebKit's documentation and bug reports. The test browsers cannot show its effect.
- A clock that stands still is repaired by pausing and resuming. If that fails, the next tap builds a new context, and the song goes on where it was.
- The sound page, also at `#sound`, plays a test tone past the instrument, measures it on the output bus and shows a report that stays on the device.

## Sound
`src/dsp` is plain TypeScript without browser APIs. The same code runs in three places:

- in an **AudioWorklet** while you play,
- in a **Web Worker** for WAV exports, faster than real time,
- in **Node** for the tests, which measure pitch, levels, aliasing, timing and clicks.

`Rack` holds the transport, one to eight `Part`s, the mixer and a look-ahead limiter. A `Part` holds a patch, up to eight voices and five effects. Sound is made in blocks of
32 samples, in buffers made once at the start. Modules run in the order the cables require; a feedback cable is delayed by one block (0.67 ms at 48 kHz).

**Seats.** An instrument has a seat (`slot`, 0 to 7) for as long as it exists, and a place in the list, which gives its letter. The engine, held notes, wheels, takes, samples and random seeds go by seat;
letters, keys 1 to 8, scenes and meters go by place. So changing the order moves nothing in the engine, and a note that is held ends in the instrument it began in. `placeOf` and `seat` in `store.ts` translate.

**Sleep.** A part without voices, tails, gates and arpeggio, and without a loop of cables, runs `doze` instead of its modules. What has to go on does: free LFOs, clocks, drift and random sources are carried forward, so that it wakes on the
sample it would have been at. `tests/dsp/sleep.test.ts` plays the same events with and without sleep and allows a difference of -120 dB.

Measured on 26 December 2026 on a PC that other work was using at the same time (load average 15 to 30 on it), so these are not best figures. Every instrument held four-note chords.

| Instruments | Node, 48 kHz, median of real time | Chromium, 44.1 kHz, `TELE.load`, median (highest) |
|---|---|---|
| 1 with chords | 4 to 6% | 7% (8%) |
| 4 with chords | 12 to 18% | 23% (25%) |
| 8 with chords | 19 to 32% | 64 to 71% (85%), 50 voices |
| 8 silent | 2 to 4% | 1% (3%) |

The engine stays in TypeScript by measurement (31 December 2026). The work is spread evenly: the largest function takes 7.7 % of the time. The filter, written again line for line in WebAssembly, took 0.78 of the time with drive and 1.08 to 1.12 without, with the same sound. That is about 3 % of the whole engine at best.

| Topic | Method |
|---|---|
| Oscillators | Band-limited wave tables; pulse as a difference of two saws; hard sync with a 16-sample band-limited corner |
| Filter | Two trapezoidal state-variable stages with saturating integrators |
| Drive | Antiderivative anti-aliasing at twice the rate (`fine` in the project; without it at the plain rate, as before 2.4) |
| Reverb | Eight modulated delay lines through a Householder matrix, four diffusers |
| Built-in samples | Synthesized from scratch in `src/dsp/samples.ts` |

Notes, probability and random sources are seeded and start over whenever the song starts from its first step, so a song and its export make the same choices.
The slow sweeps inside the chorus, phaser and reverb run freely.

A WAV export runs only the instruments it was asked for. The files for single instruments add up to the mix before the limiter within -80 dB (measured: -92 dB); each ends when all its instruments sleep and it is quieter than -90 dB, or after twelve seconds of tail, and that is what may be missing. The 32-bit format leaves the limiter out, the others keep it, because they could clip.
An export that would be silent is held back with the reason: `audible.ts` follows the signal path in the project before rendering, and the finished file is measured.

## Recordings
An instrument that plays recordings has a list of **zones** (`src/sampling/zone.ts`), up to 128. A zone is a stretch of one recording with the keys that play it, its root note, fades, direction and loop. One zone over all keys, a slice on each key, a drum kit and several recordings side by side are the same list, so there is one engine and one editor.

- **Playing** (`src/dsp/zones.ts`). The sampler and the grains in there take the place of those in `voice.ts` when there are zones. Without zones an instrument sounds as in 2.2. Copies of a recording at a half, a quarter and so on of its rate, made before it plays, keep high notes from folding back. The engine gets sounds and zones in separate messages, so moving a handle sends no audio. An export job holds both in the same shape.
- **Keeping** (`src/state/recordings.ts`). Recordings have a database of their own, `synth-01-recordings`, because 2.2 deletes at every start what none of its projects uses. A recording is a WAV file in the narrowest form that holds it exactly, and its key is the hash of that file. Editing changes zones; stretching, normalising and cutting out make a new recording.
- **Reading and writing files** (`src/files`). A worker is started for one task and ends with it. `sniff.ts` tells a format by its first bytes, `pcm.ts` reads WAV, AIFF and CAF, and Mediabunny reads FLAC, MP3, Ogg and M4A a stretch at a time, with the decoders of the browser. FLAC and MP3 are written by libFLAC and LAME as WebAssembly, loaded when they are asked for. `limits.ts` says how long a recording may be.
- **Project files** (`src/state/bundle.ts`, `src/files/zip.ts`). A project or sound with recordings is a ZIP with its JSON and one WAV for each recording. Hashes are worked out again from the sound. What is missing is named.
- **The microphone** (`src/sampling/mic.ts`) is open only while its page of the editor is. It is not played back, and nothing is kept until the player says so.

## Notes and MIDI
`src/music/phrase.ts` changes groups of notes without touching the rest of a pattern. A note may strike up to eight times (`repeat`); the strikes divide the grid
space the note stands in, in the sound engine and in MIDI files alike. `midifile.ts` reads Standard MIDI Files, and `src/project/frommidi.ts` turns one into a new project.
Every press has a source name, so a note ends when the last key holding it does. Hold lives there too, and so works for screen keys, letter keys and MIDI.

MIDI is read in three layers. `input/midi/interpret.ts` and `clock.ts` turn bytes and times into actions; they know neither the browser nor the instrument, and are tested by themselves. `input/midi/config.ts` holds the
settings of a device, with a reader that drops what is broken and keeps the rest. `input/midi.ts` joins them to the browser's ports and to the engine. The settings are in the table `settings` under `midi2`; `ccMap` is still written for version 2.3.2.
Volume, pan and expression of a device (CC 7, 10, 11) are *rides*: `ride` and `unride` in `state/engine.ts` keep them by instrument, outside the project, and `ridden` lays them over the mix in what is sent to the engine. With no ride it returns the project itself, so nothing changes, to the bit. `useMidi` has a copy for the window.
A knob without an end is recognised in `interpret.ts` after it has been learned: the same small value twice within 150 ms cannot come from a knob with a position. The control then goes back to where it stood and the assignment gets its relative form.
What has been checked, and how, is in `docs/MIDI.md`; the simulated devices are in `e2e/midi-fake.ts`.
A song that follows a clock keeps its own tempo in the project. The engine gets two numbers: the tempo, for echoes, and a speed that is a little higher or lower until the song is on the beat, output latency included.
Bend, pressure and slide of single notes live in `Part` for each voice. As long as nobody uses them, they change nothing, to the bit.

## Patching
`src/patch/rules.ts` decides which connections make sense. An input takes signals of a fitting type; one input takes one cable. A module is already wired inside
(*normalled*), and a cable replaces that wiring. Audio may loop back; a loop of gates is refused, because nothing would limit it, and so is a loop made only of effects, because no note could get in. Loops are judged on the whole patch, also when a cable is pulled.

## State
The project is one immutable object. Every edit makes a new one, which is what undo keeps. `engine.ts` compares the old and the new object and sends the audio thread
only the difference, so turning a knob costs one small message. Files and stored projects are validated by a versioned schema before they are used. Version 2.0 keeps the format of version 1.0: what it adds is optional, and version 1.0 leaves it out. Version 2.1 does the same: macros, the pad, snapshots and the time signature are optional. Automation is stored as a place on a control's travel, so the arpeggiator order, which gained two positions, is converted when a project without a `made` field is opened.

Version 3 of the format holds one to eight instruments and up to 32 patterns each. In memory a project is always version 3. `toFile` writes version 2 as long as four instruments and eight patterns are enough, with empty instruments beside fewer than four and their real number in `count`, so that 2.2 still opens it; anything larger, or with zones, is written as version 3, which 2.2 refuses as newer.
`tests/schema-2.2.ts` is the reader of 2.2.1, kept to test this. The largest possible project is about 60 MB of text, and `MAX_FILE` follows from that.

Projects, sounds and imported audio are kept in IndexedDB. Saves run one after another. If another tab changed the same project, this tab saves a copy. A page being left writes unsaved work to localStorage in one step, and the next start puts it into the database.

## 3D view
- `model.ts` loads the GLB and draws repeated parts with instancing. `pick.ts` finds what is under the pointer from the specification, not from meshes.
- `route.ts` lays patch cables: each is one arch, raised until it clears the controls, the plugs and the cables below it.
- `tone.ts` gives the browser the same view transform as the Blender renders.
- `surface.ts` adds grain, wear and turned rings to the materials, and a shadow on the table that softens with distance. It writes into the shaders of three.js; `tests/unit/surface.test.ts` fails when a new version moves the places it writes to.
- The camera goes to the whole instrument, the panel, the keys, the back or any module by name (`lookAt`).
- Frames are drawn only when something moves. That includes the light that runs along a cable while its signal does. Without WebGL 2 the app shows the flat panel, which plays, patches and edits everything the 3D view does; only the walk around and into the instrument is missing.

## Security and privacy
A content security policy allows only the page's own files. Imported projects, sounds and audio files are data: sizes and counts in them are not believed, projects are checked against the schema, and nothing in them is executed. Recordings and the microphone stay on the device. No analytics.

## Hardware
See [INDUSTRIAL_DESIGN.md](INDUSTRIAL_DESIGN.md). The model is generated by Python scripts from the specification: `blender/scripts/run.sh all`.
