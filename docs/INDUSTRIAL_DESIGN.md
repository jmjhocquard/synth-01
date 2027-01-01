# SYNTH-01 industrial design

The instrument as rebuilt for 2.5.0. The language it shares with the page is in [DESIGN.md](DESIGN.md); this file says how the object is made. Nothing of the raked orange wedge of 2.4.0 is left but the order of its modules and the names of its nodes.

## Intent
A low slab of sheet aluminium that lies on the table like a tool. Light comes off its plates evenly, every mark on it says something, and the way the signal takes is printed across it.

- **The panel is the map of its own signal.** A yellow line leaves the sources, runs along the foot of their plates into the mixer, back over the head of the second row into the filter, along its foot to the VCA, up between the plates to the effects, and out at the last jack of the patch bay. A green line takes the pitch from the keys up to the bay. Arrows stand where the line enters a plate that changes the sound, and tabs numbered 1 to 4 at the first plate of each stage: source, tone, motion, effects.
- **The patch bay shows the wires that are there before anyone plugs a cable**, as fine, faint lines, grouped by signal and by where they end. A cable that takes the place of one dims it.
- **The bay lies behind everything else.** A cable never hangs over a knob.
- **Colour means something.** Yellow is sound and the one main control of a plate (cutoff, volume); blue is modulation, green pitch, white gate; red only records. The rest is aluminium, white and graphite.
- **Shape says it too.** The collar of a jack is round for audio, six-sided for control voltage, square for a gate, a diamond for pitch. The knob for an amount of modulation stands on the same blue hexagon as the jacks that carry it.
- **Each kind of control has one form.** Slim knurled barrel with an index line: continuous. Bar: positions, each of them printed. Short fader: envelopes and mixer. Slide with I and O: on or off. Rounded key with a lamp slot at its foot: latches. Key without a slot: an action.
- **A bracket ties controls that act on one thing**: cutoff, envelope and key tracking.

## Build of the case
- **Lid**: one sheet, 2 mm thick, and its edge shows it. It is bent by 7° along the line behind the keys and folded down 10 mm over the front with an outer radius of 2.6 mm. Corners have a radius of 10 mm in plan.
- **Tray**: 1.6 mm sheet, standing back 2.2 mm under the lid, with a shadow line of 1.1 mm between the two. Its foot is drawn in, so that the body floats on four low feet. Four black M3 screws on each side hold it.
- **Plates** stand 0.8 mm proud of the lid, 1.6 mm apart. The sources, tone and motion are light, the effects and the bay graphite.
- **Glass**: one black pane, flush in a graphite plate beside the effects.
- **Wheels** lie 45 mm apart in one recessed graphite plate. Above each of them stand a knob and the keys of the transport.
- **Back**: one light plate carries the connectors on one line, between two fields of slots; a black label names voltage and model and claims no approval, because there is none.
- **SYNTH-01** stands at the front left and on the back, nowhere else.

## Lettering you can read while playing
An original single-stroke alphabet (`blender/scripts/synth01/font.py`), cut as if by one round engraving tool. It is geometry, not a texture, and `scripts/build-font.py` makes the web font of the page from it.

- A label sits on the player's side of its control, so its own control never covers it. Names of keys on the deck sit on the far side, because hands cover the near side.
- A flat panel is read from above: knobs are 9 mm high and lines of knobs 23 mm apart.

| Print | Cap height (mm) |
|---|---|
| Module titles | 4.6 |
| Controls / large knobs / deck | 3.5 / 4.1 / 3.6 |
| Jacks / groups of jacks | 2.7 / 2.8 |
| Positions and scales | 2.5 |

`validate.py` casts rays from every label to the front and hero cameras and fails if controls hide more than 10% (front) or 25% (hero) of it. Faders and slides count over their whole travel. Ink contrast must be at least 7:1, computed from the paint values.

## Dimensions (mm)
| Item | 2.5.0 | 2.4.0 |
|---|---|---|
| Width | 648 | 660 |
| Depth x height, without controls | 406 x 69 | 451 x 208 |
| Deck, top at | 648 x 136, 36 | 636 x 210, 46 |
| Panel | 636 x 271 at 7° | 636 x 280 at 35° |
| Plates / patch bay, height | 60 / 80 | 88 |
| Knob: flange radius, barrel radius, height | 5.9, 4.9, 9 | 6.0, 5.05, 10 |
| Large knob | 12.3, 11, 11 | 11, 9.65, 13 |
| Selector, height | 7.2 | 9 |
| Fader cap (w x l x h), travel | 10.6 x 7 x 7, 24 | 9.4 x 8.6 x 8, 34 |
| Slide: slot, block, throw | 12 x 5.8, 5.5 x 5, 6.1 | lever, ±14° |
| Jack nut radius | 3.6 | 3.9 |
| Key of transport / part and page / step | 18 x 11 / 12.7 x 11 / 18 x 11 | 15 x 11 / 15 x 11 / 17 x 15 |
| White key (w x l), pitch, top above deck | 22.7 x 104, 23.5, 4.6 | 22.7 x 128, 23.5, 6.2 |
| Black key (w x l), top above deck | 12.6 x 63, 13.1 | 12.6 x 82, 16.2 |
| Key travel | 3° about the rear hinge | the same |
| Visible glass | 232 x 50 | 172 x 64 |
| Lead, diameter | 4.2 | 3.3 |

Where things stand is in `src/spec/plan.ts`, what exists in `src/spec/instrument.ts`; both reach Blender through `blender/instrument.json`. Sizes the build adds are in `blender/scripts/synth01/spec.py`. Steps stand on the centre lines of the white keys.

Chosen here because the specification does not fix them: black-key offsets, places of lamps, scales, rear connectors, interior.

## Compared with real instruments
Checked on 25 December 2026 against figures shops publish. No product was copied; the comparison shows whether the instrument could stand on a table beside them.

| | SYNTH-01 | Real |
|---|---|---|
| Whole instrument, 37 keys (w x d x h) | 648 x 406 x 69 | [Moog Subsequent 37](https://www.thomann.co.uk/moog_subsequent_37.htm): 679 x 375 x 171, 37 keys |
| Patchable instrument | 68 jacks in 648 mm | [Moog Matriarch](https://www.thomann.co.uk/moog_matriarch.htm): 90 patch points in 813 x 362 x 140, 49 keys |
| Octave | 164.5 | [164 to 165](https://en.wikipedia.org/wiki/Musical_keyboard) |
| Black key width | 12.6 | [13.7 on average](https://en.wikipedia.org/wiki/Musical_keyboard) for pianos |
| Least distance between knob centres | 23.3, with 11 of air | [about 20](https://lookmumnocomputer.discourse.group/t/panel-layout-best-practices/6780) in modular systems |
| Least distance between jacks / faders | 15.05 / 16.6 | no published figure found |

Keys are 104 mm long and travel 3°, about 5 mm at the front. That is short and shallow, and belongs to a compact synthesizer. In exchange the whole depth stays within reach of a seated player. `tests/unit/spec.test.ts` and `clearance.test.ts` fail if knobs, jacks, faders or moving parts come closer than fingers need.

## Node contract
`SYNTH01` > `layer:{keys,deck,panel,board,deckboard,power,chassis}`. Layers sit at the origin, unrotated. Below them:

- `pivot:panel` and `pivot:board`: origin at the panel's lower-left corner, raked 7°, on top of the plates. Child positions are spec mm / 1000.
- `pivot:deck` and `pivot:keys`: origin at the deck's front-left corner, on the lid.
- `ctl:*`, `deck:*`, `step:*`, `wheel:*`, `key:*`, `led:*`, `jack:in|out:*` (empty) > `jackhw:in|out:*` (mesh), `screen:main`, `screen:glass`, `proto:plug`, `static.*`.

### Axes in three.js
Node frames are stored exactly as authored: **local +Z leaves the surface, local +Y points away from the player**. Only `SYNTH01` carries the -90° X rotation that makes the file Y-up. Do not apply the usual Blender-to-glTF axis swap to children.

| Motion | Local transform |
|---|---|
| Knob, selector: value 0..1 | `rotation.z` = +135° .. -135° |
| Fader: value 0..1 | `position.y` = middle -12 mm .. +12 mm |
| Slide, off to on | `position.x` = middle -3.05 mm .. +3.05 mm |
| Key pressed | `rotation.x` = +3° |
| Button pressed | `position.z` = neutral -1.2 mm, its lamp with it |

- GLTFLoader strips `:` and `.` from `object.name`. Look nodes up by `object.userData.name`, which keeps the original.
- Each `layer:*` has an `explode` extra: a suggested offset in metres for renders. The browser uses its own (`lifted` in `src/three/model.ts`): layers rise first and move aside later, and a test checks that none goes through a wall of the case.
- While the case is closed, the boards and the power supply cannot be seen, and the browser does not draw them.
- Jack empties sit on the panel plane, the same plane as the plug's origin, so a plug instance takes the jack transform unchanged. The cable leaves the plug at local z = +27 mm.
- `led:*` share one neutral material; colour them per instance.
- `screen:main` fills the 232 x 50 mm glass, UV 0..1. A `CanvasTexture` needs `flipY = false`, as for any glTF mesh.
- `proto:plug` is parked behind the instrument. Hide it and leave it out when fitting the camera.
- The loader needs the meshopt decoder and WebP support.

## Materials
`Shell Plate Graphite Raised KeyWhite Dark Steel Yellow Blue Red Ink InkLight Led Screen Glass Pcb`

Sixteen, and no more: each one costs draw calls. The five finishes change Shell, Plate, Graphite, Raised, Dark, the inks and the white keys; `src/spec/finish.ts` holds them for the page and the instrument alike, `src/three/skins.ts` puts them on the materials. In the browser the print on the case is split off from the print on the plates (`InkShell`), because a dark case can carry light plates. Yellow, blue and red are the same in every finish.

Shell, Plate and Graphite are part metallic (0.62, 0.30, 0.30) with a roughness near 0.45, as bead-blasted and anodised sheet; caps and keys are plain plastic.

Three WebP textures:
- a 2048² occlusion atlas for the sheet parts. Fader caps and slides are left out of the bake because they travel;
- a 2048 x 1024 board map with routed traces and swatches, which also colour the printed wires, the collars and the floors of the slides;
- a small tiling normal map for the grain of the blasted surface, repeated through `KHR_texture_transform` at one scale on every painted part.

## Surfaces in the browser
The model knows one roughness for each material. `src/three/surface.ts` adds what a real surface has, from one tile of 256 by 256 points that is made when the page starts, so the file does not grow:
- a fine grain, with a relief of some hundredths of a millimetre, and broad soft patches where the finish is uneven. `MAKES` holds the numbers for each material;
- rings around the middle of each metal piece, two to the millimetre, as a lathe leaves them. They fade before a pixel holds a third of one, or they would draw patterns of their own.

The tile is laid on by the place of a point on its own piece, along the side its face looks to, so no piece needs a chart. Seen from far, the tile is its own average. Without a graphics card none of this is drawn. The Blender renders do not have these surfaces.

The room that metal reflects, the key light and the contact shadow are in `src/three/room.ts`, which knows nothing of the app, so that the presentation site stands the instrument in the same room. Its strengths (`LIGHT`) are set so that a light plate is as grey in the browser as in a render. The table works out its own shadow (`softGround`): sharp at the case, and 17 cm softer for each metre away from it.

## Colour in the browser
Renders and browser share one view transform, Khronos PBR Neutral: in Blender by that name, in three.js as `NeutralToneMapping`. It leaves colours as they were chosen and only bends the brightest light. `tests/unit/tone.test.ts` compares both on the colours of the instrument.

## Interior
Boards, power supply, key bed and wheel bracket stand on posts and rails fixed to the tray, with ribbon, mains and audio cables between them (`interior.py`, `wiring.py`). Sockets and vents have backs.

## Build
`run.sh` uses `BLENDER_EXE`, or `blender` on PATH. The Blender process lowers its own priority to idle.
```
blender/scripts/run.sh all      # spec, bake, GLB, .blend, renders, optimise, validate (most of the time is rendering)
```
Or step by step:
```
node scripts/export-spec.ts                                        # spec -> blender/instrument.json
blender/scripts/run.sh build.py ao glb blend                       # bake, raw GLB, .blend
node scripts/optimize-glb.ts                                       # -> public/models/synth01.glb
python3 blender/scripts/validate.py [--raw]                        # contract, clearances, budgets
blender/scripts/run.sh build.py render=hero:2400:384               # one render: <camera>[:width[:samples]]
```
Cameras: `hero front detail keyboard side exploded rear top sockets`, and `site/*` for the stills of the presentation site, which go to `renders/site/`. Under 256 samples, renders are previews in `blender/scripts/build/`, which ignores itself in git.

The picture shown while the 3D view loads, `public/models/poster.webp`, is the browser's own opening view (`scripts/shoot.mjs`), so that it lines up with what replaces it.

`optimize-glb.ts` keeps positions as floats on a 0.004 mm grid. The usual quantisation writes a scale and offset into the node that owns a mesh, which would move every pivot.

## In the .blend
Limit constraints on every moving part (wheels ±30°); `SYNTH01["explode"]` (0..1) drives the layers, with an `explode` action on frames 1-210; `SYNTH-01 Patch Cable` is a Geometry Nodes tool that takes any curve and adds the lead, a tapering strain relief and the plugs. The rendered patch is in `leads.py`, with a check that every lead stays inside the patch bay, bends wide, keeps clear of the panel and covers no name of a control. Which names of jacks it covers is only reported. Controls are posed as a patch: rotation 0 is neutral. Meshes are generated, so change the scripts rather than the meshes.

## Conventions that informed it
3.5 mm jacks with round nuts, sources-to-output reading order, ±135° potentiometer travel, short faders, slide switches, folded sheet with M3 screws, and rear audio, MIDI DIN, USB and IEC connectors. No existing product was used as a model.

## Limitations
- A visual design, not production CAD: no tolerances, draft, thermal, electrical or safety work.
- The boards are plausible, not a schematic. The rear connectors are not in the instrument spec.
- The printed line shows one way of the sound, not each of the forty wires: those are in the bay only, because glass and effects stand between it and the plates.
- From a low camera, knobs cover names behind them, as on any flat panel. The page names what the pointer touches.
- A plug stands 27 mm tall and covers names of jacks beside it from some sides; in the patch view the camera looks from above.
- A lead has the colour of its signal. Colours stored with a cable by earlier versions stay in the project, but the instrument does not show them.

## Published files
Renders and textures carry no metadata; the GLB names its author and licence. None holds a local path. The `.blend` is saved without its own path, with packed textures and relative paths. `validate.py` searches all of them for local paths and the current user name.
