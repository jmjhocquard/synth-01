# SYNTH-01 industrial design

The instrument as rebuilt for 2.5.0, the same object as the studio on the page. The language both share is in [DESIGN.md](DESIGN.md); this file says how the object is made.

## Intent
A low slab that lies on the table like a tool: one light plate, one black glass, one dark front edge, and one yellow line.

- **One line.** It enters at the left under the patch bay, runs over the sources, turns back at the right, runs over motion and tone, turns again at the left and ends over the effects at the output. Five stations stand on it, a white dot with a black ring and a name: SOURCE, MOTION, TONE, EFFECTS, OUTPUT. In space motion stands before tone, because the line comes back from the right: the order along the line is SOURCE, TONE, MOTION, EFFECTS, as on the page.
- **Groups by air.** No frames, no tiles, no brackets. A group is a name and the room around it.
- **One control leads each stage**: TUNE, CUTOFF, the RATE of LFO 1, DRIVE and VOLUME are twice as wide as the rest. Two caps are yellow, cutoff and volume.
- **The parts are those of the page**: a knurled black barrel with a flat white cap and one line; a blue six-sided collar under every knob that says how much one thing moves another; a black bar for choices, each of them printed; a light fader cap with one dark line in a black slot; a slide that shows I or O; a graphite cap with a lamp slot at its foot.
- **The collar of a jack tells its signal by shape and colour**: round and yellow for sound, six sides and blue for control, a square in black for a gate, a diamond in green for pitch.
- **The front edge is graphite**, as on the page: the machine at its left (Play, Stop, a red Record), the wheels, tempo and swing above it, one row of caps for steps, instruments and pages, and the keys.
- **The bay lies behind everything else**, on a plate of its own, with its fixed wires as faint lines. A cable never hangs over a knob.

## Build of the case
- **Lid**: one sheet, 2 mm thick, and its edge shows it. It is bent by 7° along the line behind the keys and folded down 10 mm over the front with an outer radius of 2.6 mm. Corners have a radius of 10 mm in plan. The fold and the deck are graphite.
- **Tray**: 1.6 mm sheet, standing back 2.2 mm under the lid, with a shadow line of 1.1 mm between the two. Its foot is drawn in, so that the body floats on four low feet. Four black M3 screws on each side hold it.
- **Two plates** stand 0.8 mm proud of the lid: the face with every control, and the bay. Each is held by small screws in its corners.
- **Glass**: one black pane in a graphite frame that stands 0.3 mm above the face, at the left over the machine.
- **Wheels** lie in slots of the deck, 52 mm apart.
- **Back**: one light plate carries the connectors on one line, between two fields of slots; a black label names voltage and model and claims no approval, because there is none.
- **SYNTH-01** stands at the left of the front edge and on the back, nowhere else.

## Lettering you can read while playing
An original single-stroke alphabet (`blender/scripts/synth01/font.py`), cut as if by one round engraving tool. It is geometry, not a texture, and `scripts/build-font.py` makes the web font of the page from it.

- A label sits on the player's side of its control, so its own control never covers it. Names of keys on the deck sit on the far side, because hands cover the near side.
- A flat panel is read from above: knobs are 9 mm high, and the lines of knobs in a stage 23 mm apart.

| Print | Cap height (mm) |
|---|---|
| Stations of the line | 5.2 |
| Module titles | 4.2 |
| Controls / large knobs / deck | 3.3 / 3.8 / 3.5 |
| Jacks / groups of jacks | 2.7 / 2.7 |
| Positions and scales | 2.5 |

**Print that goes with distance.** From far a stroke is thinner than a pixel, and it sparkled whenever the camera moved. The build writes into the UVs of every letter how high it is and what it is for (`ink` in `kit.py`), and the browser lets each piece fade while it is still wider than a pixel (`printed` in `src/three/surface.ts`): first marks and wires, then the names of controls, under about 7 pixels of height. Names of stations, modules and the maker stay. The occlusion is baked without the print; with it, every faded letter left its dark double on the plate.

`validate.py` casts rays from every label to the front and hero cameras and fails if controls hide more than 10% (front) or 25% (hero) of it. Faders and slides count over their whole travel. Ink contrast must be at least 7:1, computed from the paint values.

## Dimensions (mm)
| Item | 2.5.0 | 2.4.0 |
|---|---|---|
| Width | 648 | 660 |
| Depth x height, without controls | 406 x 69 | 451 x 208 |
| Deck, top at | 648 x 136, 36 | 636 x 210, 46 |
| Panel | 636 x 271 at 7° | 636 x 280 at 35° |
| A stage / patch bay, height | 65.8 / 66 | 88 |
| Knob: flange radius, barrel radius, height | 5.9, 4.9, 9 | 6.0, 5.05, 10 |
| Large knob | 12.3, 11, 11 | 11, 9.65, 13 |
| Selector, height | 7.2 | 9 |
| Fader cap (w x l x h), travel | 10.6 x 7 x 7, 24 | 9.4 x 8.6 x 8, 34 |
| Slide: slot, block, throw | 12 x 5.8, 5.5 x 5, 6.1 | lever, ±14° |
| Jack nut radius | 3.6 | 3.9 |
| Play / Stop and Record / part and page / step | 38 x 20 / 26 x 20 / 12.7 x 11 / 18 x 11 | 15 x 11 / 15 x 11 / 17 x 15 |
| White key (w x l), pitch, top above deck | 22.7 x 104, 23.5, 4.6 | 22.7 x 128, 23.5, 6.2 |
| Black key (w x l), top above deck | 12.6 x 63, 13.1 | 12.6 x 82, 16.2 |
| Key travel | 3° about the rear hinge | the same |
| Pad (w x l), height | 58 x 41, 3.6 | none |
| Visible glass | 213.4 x 46 | 172 x 64 |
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
| Least distance between knob centres | 23.0, with 11 of air | [about 20](https://lookmumnocomputer.discourse.group/t/panel-layout-best-practices/6780) in modular systems |
| Least distance between jacks / faders | 15.05 / 16.6 | no published figure found |

Keys are 104 mm long and travel 3°, about 5 mm at the front. That is short and shallow, and belongs to a compact synthesizer. In exchange the whole depth stays within reach of a seated player. `tests/unit/spec.test.ts` and `clearance.test.ts` fail if knobs, jacks, faders or moving parts come closer than fingers need.

## Node contract
`SYNTH01` > `layer:{keys,deck,panel,board,deckboard,power,chassis}`. Layers sit at the origin, unrotated. Below them:

- `pivot:panel` and `pivot:board`: origin at the panel's lower-left corner, raked 7°, on top of the plates. Child positions are spec mm / 1000.
- `pivot:deck` and `pivot:keys`: origin at the deck's front-left corner, on the lid.
- `ctl:*`, `deck:*`, `step:*`, `wheel:*`, `key:*`, `pad:0` to `pad:15`, `led:*`, `jack:in|out:*` (empty) > `jackhw:in|out:*` (mesh), `screen:main`, `screen:glass`, `proto:plug`, `static.*`.

### Axes in three.js
Node frames are stored exactly as authored: **local +Z leaves the surface, local +Y points away from the player**. Only `SYNTH01` carries the -90° X rotation that makes the file Y-up. Do not apply the usual Blender-to-glTF axis swap to children.

| Motion | Local transform |
|---|---|
| Knob, selector: value 0..1 | `rotation.z` = +135° .. -135° |
| Fader: value 0..1 | `position.y` = middle -12 mm .. +12 mm |
| Slide, off to on | `position.x` = middle -3.05 mm .. +3.05 mm |
| Key pressed | `rotation.x` = +3° |
| Button or pad pressed | `position.z` = neutral -1.2 mm, its lamp with it |

- GLTFLoader strips `:` and `.` from `object.name`. Look nodes up by `object.userData.name`, which keeps the original.
- Each `layer:*` has an `explode` extra: a suggested offset in metres for renders. The browser uses its own (`lifted` in `src/three/model.ts`): layers rise first and move aside later, and a test checks that none goes through a wall of the case.
- While the case is closed, the boards and the power supply cannot be seen, and the browser does not draw them.
- Jack empties sit on the panel plane, the same plane as the plug's origin, so a plug instance takes the jack transform unchanged. The cable leaves the plug at local z = +27 mm.
- `led:*` share one neutral material; colour them per instance.
- `screen:main` fills the 213.4 x 46 mm glass, UV 0..1. A `CanvasTexture` needs `flipY = false`, as for any glTF mesh.
- `proto:plug` is parked behind the instrument. Hide it and leave it out when fitting the camera.
- The loader needs the meshopt decoder and WebP support.

## Materials
`Shell Plate Graphite Cap Raised KeyWhite Dark Steel Yellow Red Ink InkLight Led Screen Glass Pcb`

Sixteen, and no more: each one costs draw calls. `Cap` is the colour of steps, pads and machine keys, a little lighter than the graphite they stand in. The five finishes change Shell, Plate, Graphite, Cap, Dark, the inks and the white keys; `src/spec/finish.ts` holds them for the page and the instrument alike, `src/three/skins.ts` puts them on the materials. Knob caps, fader caps and white keys stay light in the dark finish, as on the page. Blue and green of collars come from the board map, in the values of the page (`SIGNALS`); yellow and red are materials of their own. All four are the same in every finish. In the browser the print on the case is split off from the print on the plates (`InkShell`).

Shell, Plate and Graphite are anodised, finely brushed aluminium (metallic .9, .8 and .7, roughness .34 to .40), brushed along the width. Everything else is not metal and looks it: caps and steps are matt (.50), white keys satin (.26), black keys .32, wheels rubber (.80), jacks and nuts turned steel (.24), the glass clear with a held-back reflection that is laid over the picture and never darkens a value. Black keys and wheels are the material `Dark` in the file, because of the sixteen; `SPLIT`, in `spec.py` for Blender and in `surface.ts` for the browser, tells them apart, and a test compares the two.

Four WebP textures:
- a 2048² occlusion atlas for the sheet parts. Fader caps, slides and the print are left out of the bake;
- a 2048 x 1024 board map with routed traces and swatches, which also colour the printed wires, the collars and the floors of the slides;
- `brush.webp` and `relief.webp`, the strokes of the brush as tone and as relief, 100 x 50 mm, laid on all metal at one scale and in one direction through `KHR_texture_transform`. `brush.py` makes them from the photographed plate [Metal009 of ambientCG](https://ambientcg.com/a/Metal009) (CC0 1.0), of which it keeps only the long thin lines, so that no stain repeats. The page has its strokes (`src/ui/brush.png`) from the same plate. They took the place of a grain of our own making.

## Surfaces in the browser
**Metal** (`brushed` in `src/three/surface.ts`). A brushed plate smears what it reflects across its strokes and not along them. The room is therefore smeared once, round the axis of the strokes, when the page starts (`brushedRoom` in `room.ts`), and all metal reflects that second room: this costs nothing for each point of the picture. The key light gets its long highlight from `KHR_materials_anisotropy` in the file, so Blender and browser have it from the same numbers. Cut edges are brighter and carry no strokes. What lies below the face of a plate, such as the slot of a fader, sees little of the room.

**The rest.** `MAKES` adds a fine grain and broad soft patches to plastics, and turned rings to steel, two to the millimetre, from one tile of 256 by 256 points made when the page starts. Rings fade before a pixel holds a third of one, or they would draw patterns of their own. The tile is laid on by the place of a point on its own piece, so no piece needs a chart; seen from far, it is its own average. Without a graphics card none of this is drawn. The Blender renders do not have grain and rings.

**Light.** The room of large soft boxes, the key light and the contact shadow are in `src/three/room.ts`, which knows nothing of the app, so that the presentation site stands the instrument in the same room. It is built from a few planes and loads nothing; no HDRI is used. Its walls are a real sphere and not the background of the scene: three r188 draws such a background by clearing the faces of a cube, and on AMD cards under Windows most faces stayed black, so the instrument was darker there than elsewhere. The strengths (`LIGHT`) are set so that the plate and the page are one sheet: at 1440 x 900 in PLAY they differ by about 4 levels of 255 at the left, middle and right in Aluminium and Graphite. A lead casts as if it hung at two fifths of its height and half as thick (`castLow` in `cable.ts`), or its shadow would lie across names far beside it. The table works out its own shadow (`softGround`): sharp at the case, and 17 cm softer for each metre away from it.

## Colour in the browser
Renders and browser share one view transform, Khronos PBR Neutral: in Blender by that name, in three.js as `NeutralToneMapping`. It leaves colours as they were chosen and only bends the brightest light. `tests/unit/tone.test.ts` compares both on the colours of the instrument.

## Two front edges
`DECK.pads` in `src/spec/plan.ts` places sixteen pads on a tray that drops into the opening of the keys (`static.pads`, `pad:*`, `led:pad:*` on `layer:keys`). Deck, steps, machine, boards and case are the same parts. Both front edges are in the one file and only one is drawn; the keys are the default. The player chooses in the line under the picture, and the choice is kept beside the other display settings (`form` in the browser's storage), not in a project. `src/three/form.ts` gives each pad the note of the same pad on the page; `pick` takes those notes in place of the keys. What a MIDI device sends sounds and shows in either form, and no device changes the form. Why there is no shorter keyboard and no module without keys is in DESIGN.md.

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
blender/scripts/run.sh build.py travel                             # every moving part over its whole way
node scripts/optimize-glb.ts                                       # -> public/models/synth01.glb
python3 blender/scripts/validate.py [--raw]                        # contract, clearances, budgets
blender/scripts/run.sh build.py render=hero:2400:384               # one render: <camera>[:width[:samples]]
```
Cameras: `hero front detail keyboard side exploded rear top sockets`, and `site/*` for stills with the ground under it, which go to `renders/site/` (the presentation site takes its own, by `site/scripts/shots.mjs`). `render=pads/hero` is the same camera with the pads in place of the keys. Under 256 samples, renders are previews in `blender/scripts/build/`, which ignores itself in git.

The pictures shown while the 3D view loads are the browser's own opening views: `public/models/poster.webp` for the panel square on, `poster-tall.webp` and `poster-low.webp` for the upright and the low window. Only the one needed is fetched. `node scripts/shoot.mjs public/models loading` makes them, and `.arriving` in `src/ui/styles/inside.css` lays them by the rule by which the camera fits the instrument: measured in PLAY at six window sizes from 1024 to 2560, in CABLES at 1440 and in the 3D window of phone and tablet, every edge is within 3 points of the live one. The words of the loading stand beside the picture, never on it. Take them again when the look or the opening camera changes.

`optimize-glb.ts` keeps positions as floats on a 0.004 mm grid. The usual quantisation writes a scale and offset into the node that owns a mesh, which would move every pivot.

## Checked on 1 January 2027
- `validate.py`, raw and deployed file: PASS. 408 named nodes within 0.00004 mm of the plan, 349,864 triangles with both front edges (limit 350,000), 16 materials, 4 textures, 305 labels, least gap round a label 0.31 mm. One note: 72 primitives, the target is under 66; the keys or the pads of them are not drawn.
- `travel.py`: 182 moving parts at five places each, against all plates and neighbours. Nothing runs through anything it should not. What touches is meant: 37 keys press their rubber contacts at the end of their way, and shafts and guide pins stand in what guides them. The check found three faults of the earlier model, which are mended: the shank of a fader ran 0.9 mm into the end of its slot, the last key met a boss of the case, barrels stood 0.2 mm deep in their blue collars.
- Before and after in the same framings: `.claude/release/figures/rui-3d/` (`metal-*` for the brushed metal, before at the left; `loading-ready-*` for the waiting picture).
- Cost of the brushed metal: PLAY at 1920 x 1080 on the Radeon RX 9070 XT, canvas 3712 x 1328, old and new in turn on a PC shared with other work: 2.9 to 3.3 ms for a picture before, 2.8 to 3.5 ms after; 70 draw calls in both. From an empty browser to the finished picture, the same page with the old and the new 3D part, twelve starts each in turn: median 1752 ms before, 1666 ms after. `node scripts/check-3d.mjs` on the same card: all eleven checks pass.
- Cost of the new form against the model of 2.4.0, before the metal, the opening view at 1440 x 900, camera turned by hand, both measured the same way, twice in turn, on a PC shared with other work. On a real graphics card (AMD Radeon RX 9070 XT, Chrome without a window): 1.9 and 2.2 ms for a picture against 1.8 and 1.9, a picture every 16.7 ms in all four runs. Draw calls 70 and 70, triangles in a picture 275,000 against 283,000, geometry in memory 3.9 MB against 4.2, textures 67.6 MB both. The picture has more points (1320 across instead of 1047), which is what took the sparkle away. On a software renderer (SwiftShader, PC very busy, one run each) a picture at rest took 5.1 s against 3.8 s with 1.54 times as many points; while the camera moves, a slow machine draws fewer. Not measured on a weak graphics card or a phone.

| Step | File | Bytes | sha256 |
|---|---|---|---|
| Plan and parts | `blender/instrument.json` | 66,537 | `3dce6918124f60a9f6575f887312d24a812aa94540a35e6c226c3c2ed979f53a` |
| Scripts | the 24 files `blender/scripts/**/*.py`, in the order of their paths, as one | 200,109 | `2d77acbb4bd7aef671c7c374e0f18b891b2ebafb5da0d6e5a886f788bb34dfa3` |
| Occlusion | `blender/scripts/textures/ao.webp` | 111,860 | `4d9b52351796bb014effaaf2753835ca6db74d5f7f454d84a8d97492d3db90cc` |
| Strokes, tone | `blender/scripts/textures/brush.webp` | 21,216 | `9ad6b59249ccb6fc22ee7241ae9beafbea26b280d03b5e1fae708db44786e8e5` |
| Strokes, relief | `blender/scripts/textures/relief.webp` | 25,288 | `2d8e2845a54148aec49001702b748b22caf60754b707f447562a6a86096cdc67` |
| Blender export | `blender/scripts/build/synth01.raw.glb` (not in git) | 9,926,000 | `777f39038efd976aac586a1e53604dd0503099eb8ec00f966f48f017967ecb6e` |
| Delivered | `public/models/synth01.glb` | 2,406,524 | `3134d26ea195f928dd58e339e8764e86e9f68dcc60a44026f318cbcac3ea3ccb` |

The model before it: 2,387,084 bytes, `8fac4580ff41c78683ddd7c08f467be9cb49b7225da312fb15abdd973c3ed066`. The one of 2.4.0: 2,676,860 bytes, `1c2d41a72baac6716cf2b3b6b3163c35e27a29cac5dfb4bd6db088bd3c0cc566`.

## In the .blend
Limit constraints on every moving part (wheels ±30°); `SYNTH01["explode"]` (0..1) drives the layers, with an `explode` action on frames 1-210; `SYNTH-01 Patch Cable` is a Geometry Nodes tool that takes any curve and adds the lead, a tapering strain relief and the plugs. The rendered patch is in `leads.py`, with a check that every lead stays inside the patch bay, bends wide, keeps clear of the panel and covers no name of a control. Which names of jacks it covers is only reported. Controls are posed as a patch: rotation 0 is neutral. Meshes are generated, so change the scripts rather than the meshes.

## Conventions that informed it
3.5 mm jacks with round nuts, sources-to-output reading order, ±135° potentiometer travel, short faders, slide switches, folded sheet with M3 screws, and rear audio, MIDI DIN, USB and IEC connectors. No existing product was used as a model.

## Limitations
- A visual design, not production CAD: no tolerances, draft, thermal, electrical or safety work.
- The boards are plausible, not a schematic. The rear connectors are not in the instrument spec.
- The printed line shows one way of the sound, not each of the forty wires: those are in the bay only.
- Names of single controls go when their letters would be under about six pixels of the picture as it is drawn (`printed` in `src/three/surface.ts`). On PLAY they stand from 1440 x 900 on, also without a graphics card; in the phone's 3D window only the names of stages and modules stand until the camera goes nearer. The page names what the pointer touches.
- From a low camera, knobs cover names behind them, as on any flat panel. The page names what the pointer touches.
- A plug stands 27 mm tall and covers names of jacks beside it from some sides; in the patch view the camera looks from above.
- A lead has the colour of its signal. Colours stored with a cable by earlier versions stay in the project, but the instrument does not show them.

## Published files
Renders and textures carry no metadata; the GLB names its author and licence. None holds a local path. The `.blend` is saved without its own path, with packed textures and relative paths. `validate.py` searches all of them for local paths and the current user name.
