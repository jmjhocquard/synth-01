# Changelog

## 2.0.0 (MK II), not released yet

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
