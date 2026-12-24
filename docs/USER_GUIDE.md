# User guide

Open the page and press **Play**. Browsers allow sound only after a click, a tap or a key.

## The four views
| View | For |
|---|---|
| **Instrument** | Playing. Turn knobs, press keys and step buttons on the 3D instrument or in the side panel. |
| **Patch Lab** | Cables. The side panel lists them and lets you connect two jacks without dragging. |
| **Studio** | Steps, piano roll, automation, scenes and the mixer. |
| **Inside** | The instrument taken apart, with live levels and the engine's load. |

The four parts **A to D** are four complete instruments, each with its own sound, patterns, level and pan.

## Controls
- **Knobs and faders:** drag up or down. Shift makes it finer. Double-press restores the default.
- **Camera:** drag beside the instrument. Scroll or pinch to zoom. Buttons at the top right turn, zoom, show the back and reset.
- **Cables:** drag from an output (solid ring) to an input (thin ring). Pull a plug to move it. The side panel sets each cable's strength, which may be negative. A sound led past the amplifier, for instance from an oscillator straight to an effect, never ends by itself: pull the cable or press Stop all sound (Shift full stop).
- **Flat panel:** Settings can swap the 3D view for a flat drawing with the same functions. Devices without WebGL 2 get it by themselves.

## Keyboard
| Key | Action |
|---|---|
| A to ; (W E T Y U O P are the black keys) | Play notes |
| Z, X | Octave down, up |
| Space | Play or stop |
| 1 to 4 | Part A to D |
| Shift 1 to 4 | Instrument, Patch Lab, Studio, Inside |
| Shift R | Record notes |
| Shift . | Stop all sound |
| Ctrl or Cmd Z | Undo. Add Shift, or press Ctrl Y, to redo |
| Ctrl or Cmd S | Save now |
| Delete on a slider | Back to its default |
| Escape | Put down a cable |

Letter, number and Shift shortcuts can be switched off in Settings. In the piano roll, arrows move the cursor, Enter adds or selects a note, Shift with arrows moves
the selection, and Delete removes it.

## Making a song
1. Choose a part and a sound.
2. Write steps, draw notes in the piano roll, or press Record and play. Recording from a standstill starts with one bar of count-in.
3. Patterns are 16 to 64 steps long, and each part has eight. A step can have an accent, a velocity and a chance of playing.
4. In automation, draw how a control moves over the pattern.
5. Collect patterns into scenes and play them as a song.

Projects save themselves on this device. Clearing the browser's data deletes them, so export a project file to keep one.

## MIDI
Settings, then **Connect MIDI**. Notes, velocity, pitch bend, mod wheel and the sustain pedal work at once. Press **Assign** beside a control and move a knob on your
hardware to link the two. Safari has no Web MIDI.

## Files
| Export | Content |
|---|---|
| WAV | Full mix, one part, or one file per part. 16, 24 or 32-bit; 44.1, 48 or 96 kHz; up to 15 minutes |
| Live recording | Exactly what you hear, up to 15 minutes |
| MIDI | The parts you hear as tracks, with tempo, swing and the notes that chance let through. Muted parts are left out |
| Project, sound | JSON. Audio you imported is not included |

You can load your own audio into the sampler and the grains (WAV up to 80 MB, compressed files up to 20 MB, first 60 seconds). It never leaves your device.
