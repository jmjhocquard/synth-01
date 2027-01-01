# SYNTH-01 industrial design

## Intent
A desktop instrument that reads as one wedge: a flat playing deck, and a module panel raked at 35° from the deck's rear edge. The default finish is an orange case with light grey plates; four more skins dress the same object. On the plates, colour is reserved for function.

- **Orange**: pointers, filter cutoff, record.
- **Sage**: control-voltage and modulation amounts.
- **Cables** take six muted colours in turn, so that crossing leads can be followed by eye. The player can change them. Plugs are always charcoal.
- **Panel fields** follow the signal: a light plate for sources, a darker one for the shaping row, graphite for the five effects. They are flush, as in masked two-tone anodising. Engraved, paint-filled lines separate modules inside a field.
- **Jacks**: a thin printed ring is an input, a solid ring is an output. The solid ring is 3.0 to 4.8 mm wide, so it stays visible round the nut and never looks like a plugged jack.
- **Grips**: round fluted knobs are continuous, bar grips are stepped, so the two differ by touch as well as by sight.
- **Cheeks**: 12 mm dark paper laminate in two leaves around a cream liner. The liner draws the side profile as a single line.
- **Lettering**: an original single-stroke alphabet (`blender/scripts/synth01/font.py`), flat vertices and squared bowls, cut as if by one round engraving tool. It is geometry, not a texture.

## The same parts on the page
The flat controls of the page are drawings of the parts above, not a second set. `src/ui/Knob.tsx` and `src/ui/styles.css` follow these rules:
- **Round and fluted** means continuous, a **bar grip** means positions. The scale round a knob has eleven lines, or one for each position; the two ends and the zero are longer.
- **Light falls from above and stays there** while a knob turns: only the grooves and the pointer turn.
- A key stands two pixels proud of its plate and lies in it while pressed or chosen. Nothing else casts a shadow, except knobs, fader caps and the black keys.
- Colour is for function: the arc is the value, orange the hand that moves it and what sounds, sage a level or a note.
- No picture files and no blur filters: everything is SVG and CSS, so it costs nothing while the sound engine works.

## Lettering you can read while playing
The first build failed here: 2 mm labels, and knob rows so close that each row hid the names of the row behind it. The layout now starts from the lettering.

- **A label sits on the player's side of its control**, so its own control never covers it. Step, page, part and transport names sit on the far side of their buttons, because the keys cover the near side.
- **Rows are 28 mm apart and knobs are 10 mm tall**, on a panel raked at 35°. No knob reaches the label behind it, even from the lowest standard camera.
- **Every title has a band of its own** across the top of its module.
- Ink is near-black on cream and stone, near-white on graphite.

| Print | Cap height (mm) |
|---|---|
| Module titles | 5.0 |
| Controls / large knobs / deck | 3.5 / 3.9 / 4.0 |
| Jacks | 3.0 |
| Option and meter marks | 2.4 |

Stroke weight is 0.19 of the cap height (pictograms 0.15, the SYNTH-01 mark 0.16). `validate.py` casts rays from every label to the front and hero cameras and fails if controls hide more than 10% (front) or 25% (hero) of any label. Faders and switches count over their whole travel. Option marks are only reported, not failed. Ink contrast must be at least 7:1, computed from the paint values. In a render at 1920 px the thinnest strokes are about one pixel wide, so their measured contrast is lower.

## Dimensions (mm)
| Item | Value |
|---|---|
| Body width / over cheeks | 636 / 660 |
| Deck | 636 x 210, top at 46 |
| Panel | 636 x 280 at 35°, modules 88 high |
| Overall depth x height, without controls | about 451 x 208 |
| Knob: skirt radius, grip radius, height | 6.0, 5.05, 10 |
| Large knob: skirt radius, grip radius, height | 11, 9.65, 13 |
| Selector: skirt radius, height | 6.0, 9 |
| Fader cap (w x l x h), travel | 9.4 x 8.6 x 8, ±17 |
| Switch: collar radius, lever height, throw | 3.4, 10, ±14° |
| Effect button (w x l x h) | 7 x 5 x 2.4 |
| Jack nut radius, height | 3.9, 2.2 |
| Deck button (w x l x h) | 15 x 11 x 2.1 |
| Step button (w x l x h), pitch | 17 x 15 x 2.2, 23.5 |
| White key (w x l), pitch, top above deck | 22.7 x 128, 23.5, 6.2 |
| Black key (w x l), top above deck | 12.6 x 82, 16.2 |
| Key travel | 3° about the rear hinge |
| Wheel radius, width, height above deck | 20, 11, 8 |
| Display window, housing | 172 x 64, 6 wide and 1.5 proud |

Control and jack positions come from `src/spec/instrument.ts` through `blender/instrument.json`. Sizes the build adds are in `blender/scripts/synth01/spec.py`. Step buttons stand on the centre lines of the white keys.

Chosen here because the spec does not fix them: black-key offsets, LED and meter positions, tick layout, rear connectors, interior layout. `arp.octaves` has no options list, so its detents come from min to max.

## Compared with real instruments
Checked on 25 December 2026 against figures shops publish. No product was copied; the comparison shows whether the instrument could stand on a table beside them.

| | SYNTH-01 | Real |
|---|---|---|
| Whole instrument, 37 keys (w x d x h) | 660 x 451 x 208 | [Moog Subsequent 37](https://www.thomann.co.uk/moog_subsequent_37.htm): 679 x 375 x 171, 37 keys |
| Patchable instrument | 68 jacks in 660 mm | [Moog Matriarch](https://www.thomann.co.uk/moog_matriarch.htm): 90 patch points in 813 x 362 x 140, 49 keys |
| Octave | 164.5 | [164 to 165](https://en.wikipedia.org/wiki/Musical_keyboard) |
| Black key width | 12.6 | [13.7 on average](https://en.wikipedia.org/wiki/Musical_keyboard) for pianos |
| Least distance between knob centres | 21, with 9 of air between the skirts | [about 20](https://lookmumnocomputer.discourse.group/t/panel-layout-best-practices/6780) in modular systems |
| Least distance between jacks / faders | 15.3 / 13.5, with 4.1 between the fader caps | no published figure found |

- **37 full-size keys stay.** 25 would leave the 636 mm panel wider than the keyboard and one hand without room; 49 would add 165 mm of width for a panel that does not need it.
- **It is deeper than both.** Three rows of modules at 35° need the depth. A flatter rake would hide the names behind the knobs, a steeper one would make it a wall.
- **Keys are 128 mm long and travel 3°, about 7 mm at the front.** That is shorter and shallower than a piano and belongs to a compact synthesizer action.

`tests/unit/spec.test.ts` fails if knobs, jacks or faders move closer than this.

## Node contract
`SYNTH01` > `layer:{keys,deck,panel,board,deckboard,power,chassis}`. Layers sit at the origin, unrotated. Below them:

- `pivot:panel` and `pivot:board`: origin at the panel's lower-left corner, raked 35°. Child positions are spec mm / 1000.
- `pivot:deck` and `pivot:keys`: origin at the deck's front-left corner, at deck height.
- `ctl:*`, `deck:*`, `step:*`, `wheel:*`, `key:*`, `led:*`, `jack:in|out:*` (empty) > `jackhw:in|out:*` (mesh), `screen:main`, `screen:glass`, `proto:plug`, `static.*`.

### Axes in three.js
Node frames are stored exactly as authored: **local +Z leaves the surface, local +Y points away from the player**. Only `SYNTH01` carries the -90° X rotation that makes the file Y-up. Do not apply the usual Blender-to-glTF axis swap to children.

| Motion | Local transform |
|---|---|
| Knob, selector: value 0..1 | `rotation.z` = +135° .. -135° |
| Fader: value 0..1 | `position.y` = neutral -17 mm .. +17 mm |
| Switch on (lever away from the player) | `rotation.x` = -14° |
| Key pressed | `rotation.x` = +3° |
| Button pressed | `position.z` = neutral -1.2 mm |

- GLTFLoader strips `:` and `.` from `object.name`. Look nodes up by `object.userData.name`, which keeps the original.
- Each `layer:*` has an `explode` extra: a suggested offset in metres for renders. The browser uses its own (`lifted` in `src/three/model.ts`): layers rise first and move aside later, and a test checks that none goes through a wall of the case.
- Jack empties sit on the panel plane, the same plane as the plug's origin, so a plug instance takes the jack transform unchanged. The nut stands 2.2 mm proud; the cable leaves the plug at local z = +27 mm.
- `led:*` share one neutral material; colour them per instance.
- `screen:main` fills the 172 x 64 mm display rectangle, UV 0..1; the housing stands around it. A `CanvasTexture` needs `flipY = false`, as for any glTF mesh.
- `proto:plug` is parked about 0.2 m behind the instrument. Hide it and leave it out when fitting the camera.
- The loader needs the meshopt decoder and WebP support.

## Materials
`Cream CreamDark Graphite Charcoal Laminate Steel Orange Sage KeyWhite KeyBlack PrintDark PrintLight Led Screen Glass Pcb`

The model keeps the colours it was drawn in, cream and stone, which are the Ivory skin. `src/three/skins.ts` holds the finish of the others by material name. The default one is exported with the spec, and `materials.wear()` puts it on the `.blend` and the renders.

Plain Principled values. The connector plate, display housing and wheel collars reuse Charcoal and PrintDark to save draw calls. White keys are glossier (roughness 0.25) than the paint (0.44 to 0.48), so the two creams read as different materials.

Three WebP textures:
- a 2048² occlusion atlas for Cream, CreamDark and Graphite. Fader caps are left out of the bake because they travel;
- a 2048 x 1024 board map with routed traces and component colour swatches;
- a small tiling normal map for the paint grain, fine and faint like powder coat, repeated through `KHR_texture_transform` at one scale on every painted part. The deck's folded front edge has its own unrolled patch in the atlas, so the grain does not stretch over the bend.

## Surfaces in the browser
The model knows one roughness for each material. `src/three/surface.ts` adds what a real surface has, from one tile of 256 by 256 points that is made when the page starts, so the file does not grow:
- a fine grain, with a relief of some hundredths of a millimetre on moulded parts, and broad soft patches where polish is uneven. `MAKES` holds the numbers for each material;
- rings around the middle of each metal piece, two to the millimetre, as a lathe leaves them. They fade before a pixel holds a third of one, or they would draw patterns of their own.

The tile is laid on by the place of a point on its own piece, along the side its face looks to, so no piece needs a chart. Pieces of one kind are shifted against each other. Seen from far, the tile is its own average, and a surface has the roughness it was modelled with. Without a graphics card none of this is drawn.

The room that metal reflects (`studio()` in `stage.ts`) has two narrow bright strips with a dark one beside each. The table works out its own shadow (`softGround`): sharp at the case, and 17 cm softer for each metre away from it.

The Blender renders do not have these surfaces: `materials.wear()` changes colours only.

## Colour in the browser
Renders and browser share one view transform. Blender uses AgX with the Medium High Contrast look; `src/three/tone.ts` is a curve fitted to it, with a mean error of about 1.5 of 255 on the instrument's colours, checked by `tests/unit/tone.test.ts`. Three.js's own AgX is an older version that turns the orange pink. Its neutral transform keeps full saturation, which made the cream look yellow. The material colours are the same in both.

## Back
The rear wall is two sheets with a joint 1.4 mm wide at a height of 98 mm. Both are screwed to a strip behind it. The lower one carries the connectors and a riveted rating plate; the plate names no approval, because there is none. `enclosure.py` builds it, `layout.py` holds the lettering.

## Interior
Boards, power supply, keybed and wheel bracket stand on posts and rails fixed to the enclosure, with ribbon, mains and audio cables between them (`interior.py`, `wiring.py`). Sockets and vents have backs.

## Build
`run.sh` uses `BLENDER_EXE`, or `blender` on PATH. The Blender process lowers its own priority to idle.
```
blender/scripts/run.sh all      # spec, bake, GLB, .blend, renders, optimise, validate (about 25 minutes, most of it rendering)
```
Or step by step:
```
node scripts/export-spec.ts                                        # spec -> blender/instrument.json
blender/scripts/run.sh build.py ao glb blend                       # bake, raw GLB, .blend
node scripts/optimize-glb.ts                                       # -> public/models/synth01.glb
python3 blender/scripts/validate.py [--raw]                        # contract, clearances, budgets
blender/scripts/run.sh build.py render=hero:2400:384               # one render: <camera>[:width[:samples]]
```
Cameras: `hero front detail keyboard side exploded rear`. Under 256 samples, renders are previews in `blender/scripts/build/`, which ignores itself in git.

The picture shown while the 3D view loads, `public/models/poster.webp`, is the browser's own opening view (`scripts/shoot.mjs`), so that it lines up with what replaces it.

`optimize-glb.ts` keeps positions as floats on a 0.004 mm grid. The usual quantisation writes a scale and offset into the node that owns a mesh, which would move every pivot.

## In the .blend
Limit constraints on every moving part (wheels ±30°); `SYNTH01["explode"]` (0..1) drives the layers, with an `explode` action on frames 1-210; `SYNTH-01 Patch Cable` is a Geometry Nodes tool that takes any curve and adds the lead, a tapering strain relief and the plugs. The rendered patch is in `leads.py`, with a check that no lead crosses a module title or the filter knob, or covers more than 10% (front) or 25% (hero) of a control or jack label. Controls are posed as a patch: rotation 0 is neutral. Meshes are generated, so change the scripts rather than the meshes.

## Conventions that informed it
3.5 mm jacks with round nuts, sources-to-output reading order, ±135° potentiometer travel, short-throw faders, hex-socket fasteners, a folded-sheet enclosure with end cheeks, and rear audio, MIDI DIN, USB and IEC connectors. No existing product was used as a model.

## Limitations
- A visual design, not production CAD: no tolerances, draft, thermal, electrical or safety work.
- The boards are plausible, not a schematic. The rear connectors are not in the instrument spec.
- Below about 25° of camera elevation the deck buttons begin to cover the names printed behind them.
- A plug stands 27 mm tall, so in the front view it covers part of the label of a knob directly above its jack. The rendered patch uses only jacks where this does not happen; a player's own patch can still do it.
- The deck's front lip is a slender strip that relies on the chassis rail beneath it.

## Published files
Renders and textures carry no metadata; the GLB names its author and licence. None holds a local path. The `.blend` is saved without its own path, with packed textures and relative paths. `validate.py` searches all of them for local paths and the current user name.
