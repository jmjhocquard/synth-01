# SYNTH-01 design language (2.5.0)

One language for three things: the instrument in 3D, the studio on the page, and the presentation site. The object comes first; the page is drawn from it. This file replaces the look described for 2.3 and 2.4. Nothing of the old look is a reference.

Everything described here is built. Every surface has a sheet of its own in `src/ui/styles/`, and `tests/unit/styles.test.ts` demands one owner for each class and a definition for each colour that is asked for. Sources: `src/spec/finish.ts` for colours (`node scripts/write-tokens.ts` writes them for the page), `src/ui/styles/` for the page, `src/spec/plan.ts` for places on the panel.

## The idea: the panel is the map of its own signal
SYNTH-01 is wired inside before anyone plugs a cable. The new faceplate shows that: fine printed lines run from each output to the input it feeds, as on a service drawing, and brackets tie together controls that act on one thing. The same lines appear in the patch view, in the help and on the site. This is the sign by which the instrument is known.

On the page (Shape) it takes this form: a line in the colour of the signal along the foot of every plate. Sound runs on over the seams from plate to plate, in yellow; what moves something else stays in its own plate, in blue, and ends in a plug; notes are green. A dark tab with the numbers 1 to 4 stands at the first plate of each stage and again on the strip that leads there. Above the line stands in words where the signal comes from and where it goes, with the cables that are plugged in now.

## Materials
| Name | Use | Default finish |
|---|---|---|
| Shell | case, page ground | bead-blasted aluminium, `#CFD1CE` |
| Plate | faceplates, panels, windows | light anodised, `#E2E3E0`; raised `#EEEFEC` |
| Recess | slots, wells, unlit lamps | `#B4B7B3` |
| Graphite | effects plate, dark keys, patch bay | `#2A2C2D` |
| Glass | every display, without exception | `#0B0C0D` |
| Ink | lettering, lines | `#17191A`; second `#4A4E4D` |

Matte everywhere but the glass. One light from above left. A part that can be pressed stands proud of its plate and has a real edge; a part that only holds others is flush, separated by a gap of one line, like tiles in a frame. No blur, no glow round things, no soft card shadow, no decorative gradient.

## Colour is a function
| Colour | Means | Value |
|---|---|---|
| Signal yellow | running, chosen, being moved, audio | `#F6B800` (ink on it, never as text on a light plate) |
| Red | recording, clipping, error, panic. Nothing else | `#DD2E1B` |
| Blue | modulation and control voltage | `#2E62D9`, on glass `#7FA6FF` |
| Green | notes, pitch, MIDI, connected | `#167A4E`, on glass `#62D29A` |
| White / ink | gate, neutral reading | |

Shape says the same as colour: audio jacks have a round collar, control voltage a hexagonal one, gate a square one, pitch a diamond. A lamp has a place of its own on the key; a held key also lies lower; a switch shows I and O.

The four stages of the sound (source, tone, motion, effects) are told apart by place, by the number tab of the plate and by the print, not by pastel plates.

## Finishes
The five stored ids stay, so nobody loses a choice: `signal` (default, Aluminium), `ivory` (Bone), `graphite` (Graphite, dark), `olive` (Field), `cobalt` (Cobalt). A finish changes shell, plate, recess, ink and the key caps, on the page and on the 3D instrument alike. Functional colours keep their meaning in all five; only their lightness is tuned for contrast. All five are checked for WCAG 2.2 AA.

## Lettering
- **Print on the plates, control names, module titles:** our own single-stroke alphabet (`blender/scripts/synth01/font.py`, built as a web font by `scripts/build-font.py`), redrawn rounder at the corners, so that page and object carry the same letters. At least 11 px on the page, 12.5 px for the names of controls. It stays clear at that size, so it names everything that is printed on the instrument.
- **Text, menus, windows, site:** "Synth01 Text", our build of Hubot Sans (variable, OFL) with a plain zero, since the barred one reads as a theta in a value (`scripts/build-text-font.py`). Hubot Sans was chosen on a page with real words and figures beside Archivo, IBM Plex Sans and B612: it is the one whose flat ends and narrow figures go with the print. Tabular figures. Headlines are light and large, never bold and wide.
- **Readings:** our own segment figures (`scripts/build-segment-font.py`, unlit segments faintly visible) for tempo, place and time; the text face for words on glass. Departure Mono is gone.
- **Signs:** our own set in `src/ui/signs.tsx`, drawn on one grid with one line width, in place of an icon library.
- What exists on the instrument is named in print everywhere: PLAY, STOP, HOLD, ARP, KEYS, PADS, BEND, MOD, the modules and their controls. Names a person gave, menus and sentences are set in the text face.
- A value is stronger than its name: full ink, 14.5 px, weight 620, under a name of 12 px print. Where a name has no room, the short form of the instrument stands there (RES, ENV, TRACK; A D S R).
- Sentence case in text. Capitals only where a real instrument has them: the print.

## Keys, lamps and rows
- A key is raised and goes down when pressed. A key that latches has a lamp slit at its foot, dark or yellow. An action has none, so the slit alone says "this stays on".
- In a list nothing is raised: a row is a printed line. The chosen row is graphite with a yellow mark at its left edge.
- Keys that choose one of several lie in one bed without gaps. A chosen tab, or one chosen of several, is a graphite plate without a lamp; the sign on it is white. The name of the module worked on last stands on a graphite label.
- Play and Stop are graphite keys and Record is a red one, on the page as on the instrument.
- Behind glass nothing is raised: words and signs are lit or not.
- One yellow thing in a group at most, apart from lamps.

## Space

One scale for the studio and the presentation site, on a base of 4: `--s2` to `--s160` in `tokens.css`. The half steps 2 and 6 are only for the inside of small controls. A unit test refuses any other margin, padding or gap; the few measured exceptions are listed in it with what they measure.

- **Where things begin.** 8 on the frame (`--frame`: header, rail, keyboard bar), 12 on every plate, panel, bar and list (`--inset`), and in windows 24, 20 for a small question, 16 on a phone (`--win`). Everything on a surface starts on that line: title, tabs, fields, rows.
- **Two densities.** On the instrument 8 parts keys and 12 surrounds a module, as on a front panel. In windows 12 parts what belongs together and 16 what follows. 24 and more parts what does not belong together.
- **One line for a row of knobs.** Knobs, names and values of neighbouring modules stand on one line, at the foot of the plate, whatever is above them.
- **Nothing alone in a row.** A bar that is too long loses words before it breaks: first the names of lists that explain themselves, never a function.

## Displays
One family: black glass set into the plate with a fine dark frame, unlit segments visible, a printed scale along the edge that matters, unit beside the figure. Yellow trace for sound, blue for modulation, green for notes, white for figures. A display only shows what the engine really does.

## Controls
| Family | Form | Main gesture |
|---|---|---|
| Continuous knob | slim knurled barrel with a flat cap; white cap; with a blue collar of six sides and a blue line for an amount of modulation, like the jacks that carry it; yellow cap for the main control (cutoff, volume); index line across cap and barrel | drag sideways or up and down, relative, never a jump |
| Selector | bar knob with a pointer; each position printed round it | drag, or press a printed position |
| Encoder without ends | barrel without an index line, no end marks, reading on glass | drag |
| Fader | slot cut in the plate, scale beside it, block cap with a line; attack, decay, sustain, release and the levels of the mixer, as on the instrument | along its own axis, one to one |
| Key (action) | rounded block, symbol printed on it, springs back | press |
| Latching key | same block with a lamp slot; lies lower when on | press |
| Radio keys (choice) | a row of keys in one frame, one lies lower | press |
| Slide switch | I / O in a slot | press or drag |
| Menu choice | glass window with the value and a small printed triangle | opens a list styled the same way |
| Number | glass window with segments, minus and plus keys | drag, type, step |
| Jack | collar by signal type, nut, black hole; a plugged cable has a real plug | press, then press; or drag |
| Pads, keys | white keys with a shallow dish, short black keys with rounded fronts | touch, several fingers |

### Turning a value
What was wrong: lifting and lowering the hand for every value.
- Sideways is the main direction. The first clear movement decides the axis; up and down still works for those who are used to it. Turning in a circle stays a setting.
- The whole way of a knob is 320 px with a mouse, 280 px with a finger, 416 px for the large ones.
- While a value moves, a **tape** of glass shows where it stands: a scale that slides under a fixed index, like the dial of a radio, with the ends and the default. With a mouse it is a narrow strip below the value, so that it hides nothing; a finger hides the value, so for a finger it stands above, with name and value.
- Shift or a second finger: six times finer. Two presses: default. Press the value: type it. Arrows, Page Up and Down, Home and End; Delete for the default.
- The wheel turns a control only when it has the focus, never while the page scrolls.
- On a touch screen a movement up or down that starts on a knob scrolls when the panel can scroll; sideways turns. A tap opens the large controls.
- One gesture is one step of Undo. `pointercancel`, loss of capture and blur end it cleanly.
- Same ranges, curves, units and defaults in 2D, in 3D and by MIDI: they come from `src/spec/instrument.ts`, which does not change.

## Structure of the studio
```
desktop
+----------------------------------------------------------------------------+
| menu  project | play stop rec | GLASS: place tempo metre level midi | vol  |   one plate, 64 px
+------+---------------------------------------------------------------------+
| modes|                                                                     |
| Play |                                                                     |
| Shape|                    the work, full height                            |
| Patch|                                                                     |
| Seq. |                                                                     |
|Studio|                                                                     |
|------|                                                                     |
| A    |                                                                     |
| B  + |                                                                     |
+------+---------------------------------------------------------------------+
| wheels | octave hold arp / chord key scale |  keys                         |   one deck, about 112 px
+----------------------------------------------------------------------------+
```
- A rail on the left holds the five modes and the instruments A to H as keys with a lamp for level. It replaces the second row of the header.
- Settings of the keyboard stand beside the keys, not in a row of their own above them. Together this gives the work about 70 px more height at 1440 x 900.
- The glass in the middle is the one place for the state of the machine: place, tempo, metre, level, MIDI activity, recording. Nothing of it is repeated elsewhere.
- Undo, redo, MIDI and panic stay one press away on every size.
- Phones upright: one plate on top (play, record, glass), the work, then the five modes along the bottom edge. Phones on their side: modes on the left edge, keys in full width.
- Every window is a plate of the same kind: title printed at the top left, close key at the top right, keys for actions at the bottom right, one scroll area.

## Movement
A movement shows where something came from, or that a press was heard. It has no other reason. Nothing waits for one to end, and no sound, value or focus depends on one.

Times are tokens (`tokens.css`), and scripts read the same ones (`src/ui/motion.ts`): `--down` 60 ms, `--up` 110, `--slide` 180, `--open` 200, `--sheet` 260. What leaves takes the next shorter one. One curve, `cubic-bezier(.2, .8, .25, 1)`, quick at the start, also for what leaves. Only `transform` and `opacity`.

What a key of the keyboard opens or closes is there at once (`data-by="keys"` on the page; letters are notes and do not count). With reduced motion everything is.

| What | Begins with | From, to | Time | Interrupted | Why |
|---|---|---|---|---|---|
| Key | press, release | 1.5 px down, edge gone | 60, 110 | turns round where it is | heard |
| Switch | choice | thumb to the other side | 180 | turns round | state |
| Knob, fader, wheel, pad | hand, MIDI, automation | the value itself | none | a lost or cancelled pointer ends the gesture | a value is never late |
| Another view | rail, 1 to 5 | there at once | none | | used all the time |
| Small panel | its key | grows from that key, .97 to 1 | 180, out 110 | turns round | where it belongs |
| The same on a phone | its key | from below the edge, by its own height | 260, out 180 | turns round | where it went |
| Drawer | Menu | from the left edge; its columns hold | 260, out 180 | turns round | where it went |
| Window | choice | 10 px up, fades in | 200, out 110 | gone at once, a plate sinks in its place | in front of the work |
| Panel moved in Studio | move, swap | glides from its old place | 200 | goes on from where it is | which one it was |
| Drawer in a list | Filter, a line | 6 px up, fades in | 200 | | what belongs to it |
| Message | event | 8 px up, out 8 px down | 200, out 110 | each on its own | new, over |
| Step | the music | lights at once, glows out | 300 | under a hand it answers at once | trail of the music |
| MIDI lamp | message | jumps, settles | 200 | starts again | arrival |
| Recording, waiting | state | two steps, no fade | 1.2 s, 1 s | ends with the state | a lamp, not a pulse |
| Camera in 3D | look, turn | settles | damped | follows the hand | place |
| Site: instrument | scroll | along one path, rests at each stop | the reader's | runs backwards too | the story |
| Site: picture of a page | tab | .3 to 1 | 200 | | no flash |

Cost: with the song playing on a phone size, 530 frames of opening, closing and changing views, none longer than 17 ms. `e2e/motion.spec.ts` holds the rules.

## The instrument in 3D
Frozen: names of parameters and jacks, ranges, curves, defaults, order of lists. Free: `BODY`, places, forms, lettering, materials.

A low, thin slab in the place of the old wedge: an aluminium tray with a folded front lip, the faceplates as tiles with visible gaps, the patch bay gathered as far as the signal map allows, a glass strip over the width of the upper panel, keys with a shallow dish, barrel knobs with coloured caps, knurled main controls. Back with labelled real connectors. Feet, screws and the seams of the case where one would really make them. Every control keeps at least the clearances of `tests/unit/clearance.test.ts`.

Blender from the command line (`blender/scripts`) stays the source; `tests/unit/spec.test.ts` guards the names.

## The presentation site
`site/`, built by Astro into the same folder as the studio (`scripts/join-site.ts`); `about.html` keeps its address and the root stays the studio. It imports the tokens, fonts and knobs of the studio, so a change there arrives here too.
- The instrument is the page. One 3D stage follows the scroll through eight stops: wired inside, source, tone, motion, effects, hands, back, inside. Words stand in a column of their own beside it and never lie over it.
- Each stop says one thing in one headline of a few words and two or three sentences. Figures come from the program (`site/src/facts.ts`), never from memory.
- The studio is shown in real pictures of the program, one task each.
- One clock drives scrolling, movement and the stage. Without scripts, without WebGL or with reduced motion, every stop has a still of the same view, and nothing is missing.
- No picture of hands, rooms or people, no praise, no numbers that nobody measured.

## What we leave to others
We do not use the orange of sampler toys, mascots, Japanese subtitles, round dished keys in square tiles, a calculator-shaped body, a tape reel, lower-case slogans, hand symbols, or any drawing, text, font, picture or arrangement of another maker. If a part reminds of one product first and of SYNTH-01 second, it is drawn again.
