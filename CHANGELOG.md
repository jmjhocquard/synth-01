# Changelog

## 2.5.0, 2027-01-01

Everything you see is new; what you hear and what you have saved is not. Projects, sounds, MIDI settings and arrangements of the panels from 2.4.0 open as they were, and go back to 2.4.0 without loss.

### One instrument, on the page and in 3D
- SYNTH-01 is a new object: a low case of brushed aluminium with one light plate, a black glass, a dark front edge and a keyboard over its whole width. One yellow line printed across the plate shows the way of the sound from the sources to the output.
- The page is made of it: the same brushed metal under one lamp, the same keys, knobs, faders, glass and lettering, in windows and menus too, and also where there is no 3D. Our own signs and two alphabets of our own take the place of an icon library and two typefaces.
- Colour has one meaning everywhere: yellow for sound and for what runs, blue for what moves something else, green for notes and MIDI, red for recording and faults. Jacks differ in shape as well.
- A new cable has the colour of what runs in it. The six colours of before can still be chosen, and cables you have already keep theirs, in the diagram and in 3D.
- The five skins are now five finishes: Aluminium, Bone, Graphite, Field and Cobalt. Your choice is kept.

### Ten places
- Changed: the five views Perform, Shape, Patch, Sequence and Studio give way to ten places: **Play, Notes, Source, Tone, Motion, Effects, Mix, Song**, then **Cables** and **Studio**. Their keys stand right above the keyboard, each one press away on every screen, and Shift with 1 to 0 on a keyboard. A yellow trace joins the places the sound passes.
- The instruments stand in a strip at the top with their notes, level, mute and solo. On a phone they are letters. The work has the whole width of the page.
- Source, Tone, Motion and Effects are a rack: one module large, the others beside it with their display and all their knobs. Every module has a display that shows what it does.
- Play has the front panel of the instrument over the whole width, and under it a display, the four main controls, and macros, pad, snapshots or patterns. Where a window is too small for the panel, the display takes its place and **3D** opens the instrument over the page.
- Keys, pads and the sixteen steps of the open pattern share the front edge, next to the transport. They fold away to give the place above more room.
- A key tells what it does by its form: keys in one black bed choose one of a few, a key with a slit stays on, a key without one acts once, and a word with an arrow opens something. Library, projects, samples, sample editor, mixer, piano roll, automation, song, MIDI, export, settings and help are laid out anew in the same way.
- Changed: panels that can be moved are in Studio only, with its arrangements for playing, sound design and composing. Arrangements saved in 2.4.0 are kept.
- Changed: on an upright tablet the list of sounds opens with a press on the name of the sound and no longer stands beside the knobs.
- In the strip of instruments one press of Tab leads to all of them; the arrow keys go from one to the next. Before, every level, mute and solo was a stop of its own.
- **Compare** and **Undo changes** come only when a sound has been changed, behind **Changed** where there is less room.
- The mixer shows levels in decibels, with fader and lamps on one printed scale.

### Hands
- Changed: the keyboard is no longer a small piano. Its keys are separate caps in two rows, the natural notes in front and the five others behind, on the page and on the instrument in 3D alike. The order of the notes, the letters of your own keyboard and a connected MIDI keyboard stay as they were. At 1181 pixels a finger or pointer had 12 pixels of a white key between two black ones; now every key has its whole width.
- Lists to choose from are a glass window with a wheel at its edge. They open and are used as before, with keys too.
- In Cables every jack is a socket, with a plug where a cable ends.
- Boxes to tick are small keys that latch, scrollbars are a slot with a cap, pads and steps are rubber with a lamp each. A field for notes grows with what you write.
- Sampler and grains show their sound over real seconds, like every other display.
- Resting on a control shows what it does on a small label of the instrument, in place of the browser's grey box. Knobs say their help the same way where a page has no room for it.
- Mixer: with many instruments only whole strips stand side by side, and the chosen one stays in sight. Pan reads 20 R or 12 L.
- On a phone held sideways the pages have one row more: with the keys away, only the key that brings them back stays.
- Changed: a knob turns sideways first; up and down still works. With a finger, a movement up or down that starts on a knob now scrolls where the page can scroll. Turning in a circle stays a setting.
- A glass beside the knob shows value, ends and default while you turn.
- Changed: a knob needs a longer way for its whole range (320 pixels with a mouse, 190 before), so it is easier to stop where you want.
- Envelopes and mixer levels are faders that follow the hand one to one.

### Displays
- A gliding automation lane is drawn as it is heard, from step to step. Before, it was drawn as steps.
- Level lamps, place, tempo and recording are on one display, in our own segment figures.

### Presentation
- A new [presentation page](https://jmjhocquard.github.io/synth-01/about.html) at the same address: the instrument follows the page as you scroll, and can be turned by hand. It works without scripts and without 3D, and stands still for those who prefer less movement.

### Mended
- A short stretch of a recording was cut, or not heard at all, when the browser started it late. **Hear the stretch** now plays it whole.

## 2.4.0, 2027-01-01

### Before you go back to 2.3.2
Projects from every earlier version open here and sound as they did. The other way there are two losses that 2.3.2 does not announce: a project with a tuning of its own or with the new DRIVE loses them for good once it is changed and saved there, and 2.3.2 deletes audio imported before 2.3 that no project uses at that moment, also when an earlier version of a project needs it. Save a backup here first.

### A page about the instrument
- [about.html](https://jmjhocquard.github.io/synth-01/about.html) shows what SYNTH-01 is and what it can do. The studio links to it in the menu and keeps its address.

### Look
- The controls of the page are the parts of the 3D instrument: fluted knobs for what turns freely and bar grips for what has positions, each on an engraved scale; ridged fader caps in slots; slide switches; keys that stand on the plate and go down when pressed.
- Your own cables lie over the modules of the diagram, so that each can be followed from end to end.
- Level meters are rows of lamps with marks at -36, -24, -12 and -6 dB.
- The name of the project is readable from 1280 pixels up. Large screens get larger knobs. On a phone on its side, and at 320 pixels, no button of the sound bar or transport leaves the screen.

### MIDI hardware
- A panel of its own, with a light in the header that shows whether MIDI is on and blinks with what arrives.
- **Split and layer**: one keyboard plays several instruments, by keys, touch, device and channel, each with its own transposition.
- **Controllers** can be endless knobs, buttons, pads, 14-bit controllers and NRPN, with range, curve, device, channel and pickup. They can also press Play, Stop, Record, Hold and Tap, or change pattern, sound and instrument.
- **MPE**: bend, pressure and slide for each note.
- The song can **follow the MIDI clock** of another machine, and send notes and clock to one.
- Touch curves, and a way to measure what a keyboard really sends. Sostenuto and soft pedals. Bend range by RPN.
- A monitor of all messages, and MIDI settings as a file.
- Once allowed, MIDI connects by itself at the next visit.
- Changed: *all sound off* and *all notes off* from a device now end the notes of that device and channel. Before, they stopped the whole song.
- Changed: pressure on a single key (polyphonic aftertouch) that is not assigned now reaches the WHEEL jack of its own note.

### Sound
- Far less garbage on the audio thread: 7.5 kB instead of 138 kB in every 2.7 ms with 64 voices. The sound is the same to the bit.
- **DRIVE** is cleaner: 11 to 36 dB less of what high notes used to fold back below 18 kHz, and up to 2 dB more real treble. Projects from earlier versions keep the DRIVE they had, to the bit; **Use the new DRIVE** in Shape changes that.
- **Tuning** of a project: A4 from 415 to 466 Hz, under Projects. Synthesizers and recordings follow it; drums and slices with a key of their own stay as they are. Version 2.3.2 plays such a project at 440.
- The sound engine no longer stops in a browser that asks for blocks of a size it did not expect.

### Sequencer
- **Play from any scene** of a song, and **Play song** starts at its top. Recording says when it turns the song off.
- **Follow**: Steps and the piano roll go along with the music, and wait while you work in them.
- Changed: **Record** pressed a second time ends the recording and the music goes on. **Stop** ends both, as before.
- One recording is one step of Undo, however long it was, and so is a drag that pauses.
- Patterns and scenes can be whole bars of any time signature, and the bar lines follow it.
- **Mute and solo** stand beside the patterns in Perform. Patterns launched one after another while the song plays are one step of Undo, so that a set played by hand does not push your work out of it.
- The place shown after Stop is where Play will begin. Recording with a coarse grid into a pattern of odd length stays on the grid.
- An instrument that enters late, after more than six silent seconds, sounds the same now as in an export.
- Quick strokes across automation and velocities leave no step out.
- Quantize puts a note played just before the end on the first step, and keeps notes on the grid in patterns of odd lengths. Duplicate after Tie lands on the right step. A first note a little early in the count-in is kept. A note played a little early is shown in the step it belongs to.
- With a split keyboard, step input writes only what the open instrument plays. Escape in the large piano roll first lets the selection go.

### Reliability
- **Play, Record or a key pressed while the last project is still being opened** now wait for it. The press was lost, with the message that there was nothing to play. A project opened by hand in that moment is no longer replaced.
- MIDI that comes back through a cable or another program is recognised and dropped, so no note goes round for ever.
- MIDI settings from another computer find the same keyboard here, and say so when they cannot.
- Leaving the page, or a failure of the sound engine, ends notes and song on a connected instrument. Stop never overtakes Start.
- A button held while its device is unplugged no longer stays pressed.
- A part that cannot be loaded, for instance after a new version came out, says what to do.
- The browser is asked to keep your projects for good, not only your recordings. Firefox asks you once, when you save or import.

### Your work
- **Save a backup** puts all projects, your own sounds and all samples into one file. Opening it, here or on another device, adds what is missing and replaces nothing.
- **Earlier versions** of a project: its state at the start of each visit and about every ten minutes of work, ten at most. Each opens as a project of its own.
- Samples can be **saved as WAV files**, several in one ZIP, and several can be given the same words at once.
- The root note and loop that a WAV file brings are used when it plays over the keyboard, and are written into the files you save.
- A stereo recording whose two channels cancel each other is heard now instead of being silent.
- A project too large for the note that is written when the page closes asks before leaving, instead of losing its last second.
- 16-bit files are no longer refused for lack of room that they do not need.
- A save that the browser gives up at the last moment, for instance on a full disk, is no longer taken for done. Before, the next save said "Saved" and wrote nothing.
- Leaving the page while a recording or a microphone take is not saved yet asks first.
- Microphone takes keep their last few hundredths of a second, and a long take is kept even when its picture cannot be drawn.
- Imported audio from before 2.3 that no project uses is no longer deleted at the start. Only you delete anything.
- Recordings of a deleted project count as used for as long as it can be brought back.
- MIDI files keep the time signature both ways, and the message after opening one also names changes of tempo, pitch bends, pedal and controllers that were left out.

## 2.3.2, 2026-12-27

49 defects of the interface, found by a critique of 2.3.1: 48 mended, and one in part, as a step on a phone is still 37 points wide. The sound, projects and files are unchanged.

### What happens says so
- **Play** in a project without notes explains why nothing is heard, and offers a rhythm or a demo song. Your project is never replaced unasked.
- Accents and the first step of each beat are as strong as they should be. A style meant for another drawing had made them pale.
- While the music plays, the steps that sound light up.
- A first short tap on a key, when the browser needs more than 1.5 s to start the sound, is no longer lost without a word: a notice asks for the note again. A key that is still held is heard as before.
- A cleared pattern, a deleted scene, lane or pattern says what went, with **Undo** in the notice. A deleted project can be brought back until the page is closed.
- When a recording stops, it says how many notes went into which pattern, with **Undo**.
- A typed value that a knob cannot have is explained, with the range it goes through.
- Recording has a colour and a word of its own. What you hear can be changed during a recording.
- A finished export says where the file went, how long and how loud it is.
- Questions are asked in a window of SYNTH-01 instead of the browser's.

### Room
- **Shape** no longer scrolls sideways on wide screens, no button is cut at 1280 by 720, and every menu is wide enough for its value.
- **Studio** shows the value of every knob of the filter and the envelopes at 1440 by 900.
- **Perform on an upright tablet** has the sounds beside the display and the knobs.
- **Patch on small screens**, and wherever the diagram is wider than its frame, has **Fit all**: the whole patch at once. Press a module to go to its jacks.
- **Automation on small screens** shows sixteen steps at a time, wide enough for a finger. On every screen it has a scale and tells the value of the step.
- **Steps** come eight at a time on screens up to 800 points wide, and are wider on a tablet.
- The flat drawing names what is under the pointer, and is whole above its keys in a low window. The mixer keeps its margin.
- When the sound has been turned on, its message floats, so that nothing moves when it goes.

### Library, menu and help
- On phones the nine places are one row to push, and the search moves away with the page: five sounds show instead of three. An open filter ends with **Show 12 sounds**.
- A phone on its side has search, collections and families in one line.
- In the panel beside the instrument, the other places are set apart as buttons that open a window. They used to look like tabs.
- A search that finds nothing says so under the field, with **Clear search**.
- Names of sounds are no longer cut in the panel; the family stands on the second line.
- Samples, Lessons and Projects use the large window: where to drop audio and what can be done with it, the phrase of each lesson, the plan of the open project.
- The menu shows everything at once on a wide screen. On a phone, help comes before the library.
- **How to play** speaks of the project that is open and of the screen it is read on. Lessons mark the Play button.

### Keyboard, touch and reading
- Tab meets the keys on the screen once instead of up to 44 times; the arrows go from key to key. The patch diagram has one stop too, instead of fifty.
- What the sound bar covers on a phone can no longer be reached by keyboard.
- Lines between panels, sliders and switches are easier to hit.
- In the Graphite skin the open view has an edge in colour. Letters in the piano roll are larger, and names of two words take two lines on a phone.

## 2.3.1, 2026-12-26

### Shape
- The instrument, the stage and the module you work on are black, so you see at a glance where your hands are. The chosen module stands out in Patch too.
- On a wide screen the four stages are coloured tabs at the left edge. The bar above the modules is gone.
- Larger knobs, with more room between them on phones and tablets. On most phones every module now shows whole, without scrolling.
- On a phone held sideways, the stages and Vary stay in sight while a module scrolls.

### Phones and tablets
- Sequence begins with the notes. The length of the pattern, Swing and Clear are below them.
- Patch has one row above the diagram instead of two, and the diagram no longer moves when you pick up or choose a cable.
- The list of sounds begins higher. The name of the chosen instrument has more room.
- Steps, wave forms and filter types are 44 points high under a finger.

### Low windows
- Shape and Patch no longer show an empty black strip where the keys would be.
- In Perform the quick knobs, their buttons and the library are no longer cut off.

## 2.3.0 (MK II), 2026-12-26

### Starting and recording
- The first visit opens an empty project with an electric piano, not a song. Nothing plays until you do. **Hear a demo song** opens one.
- A new project is still there after a reload, even before its first note. It used to give way to the song from before.
- Recording over music tells how many other instruments play along. Beside the record button you choose what you hear: all instruments, only this instrument, or only what you play. The notes already there can stay, be replaced from your first note on, or be left alone in favour of a new pattern.

### Instruments
- A project holds one to eight instruments, A to H, instead of always four. A new one starts with the electric piano alone; the plus sign beside the letters adds more. Songs from before keep their four, and sound the same.
- In the mixer, every instrument can be named, duplicated with its patterns, moved, and deleted, also while the song plays. Undo takes each of these back.
- When the order changes, held notes, recording, automation and scenes stay with their instrument.
- Keys 1 to 8 choose an instrument. The chosen one says that it plays and records.
- An instrument that is silent costs almost nothing. A warning appears when the device cannot keep up, and says what helps.
- WAV export of chosen instruments, or of one file for each. In 32-bit these add up to the mix before the limiter.
- MIDI files with up to eight tracks and 128 bars open, and the names of instruments are kept both ways.
- Projects with more than four instruments or eight patterns cannot be opened in version 2.2, which says so. All others can.

### Patterns
- Up to 32 patterns for each instrument, made as they are needed, instead of eight slots.
- Patterns have names, and can be added, duplicated, moved and deleted. Scenes follow, and Undo takes each of these back.
- Which pattern is open, which plays, which waits for the bar and which is empty can be told apart without colours.

### Keyboard
- All 128 notes can be played, with the letters and on every screen. The piano roll shows them all.
- The range above the keys, C3 to D4 for instance, opens the keyboard on the whole screen: up to two rows, three sizes of keys, and a map of all notes to move along.
- The keys show the letters that play them. AZERTY, QWERTY and QWERTZ are found out from the browser, the language or the keys you press, and can be chosen. C and V change the velocity, and a button turns playing with letters off.

### Panels
- On a wide screen, every view is made of panels that can be resized, moved, folded, closed, put together as tabs, floated over the page or made to fill it, with the mouse, a finger or the keyboard alone. The button **Panels** opens any panel in any view, and brings the first layout back.
- **Studio**, a fifth view for wide screens, has sounds, controls, notes and mixer side by side. Layouts of your own can be saved under a name.
- In Sequence, the piano roll now stands under the steps without scrolling. Mixer, Automation and Song are beside it as tabs.
- Moving a layout is never lost: it is kept also when the page is closed at once, and two open tabs do not undo each other's layouts.
- A tick beside the project's name says that it is saved, where there is no room for the word.

### Sound
- Turning Drive in the filter, Amount in the distortion, Depth in the chorus and the phaser, Feedback in the phaser, Size in the reverb or Velocity amount in the VCA no longer crackles. These moved in small steps, one for every 32 samples; now they glide.
- Record no longer starts with four clicks. The count-in is off until you choose one, beside the metronome.

### Knobs, wheels and the 3D view
- Bend and Mod wheel stand beside the keys as two ribbed wheels wherever there is room. They move from where they are, one finger each, while other fingers play.
- With Shift, the mouse moves a slider slowly from where it stands. A double click on a slider brings its default back.
- Knobs have a grooved rim that turns with the value, instead of a cap that shrank like a pushed button. The value stands next to the hand with a mouse too.
- In Settings, knobs can follow a hand going round them. Shift makes the arrow keys finer, as it does for the mouse, and Page Up and Page Down make bigger steps.
- Whenever the 3D camera is near something, **Whole instrument** says where it is and brings the full view back. Escape does the same.
- A module seen from near stands clear of the buttons over the picture, so the names of its jacks can be read.

### Your own recordings
- The sampler plays what you give it. **Samples**, a new place in the library, keeps recordings on this device: import them, hear them, name, tag and star them, and find out which project uses one before you delete it.
- An editor for the recordings of an instrument, opened from the Sampler in Shape: a picture to zoom into, start and end, fades, level, fine tune, place, direction, root note, and a loop with a crossfade.
- One recording over the keys, as a one shot or as a loop; cut into slices, each on a key of its own; or several as a kit, side by side, by turns or by chance. Up to 128 zones for each instrument, also by how hard a key is struck.
- Slices are found where sounds begin, by the beat, or in equal parts. SYNTH-01 can write the notes that play them, so that a loop follows the tempo.
- A recording can be made longer or shorter at the same pitch, brought to full level, reversed or cut. That makes a new recording, and the first one stays.
- Record with the microphone, up to three minutes, with a level, a warning when it is too loud, and a trim before you keep it. The page asks first, and nothing leaves your device.
- Recordings play cleanly far above their own pitch, where the old sampler added tones that were not in them.
- Stereo recordings are kept in stereo and played in mono.
- Audio you imported before plays as it did.

### Audio files
- Import reads WAV, AIFF, CAF, FLAC, MP3 and Ogg by their content and not by their name, and M4A where the browser can. Of a long file you choose the part you need. A damaged file is refused with its reason and changes nothing.
- Export writes WAV, AIFF, FLAC or MP3: the mix, chosen instruments, one file for each or all of them in one ZIP file, a single note or chord, a scene, some bars, or a loop that closes without a gap.
- An export or a performance can go straight into your recordings and be played again, by an instrument there is or by a new one.
- Choose the sample rate, bits, stereo or mono, how it ends and how loud its peak is. An export can be cancelled at any moment.
- **Project files bring their recordings.** A project that plays recordings is saved as one ZIP file with all of them, and opens on another device as it was. Sounds of your own do the same. If a recording is missing, SYNTH-01 names it and lets you choose a file for it.

### Fixed
- A song now sounds the same as its export also after you played by hand. A note that began on a voice you had used took over its place, loudness and pitch for some milliseconds.
- Chords that share keys, played legato, are recorded with the lengths you held them.
- A key pressed just as Record lights up is written at the start, not where the last song stopped.
- Recording ends with a song that ends, and when the scenes begin to play.
- Undo of one instrument's knob no longer puts another one back into the middle of a glide to a snapshot.
- After choosing a shorter pattern, the step grid shows its steps and not an empty page.
- The pitch comes back when a MIDI keyboard is unplugged while its wheel is bent.
- Save and Save a copy no longer make an extra copy when only another tab has changed the project.
- Opening a MIDI file says when notes longer than four bars were cut.
- With the keyboard, the focus stays near a button that disappears when you press it, and Tab stays inside an open menu.

### The 3D instrument
- Its surfaces are no longer the same at every point. Moulded parts have a fine grain, keys and paint have the uneven polish that hands leave, and the nuts of the jacks show the rings of the lathe.
- The room it stands in has narrow bright lights, so metal looks like metal and not like grey plastic.
- The back is made of two sheets with a joint between them, and carries a rating plate.
- The shadow on the table is sharp at the case and softens the further it falls.

### Library
- One library with nine places, each a press away from the others: sounds, samples, phrases, rhythms, motion, songs, projects, new and lessons.
- 24 phrases and 17 rhythms, drawn from their notes, to add to a pattern, to replace it or to put in an empty one. Each says beforehand what it would change, and Undo takes it back.
- Twelve ready movements for filter, loudness, space and stereo. They say what they replace.
- Four sets of instruments ready to play, without notes, and a soft drum kit.
- 25 sounds have clearer names. Projects and searches with the old names still find them.
- The songs are closer to each other in loudness.

### Look
- The modules use the room they have: envelopes grow beside the filter, the dark editors fill their panels, and the names of the four stages stand on end at the side.
- Keys under a module are taller on upright phones and tablets.
- With the high-contrast colours of the system, the wheels, the lines between panels and the keys of the piano roll can be seen.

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
