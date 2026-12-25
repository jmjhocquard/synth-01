# Changelog

## 2.1.0 (MK II), 2026-12-25

### Sound nobody asked for
- Low pulses and crackling with the transport stopped are gone. The causes were cables that led an LFO or an oscillator past the amplifier, echoes of an earlier sound that came back, keys still held while the sound changed, and a thump of the drive when the sound was switched on.
- Loading a sound plays nothing. Previews run beside the project, always end, and have a volume of their own.
- **Stop** ends the song and held notes; the hand ends everything at once. After a call or an interruption nothing goes on by itself.
- Opening and enabling the page is silent.
- A key you keep holding is heard as soon as the sound has started, even when that takes a while.

### Interface
- A new identity with its own typefaces, icons and logo, and five skins that colour the page and the 3D instrument.
- One transport for every view: Play, Pause, Stop, Record, metronome, time signature, tap tempo, position and mute.
- Every module has one name, the one on the panel. The new names are in the lists, the help and the table of controls.
- A menu with clear groups, a sound browser, and Shape and Patch laid out by what a sound goes through.

### Sounds and songs
- 110 sounds instead of 87, with families, genres, character and combinable filters. Previews as a phrase, a note or a chord, and a comparison with the original.
- Your own sounds can be renamed, tagged, duplicated, replaced, exported together and brought back.
- Twelve songs instead of seven, seventeen phrases by genre and five lessons.

### Playing and writing
- Macros, a pad for two controls, and snapshots of a sound that arrive at once or over some beats.
- Patterns can be changed from Perform while the song plays: with the next bar, from their first step, or at once, in one part or in all.
- Full screen, and an explanation of the words of the trade in How to play.
- Variations of a sound and of a phrase, repeatable by number. Even rhythms, invert, loosen and step input.
- Knobs turned while recording are recorded as automation.
- Arpeggiator orders Down-up and Chord, and a button that shows when it is on. Chord inversions, and a chord you can teach the keys.
- MIDI: pressure on the keys can be assigned, and program changes choose sounds.
- The mixer shows real levels and the work of the limiter.

### 3D instrument
- Rebuilt with finer paint, the new arpeggiator positions, and lettering on the back that can be read in every skin.
- New views from above, from the front and from the side. When the instrument is taken apart, nothing goes through its case, and a layer you choose fills the picture.
- The sockets on the back are part of the design only, and the app says so.

### Licence
- The source code stays under the MIT licence. The 3D model, pictures, sounds and songs are under CC BY 4.0 from this version on. Music you make is yours.

### Compatibility
- Projects from 1.0.0 and 2.0.0 open unchanged. Version 2.0.0 can open projects of this version, but ignores macros, snapshots, the pad and the time signature. It plays the two new arpeggio orders as Random and reads automation of the order wrongly.
- Patches with a cable past the amplifier now fall silent with the release of envelope 2.

## 2.0.0 (MK II), 2026-12-25

### Sound on phones
- The page asks iOS to treat it as a music player, which should keep silent mode from muting it. Older versions of iOS are asked through a silent media element. This has not been confirmed on a real iPhone yet.
- After a call, the lock screen or another app, the page checks whether the audio clock really moves, and repairs or restarts the sound engine if it does not.
- A start that hangs ends after a few seconds with a message, and can be tried again.
- A new **Sound** page tests the output, says what is wrong in plain words, and has a report to copy. The volume is there on phones too.

### Sound engine
- A constant offset that extreme patches could leave in the output is removed before the limiter.
- Hold works for every kind of key, also in 3D and over MIDI.

### Interface
- Four new views: **Perform**, **Shape**, **Patch** and **Sequence**. They replace Instrument, Patch Lab and Studio. Inside is now a button on the 3D instrument.
- Rotary knobs with values you can type, pictures of what each module does, and a patch diagram that shows which inputs fit.
- Made for phones: Perform fits on one screen, knobs turn sideways so that the page can scroll, and the 3D model is loaded only when asked for.
- Four quick controls per sound, which you can choose. Favourites, recent sounds and search by character.
- Named camera positions in the 3D view. Camera moves take the same time on slow devices, and the picture is no longer redrawn without end after a close-up or when zoomed in all the way.

### Music
- 87 sounds instead of 28, with tags and new shelves for arpeggios and effects. Seven demo songs instead of three.
- Sequencer: repeats within a note, ties, copy and paste, transposing by semitone, scale step or octave, shifting, reversing, doubling, triplet grids, zoom and a velocity strip.
- The pattern being played is marked, also when a song plays another one than the one on the screen.
- MIDI files can be opened as projects. MIDI input can be limited to one device or channel.
- **Save a copy** and **Duplicate** for projects.
- An export that would be silent is held back and explained.

### Projects
- A change made in the last second before closing or reloading the page is no longer lost.

### Compatibility
- Projects from 1.0.0 open unchanged. Version 1.0.0 can open projects of this version, but ignores repeats and the choice of quick controls.
- The three demo songs of 1.0.0 have small changes: fills, an ending and a second phrase.

## 1.0.0 (25 December 2026)
First public release.
