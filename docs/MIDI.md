# MIDI
What SYNTH-01 does with MIDI, what it does not do, and how each of these was checked.

**No MIDI hardware is attached to the computer these tests run on. Every test named here is simulated:** a stand-in for the browser's MIDI ports sends the bytes a device would send, to the same code that real ports call. This proves what SYNTH-01 does with the messages. It proves nothing about a cable, a driver, or any device by name, and no device is claimed to be tested. [Check your own keyboard](#check-your-own-keyboard) takes about five minutes.

Last checked on 1 January 2027.

## In short
- Press **MIDI**, then **Connect MIDI**. Every device the browser shows is heard at once, on all channels. There is no list of known devices: what counts is the messages a device sends, not who made it.
- Notes, touch, bend, wheel, pressure, pedals, volume, pan, expression and program changes work without any setting. Every other knob, fader, button or pad is assigned with **Learn** or **Assign on the instrument**.
- A control has one value. Whoever moves it, the device, the mouse, a finger on the 3D model or automation, all the others show it. The 3D model is always the same one: it does not change with the device.
- MIDI settings belong to the browser. A project, its Undo and its exports never depend on a device.

## What works
**Works**: as soon as MIDI is connected. **By assignment**: after Learn, or after a choice in the MIDI window. Tests in `tests/unit` run without a browser; those in `e2e` run in the whole app, with the real sound engine.

| Function | State | Proof (simulated) |
|---|---|---|
| Find and choose devices | Works. All of them, or one | `e2e/midi.spec.ts` "devices come and go, two of a name are told apart" |
| Plug in and pull out while playing | Works. What the device held ends with it, and its settings are found again, also under another id | `e2e/midi-gear.spec.ts`, all five devices |
| Several inputs at once | Works | `e2e/midi-gear.spec.ts` "a thousand messages a second"; `midi-echo.test.ts` "two devices of one model are told apart" |
| Channels 1 to 16, or all | Works. All is the default | `midi-interpret.test.ts` "hears one channel when asked to, but always lets go" |
| Notes 0 to 127 | Works. The keys of the 3D model are 48 to 84; the notes outside them sound, but have no key to show | `e2e/midi-gear.spec.ts` "every note from 0 to 127 sounds and ends" |
| Note on, note off, velocity | Works. Curve, range and a fixed value can be set; note on with velocity 0 is a note off | `midi-interpret.test.ts` "plays, lets go, and takes a silent note on for a release", "stays as it is by default, and follows curve, range and a fixed value" |
| Pitch bend | Works. The device may set the range (RPN 0) | `midi-interpret.test.ts` "bend and wheel go to every instrument the line plays", "sets the bend range" |
| Modulation (CC 1) | Works. Comes out of the **WHEEL** jack | the same |
| Sustain, sostenuto, soft (CC 64, 66, 67) | Works, as switches. Half-pedalling is not there | `midi-interpret.test.ts` "sostenuto keeps only the keys that were down", "two pedals share a key", "the soft pedal makes new notes softer" |
| Volume, pan, expression (CC 7, 10, 11) | Works, on top of the saved mix. See [below](#volume-pan-and-expression) | `midi-studio.test.ts` "a volume fader, an expression pedal and a pan knob"; `e2e/midi-gear.spec.ts` "a mixer" |
| Pressure, for the channel and for single keys | Works. Comes out of the **WHEEL** jack | `midi-interpret.test.ts` "without it, pressure on one key reaches that key only", "the bend stick and pressure can move a control instead" |
| Any other CC, in 7 or 14 bits, and NRPN | By assignment | `midi-interpret.test.ts` "14-bit controllers wait for the fine half", "moves a control by NRPN in 14 bits" |
| Program change | Works. Number 1 is the first sound of the library. A number without a sound changes nothing, and a message says so | `midi-studio.test.ts` "takes the sound of that number whatever bank was named" |
| Bank select (CC 0, 32) | Not there. The library is one bank, so the bank is ignored and the program number counts | the same |
| Learn | By assignment. Ignores wheel, pedals and data entry, so that they are not learned by accident | `midi-interpret.test.ts` "learns what is moved"; `e2e/midi.spec.ts` "a pad learns an action and a knob learns a control" |
| Own mappings that last | Works. Kept in the browser, and saved to or opened from a file | `e2e/midi.spec.ts` "a split plays two instruments, and survives a reload", "settings from another computer find the keyboard here" |
| Pads | Play notes at once. An action, such as Play, by assignment | `e2e/midi-gear.spec.ts` "pads and eight endless knobs" |
| Endless knobs | By assignment. The three relative forms in common use are recognised from the first clicks; turn the knob to the right while it is learned | the same; `midi-interpret.test.ts` "a knob without an end is known by what it says" |
| Faders and buttons | By assignment. A fader that sends CC 7, 10 or 11 works at once | `e2e/midi-gear.spec.ts` "a mixer" |
| No jumps (pickup) | A choice for each assignment: the control waits until the knob passes it | `e2e/midi-gear.spec.ts` "a knob of a device, the mouse and the 3D picture" |
| Transpose, octaves, split, layer | By choice, in **Split and layer**. A device's own octave keys need nothing: it sends other notes | `midi-interpret.test.ts` "split and layer, and a key ends where it began"; `e2e/midi.spec.ts` "a split plays two instruments" |
| No hanging notes | Works. All sound off, all notes off, reset controllers, **Stop all sound**, pulling out and disconnecting each end what they should | `midi-interpret.test.ts` "all notes off honours the pedal, all sound off does not", "letting go of a device ends what it holds"; `e2e/midi-gear.spec.ts` "a thousand messages a second" |
| Record notes | Works, with touch. Into the instrument in focus | `midi-studio.test.ts` "a note of a device is written with its touch" |
| Record moves as automation | Works for every assigned control, as with the mouse. Bend, wheel, pressure, pedals, volume, pan and expression are heard but not written; to record such a knob, assign it to a control | `midi-studio.test.ts` "a knob of a device is written into the pattern as automation" |
| Clock in: tempo, start, stop, continue, position | By choice, in **Clock and out** | `midi-clock.test.ts`; `e2e/midi-gear.spec.ts` "a drum machine with a clock" |
| Clock and notes out | By choice. Only the notes you play are sent, not those of patterns | `e2e/midi.spec.ts` "notes and clock go out, but never back to where they came from" |
| MPE | Works once the device announces it (RPN 6), or by choice. See [limits](#mpe) | `midi-interpret.test.ts` "a voice for every finger (MPE)"; `e2e/midi-gear.spec.ts` "a controller with a channel for every finger" |
| SysEx, MIDI time code, active sensing, system reset | Not there. SysEx would need a wider permission, and nothing here would use it | `midi-interpret.test.ts` "survives anything" (they do no harm) |
| MIDI 2.0 | Not there. See [below](#midi-20) | |

### Volume, pan and expression
A fader or pedal must be heard at once, yet must not write over a mix you have saved. So these three act on top of it, for the instrument the device plays:
- Volume and expression multiply the level, by the curve that the General MIDI Level 1 Developer Guidelines recommend (second revision, 1998; 40 log of the value: half way is about 12 dB less). Pan 64 is the saved place, 0 and 127 are the ends.
- The knobs of the mixer stay where they are. The MIDI window shows what each device does, and **Back to the saved mix** ends it. It also ends with reset controllers (CC 121), **Stop all sound**, another project, and when the device goes.
- They are not in the project, in Undo or in an export.
- An assignment of the same number wins.

One point differs from common practice. The same guidelines advise that reset controllers leaves volume and pan alone. Here it takes them back too, so that the saved mix has one simple way home.

## Why there are no ready-made profiles
A profile would save the work of assigning knobs. But it needs the default numbers of each model from its maker's own document, those change with firmware and with the preset chosen on the device, and here it could not be tried on any real one. **Assign on the instrument** takes one press and one turn for each knob, recognises endless knobs, and works for every device. A wrong profile would cost more time than it saves. So generic is the only mode. Settings saved as a file do the work of a profile, and that file comes from the real device.

## Browsers and systems
Looked up on 1 January 2027. Only Chromium and Firefox on Linux were run here, without a window and with simulated ports: all tests of both files in `e2e` passed in both. How each browser asks for permission and finds a real device was not part of that. "Yes" means that the source says so, not that it was tried.

| Browser | Web MIDI | Source |
|---|---|---|
| Chrome on a computer | Yes, from 43. Asks for permission for all MIDI since 124 | [caniuse](https://caniuse.com/midi), [Chrome for Developers, 16 April 2024](https://developer.chrome.com/blog/web-midi-permission-prompt) |
| Edge on a computer | Yes, from 79 | [caniuse](https://caniuse.com/midi) |
| Firefox on a computer | Yes, from 108. When it shipped, the page could ask only if a device was plugged in, and the permission came as a small add-on for that site. Whether the prompt still looks like this was not verified | [caniuse](https://caniuse.com/midi), [Mozilla, 22 November 2022](https://groups.google.com/a/mozilla.org/g/dev-platform/c/15O04X2jE28) |
| Safari on macOS | No | [caniuse](https://caniuse.com/midi), [WebKit bug 107250](https://bugs.webkit.org/show_bug.cgi?id=107250), open since 2013 |
| Safari on iPhone and iPad | No. Chrome there has none either: the request is still open | [caniuse](https://caniuse.com/midi), [Chromium issue 40264901](https://issues.chromium.org/issues/40264901) |
| Chrome on Android | Yes. Android itself carries MIDI over USB and Bluetooth; which of these reach the page was not verified | [caniuse](https://caniuse.com/midi), [Android](https://source.android.com/docs/core/audio/midi) |
| Firefox on Android | No | [caniuse](https://caniuse.com/midi) |

Web MIDI needs a secure page (https) and your permission ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API)). Without it everything else in SYNTH-01 works: the keys on the screen, the computer keyboard and the 3D model.

If a device is missing, close other music programs first: on some systems one program can keep a device from the others. The new [Windows MIDI Services](https://microsoft.github.io/MIDI/overview/) let several use it at once.

## Latency
Measured in the page with simulated messages, in headless Chromium, on a shared and busy computer without the 3D picture. These are not reference values for a quiet one.

| From the moment the page gets a message, in two runs | Half of them within | 95 of 100 within |
|---|---|---|
| A note is on its way to the sound engine | 0.1 ms | 0.2 ms |
| A knob is on its way to the sound engine | 0.1 and 0.2 ms | 0.3 and 0.8 ms |
| The new value is printed beside the knob | 10 and 22 ms | 17 and 41 ms |

Flood: 5000 messages in about 5 seconds, among them 1000 notes, while a second device played 500 more. All 1500 began and all 1500 ended.

**Not measured, because it cannot be without hardware:** the time in the device, its cable or Bluetooth, the driver and the browser before the message arrives, and the way from the engine to your ear. That last part is the larger one; the sound settings show what the browser reports for it. Bluetooth headphones add much more than MIDI does.

## MPE
- A channel for every finger, in a lower or an upper zone, up to 15 fingers. In the MIDI window you choose one zone; a device that announces two gets two.
- Bend moves the pitch of that note. Pressure comes out of the **WHEEL** jack of that voice. Slide (CC 74) moves its cutoff by up to two octaves each way.
- Two fingers on the same key of one instrument share a voice.
- What fingers do to a note is heard, but not recorded, and not sent out.
- There are as many voices as the instrument has. With more fingers than voices, a note that was let go gives way first, then the oldest.

## MIDI 2.0
SYNTH-01 speaks MIDI 1.0 only, because that is all a web page can get.
- **The browser.** The Web MIDI API hands over MIDI 1.0 messages ([W3C working draft, 22 December 2026](https://www.w3.org/TR/2026/WD-webmidi-20261222/)). MIDI 2.0 has been asked for and is marked "eventually" ([issue 211](https://github.com/WebAudio/web-midi-api/issues/211)). The draft charter of the W3C Audio Working Group names a Web MIDI 2.0 API as tentative, with no draft yet ([charter](https://www.w3.org/2026/11/audio-wg-ac.html)).
- **The systems are further.** Windows 11 has had MIDI 2.0 in Windows MIDI Services since [17 February 2026](https://blogs.windows.com/windowsexperience/2026/02/17/making-music-with-midi-just-got-a-real-boost-in-windows-11/), switched on step by step; macOS, Android and Linux have it too ([midi.org](https://midi.org/detailed-timeline-of-midi-2-0-developments-since-january-2020), [Linux kernel](https://docs.kernel.org/sound/designs/midi-2.0.html)).
- **What that means.** A MIDI 2.0 device that also speaks MIDI 1.0, or that the system translates, should play here like any other. This was not tried. Finer velocity and controllers are rounded to MIDI 1.0 on the way, and controllers for single notes have no counterpart there and are lost ([midi.org, February 2026](https://midi.org/the-state-of-midi-2-0-high-resolution-performance-and-the-rise-of-profiles-update-feb-2026)). 14-bit CC, NRPN and MPE are the nearest to it that work today.
- No date is promised. The layer that reads bytes is separate from the one that plays, so a second reader could stand beside it once browsers offer the messages.

## Check your own keyboard
About five minutes, in Chrome or Edge on a computer.
1. Plug the device in, open SYNTH-01, press **Turn on sound**, then **MIDI** and **Connect MIDI**. Allow it. The device appears by name.
2. Play softly, then hard. The bars on its display follow, and so does the loudness. If it never gets loud, press **Measure my keyboard**.
3. Hold a chord, press the sustain pedal, let go of the keys, lift the pedal. Everything ends.
4. Move the bend stick and the wheel. Turn a volume knob or press an expression pedal, if there is one: the MIDI window names it, and **Back to the saved mix** takes it back.
5. Press **Assign on the instrument**, press **Assign** under Cutoff, and turn a knob to the right. Turn it both ways: the number, the knob on the screen and the one on the 3D model move together.
6. Hold a chord and pull the cable out. The sound ends. Plug it in again and play.
7. For a drum machine: choose it in **Clock and out**, start it, and see whether the song starts and stays with it.

If something is wrong, open **Monitor**, repeat it, and note the lines that appear together with the name of the device, the browser and the system.
