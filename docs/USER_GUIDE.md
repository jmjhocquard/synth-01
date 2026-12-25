# User guide

SYNTH-01 is a synthesizer in a web page. Open it, press **Turn on sound**, and play the keys. Browsers allow sound only after a click, a tap or a key press. Turning it on plays nothing.

## No sound?
1. Open the menu and choose **I hear nothing**. **Sound check** says whether the sound engine is running.
2. Press **Test sound**. The page plays two notes and measures what it sends to your device.
3. If the page sends a signal and you hear nothing, the cause is on the device: its volume, silent mode, or headphones and speakers over Bluetooth.
   On an **iPhone**, switch silent mode off. The page asks iOS to play in silent mode too, but older versions may refuse.
4. After a call, or after another app has used the sound, press **Turn on sound** or **Start again**. A song that was playing is paused; press **Play** to go on.
5. **Technical details** has a report you can copy when you ask for help. The page never sends it anywhere.

## The four views
| View | For |
|---|---|
| **Perform** | Playing: choose a sound, turn its four quick controls, play keys or pads. The 3D instrument is here. |
| **Shape** | Every control of the sound, from source to effects. Pictures show what the controls do. |
| **Patch** | Cables between modules, as a diagram or as a list. |
| **Sequence** | Steps, piano roll, automation, scenes and the mixer. |

The four parts **A to D** are four complete instruments, each with its own sound, patterns, level and pan. On a phone, Play and the four views are at the bottom,
and **3D** opens the instrument. Shape shows one module at a time there: choose a section, then a module; a small lamp shows which effects are on. Sequence has five sections there: Steps, eight at a time, Roll, Mix, Automation and Song.

## Finding a sound
There are 110 sounds. Search by name, genre or character, such as *techno*, *warm* or *metallic*, press a family such as Bass or Pad, or open **Filter** to combine genre, character, bank and the way a sound is made.
Pressing a sound loads it and plays nothing, unless **Preview a sound when I choose it** is on. The small play button beside it previews it as a phrase, a note or a chord, without loading it. **Previews** sets how loud and with what.

- The star keeps a sound under **Favourites**. The **i** beside it tells what a sound is good for, how it is made, and what is worth moving.
- **Compare** lets you hear the sound as it was. Your changes stay; press again to go back to them. **Undo changes** drops them.
- **Save sound** keeps your own version under **Yours**, with a family and tags. There you can rename, duplicate, replace and delete it, and under **Files** export all your sounds as one file.

## Learning by doing
**Songs, phrases and lessons** in the menu has three pages.

- **Songs:** twelve songs in twelve styles, each with a hint of what to try. A song opens as a project of its own.
- **Phrases:** seventeen short figures by genre. **Use** writes one into an empty pattern of the open part and moves it to your key. It never replaces notes.
- **Lessons:** five sounds to build yourself. The control you need is outlined, and the lesson notices when a step is done.

## Controls
- **Transport:** Play, Pause, Stop and Record are at the top. **Stop** ends the song and held notes and lets echoes ring out. The hand, or Shift and the full stop key, ends all sound at once.
- **Metronome:** press it to switch it on; the arrow beside it sets time signature, sound, subdivision, volume and count-in. **Tap** takes the tempo from your taps.
- **Knobs:** drag up or down, or sideways. A knob turns from where it stands, so touching it changes nothing, and the page stays still while you turn. To scroll, start beside the knob.
- **With a finger:** the value stands above your finger while you turn. **Tap a knob** for its large controls: minus and plus, which repeat while held, a slider, a field to type in, and the way back to the default. The keys stay in reach meanwhile.
- A second finger on the same knob makes the movement finer.
- **With a mouse:** Shift makes it finer, and pressing twice brings the default back.
- **Exact values:** press the number under a knob and type, for instance `2.4k`, `350 ms` or `1/8`.
- **Sliders:** with a finger, slide to move from where the slider stands, or tap to set it.
- **Filter curve in Shape:** drag across for the cutoff, up for the resonance.
- **3D instrument:** its knobs, faders, keys and jacks work. On a phone it opens with **3D**, or from the menu when the phone is held sideways. Drag beside it to turn it, scroll or pinch to zoom.
- **Without 3D:** Settings can show a flat drawing with the same functions. Devices without WebGL 2 get it by themselves.

## Playing
- **The keys** on the screen are as many as fit at a width you can play. Several fingers play chords, and a finger may slide from key to key. On a phone the bar above names the keys that show; minus and plus move them by an octave. In Shape and Patch the same two buttons stand at the ends of the keyboard.
- **Octave, chord, key and scale** sit above the keys. On a phone, and on a tablet held sideways, chord, key and scale are under **More**, with the bend and mod wheels. **Stay in key** moves every note to the nearest one in the key.
- The small arrow beside **Chord** opens its **Voicing**: inversions or a wide spread. To teach the keys a chord of your own, press **Hold**, play it, and press **Remember the chord I hold** there.
- **Hold** keeps notes sounding after you let go, until your next press or **Stop**. It works for screen keys, letter keys, the 3D keys and MIDI.
- **Arp** switches the arpeggiator on and stays lit while it is. Order (Up, Down, Up-down, Down-up, Played, Random, Chord), rate, range and length are in Shape, under Motion.
- **Pads** show sixteen notes of the scale, or the drums when the sound is a drum kit.
- With the phone held sideways, record, metronome and tempo are in the bar above the keys, and **Tap the tempo** is with the metronome. On a very short upright screen they are under **More** and in Sequence.

## Playing live
Beside the display in Perform, choose what lies under your hands.

| | |
|---|---|
| **Knobs** | Four controls of the sound. **Swap knobs** exchanges them |
| **Macros** | Four knobs that each move several controls. **Edit macros** sets which ones, and where each begins and ends. They are saved with the sound |
| **Pad** | One finger for two controls or macros |
| **Snapshots** | Up to eight states of the part's sound. They come back at once, or arrive over 1 to 32 beats. Turning anything on the way stops the journey there |
| **Patterns** | The eight patterns of the part, or of all parts. While the song plays, a new one waits for the next bar or for its own first step, and is outlined until then. Stop forgets it |

**Vary** in Shape makes new sounds near the one you have. Choose what may change and how far. Every variation has a number, so you can go back to it. Loudness and tuning are left alone.

## Patching
In **Patch**, press an output, then an input. Inputs that fit light up, and the others say why they do not fit. On the 3D instrument, drag from an output
(solid ring) to an input (thin ring). On a phone, the line above the diagram says what you are holding, puts it down, and sets or removes the cable you press. Each cable has a strength, which may be negative.

Modules are already wired inside, and a cable replaces that wiring. An input takes one cable. A sound led past the amplifier, for instance from an oscillator
straight to an effect, sounds while a key is down and then fades with the release of envelope 2. An LFO led into an effect is heard only while the part plays.

## Making a song
1. Choose a part and a sound.
2. Tap steps, draw notes in the piano roll, or press **Record notes** and play. From a standstill, recording starts with one bar of count-in. **Select several**, above the roll, lets each note you press join the selection or leave it, and a drag over empty space select what it covers. That is the way to do it with a finger.
   Knobs and macros you turn while recording are written into the automation of the pattern.
3. Collect patterns into scenes and play them as a song.

Each part has eight patterns of 4 to 64 steps. A coloured bar marks the one being played, which in a song need not be the one on the screen. A note has a velocity, a length and a chance of playing. It can carry an accent, and **Repeats** plays it up to eight
times within its length, for rolls and ratchets.

| For the selected notes, or the whole pattern | |
|---|---|
| Lower, Higher | By semitone, step of the scale or octave |
| Earlier, Later | By one step of the grid. What leaves at one end comes back at the other |
| **Tie** | Holds each note until the next. Voices in Legato mode slide between them |
| **Reverse**, **Invert** | Plays them backwards, or upside down within the key |
| **Copy**, **Paste** | Also into another pattern or part |
| **Double length** | Repeats the pattern behind itself |

**Step input** writes what you play at the cursor while the song stands still, and moves on when you let go. **Rest** skips a step.

**Ideas** has three tools: an **even rhythm** (so many hits in so many steps) for one note or drum, a **variation** of the notes that keeps the beats, and **Loosen**, which moves timing and loudness a little.

The roll has triplet grids and a zoom. The strip below it shows how hard each note is played. In automation, draw how a control moves over the pattern.

The mixer shows the level each part really has, and how much the limiter at the output takes off.

## Projects
Projects save themselves on this device. **Save a copy** keeps the project as it is and goes on in a copy. **Duplicate** copies a stored one.
Clearing the browser's data deletes everything, so export a project file of what you want to keep.

## Files
| Export | Content |
|---|---|
| WAV | Full mix, one part, or one file per part. 16, 24 or 32-bit; 44.1, 48 or 96 kHz; up to 15 minutes |
| Live recording | What you play and the song, up to 15 minutes. The metronome and previews are left out |
| MIDI | The parts you hear as tracks, with tempo, swing, repeats and the notes that chance let through. Muted parts are left out |
| Project, sound | JSON. Audio you imported is not included |

If an export would be silent, SYNTH-01 says why and does not save the file unless you ask for it.

You can open project files, sound files and **MIDI files**. A MIDI file becomes a new project: up to four tracks and 32 bars, with a message about anything that did not fit.
You can also load your own audio into the sampler and the grains (WAV up to 80 MB, compressed files up to 20 MB, first 60 seconds). It never leaves your device.

## MIDI keyboards
Open Settings and press **Connect MIDI**. Notes, velocity, pitch bend, mod wheel and the sustain pedal work at once. You can listen to one device or one channel, and
**Last received** shows what arrives. Press **Assign** under a control or a macro and move a knob on your hardware to link the two. Keys that feel pressure can be assigned in the same way. A program change chooses the built-in sound with that number.
MIDI clock and MPE are not followed. Safari has no Web MIDI.

## Computer keyboard
| Key | Action |
|---|---|
| A to ; (W E T Y U O P are the black keys) | Play notes |
| Z, X | Octave down, up |
| Space | Play or stop |
| Shift Space | Pause, and go on from there |
| Shift T | Tap the tempo |
| Shift C, Shift M | Metronome, mute the speakers |
| 1 to 4 | Part A to D |
| Shift 1 to 4 | Perform, Shape, Patch, Sequence |
| Shift R | Record notes |
| Shift . | Stop all sound |
| Ctrl or Cmd Z | Undo. Add Shift, or press Ctrl Y, to redo |
| Ctrl or Cmd S | Save now |
| Arrows on a knob | Turn it. Add Shift for bigger steps |
| Enter on a knob | Type a value |
| Delete on a knob | Back to its default |
| Escape | Put down a cable |

| In the piano roll | |
|---|---|
| Arrows, Enter | Move the cursor, add or select a note |
| Shift with arrows | Move the selected notes |
| Delete | Remove them |
| Ctrl or Cmd A, D | Select all, duplicate |
| Ctrl or Cmd C, X, V | Copy, cut, paste at the cursor |

Letter, number and Shift shortcuts can be switched off in Settings.

## Appearance
**Full screen** in the menu hides the browser around the instrument; Escape leaves it. iPhones do not offer it.

The menu and Settings offer five skins: Signal, Ivory, Graphite, Olive and Cobalt. They colour the page and the 3D instrument together.
