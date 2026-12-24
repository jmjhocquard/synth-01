# Independent reviews before v1.0.0

The reviewers were AI agents that had not worked on the code. In the first round four of them examined a frozen copy, without the author's notes: sound engine, UX and accessibility,
engineering, and industrial design with 3D. Nobody has listened to the sound: every statement about audio comes from measurement.

Status: **done** = fixed and exercised by a test or a check in a browser. **coded** = changed, no test of its own yet. **open** = not started.

## Sound engine
Every finding was first reproduced by a test that failed on the old code; the tests are in `tests/dsp/notes.test.ts` and `sound.test.ts`.
"After" values come from the reviewer's own scripts run on the fixed engine.

| # | Finding | Cause and fix | Before | After |
|---|---|---|---|---|
| 1 | Blocker. Notes hang in Mono and Unison | A note-off on the sample of a retrigger was undone one sample later. It now cancels the pending retrigger | -20 dBFS for ever | silent, no voice left |
| 2 | Blocker. Looping songs lose their first beat, and notes over the end hang | The block crossing the song end stopped at the end. It now plays both sides, and pending note-offs move with the position | first beat in 1 of 60 passes at 73.7 BPM | 60 of 60, at seven tempi and three lengths |
| 3 | A pattern export plays one extra note | Playback now stops at the exact sample | extra note at -18 to -30 dBFS | silent after the end |
| 4 | Changing VOICES with keys held leaves voices stuck | Old voices are let go and held keys start again in the new mode | -15 to -17 dBFS | silent |
| 5 | Reverb MIX lowers the dry sound while off | The dry cut follows the send | -12.0 dB | 0.0 dB |
| 6 | FM on saw, pulse and OSC B is noisy | The modulation peak is held between blocks, so the wave table no longer switches | -25 dB | -66 dB or lower, mostly -88 |
| 7 | FM leaves a DC offset | A 5 Hz DC blocker before the amplifier | -4.4 dB | -53 dB |
| 8 | A velocity change clicks | Per-voice velocity gain follows in 1.5 ms | 65% of peak | 0.8% |
| 9 | Single notes sit right of centre | Centred with one voice; sides alternate in Poly | +2.1 dB always | 0, or alternating |
| 10 | Stepped switches click | The new shape starts where the old one was heading and the difference fades in 2 ms | up to 109% | 1.4% |
| 11 | Glide time wrong, chords glide one voice | True 99% time; one start pitch per moment. Preset values were converted | 0.28 to 2.8 times the dial | 1.00 to 1.02 times |
| 12 | Cable amounts and mod wheel step | Both ramp over 8 ms | 67% | 0.1% |
| 13 | Filter DRIVE and hard sync alias | Antiderivative clipping; a 16-sample band-limited corner for value and slope | drive C5 -30 dB, sync C7 -21 dB | -43 dB, -44 to -50 dB |
| 14 | Retriggering a sample clicks | The cut-off sound fades over 2 ms | 32% | 1.3% |
| 15 | One-bar echo halves at slow tempi | A 6.1 s delay line | 2.0 s at 60 BPM | 4.0 s |

Found while fixing: more than 24 note events in one block were dropped, a note lifted and struck on one sample stayed silent, a tremolo could end a long
release early, the DRIVE knob thumped in silence, and one bad number in an audio file would have stayed in the echo. All are fixed and tested.

Still true: full filter drive on C7 leaves off-pitch energy at -38 dB, the DRIVE effect at full on C8 at -27 dB.

## UX and accessibility
| # | Finding | Status |
|---|---|---|
| 1 | Space did nothing on focused switches | done, `e2e/screen.spec.ts` |
| 2 | Messages were hidden behind an open dialog | done, `e2e/screen.spec.ts` |
| 3 | Step rows vanished while writing a beat | done, `e2e/screen.spec.ts` |
| 4 | Swing, bend and mod wheel existed only in 3D | done |
| 5 | On a phone held sideways the 3D view traps scrolling | done, `e2e/touch.spec.ts`: a finger scrolls past the picture, and still turns controls |
| 6 | Piano roll and automation fought touch scrolling | done, `e2e/touch.spec.ts` |
| 7 | The page was wider than a phone, with 44 px touch buttons | done, `e2e/touch.spec.ts` |
| 8 | Sliders were invisible in forced colours | done, `e2e/screen.spec.ts` (Chromium) |
| 9 | Focus went behind the bottom bar | done, `e2e/hands.spec.ts`: 70 tab stops at two window sizes |
| 10 | Arrow keys in the cable list plugged cables in | done |
| 11 | No Play button in reach in Studio on a phone | done |
| 12 | Focus was lost after many actions | done, `e2e/hands.spec.ts` |
| 13 | Deleting a saved sound was instant | done, `e2e/screen.spec.ts` |
| 14 | The flat panel has no display | done, `e2e/screen.spec.ts` |
| 15, 17, 19, 20 | Scene moves, spoken note moves, "Saving" chatter, faint empty steps | done; spoken note moves tested in `e2e/hands.spec.ts` |
| 16 | Shortcuts inconsistent and undocumented | done, `e2e/hands.spec.ts` presses every shortcut in Help |
| 18 | Explanations only on hover | done |

## Engineering
All twenty findings are done. Held notes, start-up, keyboard release, MIDI devices and pedal are tested in `tests/unit/input.test.ts`; random edits, undo and
cable rules in `tests/unit/edits.test.ts`; the order of saves, failed saves and a second tab in `tests/unit/saving.test.ts`; the first touch in `e2e/touch.spec.ts`.

Found while writing those tests, and fixed:
- a press and release within one audio block cancelled each other, so quick taps and screen readers played nothing. A note played by hand now lasts at least 40 ms;
- sliding over keys before the sound had started left notes hanging;
- notes moved as a group in the piano roll were squeezed together at the pattern's edge.

## Industrial design and 3D
| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | Blocker. Cables pass through the keyboard, and fold sharply at the lower plug | New `src/three/route.ts`: a lead passes over the controls, other plugs and earlier leads, and stays above the panel's lower edge. `tests/unit/cable.test.ts` checks all 904 possible connections against the keys, deck, cheeks, controls and display at three slacks, plus crowded panels and every preset. The same check on the old curve found 135 of 904 at rest hitting the keyboard (116) or deck controls (19). The arch is raised from its two ends to clear what lies below, short leads lie underneath, and each lead picks the side it hangs on. With 8, 16 or 24 random leads: no bend under 8 mm on runs over 60 mm (1.7 mm before), no kinks, no leads through each other. A lead pushed aside glides to its new place. Dense patches viewed from three angles on a real GPU | done |
| 2 | Shadows stay behind when a control moves | `stage.ts` `tick()` redraws the shadow map whenever a part has moved | done, seen on a real GPU |
| 3 | Output jacks look blocked by their printed disc | Blender `layout.py` line 97: a ring with inner radius about 3.0; check the clearance code | done in the rebuild, seen in renders and in the browser on a real GPU |
| 4 | In Inside the floor cuts the case | `model.ts` `explode()`: chassis stays at 0, every other layer 0.06 higher, `keys` forward as far as `deck`; check the shadow camera | done, seen on a real GPU |
| 5 | Light too yellow, hard and flat | Neutral, cooler light, a brighter front card, softer blacks and a contact shadow. AgX was tried and turned the orange pink | done. The browser now uses Blender's own view transform (`src/three/tone.ts`), fitted and compared with the renders |
| 6 | Small labels break up at scale 1 | Draw at 1.5x or more on hardware graphics; mipmaps and anisotropy on the display; tighter opening view | done |
| 7 | From a low angle keys do nothing or select the panel | Keys are picked as solid boxes, before the panel; nothing answers through the back | done, `tests/unit/pick.test.ts` |
| 8 | Saw-tooth ring round knobs | Blender `parts.py`: skirt inward to 4.5, and 9.0 on the large knob | done in the rebuild, seen in renders and in the browser on a real GPU |
| 9 | The display is nearly empty | One drawing, `src/ui/display.ts`, for the 3D and flat displays | done |
| 10 | The enclosure is hollow | Backs for vents and sockets, tray to the wall, screw rails, keybed posts, wheel bracket, mains and audio cables | done in the rebuild, seen in renders and in the browser on a real GPU |
| 11 | Step and deck buttons spring back while held | Release in `up()`, 110 ms minimum | done, seen on a real GPU |
| 12 | Front deck screws cut by the fold | Blender `spec.py` `DECK_SCREWS`: y of 7.5 or more | done in the rebuild, seen in renders and in the browser on a real GPU |
| 13 | The wheel marker vanishes at full travel | `model.ts` `place()`: 0.62 to 0.5 | done, seen at both ends on a real GPU |
| 14 | Bright slivers beside black keys | Darken the hinge rail and springs after finding the cause | done in the rebuild, seen in renders and in the browser on a real GPU |
| 15 | The rear cannot be viewed | A "Rear" camera button; keep the camera above the floor | done, seen on a real GPU |
| 16 | Paint grain stretched on the front edge (found by the owner) | The folded edge gets its own unrolled patch in the texture atlas | done, seen in the renders and in the browser |

The reviewer found no copied product, from memory rather than a search, but noted that the name is close to the Roland SH-01. A name search followed: [NAME.md](NAME.md).

# Final round
Four new reviewers examined a frozen copy of the release candidate: sound, sequencer and patching; interface, phones and accessibility; design, model and 3D;
security, licences, release and performance. They found one blocker, in the release set-up, and 16 major problems. All are fixed except where the table says otherwise.

## Sound, sequencer and patching
Every fix has a test in `tests/dsp/groove.test.ts` or `tests/unit/recording.test.ts`. Run against the old code, 18 of its first 19 tests fail; the other one checks straight time.

| # | Finding | Fix |
|---|---|---|
| 1 | Major. A loop made only of effects howled at full level, even after "Stop all sound" | Such a loop is refused, however it is closed |
| 2 | Major. A drawn fade-out jumped back up after the last step | Automated controls stay where the song left them until something is played; a glide holds at the end |
| 3 | Major. A ramp LFO on the amplifier clicked on every beat, in the sound Tide table and the song Night Bus | Edges of ramps, squares and random steps are rounded over 1.5 ms |
| 4 | Major. The arpeggiator ignored swing | It shares the sequencer's swung grid |
| 5 | A legal cable could vanish on reload | Patches are judged whole, not cable by cable |
| 6 | An LFO in tempo sync ignored its RATE jack while playing | fixed |
| 7 | MIDI files ignored probability, muting and the engine's note ends | The file has the notes the engine plays, checked for all three songs |
| 8 | Recording added swing twice | Taken out while recording |
| 9 | A note recorded a little early sounded twice | The sequencer leaves it out that once |
| 10 | Quick taps could miss the arpeggiator | A tap gets the next step |
| 11 | White noise was 3 dB quieter in 96 kHz exports | fixed |
| 12 | The sound Closed loop leaned to the right | Smaller room; all sounds are within 3 dB of the middle on their suggested notes |
| 13 | A second Play made other random choices than an export | Chance and modulation start over with the song |
| note | A source patched past the amplifier sounds until stopped | Normal for a modular; explained in the user guide |

## Interface, phones and accessibility
Tested in `e2e/hands.spec.ts` and `e2e/touch.spec.ts`.

| Finding | Fix |
|---|---|
| Major. Scrolling with a finger on a slider or the automation lane changed the sound | A touch counts only once it moves sideways or lifts |
| Major. After a click on a button, Space pressed that button again instead of playing | Space plays until the keyboard is used to move |
| Major. Pressing a dialog's scrollbar closed it | Only a press outside closes it |
| Major. Drawing a note moved the piano roll away under the pointer | The page scrolls along, and Clear keeps the rows |
| Major. The keys on the screen ignored the octave | They follow it |
| Major. The flat panel had no cable dragging | Added; two presses still work |
| Ten smaller ones: repeated messages not spoken, faint borders, lost focus after Clear, menus keeping the letter keys, forced colours in the lane, small touch targets and others | done |
| An empty project exports a silent file without a warning | Not changed |

## Design, model and 3D
Tested in `e2e/stage.spec.ts`.

| Finding | Fix |
|---|---|
| Major. Turning a knob slowly blurred the picture, because idle time counted as slowness | Only frames that follow one another count. If fewer pixels do not help, as on a 30 Hz screen, sharpness returns |
| Major. The instrument vanished while the window was resized | Drawn at once after every change of size |
| Major. The case's inner rear wall was black | 4,052 vertices moved to a clean white spot of the occlusion texture |
| Cable colours contradicted the design document | Document corrected: colours take turns so that leads can be followed |
| Coarser shadows after a visit to Inside; plugs tinted unlike the renders; idle redraws of the display; stage kept after a lost graphics context | done |

## Security, licences, release and performance
| Finding | Fix |
|---|---|
| Blocker. GitHub's default rules would refuse to publish from a tag | A rule for `v*` tags, set up before the first tag |
| Major. Dexie's NOTICE was missing | Included in `third-party-notices.txt` |
| Major. "Nothing is allocated while it runs" was false: 12 to 41 MB of short-lived memory per second of audio | One source removed and the claim withdrawn. No dropout was traced to it |
| Damaged stored settings or sounds blanked the app; looking at Projects saved a copy from a stale tab; replaced audio was never deleted | done, tested |
| Full storage was reported as a bad audio file | done, not tested |
| A recording was lost if the engine crashed | What was recorded until then can be saved, tested in `tests/unit/host.test.ts` |
| 121 kB of unused code was downloaded | done |
| Two notes with one number, or a number at its limit, made a project that would not open again | Renumbered when a file is opened, tested |
| Public commits would have carried a private e-mail address | A GitHub noreply address is used |
| The Blender file names an unfamiliar picture | Nothing to fix: the name is part of Blender's own factory settings |

Found by the first test runs on GitHub's machines, and fixed: after deleting a project or sound, keyboard focus could land on a button that was just disappearing;
and when Firefox refused WebGL for a moment, the app gave up on 3D at once instead of asking again;
and a control turned back to zero could be stored as minus zero, which a saved file cannot hold. It sounded the same, but the random-edit tests now wait for their result, so such a case fails by name.

Checked and found good: no secrets or private paths in public files, no requests to other hosts, hostile project files are refused, all bundled packages are credited,
116 random playing sessions without a hanging note, 704 random patches without a runaway level.
