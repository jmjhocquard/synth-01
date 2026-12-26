# Changelog

## 2.2.1 (MK II), 2026-12-26

The first version of 2.2 on the public site, with everything listed under 2.2.0. The tag `v2.2.0` stands on the commit of its own preview, for which GitHub Pages keeps serving the preview's files, so that version was never online. The instrument is the same; the publishing workflow now refuses such a tag, and one test leaves a busy machine more time.

## 2.2.0 (MK II), 2026-12-26, not published

### Touch
- Knobs turn with a finger that moves up, down, sideways or at a slant, everywhere, and the page no longer scrolls away under them. Touching a knob does not change it.
- The value stands above the finger while it turns. A tap on a knob opens large controls for it: steps, a slider, a field to type in, and the default.
- Holding a finger on the instrument no longer selects its text or opens a menu, and fields no longer make an iPhone zoom in. Texts can still be selected, and the page can still be zoomed.
- The same goes for the knobs of the 3D instrument, the flat drawing and the filter curve. Sliders move from where they stand.

### Keyboard
- As many keys as fit at a width that can be played, from one octave to five, and every octave within reach. The bar names the keys that show. They have their right width from the first frame of a view.
- A key stays down while another finger turns a knob. A finger may leave the keyboard and come back. Nothing on the page moves while you play.
- With Hold or the pedal, a key let go before the sound had started no longer stays lit in silence.

### Phones and tablets
- Shape shows one module at a time, two taps away, with the graph beside the knobs when the phone is held sideways.
- Sequence is divided into Steps, eight a page, Roll, Mix, Automation and Song, with the transport in view when the phone is upright. Patch says what you are holding and has a button to put it down, and the cable you press is set or removed there too, however far the diagram is scrolled.
- A tablet held sideways has a keyboard with keys as wide as a finger, also in Perform. All sixteen pads fit on every phone, and the octave can be changed in Shape and Patch.
- Several notes can be selected with a finger. The piano roll stays where it is when a note is added; on an iPhone it used to jump to its highest notes.
- Held sideways, a phone has record, metronome and tempo above the keys.
- Dialogs and small panels come up from the lower edge. Undo, redo and the hand are at the top.

### Sounds
- A compact display: previous, name, next, favourite, details and save. A lamp on Save tells that something is not kept yet.
- Details of every sound: what it is good for, its character, how it is made and what is worth moving, on the display and in the list.

### Look
- Menus and lists look the same in every browser and skin. Movements share one timing and stop when the system asks for less motion.

### Also corrected
- The bars for velocity stand under their notes at every zoom.
- A number typed for a frequency without its unit is taken as kilohertz where hertz cannot be meant.
- With the keyboard, the list of sounds is one stop: Tab enters and leaves it, the arrow keys go through it.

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
