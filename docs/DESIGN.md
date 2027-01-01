# SYNTH-01 design language (2.5.0)

One language for three things: the instrument in 3D, the studio on the page, and the presentation site. Nothing of the look of 2.4.0 and before is a reference.

**Where it stands.** The school is the industrial functionalism of which Teenage Engineering is today's clearest voice: one plate, a strict module, few species of controls that each look like what they do, small exact print, a black glass with drawings on it, and colour only as a function. SYNTH-01 takes the principles and none of the products: no layout, sign, colour set or control of theirs is copied. What is ours is **the line**.

Everything described here is built. Sources: `src/spec/finish.ts` for colours (`node scripts/write-tokens.ts` writes them for the page), `src/ui/styles/` for the page, `src/spec/plan.ts` for places on the panel. `tests/unit/styles.test.ts` demands one owner sheet for each class, a definition for each colour and spacing from the scale.

## The idea: the line
Sound runs along one drawn line: source, tone, motion, effects, mix. In the studio it is a **yellow trace between the keys of the places** SOURCE, TONE, MOTION, EFFECTS and MIX: it says in which order the sound passes them, and nothing else. It was once the whole navigation, drawn from edge to edge at the top; that read as a menu of a web page and cost a row, so the places became keys and the line kept only what it alone can say. The same line is printed on the faceplate of the 3D instrument, where it is large, and leads through the site. CABLES carries a blue jack, because it is the other wiring.

## Structure
One instrument, seen from above. No cards, no side bar, no page. Three zones from the far edge to the near one, each with a species of control of its own.

| Zone | What | Wide (from 901 x 481) | Phone and tablet upright | Phone on its side |
|---|---|---|---|---|
| The strip | whose song, the instruments A to H, volume, undo, MIDI, panic | one row at the top, 68 px (72 below 1000 px wide); each instrument a tile of two rows: letter, name and lamp, then its notes, M, S and, from 184 px of tile, its level. Below 132 px only letter and whole name. In MIX no level, M and S: each strip there has its own. That the song is saved is a sign, not a word | letters with their light | the same, with the transport at its right |
| The work | the name of the sound, its four knobs, then one place | the whole width | the whole width | the whole width beside the places |
| The front | transport with its glass, the places as a row of keys, small keys, wheels, keyboard or pads or steps | graphite, along the foot | keys, then places, then the transport under the thumb | places down the left edge |

**Places.** PLAY, NOTES | SOURCE, TONE, MOTION, EFFECTS | MIX, SONG | CABLES, STUDIO; one press from each other, Shift 1 to 0. The groups are parted by air. The place is the title: no view repeats it in a heading.

**What each place is**
- **PLAY** is the instrument itself. From 1001 x 640 the 3D panel, seen square on, is the front over the whole width; under it, just above the keys, lie the glass, the four knobs of the sound, a bank of four (macros, pad, snapshots, patterns) and what the bank shows. The camera has one key, *View*. Without WebGL the drawing of the same panel stands at the same place. Below 1120 px, and when the list of sounds is open, the glass goes first, because the panel has the same one. On a phone: glass, four knobs, a bank of five. Below that size a 3D panel would be a stamp: the glass takes its place over the whole width, and a key **3D** opens the panel over the window.
- **SOURCE, TONE, MOTION, EFFECTS** are a **rack**: the modules stand side by side as on a front panel, parted by one printed line. The chosen one is open at its own place, large; every other keeps its name, its display and all its knobs. Every module has a display that shows what it does, worked out as the sound engine does it. On a phone the modules are a bank and one is open.
- **MIX** has one strip for each instrument and the output at the right: faders in decibels with a marked 0, and the lamps of the meters on the same printed scale, 0 beside 0; only the lamp above 0 is red. Strips stand at most 240 px apart; what a wide window has left goes to a glass with the level of the last 20 seconds and the spectrum. From 1920 px the desk is a fifth larger. On a phone the output lies under the strips.
- **NOTES** and **SONG** give the display everything that the front leaves; tools stand in one row above, what is done with the selected notes in one below.
- **CABLES** has the diagram and the list of cables beside it. From 1024 px the diagram is whole.
- **STUDIO** is a bench with panels where the player wants them. A module in a low panel has a **low rack**: the glass beside the knobs.

**The instrument in 3D is built once** and moved from place to place, never built anew (`StageHome` in `StageView.tsx`).

**Small and wide.** Small is `(max-width: 900px), (max-height: 480px)`. Everything that plays is in sight without rolling at every checked size from 320 x 568 up. Nothing is hidden by a clipped edge: what has no room is folded to a shorter name, moved, or opened from a key.

**Three ranks.** 1: at hand, large, always drawn (caps, large knobs, keys, large glass). 2: at hand, small. 3: one key away, in a small plate or a window. Each place has one leading thing at least twice as large as the rest.

**How a key tells what it does.** Four forms and no fifth:
| Form | Does |
|---|---|
| **Bank** (`.seg`): keys in one black bed, one lies down with a lit slit | chooses one of a few; also tabs |
| **Lamp key** (`aria-pressed`): a cap with a slit | stays on until it is pressed again |
| **Cap without a slit** (`button`, `.word-key`) | does something once |
| **Print with an arrow** (`.pop-key`), or with a sign on the plate (`.icon`) | opens something, or is a well known small action |
A word without a cap, a slit or an arrow can not be pressed. The names over the panels of STUDIO are the one exception: they are the bar by which a panel is held.

## Materials
| Name | Use | Default finish |
|---|---|---|
| Shell | case, page ground | brushed aluminium, `#CFD1CE`; the black front of the keys is cast and blasted |
| Plate | faceplates, panels, windows | anodised aluminium, finely brushed along the width, `#E2E3E0`; raised `#EEEFEC` |
| Recess | slots, wells, unlit lamps | `#B4B7B3` |
| Graphite | effects plate, dark keys, patch bay | `#2A2C2D` |
| Glass | every display, without exception | `#0B0C0D` |
| Ink | lettering, lines | `#17191A`; second `#4A4E4D` |

No blur, no glow round things, no soft card shadow, no decorative gradient.

## Colour is a function
| Colour | Means | Value |
|---|---|---|
| Signal yellow | running, chosen, being moved, audio | `#F6B800` (ink on it, never as text on a light plate) |
| Red | recording, clipping, error, panic. Nothing else | `#DD2E1B` |
| Blue | modulation and control voltage | `#2E62D9`, on glass `#7FA6FF` |
| Green | notes, pitch, MIDI, connected | `#167A4E`, on glass `#62D29A` |
| White / ink | gate, neutral reading | |

Shape says the same as colour: audio jacks have a round collar, control voltage a hexagonal one, gate a square one, pitch a diamond. A lamp has a place of its own on the key; a held key also lies lower; a switch shows I and O.

The four stages of the sound (source, tone, motion, effects) are told apart by their place on the line, not by pastel plates.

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
- **One rule for keys:** every key, in every window, is lettered in print in capitals (`.word-key`, banks, caps); text type is for what is read, and for the one primary key of a window, which is dark and stays in text type.

## Species of controls
Each is recognised without its word, by form alone. `src/ui/styles/controls.css` owns them all; a surface never draws one of its own.

| Species | Form | State | For |
|---|---|---|---|
| **Cap** (`button`) | moulded block, light upper edge, skirt below, no drawn outline | goes down its whole skirt | an action in a window or on the plate; few |
| **Machine cap** (`.go .halt .rec`) | tall, graphite, red for record | down; Play is lit yellow while it runs | transport only |
| **Latch** (`aria-pressed`) | a cap with a slit | stays down, the slit is yellow | something that stays on |
| **Small key** (`.word-key`) | a low cap with print; with a slit when it can stay on | down in its cut, the slit lit | rank 2 |
| **Sign** (`.icon`) | a key level with the plate, parted from it only by a fine cut; in a list the cut shows on the row that is pointed at, has the focus or is chosen | catches the light when pointed at, goes down when pressed, its slit is lit | well known small actions |
| **Bank** (`.seg`, `.pictures`) | keys in one black bed, with print or a drawing | one lies down, dark, its slit lit | one of a few: pages, waves, filter shapes |
| **Wheel choice** (`select`) | a glass window let into the plate, at its right the visible part of a knurled wheel | the value in the window | long lists. The list of the browser lies underneath, for keys and readers |
| **Field** | black glass with a caret | lights | typed things |
| **Slide switch** | I and O in a slot | yellow slot | on and off of a module |
| **Knob** | barrel with a flat cap; blue collar of six sides for amounts of modulation; yellow cap for the main one | arc of its way | continuous values |
| **Selector knob** | bar on a black barrel | points at a step | stepped values |
| **Fader** | slot, scale, block with a line | light below the block | levels, attack to release |
| **Key** | separate matt caps in one black bed, in two rows: the seven natural notes in front, the five others behind them, dark and nearly as wide. Not a piano: between two black keys of one a finger has 12 px at 1181. The bed and the seams belong to the nearest key, so that no touch falls between | goes straight down, yellow while sounding | playing, here and on the model in 3D |
| **Pad, step** | soft graphite pad; step with its own lamp | yellow while sounding; a step that is set is green | playing and writing |
| **Jack** | printed collar by signal, on it a metal nut with the bore | a moulded plug with the colour of the signal; the cord has a shadow and hangs | cables, at both ends |
| **Label** (`Tips.tsx`) | a small dark plate with print, one at a time, beside the control and never under the pointer | comes after 0.6 s of rest, the next at once; for the eye only, the control keeps its name | what a sign or a knob does |
| **Row** | a printed line, nothing raised | graphite is gone: yellow stroke at its left and heavier print | lists, tables |

Rules: a frame stands only round glass. Groups are parted by air, or by one line that carries a name; never by a box. One main cap in a group (`.primary`, graphite); the rest are small keys and signs. One yellow thing in a group at most, apart from lamps and strokes. Names are never cut: they wrap, or the printed short form stands there.

## Matter
Measured on the makers' own flat front views (OP-1 field, EP-133, TX-6; pictures private), then put in our terms. Tokens: `tokens.css`, "Matter". Nobody draws a shadow of their own.

**Light.** One lamp, above and a little to the left. What faces up or left is light, what faces down or right is dark; in a recess it is the other way round. A shadow falls 1 to the right for 3 down.

**Every moving part comes through a cut in the plate.** The cut, not an outline, parts it from the plate.
1. Cut: 1.5 px round a cap of 36 to 52 (seen: 2 to 5 % of the width). Its lower lip catches the light, 1 px.
2. The cut stays where it is. Pressed, the cap goes down in it by 2 px: the gap opens above, closes below, and the edge of the plate throws its shade on the cap. Nothing else moves.
3. Cap face: a chamfer 1 px light above, 1 px dark below, and between them a shallow dish, darker at the top than at the foot by 4 to 6 % (no gloss, no dome). Knob caps have the same chamfer and the same dish.

**Four heights, and no others.**
| Token | Stands | Shade on the plate | For |
|---|---|---|---|
| `--flush` | level with the plate | none, only the cut | disabled |
| `--proud1` | 1 px | 2 px | keys of a bank, switch block, small keys in rows |
| `--proud2` | 2 px | 5 px (seen: a fifth of the width) | caps, pads, steps under the hand |
| `--proud3` | 3 px | 7 px | Play, Stop, Record |
`--down1` to `--down3` are the same parts pressed. Knobs stand highest: their shade is a third of their width.

4. Radius follows size: 3 up to 28 px, 5 up to 52, displays 5 outside and 2 inside (seen: 5 to 10 %). Never a pill.
5. Between caps of one group 6 px, a sixth of their height; keys of one bank share one well and stand 2 px apart.
6. Print on a cap is a third of its height (13 to 15 px on 36 to 44), signs half of it, both in the optical middle.
7. Knobs in a row stand at least 1.6 widths apart; the slot of a fader is a fifth of its block.
8. Metal: `background: var(--grain), var(--lamp), var(--plate)`, for the case, windows, menus and every bar that stays while a list moves. `--grain` is the strokes of a photographed brushed plate (`brush.png`, made by `scripts/write-brush.ts` from Metal009 of ambientCG, CC0), along the width, 512 by 256 px at every density. `--lamp` is the one lamp on it: an upright band, bright at 29 % of the width, darker to both ends, so that pieces of one width always match. The black front is blasted: single points (`grain.png`). Polymer has no strokes. In forced colours there is neither. Print is measured on the lightest and the darkest place including the strongest stroke: text 4.5, signs 3.

**State has one place: the slit.** A groove 18 px long in the middle of the foot of a latch, word or sign. Dark and thin: off. Longer, 3 px high and yellow: on. So a state is read by place and by size before colour. What cannot stay on has no slit.
| State | What happens |
|---|---|
| off, on | the slit is empty or lit; a latch also stays down |
| pressed | down in its cut, 60 ms; a word or sign gives way by 1 px |
| disabled | `--flush`: no relief, pale print |
| error | the slit or the lower bezel is red, and words say what is wrong |
| focus | a ring of ink 2 px outside the cut |

**A display is let into the plate.** Bezel 3 px: dark above and left, lit below and right. Then a gap, then the glass, deeper than the plate. Small windows that hold a choice have 2 px. Over the drawing a strip of print says what is shown, and its range; under it an axis whose lines stand at round values of the real scale (Hz, dB, seconds, turns). Where a drawing has no honest axis, none is printed. Trace 2 px or more and at least 7:1, print 9:1, lines 1.3:1. Segments that are not lit are faintly there.

## Windows, menus, popovers
A window is a plate laid on the plate: same print, its name large and light at the top left, the close sign at the top right, one main action at the bottom right. Sections are parted by air and a word. Lists are rows. On a phone a window is a sheet from the bottom, or the whole screen for long work. Menus are rows with a sign at the left and the shortcut at the right. A popover grows out of its key.

## Space

One scale for the studio and the presentation site, on a base of 4: `--s2` to `--s160` in `tokens.css`. The half steps 2 and 6 are only for the inside of small controls. A unit test refuses any other margin, padding or gap; the few measured exceptions are listed in it with what they measure.

- **Where things begin.** The work begins 24 from the edge on a wide page and 12 on a phone; only the arrow for the sound before hangs outside that edge. 12 on every panel, bar and list (`--inset`), and in windows 24, 20 for a small question, 16 on a phone (`--win`). Caps and banks stand on the edge too, never outside it. Everything on a surface starts on that line: title, tabs, fields, rows.
- **Two densities.** On the instrument 8 parts keys and 12 surrounds a module, as on a front panel. In windows 12 parts what belongs together and 16 what follows. 24 and more parts what does not belong together.
- **Stacks are flex columns.** In the editor of recordings, what only stands one below the other is a flex column, not a grid of one column, because WebKit lays nested grids out again at every level and the time multiplies; a unit test lists the exceptions.
- **One line for a row of knobs.** Knobs, names and values of neighbouring modules stand on one line, at the foot of the plate, whatever is above them.
- **Rows keep their distance.** In a rack rows of knobs follow each other at one pitch, directly under the glass of their module; what is left of the height goes to the glass, never between the rows.
- **No row runs out of its place.** What has no room stands behind one named key beside it: COMPARE and UNDO CHANGES behind CHANGED, names of panels in the menu of their place. What a control does is read on the glass of its module or under its knobs, never on a patch over a neighbour. A value with no line of its own takes the place of the name while its knob is pointed at, held or turned.
- **Nothing alone in a row.** A bar that is too long loses words before it breaks: first the names of lists that explain themselves, never a function.

## Displays
One family: black glass set into the plate with a fine dark frame, unlit segments visible, a printed scale along the edge that matters, unit beside the figure. Yellow trace for sound, blue for modulation, green for notes, white for figures. Levels are in decibels (`src/spec/values.ts`), in the strips, the output and the meters alike. A display only shows what the engine really does. Each one has a title, a margin and a scale, sampler and grains too. Nothing that is pressed lies on a display, except the key that turns the sound on, which stands there only while there is nothing to read.

## Turning a value
What was wrong: lifting and lowering the hand for every value.
- Sideways is the main direction. The first clear movement decides the axis; up and down still works for those who are used to it. Turning in a circle stays a setting.
- The whole way of a knob is 320 px with a mouse, 280 px with a finger, 416 px for the large ones.
- While a value moves, a **tape** of glass shows where it stands: a scale that slides under a fixed index, like the dial of a radio, with the ends and the default. With a mouse it is a narrow strip below the value, so that it hides nothing; a finger hides the value, so for a finger it stands above, with name and value.
- Shift or a second finger: six times finer. Two presses: default. Press the value: type it. Arrows, Page Up and Down, Home and End; Delete for the default.
- The wheel turns a control only when it has the focus, never while the page scrolls.
- On a touch screen a movement up or down that starts on a knob scrolls when the panel can scroll; sideways turns. A tap opens the large controls.
- One gesture is one step of Undo. `pointercancel`, loss of capture and blur end it cleanly.
- Same ranges, curves, units and defaults in 2D, in 3D and by MIDI: they come from `src/spec/instrument.ts`, which does not change.

## Movement
A movement shows where something came from, or that a press was heard. It has no other reason. Nothing waits for one to end, and no sound, value or focus depends on one.

Times are tokens (`tokens.css`), and scripts read the same ones (`src/ui/motion.ts`): `--down` 60 ms, `--up` 110, `--slide` 180, `--open` 200, `--sheet` 260, `--trail` 300 for light that fades. What leaves takes the next shorter one. One curve, `cubic-bezier(.2, .8, .25, 1)`, quick at the start, also for what leaves. Only `transform` and `opacity`.

What a key of the keyboard opens or closes is there at once (`data-by="keys"` on the page; letters are notes and do not count). With reduced motion everything is.

| What | Begins with | From, to | Time | Interrupted | Why |
|---|---|---|---|---|---|
| Key | press, release | 1.5 px down, edge gone | 60, 110 | turns round where it is | heard |
| Switch | choice | thumb to the other side | 180 | turns round | state |
| Knob, fader, wheel, pad | hand, MIDI, automation | the value itself | none | a lost or cancelled pointer ends the gesture | a value is never late |
| Another place | its key | there at once | none | | used all the time |
| Small panel | its key | grows from that key, .97 to 1 | 180, out 110 | turns round | where it belongs |
| The same on a phone | its key | from below the edge, by its own height | 260, out 180 | turns round | where it went |
| Menu | its key | comes down from the strip by 12 px; its columns hold | 200, out 180 | turns round | where it belongs |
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

**Limit:** Firefox 162 and the WebKit of the tests cannot keep a closed small panel or drawer on screen (they lack `overlay`), so there it is gone at once. Nothing else differs, and the tests check both ways.

Cost: with the song playing on a phone size, 530 frames of opening, closing and changing views, none longer than 17 ms. `e2e/motion.spec.ts` holds the rules.

## The instrument in 3D
Frozen: names of parameters and jacks, ranges, curves, defaults, order of lists. Free: `BODY`, places, forms, lettering, materials.

A low, thin slab: one light plate with every control on it, one bay plate behind, one black glass, a graphite front edge with the machine at its left. One printed line runs through SOURCE, TONE, MOTION and EFFECTS to OUTPUT, with a station for each. Groups by air, one large control for each stage, the knobs, caps, collars and colours of the page. Small print goes cleanly with distance. Every control keeps at least the clearances of `tests/unit/clearance.test.ts`. How it is made: `docs/INDUSTRIAL_DESIGN.md`.

**Forms.** Four were weighed, with one rule: the same parts in one file, every control pressed and read as before, and nothing that looks cut off.
- *Studio*, 37 keys: the instrument as it is, and the default.
- *Performance*: built. A tray with sixteen pads in the opening of the keys; steps, machine and case do not change. Chosen under the picture, KEYS or PADS.
- *Compact*, a short keyboard: left out. Drawn with 25 keys (`.claude/release/figures/rui-3d/form-compact.webp`). The 98 controls fix the width at 648 mm, so a shorter keyboard only leaves a bare field of 165 mm beside it, and nothing gets smaller.
- *Module*, no keyboard: left out. Drawn on a front edge of 44 mm (`form-module.webp`). The wheels find no place, tempo and swing stand on the name and the machine keys, and deck, board and front of the case would each have to be made a second time. A case of its own, with its own plan, would be the right way, and that is another instrument.

Blender from the command line (`blender/scripts`) stays the source; `tests/unit/spec.test.ts` guards the names.

## The presentation site
`site/`, built by Astro into the same folder as the studio (`scripts/join-site.ts`); `about.html` keeps its address and the root stays the studio. It imports the tokens, fonts and knobs of the studio, so a change there arrives here too.
- Its thread is the line. It leaves the output of the instrument in the first picture, runs through PLAY, NOTES, SOURCE, TONE, MOTION, EFFECTS, MIX and SONG, sends a blue branch to CABLES, and ends at the row of the first instrument in a picture of the studio. Its stroke is that of the large print (0.115 of its height). Its course is measured from the page (`site/src/scripts/line.ts`), never typed in.
- Each station says one thing in one sentence, shows the thing in use, and has one thing to touch. What is touched is heard from the engine of the studio, which is loaded at the first press.
- The instrument stands in rooms of the page, one at a time, in the same view as the still it takes the place of. Figures come from the program (`site/src/facts.ts`), never from memory.
- All pictures are made in one run: `node site/scripts/shots.mjs <address>`.
- The studio is shown in real pictures of the program, one task each.
- One clock drives scrolling, movement and the stage. Without scripts, without WebGL or with reduced motion, every view has a still of its own and the line is drawn at once; nothing to read is missing.
- No picture of hands, rooms or people, no praise, no numbers that nobody measured.

## What we leave to others
We do not use the orange of sampler toys, mascots, Japanese subtitles, round dished keys in square tiles, a calculator-shaped body, a tape reel, lower-case slogans, hand symbols, or any drawing, text, font, picture or arrangement of another maker. If a part reminds of one product first and of SYNTH-01 second, it is drawn again.
