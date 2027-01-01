# SYNTH-01 MK II

**A modular synthesizer you can play in the browser.** Real synthesis, real patch cables, a sampler for your own recordings, 111 sounds, a full sequencer, and a 3D instrument in which every knob, key and jack works. On a computer or a phone.

### [▶ Play it now](https://jmjhocquard.github.io/synth-01/)

[![SYNTH-01, a low aluminium synthesizer with one light plate, a yellow line printed across it, a black glass display and a keyboard over its whole width](docs/images/render-hero.webp)](https://jmjhocquard.github.io/synth-01/)

[A tour of the instrument](https://jmjhocquard.github.io/synth-01/about.html). Nothing to install, no account, no tracking. Your music stays on your device.

## What it does

- **Play at once.** Turn on the sound, choose one of **111 sounds** by name, genre or character, and play keys or pads. Listen to a sound before you load it. Choosing one is silent unless you switch previews on.
- **Shape it.** 21 modules, 98 controls, 68 jacks: two oscillators, wavetables, FM, sub, noise, sampler, granular cloud, multimode filter, envelopes, LFOs, arpeggiator and five effects. Pictures show what the main ones do. On a touch screen, knobs turn under your finger and a tap opens large controls for exact values.
- **Play it live.** Four quick knobs, four macros that move several controls each, a pad for two at once, and snapshots of a sound that arrive over some beats.
- **Patch it.** Any sensible pair of jacks can be connected, on a diagram, in a list or with cables in 3D. Modules are already wired inside, and a cable replaces that wiring.
- **Write with it.** One to eight instruments, each with up to 32 patterns of 4 to 64 steps, piano roll, step input, even rhythms, variations, ties, swing, chance, automation, scenes and songs. **Twelve songs** to take apart, 24 phrases, 17 rhythms, twelve movements and five lessons.
- **Sample it.** Bring in your own audio or record with the microphone. Play it over the keys, in slices, in loops or as a kit, and edit it on its picture.
- **Take it with you.** WAV, AIFF, FLAC, MP3 and MIDI out, as a mix, a loop or a file for each instrument. Project files bring their recordings along. MIDI files in, MIDI keyboards with controls you can assign.
- **Arrange the page.** In Studio, on a wide screen, panels can be moved, resized, floated and saved as a layout.
- **Five finishes** colour the page and the instrument together. Both are one design: the page is made of the same brushed metal, keys, knobs, glass and lettering as the instrument.
- **Works without 3D.** A flat panel plays, patches and edits everything the 3D view does, for keyboards, screen readers and older devices.

## Ten places

The page is an instrument seen from above: instruments in a strip at the top, the work in the middle, transport and keyboard at the front. Ten keys above the keyboard lead to **Play, Notes, Source, Tone, Motion, Effects, Mix, Song, Cables** and **Studio**, each one press away. A yellow trace joins the places the sound passes.

| Play | Notes |
|---|---|
| ![Play: the front panel in 3D over the whole width, under it a display, four main controls and the keyboard](docs/images/play.webp) | ![Notes: the piano roll of a pattern with a mark where the song plays](docs/images/notes.webp) |
| **Tone** | **Cables** |
| ![Tone: the filter large with its curve, the envelopes and the amplifier beside it with all their knobs](docs/images/tone.webp) | ![Cables: modules as a diagram with their connections, and the cables as a list](docs/images/cables.webp) |
| **Mix** | **Studio**, on wide screens |
| ![Mix: a fader, meters and effects for each instrument](docs/images/mix.webp) | ![Studio: panels of your choice side by side](docs/images/studio.webp) |
| **The editor for your recordings** | **MIDI** |
| ![A drum loop as a picture, cut into slices where its sounds begin](docs/images/editor.webp) | ![The MIDI window with two connected devices and a keyboard split between two instruments](docs/images/midi.webp) |

The 3D instrument turns, opens and comes close, and every control on it works.

| Close up | Taken apart |
|---|---|
| ![Close view of the filter's knobs, faders and a cable in the browser](docs/images/close-up.webp) | ![The instrument taken apart into panel, boards, keyboard and case](docs/images/inside.webp) |

| Play on a phone | Notes on a phone | Tone on a phone | Mix on a phone |
|---|---|---|---|
| ![Display, four main controls and a keyboard on a phone](docs/images/phone.webp) | ![The piano roll on a phone](docs/images/phone-notes.webp) | ![The filter on a phone](docs/images/phone-tone.webp) | ![The mixer on a phone](docs/images/phone-mix.webp) |

Without WebGL, a drawing takes the place of the 3D view:

![The flat drawing: the same controls and jacks, with the keyboard below](docs/images/flat-panel.webp)

## Quick start

1. Press **Turn on sound**, then play the keys, or press **Play** to hear a song.
2. Turn a knob: drag it sideways. Press it twice to reset it.
3. In **Cables**, press an output and then an input to connect them.

**No sound on a phone?** Open the menu and choose *I hear nothing*. It tests the output and says what is wrong. On an iPhone, switch silent mode off if it stays quiet.

| Key | Action |
|---|---|
| A to ; and W E T Y U O P | Play notes |
| Z, X | Octave down, up |
| Space / Shift Space | Play or stop / pause |
| 1 to 8 / Shift 1 to 0 | Choose an instrument / choose a place |
| Shift T / Shift C | Tap the tempo / metronome |
| Shift R / Shift . | Record notes / stop all sound |
| Ctrl or Cmd Z / S | Undo / save |

The [user guide](docs/USER_GUIDE.md) covers patching, songs, MIDI, recording and exports.

## How it is made

**Sound.** The engine is plain TypeScript with no audio library. The same code runs in an AudioWorklet while you play, in a Web Worker for exports, and in Node for the tests, so an export makes the same music you heard. Oscillators are band-limited, and the filter is a zero-delay design.

**One description.** A single file, [`src/spec/instrument.ts`](src/spec/instrument.ts), defines every control and jack. The engine, the interface, the 3D view and the Blender scripts all read it, so they cannot disagree.

**Hardware.** The model is original and generated by Python scripts in Blender 5.3: enclosure, controls, lettering, circuit boards and wiring. It ships as one GLB file of 2.4 MB, 0.9 MB on the way. The browser uses the same view transform as the renders, so the colours match.

| | |
|---|---|
| ![Render of the filter, envelopes and effects](docs/images/render-detail.webp) | ![Render of the instrument taken apart](docs/images/render-exploded.webp) |

More in [architecture](docs/ARCHITECTURE.md), the [design language](docs/DESIGN.md), a [study of a native version](docs/NATIVE.md), [industrial design](docs/INDUSTRIAL_DESIGN.md) and the [table of all controls](docs/CONTROLS.md).

## Browsers

| Browser | Works | Notes |
|---|---|---|
| Chrome, Edge | Everything | |
| Firefox | Everything | Exports can take longer than in Chrome |
| Safari | Everything but MIDI input | Safari has no Web MIDI |

Tested automatically in Chromium, Firefox and WebKit, and in simulated phones. **Not tested on a physical iPhone, iPad or Android device, or in Safari itself.** Sound needs a click, tap or key press first; browsers require it. Without WebGL 2 you get the flat panel.

## Measured performance

Version 2.4.0, 31 December 2026, from a server on the same machine: a desktop PC with a Radeon RX 9070 XT, Chrome without a visible window, 1440 x 900 at 1.5 pixels per CSS pixel. One run of 20 s and one of 7 minutes. **The PC was shared with other work,** so these are not best-case figures.

| | |
|---|---|
| Download | 1.9 MB in 14 files from the public site, 4.9 MB once unpacked; the 3D model is 1.0 MB of it, 2.5 MB unpacked. The readers and writers for audio files come only when they are used |
| Interface usable / 3D instrument ready | 0.3 s / 2.1 s; 1.3 s / 3.2 s in the run with more other work on the PC |
| Frame time while a song plays, a knob turns, the camera moves and keys are played | median 16.7 ms, 99% within 17 ms; in 7 minutes 5 of 25,101 frames took more than 50 ms, the longest 83 ms |
| Pointer move to drawn frame | median 17 ms |
| Audio output delay | 42 to 50 ms |
| Audio dropouts during those 7 minutes | none |
| Audio load | 12 to 13% of one processor core |
| JavaScript memory | 23.5 MB at the start, 25 MB after 7 minutes |
| WAV export of the opening song (102 s) | 11 to 12 s |

When the sound starts for the first time, Chrome counts up to 0.15 s of missing audio. That is the silence while the sound engine is being built, before the first note.

For comparison, version 1.0.0 on the same PC with nothing else using the graphics card: 3D instrument ready after 1.2 s, median frame 16.7 ms, 95% within 17.8 ms, no dropouts. In Firefox, without 3D, version 1.0.0 took 23 to 26 s to export a 99 s song; that was not measured again.

Slower machines get fewer pixels instead of fewer frames. These are figures from one fast computer; other graphics cards were not measured.

## Known limits

- No person has judged the sound by ear yet. What is said about its quality here rests on measurements.
- At extreme settings some aliasing remains: about -38 dB with full filter drive on the highest octave.
- Projects live in the browser's storage. Clearing it deletes them and your recordings, so export a project file to keep one.
- A recording holds up to five minutes, up to three on a tablet and two on a phone, and less at very high sample rates. Of a longer file you choose a part.
- The instrument is a visual design, not a buildable product.

## Development

You need Node 22.18 or newer and pnpm 11.

```sh
pnpm install
pnpm dev                                  # the studio, http://127.0.0.1:4340
pnpm site                                 # the presentation page, http://127.0.0.1:4341
pnpm lint && pnpm build && pnpm test      # checks, production build, unit and sound tests
pnpm exec playwright install              # once
pnpm test:e2e                             # five browser setups, against the build
node scripts/pictures.mjs pictures        # every place at five screen sizes
pnpm measure                              # loudness of every sound and song
```

`SYNTH_URL=https://… pnpm test:e2e` runs the browser tests against a published site. `scripts/check-3d.mjs` and `scripts/measure-app.mjs` check and measure the 3D view on a real graphics card. To rebuild the model, set `BLENDER_EXE` and run `blender/scripts/run.sh all`.

### Publishing and going back

Pushing a version tag (`v1.2.3`) builds, tests and publishes that commit to GitHub Pages, then runs the browser tests again on the public site; nothing else publishes. To go back to an earlier release, give its commit a new, higher version tag and push that: `git tag -a v1.2.4 'v1.2.2^{}' -m 'Go back to 1.2.2' && git push origin v1.2.4`. A tag such as `v2.1.0-preview.1` publishes that version at `mk2/` beside the release, which stays as it is. Push one tag at a time: a newer one takes the place of one that is still waiting. Existing tags are never moved. Projects stay in each visitor's browser and are not touched by publishing.

Each release was reviewed by AI agents that had not worked on the code. Their findings and fixes are in [docs/REVIEWS.md](docs/REVIEWS.md).

## Licence and credits

The source code is under the [MIT licence](LICENSE). The original 3D model, textures, pictures, sounds and songs are under [CC BY 4.0](LICENSE-ASSETS.md): use them, also commercially, and name the source. Music you make with SYNTH-01 is yours.

Built with React, Three.js, Zustand, Zod, Dexie (Apache 2.0), Mediabunny (MPL 2.0) with LAME (LGPL) and libFLAC (BSD), and meshoptimizer; the presentation page with Astro, Lenis and GSAP (GSAP's own free licence). The text is set in a build of Hubot Sans (SIL Open Font License). Their licences are in [third-party-notices.txt](public/third-party-notices.txt). The lettering on the plates, the segment figures and all signs are SYNTH-01's own.

SYNTH-01 is an independent project. It is not connected to any maker of instruments, and no existing product was used as a model.
