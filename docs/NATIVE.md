# A native version and a plugin: a study

Written on 31 December 2026. **Nothing of this exists.** SYNTH-01 is a web app, and what follows says what a desktop version or a plugin would take, so that it can be decided later. It holds back nothing on the web.

## What each way would give

| Way | A player would gain | What it needs | Verdict |
|---|---|---|---|
| Web app, as today | Nothing to install, any system | | Stays the main version |
| Installed web app that works offline | An icon, and playing without a network | A service worker that never mixes two versions | Smallest step. First candidate |
| Desktop program with the page of today inside (Tauri) and the sound in a native thread | A choice of audio device, small buffers, MIDI on systems whose browser has none | The engine in a native language; one build and one signature for each system | Possible. Only with an engine that also serves the plugin |
| Plugin for music programs (CLAP, then VST3 and AU from it) | SYNTH-01 inside a song of another program, with its tempo and automation | The same native engine, an interface in the window of the host, and tests in several hosts | The only way that gives something the web cannot |
| Plugin for the web (WAM 2) | SYNTH-01 inside web music programs | A small wrapper round the AudioWorklet | Wait. GitHub finds no licence in the SDK, and its last change is of July 2024 |

## What can be used again
- `src/spec/instrument.ts` describes every control and jack without a line of code for the browser. It can be written out as JSON, as the Blender scripts already get it.
- `src/dsp` (4500 lines) uses no function of the browser. That makes it a plan that can be followed line by line, and its tests give the expected sound: seeded, the same in every run.
- Projects are JSON and ZIP with a versioned schema.
- The page talks to the engine in small messages only (`engine.ts`). A native engine could take the place of the worklet behind the same messages.

What cannot: the 3D view and the page need a web view, which a plugin can hold, but which not every host treats well. Keys, MIDI and audio devices would be new.

## The engine
The trial in WebAssembly ([ARCHITECTURE.md](ARCHITECTURE.md), "Sound") gave no reason to change the engine on the web. A native version needs one all the same, because a plugin cannot depend on JavaScript in the audio thread.

| Candidate | Licence | For and against |
|---|---|---|
| Rust | | One source for desktop, plugin and, if it ever pays, WebAssembly. No memory faults in the audio thread. First choice |
| C++ with JUCE 9 | AGPL 3 or commercial | The most complete for plugins. The licence does not fit an MIT project without paying |
| Faust | Compiler GPL, what it writes is free | Good for single effects. Patching at will, voice by voice, does not fit its way of thinking |
| Cmajor | GPL 3 or commercial; the C++ it writes is yours | Young. The same limit as Faust |

With Rust: `cpal` (Apache 2.0) reaches WASAPI, CoreAudio, ALSA, JACK and PipeWire. ASIO works too, but Steinberg gives it out under the GPL 3 or a contract of its own. For plugins, CLAP and its wrapper to VST3 and AU are MIT, and since version 3.8 the VST3 SDK is MIT too. Surge XT and Cardinal are good to learn from, but they are GPL 3: no code of theirs may come in.

## In what order, if it is ordered
1. **Engine.** Port `src/dsp` to Rust, one module at a time, each against the TypeScript one with the same input. Done when all songs differ by less than -120 dB and the worst block takes less than a quarter of its time.
2. **CLAP** without the 3D view: sound, state, automation, tempo of the host. Tested in at least three hosts and with the validators of the formats.
3. **VST3 and AU** through the wrapper, then installers. Signing for Windows and macOS costs money every year.
4. **Desktop program**, with what is there by then.

The first step decides everything: if the two engines do not agree, projects would sound different in the browser and in the plugin. Until then there would be two engines to keep alike, and that is the true price of a native version.

## Put off, with the reason
| | Why not now |
|---|---|
| MIDI 2.0 | Browsers offer MIDI 1.0 only |
| Scales from Scala files | Needs a pitch table in the engine and a place in the project. The tuning of A4 is there since 2.4 |
| OSC | A browser cannot receive it without a helper program |
| Playing together over a network | Needs a server, and the project has none on purpose |
