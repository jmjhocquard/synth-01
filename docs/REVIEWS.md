# Independent reviews

The reviewers were AI agents that had not worked on the code. No person has judged the sound by ear.

## Before v2.5.0
The whole look and handling was made anew, so it was reviewed while it was built: one review of the first version (20 findings), one of the whole composition (16 moves and 24 faults), one after the mends (30), and a last one on the integrated build. Each reviewer was new to the work, looked at pictures of the built page at sizes from 320 to 2560 pixels, and could change nothing. Faults that were only taste, or that would have copied an existing product, were left out. The lead's own check of movement is not counted here.

### What they found, and what was done
| Finding | Fix |
|---|---|
| The page was still a web application around an instrument: side rail, header, panels | One strip at the top, the work over the whole width, transport, places and keys at the front edge |
| Play showed a picture of a synthesizer | The front panel itself is the plate of Play; where a window is too small for it, the display takes its place and **3D** opens it |
| Modules without a display had large grey pictures | Every module has a display that draws what it does |
| Fader in percent, lamps in decibels, two zeros at two heights | One printed scale in decibels for both |
| Too many forms of a key | Four: one of a few, stays on, acts once, opens something |
| From 901 to 1120 pixels some functions could not be reached: panels, variations, compare, undo of changes | Each has a named key at every size |
| With a changed sound its line ran into itself | **Changed** holds both keys where there is no room |
| A pale patch over the controls explained the one in use | The sentence is read on the glass of the module or under its knobs |
| At 320 x 568 the work was cut at the fold | The keys fold into one key; every place of the sound fits, Mix and Song scroll by a few pixels |
| Knobs missing on upright tablets | All knobs of all modules |
| Names cut in the strip, caps crammed | Two rows, whole names, smaller tiles show name and letter only |
| Cables broken by the names of the jacks | Cables run through, names have an outline |
| The 3D panel had no names at its small controls | Names stand from six pixels of height |
| The ring of the keyboard focus cut through the name of its knob | It runs around the barrel, inside the scale |
| Escape did not close the list of sounds; twenty stops of Tab before the work | It does, and returns the focus; the strip is one stop |
| One word for two things: Steps, Vary, Filter | **Rows**, **Variation** and **Narrow** |
| Messages lay on controls in use | They have places of their own |
| Presentation in flat grey, text about letter keys on a phone | The same metal and lamp as the studio; each device reads what it can do |
| Record was red at rest | Dark with a red sign; red only while it records |
| Two things could not be used: pads of Patterns behind the keyboard, names of the library's filters black on black | Both stand free and are read in all finishes |
| The browser's own parts were left: scrollbars, tick boxes, tooltips, grips of text fields | A slot with a cap, caps that latch, labels in the lettering of the instrument, fields that grow |
| Print filled or left its key | Measured at 15 sizes from 320 to 2560: at least 3 pixels from 375 on, 1.7 on the smallest phone |
| Snapshots cut at both ends, all lit at once | Short caps 1, 2, 3 and Keep; only the one that sounds is lit |
| With eight instruments in Mix the parts of a strip ran into each other | Whole strips only, as many as fit; the chosen one stays in sight |
| A phone on its side left four rows of notes | With the keys folded the work has the whole height, its tools one row |
| Rows of knobs left their line where a name wrapped; axis figures ran together | Rows stand on their barrels; a narrow display shows fewer figures |

### Kept
The dark bed of the keys, the yellow trace between the places and the five finishes. Movement is switched off altogether, not only softened, for those who ask for less of it: an instrument answers at once.

## Before v2.4.0
Four reviewers that had not worked on it: hardware MIDI, sound engine, safety of data, and look and use.

### MIDI
Thirteen findings, most of them reproduced against the real code with a simulated device. All are mended and have tests in `midi-interpret`, `midi-clock` and `midi-echo`.

| Finding | Fix |
|---|---|
| High. With two instruments on one key, the cable out began a note twice and ended it once | One note there: begun by the first press, ended by the last |
| High. Pulling out the machine that gives the clock threw the song back to its own tempo | The last tempo holds, and the header says the clock is lost |
| High. After two silent seconds of a clock cable the song jumped back | Its place is worked out from the time that has passed |
| **All notes off** and **all sound off** missed what Hold keeps | They end it too |
| Zones set up by an MPE device were forgotten with another choice of device or channel | They stay as long as the device does |
| A sound or bend range sent on a line with instruments of its own went to the open one | It goes to the instrument of that line; of several, the open one gets the sound |
| A sostenuto pedal that sends its whole way caught later keys | Only the moment it goes down counts |
| A knob with **Wait until the knob reaches the value** never caught a control beyond its range | It is met at the end of the range |
| A song sent to another scene while it plays left the other machine behind | Stop, the new place, Continue |
| The same note at the same force from two keyboards could be taken for an echo | Not where nothing ever came back |
| A machine that ran beyond the end of a song started it again every second | The song stays ended |
| A held button lost track when another device was plugged in; steps up and down began at zero; an instrument taken off a line stayed bent; resting a finger was learned as pressure | Mended |

### Sound engine
Six findings, all reproduced. Projects of 2.3.2 were found to sound the same to the bit, in blocks of any size, and 60 random runs at the extremes gave no bad number and no stuck note. Tests: `tests/dsp/follow.test.ts`, `touch.test.ts`, `recording.test.ts`; nine of them fail on the code as it was.

| Finding | Fix |
|---|---|
| High. Changing to the other DRIVE under a sounding note clicked, also when a project was opened over a ringing one | The change waits for the short fade that a moved cable has |
| High, also in 2.3.2. After more than 6.5 silent seconds before an instrument enters, its free LFOs stood elsewhere than in the export: up to 3 dB louder than the signal itself | Play counts the silence from the start of the song, as an export does. The two are the same now to the last bit |
| A note of the song kept the bend of a finger that had played the same key | It goes back to its place when the finger leaves |
| Recording with a grid coarser than the end of an odd pattern wrote off the grid, and the note sounded twice | It belongs to the first step |
| In the arpeggio, bend and a hard end did not reach the upper octaves | Each voice knows its key |
| Low. A free LFO began a song with 1.5 ms of its old value. A launched pattern could miss its bar when a fast clock leads a slow project | Mended. The second was read in the code and not reproduced |

### Safety of data
Eight findings, all reproduced; none lets a file run code or loses a project in this version. Tests: `backup.test.ts`, `library.test.ts`.

| Finding | Fix |
|---|---|
| Renaming a sound undid what another tab had saved under it | Only name, kind and words are written |
| A backup did not bring back a deleted sound that differed from another in its macros, words or number | All of it is compared |
| A small file with thousands of sounds of one name kept the page busy, and Stop did not end it | Names are counted once; 3000 take about a second, and Stop leaves nothing half done |
| One damaged row made every backup fail | It is left out and named |
| A backup of more than 12,000 recordings could be made and not opened | The same limit both ways, 65,535 |
| Two projects that differ only in name came back as one | Only what was there before counts as being there |
| Bringing back a hundred projects took 20 s | Each is compared once |
| Going back to 2.3.2 loses tuning and the new DRIVE of a project that is changed there | 2.3.2 cannot be changed; the changelog says so |

An automatic check of these mends found one more: a project that the list of a prepared file names many times was stored as many times. Each file counts once now, and a ZIP whose entries share their bytes is refused.

### Look and use
Every step from the first sound to the exported WAV was gone through at 1440 x 900 and on a phone of 390 x 844; none was blocked. Fifteen findings. Tests: `e2e/review.spec.ts`.

| Finding | Fix |
|---|---|
| The menu of a pattern could hardly be read (1.3 to 1) | It has the colours of every other menu |
| Cables ran behind the modules, so where they led could not be followed | Your own lie over them, and presses go through them |
| The place in the song was wrong after Stop | It shows where Play will begin |
| A cut start button on a phone on its side; no visible focus on an empty pattern; envelopes in two rows on large screens; the library opened with its place out of sight; a save by hand without an answer; names of filters and waves missing in Studio; words cut in four places; help for lines that Panel does not have; wheels too thin to press; silence that looked like a full meter; old pictures on the page about the instrument | Mended |
| The note that the sound is on, and the line that explains a control, lie over other controls for a moment | Kept. The first chooses a free place and goes after six seconds; the second lets presses through. Room of their own would move the page or make every knob smaller |

## Before v2.3.2
A critique of the published 2.3.1 gave 29 of 40 points and named 49 defects; 48 are mended, and one in part: on a phone a step is still 37 points wide, because eight share the width. Then two agents that had not worked on it looked at the result: one used the interface at six window sizes without seeing the first critique, one read all changes of the code.

The second critique gave 28 of 40 points, by another reviewer with stricter eyes on small things, so the two numbers do not measure progress. It found no defect that stops anybody, three major ones and others below that.

| Finding | Fix | Test |
|---|---|---|
| Major. **Fit all** on a phone on its side fitted the width only, and the effects were below the edge | It fits width and height | `room` |
| Major. After a recording its advice stayed and covered the buttons of a lesson | It goes with the recording | `answers` |
| Major. At 1280 by 720 the last column of the patch was cut | Narrower gaps; **Fit all** wherever the diagram is wider than its frame | `room` |
| Stopping a recording said nothing | It says how many notes went where, with **Undo** | `answers` |
| A value that makes no sense got only a red edge | A message with the range of the knob | `room` |
| 50 Tab stops in the patch | One; the arrows go from jack to jack | `room` |
| At 1280 the library ran under the edge of its panel, and six places were behind a fade | It keeps its margin; two rows of four | seen |
| Automation had no scale and no value | Both ends of the scale, and the value of the step | seen |
| Play moved with the length of the project's name | It stays | seen |
| Wires ran through the names in the patch, values of the arpeggiator were cut at 1440, the help strip covered a whole row, three texts and links were unclear | Mended | seen |
| Labels of the flat drawing are 4 to 8 points high; on a phone it slides sideways | Kept. It shows only where there is no 3D; the name and value under the pointer are 14 points, and a tap opens large controls | |

The reading of the code found eight faults:

| Finding | Fix | Test |
|---|---|---|
| High. Two deleted projects shared imported audio: the first one to be brought back came without it, for good | Deleted audio is kept for all of them together until the page closes | `answers` (unit) |
| Medium. Bringing a project back could overwrite a newer version saved by another tab | The newer one stays, the old one gets a name of its own | `answers` (unit) |
| Medium. Notices reused the place and width of the last one | The place is looked for whenever one comes or goes, or the window changes | `answers` |
| Low. Cancel closed the library, "kept" was said after a failed save, a dismissed notice came back, a moment in which a change could be lost, a divider that covered scrollbars | Mended | in part |

The last run before the merge failed in two tests, one in Firefox and one in WebKit. In Firefox the first key stayed silent on a slow machine: a tap that ends before the sound is there, more than 1.5 s later, is dropped on purpose, but nothing said so. The same end state was reproduced by delaying the start; the app now says it once the sound is there. A sound the browser holds back keeps its own message. Three tests cover the tap, the held key and the sound held back. In WebKit the test measured nine buttons one after the other while their window still slid in; it now looks at all of them at one moment.

The first run of the tag failed in one WebKit test, before anything was published: a selection of half a second in the recordings editor was not heard by the test, on a machine about twice as slow as before. The page gave no sign that playback had been refused, so the likely cause is that the half second was over before the test looked; that was not observed in WebKit itself. The same commit had passed that test on `main`. Only that job was started again. The test now notes the highest level within the page; looking 1.2 s late fails the old test in the same way and passes the new one.

## Before v2.3.1
Two agents that had not worked on the interface. The first used the published 2.3.0 in Chromium, at six window sizes, and found twelve defects. The second compared 33 pairs of pictures, before and after, without being told which was which. It preferred the new version in all five steps of the journey (choosing a sound, Shape, Patch, Sequence, Studio), two of them narrowly.

| Finding in 2.3.0 | Fix | Test |
|---|---|---|
| Major. In Shape nothing but the chips of a phone showed which module was chosen | Its header is black, in Patch too | `work` |
| Major. In windows up to 720 points high, Shape and Patch showed a black strip with two wheels and no keys | It is gone | `work` |
| Major. On a phone four bars left half of the page to a module, and the knobs of oscillator A began under the keys | Lower bars, one row for its three choices; every module shows whole at 390 by 664 | `touch-hands` |
| Major. In Sequence on a phone the notes began at 449 of 664 points, and at 353 of 390 with the phone on its side | At 315 and 213. Length, Swing and Clear come after the notes | `touch-hands` |
| Major. In Perform at 1280 by 720 the library was wider than its panel, and the quick knobs were cut | Both fit | `work` |
| Major. A swipe that starts on a knob turns it | Kept on purpose: a knob answers to both directions everywhere. Modules that fit need no swipe, and names, values and gaps scroll | `touch` |
| Patch on a phone had two rows above the diagram | One | `touch-hands` |
| Names of instruments were cut in the header | More room for the chosen one, and for all on a tablet. A long name beside it can still be cut on a phone | |
| On a phone the first sound of the library was at 574 of 844 points | At 470 | `touch-hands` |
| Steps and filter types were 32 to 40 points high under a finger | 44. Steps are still 37 wide on a phone | |
| Controls of the flat drawing, shown when there is no 3D, are small on a phone | Not changed: a tap opens the large controls | |

Found in the new version by the comparison, and fixed before the release: the names of the stages touched the edges of their tabs in a low window, names were cut in the library on a phone, and three black tabs ran into each other. Left: the second row of Shape does not repeat the name of its stage, which its colour gives; on a very small phone held sideways the keys are below the edge.

## Before v2.3.0
### Panels
One review of the code of the panels, by an agent that ran the layout model on its own but opened no browser. All fourteen findings were confirmed and fixed.

| Finding | Fix | Test |
|---|---|---|
| "Look inside" did nothing with the sounds closed, or in Patch with the panel chosen | The explanations get a place beside the instrument | `workspace` |
| The keyboard lost its place after a tab, "Back in place", Escape, and in the list of own layouts | It stays, or goes to what comes next | `workspace` |
| Layouts of floating panels only, or of more than eight columns, were gone after a reload | They are kept | unit |
| In a small Studio, a tab chosen on one side changed the other back | Each place remembers what was asked for there | unit |
| Dragging drew every open panel again for each move | Contents are drawn again only when they change; 60 frames a second measured | `scripts/measure-panels.mjs` |
| The corner of a floating panel could go on resizing after it was let go | The order of the elements is fixed, and a lost pointer ends it | |
| A note added in the roll scrolled the steps in the panel above | Only where both share a page | |
| The control chosen in Automation was forgotten behind another tab | It is kept. Step input still goes off when the roll is hidden, on purpose: notes would be written out of sight | |
| Closing the page at once lost a layout, two tabs undid each other's, and a touch screen plugged in later mixed two sets | A note for a page that closes, only changes are written, and the set is chosen once a visit | `workspace` |
| The Instrument tab in Patch added a second panel for good | It goes the way of the switch | |
| A line between panels had a dead zone and drifted from the hand | It stops at real sizes and turns back at once | unit |
| Two panels could share a place only by dragging | "Together with" in the menu | `workspace` |
| A finger probably could not drag a tab: the browser took the gesture for scrolling | Only sideways movement scrolls the row; not tried on a real phone | |
| The menu announced moves that did not happen | It says that nothing moved | `workspace` |

The first repair of "closing the page at once" passed in Chromium and failed in Firefox, whose database does not answer a closing page. The note was added then.

### Library
One review by an agent that had not written it, with the built app in Chromium and by running the real modules. It found no lost work and nothing that plays unasked. All ten findings were fixed.

| Finding | Fix | Test |
|---|---|---|
| A movement replaced what the same LFO did to the same input without saying so | It is listed under "This gives way to it" | unit |
| A phrase left out its lane when the pattern had one, and the notice said "added" | The card says so beforehand | |
| A sound saved under a name from before 2.3 took that name over in older projects | Old names are taken, as today's are | unit |
| A preview went on after its Stop button had gone | It ends with the button | `library` |
| A sound the player had changed was replaced by default | It stays unless asked, and both card and notice name it | |
| The swing a phrase was written for was shown, but not that the song's own applies | The card says so | |
| Figures longer than 9 seconds were cut off when heard | Up to 16 seconds, enough for all | unit |
| "Into an empty pattern" could fill a rest of the song | Patterns the song plays are passed over | unit |
| Two descriptions did not fit their notes | Rewritten | |
| Names of instruments were cut off on phones | Two in a row instead of four | looked at, 390 px |

The reviewer read the melodies without being reminded of a protected one. That proves nothing; they were written for this project.

### Instruments and patterns
One review by an agent that had not written them. Four findings; three were defects and are fixed.

| Finding | Fix | Test |
|---|---|---|
| After an instrument was deleted, notes chosen in the roll stayed chosen in the next one | The choice ends with its instrument | unit |
| A pattern waiting for the next bar could miss it when the list of patterns changed meanwhile | It is found again by what it is, not by its number | unit, with the real engine |
| Files of single instruments lost late echoes | They end when the instrument is at rest, after twelve seconds of tail at most | `stems` |
| The four instrument buttons of the 3D model reach A to D only | Left: the letters are printed on the model. E to H are chosen in the row, with the keys 5 to 8 and in the mixer. The guide says so | `stage` |

### Sound engine and sampling
One review by an agent that had not written it, by measuring rendered sound. Pitch, the agreement of live sound and export, and random playing were in order. Nine findings; two were serious. All are fixed but the last.

| Finding | Fix | Test |
|---|---|---|
| A held loop fell silent when its recording was edited while Length stood below 100% | A loop keeps its place, also past the end that Length gives | sound |
| A recording set to play to its end, with a loop in it, rang for ever | It leaves the loop when the key is let go | sound |
| An export stopped twelve seconds after the last note, also in the middle of a long recording | It lasts as long as its recordings ring, up to 15 minutes in all | unit, sound |
| Between two layers for soft and hard touch, some touches played nothing | Layers meet without a gap | unit |
| Recordings nobody played any more stayed in the memory of the sound thread | A voice that is over lets go of its recording | sound |
| Start clicked when turned while a note sounded, and Size and Density crackled in the grains | Both glide | sound |
| A late note in a pattern with an odd number of steps was lost under strong swing | It plays just before the pattern ends | unit |
| A preview gave up when its recording took more than five seconds to load | It waits half a minute | |
| Chorus, phaser and reverb sweep freely, so an export is not the same sample for sample as what was heard | Left, and described in ARCHITECTURE.md: that is how such effects behave | |

### Files, storage and exports
One review by an agent that had not written them, with files made byte by byte, in Node and in Chromium. Nothing critical or high. All seven proven defects are fixed.

| Finding | Fix | Test |
|---|---|---|
| A stretch taken out of a long compressed file could have single samples of silence where its blocks meet, heard as crackle, when it began exactly between two samples | Places are worked out in whole samples | `export` |
| A project file chosen under "Import sounds" replaced a project that could not be saved, without a question | Whoever opens a file is asked in that case, wherever it was chosen, and after it was read | unit |
| Import took recordings that the instruments of a tablet, or of a phone at high rates, then refused to play | One limit for both | unit |
| A MIDI file of 0.9 MB, made for it, held the page up for 20 seconds | Notes are counted as they begin | unit |
| A WAV file of empty parts kept the reader busy until its time ran out | More than 4096 parts are refused | unit |
| An exported MP3 that was imported again was up to one block too long, so it no longer looped cleanly | What fills its last block is left out, as the file says | unit, `export` |
| Keeping a long export as a recording held the page up for about a second | The worker does it | unit |

Two suspicions were closed as well: a small ZIP file that unpacks to hundreds of megabytes of silence is refused, and deleting a project no longer deletes audio imported before 2.3 while another tab is open that may still play it.

### Recording, Undo, MIDI in and older projects
One review by an agent that had not written them: reading, 97 random walks of up to 250 actions with the store checked after each, and a real page. Undo, seats, scenes, note numbers and files held in all walks, and the twelve songs of 2.2.1 opened and went back unchanged. Twelve findings and one suspicion, all fixed, each with a unit test that failed before.

| Finding | Fix |
|---|---|
| With "Replace with mine" and "Only what I play", notes just recorded were silent until Stop | A new note never takes the number of one that is left out |
| Recording went on when Undo or "Play song" made the scenes play, and after a song had ended | It ends there, and says so |
| After moving to a shorter pattern the step grid showed a page that pattern does not have; a 3D step button then wrote a note nobody hears | The page belongs to the open pattern |
| Legato chords with common keys were recorded with wrong lengths | A note belongs to the press that began it, and ends when it is struck again |
| Undo of a knob on B put A back into the middle of its glide | Steps that caught a glide on its way are brought to its end |
| A key pressed as Record lit up was written where the last song had stopped | A song that was just started is at its beginning until the engine reports |
| A pattern lost its name when it was doubled or filled from the library | It keeps it |
| Choosing a sample while recording wrote automation that no list showed | It is not written |
| "Only this instrument" stayed with the first one when another was chosen | It goes along |
| The pitch stayed bent when its MIDI device was given up | It comes back |
| "Save a copy" and Save made an extra project when only another tab had changed it | What was not changed here is not written |
| Long notes of a MIDI file were cut without a word | The notice says so |

### Interface, phones and accessibility
One review by an agent that had not written them, in Chromium at seven sizes, in all five skins, with axe-core, keys and touch. Nothing critical or high, and no error in any page. Five medium and ten low findings and one of its suspicions, all fixed.

| Finding | Fix |
|---|---|
| The keyboard lost its place when the pressed control went away or was switched off, in Samples, the editor and the microphone | It goes to the same control, or to the nearest one left in that window |
| On phones, a long name hid the warning that a sound would be replaced | Only the name is shortened |
| On phones, nobody was told that a kit holds 92 recordings | The bar says "first 92 of 96" |
| Undo of the step that brought a recording in left no Redo in the editor | Undo and Redo stay on that page |
| Tab left the open menu for controls hidden under it | It goes round inside |
| The bar of an import of several files jumped between empty and full | It goes once through all of them |
| A long layout name pushed buttons out of the Panels window | The name is shortened |
| "Saved" had too little contrast on phones in the skin Signal | It is lighter |
| "Use instead" was called something else for voice control, and was offered for the recording in use | Its name begins with these words, and it is left out there |
| Samples had other names in Export, and no entry in the menu | One name, and an entry |
| "By the beat" ran past the edge of small windows | The row wraps |
| A take that waited opened the editor's microphone page without a reason | The page says why |
| Some targets for fingers were under 44 px | They are 44 px, but for the steps on phones (37 x 40) and the octave buttons in Shape and Patch (40 wide), which would cost notes and keys |
| A project without a name left an empty button | It says "Untitled" |
| Two facts of a sample were read as one word, and Shape on phones skipped a heading | Both are separate, and the heading is there |
| "Too loud" at the microphone was not announced | It is, at most every six seconds |

Left as they are: Escape in the name field of a sample drops the typed name and closes the library, and on phones a notice covers the tabs of Sequence for 4.5 seconds.

Not looked at: a real screen reader, a real phone, enlarging only the text.

## Before v2.2.0
Two reviews of the finished touch and layout work: one read the code, the other used the app in Chromium with an emulated finger at phone, tablet and desktop sizes. Neither had a real phone.

### Code
| Finding | Fix | Test |
|---|---|---|
| High. Two fingers on plus or minus left a row of steps that nothing ended | The first finger counts, and only its own end stops it | `touch-hands` |
| High. Looking at the value field without typing put the old value back after the next step | Only what was typed is applied | `touch-hands` |
| A typed value was lost when the next press was outside the panel or on another knob | It is applied first; Escape drops it | `touch-hands` |
| "2.4" typed for a cutoff became 20 Hz, and a phone's number pad has no k | Read as kilohertz where hertz cannot be meant | `values` |
| A macro set to its own value added a step to Undo and cleared Redo | Nothing happens | `gesture` |
| A 3D view closed with a finger on a knob left its value on the screen | The turn ends with the view | |
| The panel for a knob neither took nor returned the focus | It does both | |
| The step grid could be left without a place for Tab, or open on the wrong half | Both reset with the part and the pattern | |
| The end of a second finger could end the turn of the first; a turn could go on in another part | Each turn belongs to one finger and one part | |
| A key held while the sound failed to start stayed lit with Hold | It is let go | `input` |

### Use, layout and accessibility
| Finding | Fix | Test |
|---|---|---|
| A tablet on its side could only play the small keys of the 3D instrument | A keyboard in Perform, Shape and Patch, and one bar above it | `touch-hands` |
| The piano roll moved 240 pixels when a note was selected | It stays under the finger. While testing this, WebKit was found to throw the roll to its highest notes at the first touch, already in v2.1.0; corrected | `touch-hands` |
| Velocity bars did not line up with their notes | Same width as the grid | `touch-hands` |
| Chord and Key could not be reached with the phone on its side | The panel ends where the view begins | `touch-hands` |
| The lowest pads were behind the bottom bar | Four rows fit upright, two rows of eight sideways | `touch-hands` |
| The line about the cable in hand scrolled away | It stays at the top | `touch-hands` |
| No way to select several notes with a finger | **Select several** | `touch-hands` |
| Some menus in Shape showed no value | The name stands above the menu | `touch-hands` |
| No Record, metronome or tempo in Perform at 320 by 568 | Under **More** | `touch-hands` |
| Help gave touch users the instructions for a mouse | Their own, with the computer keys folded away | |
| 460 presses of Tab to pass the list of sounds | One stop | `hands` |
| Sequence was eleven screens long on a phone | Five sections, with the transport in view when the phone is upright | `touch` |
| Messages covered the keys | They lie over the wave | `touch-hands` |
| No octave control in Shape and Patch on a phone | At the ends of the keyboard | `touch-hands` |
| Cut-off texts, faint icons in Graphite, no sounds in view when the list opens sideways, narrow buttons | Corrected. On phones narrower than 420 pixels the arrow beside the metronome is 32 pixels wide, not 44 | |

Left as they are: Shift makes a drag finer but arrow keys coarser, and **Mix** in the reverb module is called **Reverb mix** among the four quick knobs, where its module is not in sight.

## Before v2.1.0
Four reviews: one of the sound fixes as soon as they were written, and three of the finished version (sound and saving; the journeys of a newcomer in a browser on four screen sizes; 3D, licences and texts).

### Sound, state and saving
Read, and every finding but two shown with a small program or in a browser before it was fixed.

| Finding | Fix | Test |
|---|---|---|
| High. A glide to a snapshot filled the history of Undo and pushed older steps out; so did pressure on the keys while recording | A glide is one step, and gestures that overlap fold together | `launch` |
| High. While recording, a key pressed a little early for a waiting pattern was written into the old one, and could silence a note of the new one | It goes into the pattern that takes over | `launch`, `cue` |
| High. A cable plugged in during a glide vanished | The glide ends there and the cable stays | `launch` |
| High. A project file with an unknown control on the pad emptied the page for good | Such a control is left out. If the page ever cannot be drawn, it offers the project as a file and an empty one to go on with | `live`, `work` |
| **From its first step** came in in the middle of short patterns | It waits for the pattern's own start | `launch` |
| Step input piled up at the end of a pattern on fine grids, and ignored how hard a key was struck | Goes round; strength is kept | `phrase`, `work` |
| A snapshot in one part stranded the glide of another | Each part has its own | `launch` |
| A switch pressed while recording worked for one step; a variation of the sound was recorded as 29 lanes | It holds to the end of the pattern; variations are not recorded | `launch` |
| **Write this row** could make a pattern with more notes than can be opened | Refused with a message | |
| Opening a project with a key still down could shorten a note in it | The key is forgotten | `launch` |
| Bringing the same sounds in again made copies | Found under the number they were given | `library` |
| A glide outlived Panic; a waiting pattern outlived **At once** and a restart; choosing the open pattern deleted Redo; snapshots were sent to the sound engine for nothing | Fixed | `launch` |

### Journeys of a newcomer
Done in a browser at four screen sizes, with the mouse, the keyboard and a finger. One of the 20 findings was an effect of the test tool; the others were real.

| Finding | Fix | Test |
|---|---|---|
| On a tablet or a small window the volume and mute were missing, and a muted page did not say so | Mute is always there, the slider from 1121 pixels on, and **Sound check** says when the speakers are muted | `screen` |
| While fixing that: at 905 pixels Redo and the hand were pushed off the edge, and near 1121 the project had no name | The name of the instrument gives way first | `screen` |
| Choosing a chord made the page jump, and its voicing had no name | Both are in a small panel beside **Chord** | `screen` |
| The transport moved whenever a project was saved, and "Saved" was never shown | The word has its own place | |
| Every third new cable was charcoal on a black diagram | Lighter in the diagram, and never chosen by itself | `store` |
| Modules had one name on the panel and another in the lists | One name each | |
| **Add row** did nothing until a note was chosen | It adds the next note above | |
| Phrases replaced the sound of a part while the text said nothing is replaced | The sound stays if the part has music, and the text says what changes | `work` |
| Words of developers in help texts and in the sound check | Rewritten as what one hears; measurements are under **Technical details** | |
| On a phone **More** pushed the keys away and did not say how to close it | It opens above the keys and becomes **Less** | `touch` |
| Sideways on a phone the 3D instrument could not be reached, and Sequence had its transport after the notes | In the menu; the transport comes first | `touch` |
| The keyboard lost its place when the sound strip left, after the last Undo and after some dialogs | It goes to the nearest place that makes sense | `screen` in part |
| A new song opened Sequence scrolled down | It starts at the top | `screen` |
| The lesson about a cable showed the input but not where the cable starts | First the output, then the input | `touch` |
| Fields of dialogs touched each other, and long dialogs lost their title and way out | Even spacing, and a title that stays | |

### 3D, licences and texts
Read against the code, the model and the pictures. Licences, notices, counts and dimensions agreed; no private path or address was found.

| Finding | Fix | Test |
|---|---|---|
| The help for "no sound" led to the speaker, which is the mute button now | It names **I hear nothing** in the menu | |
| **Whole instrument** cut off the instrument when it was taken apart; a layer shown alone slid out of the picture, or the camera flew to hidden parts | The camera frames what is shown | seen on a graphics card |
| The output meter on the panel lit 4 to 10 dB below its printed marks | Lamps follow the marks | `spec` |
| **Key velocity** and "louder nearer their front edge" did nothing on the 3D keys | They count there too | |
| The guide said 16 to 64 steps, and that choosing a sound is always silent | 4 to 64, and unless previews are switched on | |
| What 2.0.0 leaves out of a project of this version was listed in part | Listed in full | |
| The lettering font called all of SYNTH-01 MIT | It speaks for itself only | |
| Four pictures showed an older interface; the renders showed two settings that contradicted their display | Taken and rendered again | |

## Before v2.0.0 (MK II)
Two reviewers read the new code: one the sound start, sequencer, exports and stored data, the other the interface and its accessibility. Both worked by reading, without running it.
Their 40 findings were fixed. Those with a test name are repeated by that test; the others have no test of their own.

### Sound start, sequencer and data
| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | Critical. **Tie** could store a note a hair too short, and the project would not open again | The shortest length is kept everywhere, and damaged rows are mended when opened | `phrase`, `saving` |
| 2 | High. On iOS before 16.4, a first press on a key left the silent switch in charge | The media route is asked for again on every gesture | `life` |
| 3 | A recording stopped without a word when the sound engine was replaced | The take is ended, kept and announced | `host` |
| 4 | An export was called silent although automation opens its level | The check reads automation too, and knows that a filter can sound by itself | `audible` |
| 5 | Quantize moved notes hidden behind the end of a shortened pattern | Hidden notes are left alone | |
| 6 | Changing part during a drag overwrote notes in the other part | The drag ends | |
| 7 | Undo after **Save a copy** gave the copy its old name | The name is changed in the history as well | `saving` |
| 8 | Paste used a cursor from another pattern | The cursor stays inside, and a message says when nothing fits | |
| 9 | Reverse and repeats were out of time on triplets | One rule for the space a note fills | `phrase`, `notes` |
| 10 to 13 | Old song position after a restart, chords flattened at the edge, imported MIDI files not stored, a full pattern reported as success | Fixed | `phrase` in part |

### Interface and accessibility
| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | High. The 3D panel in Patch was never drawn on a phone | It has its own camera position | `stage` |
| 2, 3, 10, 20, 23 | Hover, faint text, weak outlines and focus rings hid the state of controls | New colours, measured for contrast | `access` |
| 4, 8, 13 | Little room on a phone held sideways, and focus behind fixed bars | Bars scroll with the page there | `touch`, `hands` |
| 5, 12, 14 | Scrolling with a finger changed the filter, the volume, or got stuck on 3D | A finger must move sideways first | `touch` |
| 6, 9, 17 | Dials: arrow keys that did nothing, Escape that applied a value, names spoken differently from what is written | Fixed | `hands` |
| 7 | **Hold** did nothing on the 3D keys | Hold belongs to the engine now and works for every kind of key | `input` |
| 11, 15, 22 | Keyboard focus or cursor lost after undo, after pressing a button that disappears, or in a shortened pattern | Focus goes to the nearest place that makes sense | `hands` |
| 16, 27 | The phone's 3D view was no dialog, and messages could go unspoken | A real dialog with its own announcements | `touch`, `hands` |
| 18, 19, 21, 24 to 26 | Hidden state of Assign, dead controls in low windows, reduced motion, help text for phones, needless redrawing, an error during a cable drag | Fixed | |

### Second round
Two more reviewers, who had not seen the project before, read everything written after the first round and judged the finished pictures at five screen sizes.

| Finding | Fix | Test |
|---|---|---|
| High. The new offset filter kept a bad number for ever: one damaged sample would have silenced all four parts while the page said the sound was on | The bad block is dropped, and imported audio is cleaned | `sound` |
| A preview shared its projects with the release, and the older version would have dropped what it does not know | The preview has a store of its own | |
| Closing the case in Patch aimed the camera at the raised panel | It is aimed again once the case is closed | |
| A mistyped tag could have published a test build as a release | Only `v1.2.3` and `v1.2.3-preview.1` are accepted, one at a time. The first fix still let tags such as `v2.0` through; the release review found that | |
| Patch on a phone began as an unexplained tangle, and cables ended behind modules | The explanation comes first, and cables show through | `touch` |
| Play and the current view looked the same, and the first visit left hardly any keys on a phone | Different marks; the keys keep their room | `touch` |
| Empty beats looked like notes, the playhead was hard to see, the mixer stood before the music, camera buttons covered the display | Changed | |

The visual reviewer gave 27 of 40 points on the Impeccable scale before these changes; it was not scored again.

### Release review
Another new reviewer read everything changed after the second round and checked the public texts against the code. No defect in the sound, storage, camera or interface code. Fixed: tags that were neither a release nor a preview could still publish;
previews would have stopped working after 2.0.0; the changelog called the effect on iPhones certain, although no real iPhone has confirmed it; the test exception for Firefox was wider than its description; one test depended on the speed of the machine;
the flat panel hid its keys on a desktop until it was scrolled; six small errors in the guide, the architecture page and the README.

### Found by the tests themselves
- 12 of 60 sounds with random extreme settings carried a constant offset, up to 88% of full scale. A 5 Hz filter before the limiter removes it (`tests/dsp/extremes.test.ts`).
- In WebKit, the display could grow without end, because its canvas set the size of the box that sets the size of the canvas.
- A close-up of a small module never ended: the nearest distance of the camera kept it short of its goal, so the picture was redrawn for ever (`stage`).
- The same could still happen at the nearest distance itself, in about one place out of seven: the camera controls round the distance and report a new zoom with every frame. A test that failed in two of many runs showed it (`orbit`).
- The new lettering on the 3D instrument stood on the shadows of the old one, because the model was rebuilt without baking them again.
- A module chosen while the case was closing was aimed at where the panel had been (`stage`).
- A change in the last second before a reload could be lost, because the database needs longer than a page has left. It is written down in one step now (`saving`, `play`).
- About twenty new sounds were 9 to 24 dB quieter than the rest, and one leaned to one side. They were reworked and measured again.

# Before v1.0.0

In the first round four reviewers examined a frozen copy, without the author's notes: sound engine, UX and accessibility,
engineering, and industrial design with 3D. Nobody has listened to the sound: every statement about audio comes from measurement.

Status: **done** = fixed and exercised by a test or a check in a browser. **coded** = changed, no test of its own yet. **open** = not started.

## Sound engine
Every finding was first reproduced by a test that failed on the old code; the tests are in `tests/dsp/notes.test.ts` and `sound.test.ts`.
"After" values come from the reviewer's own scripts run on the fixed engine.

| # | Finding | Cause and fix | Before | After |
|---|---|---|---|---|
| 1 | Blocker. Notes hang in Mono and Unison | A note-off on the sample of a retrigger was undone one sample later. It now cancels the pending retrigger | -20 dBFS for ever | silent, no voice left |
| 2 | Blocker. Looping songs lose their first beat, and notes over the end hang | The block crossing the song end stopped at the end. It now plays both sides, and pending note-offs move with the position | first beat in 1 of 60 passes at 73.7 BPM | 60 of 60, at seven tempi and three lengths |
| 3 | A pattern export plays one extra note | Playback now stops at the exact sample | extra note at -18 to -30 dBFS | silent after the end |
| 4 | Changing VOICES with keys held leaves voices stuck | Old voices are let go and held keys start again in the new mode | -15 to -17 dBFS | silent |
| 5 | Reverb MIX lowers the dry sound while off | The dry cut follows the send | -12.0 dB | 0.0 dB |
| 6 | FM on saw, pulse and OSC B is noisy | The modulation peak is held between blocks, so the wave table no longer switches | -25 dB | -66 dB or lower, mostly -88 |
| 7 | FM leaves a DC offset | A 5 Hz DC blocker before the amplifier | -4.4 dB | -53 dB |
| 8 | A velocity change clicks | Per-voice velocity gain follows in 1.5 ms | 65% of peak | 0.8% |
| 9 | Single notes sit right of centre | Centred with one voice; sides alternate in Poly | +2.1 dB always | 0, or alternating |
| 10 | Stepped switches click | The new shape starts where the old one was heading and the difference fades in 2 ms | up to 109% | 1.4% |
| 11 | Glide time wrong, chords glide one voice | True 99% time; one start pitch per moment. Preset values were converted | 0.28 to 2.8 times the dial | 1.00 to 1.02 times |
| 12 | Cable amounts and mod wheel step | Both ramp over 8 ms | 67% | 0.1% |
| 13 | Filter DRIVE and hard sync alias | Antiderivative clipping; a 16-sample band-limited corner for value and slope | drive C5 -30 dB, sync C7 -21 dB | -43 dB, -44 to -50 dB |
| 14 | Retriggering a sample clicks | The cut-off sound fades over 2 ms | 32% | 1.3% |
| 15 | One-bar echo halves at slow tempi | A 6.1 s delay line | 2.0 s at 60 BPM | 4.0 s |

Found while fixing: more than 24 note events in one block were dropped, a note lifted and struck on one sample stayed silent, a tremolo could end a long
release early, the DRIVE knob thumped in silence, and one bad number in an audio file would have stayed in the echo. All are fixed and tested.

Still true: full filter drive on C7 leaves off-pitch energy at -38 dB, the DRIVE effect at full on C8 at -27 dB.

## UX and accessibility
| # | Finding | Status |
|---|---|---|
| 1 | Space did nothing on focused switches | done, `e2e/screen.spec.ts` |
| 2 | Messages were hidden behind an open dialog | done, `e2e/screen.spec.ts` |
| 3 | Step rows vanished while writing a beat | done, `e2e/screen.spec.ts` |
| 4 | Swing, bend and mod wheel existed only in 3D | done |
| 5 | On a phone held sideways the 3D view traps scrolling | done, `e2e/touch.spec.ts`: a finger scrolls past the picture, and still turns controls |
| 6 | Piano roll and automation fought touch scrolling | done, `e2e/touch.spec.ts` |
| 7 | The page was wider than a phone, with 44 px touch buttons | done, `e2e/touch.spec.ts` |
| 8 | Sliders were invisible in forced colours | done, `e2e/screen.spec.ts` (Chromium) |
| 9 | Focus went behind the bottom bar | done, `e2e/hands.spec.ts`: 70 tab stops at two window sizes |
| 10 | Arrow keys in the cable list plugged cables in | done |
| 11 | No Play button in reach in Studio on a phone | done |
| 12 | Focus was lost after many actions | done, `e2e/hands.spec.ts` |
| 13 | Deleting a saved sound was instant | done, `e2e/screen.spec.ts` |
| 14 | The flat panel has no display | done, `e2e/screen.spec.ts` |
| 15, 17, 19, 20 | Scene moves, spoken note moves, "Saving" chatter, faint empty steps | done; spoken note moves tested in `e2e/hands.spec.ts` |
| 16 | Shortcuts inconsistent and undocumented | done, `e2e/hands.spec.ts` presses every shortcut in Help |
| 18 | Explanations only on hover | done |

## Engineering
All twenty findings are done. Held notes, start-up, keyboard release, MIDI devices and pedal are tested in `tests/unit/input.test.ts`; random edits, undo and
cable rules in `tests/unit/edits.test.ts`; the order of saves, failed saves and a second tab in `tests/unit/saving.test.ts`; the first touch in `e2e/touch.spec.ts`.

Found while writing those tests, and fixed:
- a press and release within one audio block cancelled each other, so quick taps and screen readers played nothing. A note played by hand now lasts at least 40 ms;
- sliding over keys before the sound had started left notes hanging;
- notes moved as a group in the piano roll were squeezed together at the pattern's edge.

## Industrial design and 3D
| # | Finding | Fix | Status |
|---|---|---|---|
| 1 | Blocker. Cables pass through the keyboard, and fold sharply at the lower plug | New `src/three/route.ts`: a lead passes over the controls, other plugs and earlier leads, and stays above the panel's lower edge. `tests/unit/cable.test.ts` checks every possible connection (904 then, 889 now) against the keys, deck, cheeks, controls and display at three slacks, plus crowded panels and every preset. The same check on the old curve found 135 of 904 at rest hitting the keyboard (116) or deck controls (19). The arch is raised from its two ends to clear what lies below, short leads lie underneath, and each lead picks the side it hangs on. With 8, 16 or 24 random leads: no bend under 8 mm on runs over 60 mm (1.7 mm before), no kinks, no leads through each other. A lead pushed aside glides to its new place. Dense patches viewed from three angles on a real GPU | done |
| 2 | Shadows stay behind when a control moves | `stage.ts` `tick()` redraws the shadow map whenever a part has moved | done, seen on a real GPU |
| 3 | Output jacks look blocked by their printed disc | Blender `layout.py` line 97: a ring with inner radius about 3.0; check the clearance code | done in the rebuild, seen in renders and in the browser on a real GPU |
| 4 | In Inside the floor cuts the case | `model.ts` `explode()`: chassis stays at 0, every other layer 0.06 higher, `keys` forward as far as `deck`; check the shadow camera | done, seen on a real GPU |
| 5 | Light too yellow, hard and flat | Neutral, cooler light, a brighter front card, softer blacks and a contact shadow. AgX was tried and turned the orange pink | done. The browser now uses Blender's own view transform (`src/three/tone.ts`), fitted and compared with the renders |
| 6 | Small labels break up at scale 1 | Draw at 1.5x or more on hardware graphics; mipmaps and anisotropy on the display; tighter opening view | done |
| 7 | From a low angle keys do nothing or select the panel | Keys are picked as solid boxes, before the panel; nothing answers through the back | done, `tests/unit/pick.test.ts` |
| 8 | Saw-tooth ring round knobs | Blender `parts.py`: skirt inward to 4.5, and 9.0 on the large knob | done in the rebuild, seen in renders and in the browser on a real GPU |
| 9 | The display is nearly empty | One drawing, `src/ui/display.ts`, for the 3D and flat displays | done |
| 10 | The enclosure is hollow | Backs for vents and sockets, tray to the wall, screw rails, keybed posts, wheel bracket, mains and audio cables | done in the rebuild, seen in renders and in the browser on a real GPU |
| 11 | Step and deck buttons spring back while held | Release in `up()`, 110 ms minimum | done, seen on a real GPU |
| 12 | Front deck screws cut by the fold | Blender `spec.py` `DECK_SCREWS`: y of 7.5 or more | done in the rebuild, seen in renders and in the browser on a real GPU |
| 13 | The wheel marker vanishes at full travel | `model.ts` `place()`: 0.62 to 0.5 | done, seen at both ends on a real GPU |
| 14 | Bright slivers beside black keys | Darken the hinge rail and springs after finding the cause | done in the rebuild, seen in renders and in the browser on a real GPU |
| 15 | The rear cannot be viewed | A "Rear" camera button; keep the camera above the floor | done, seen on a real GPU |
| 16 | Paint grain stretched on the front edge (found by the owner) | The folded edge gets its own unrolled patch in the texture atlas | done, seen in the renders and in the browser |

The reviewer found no copied product, from memory rather than a search, but noted that the name is close to the Roland SH-01. A name search followed: [NAME.md](NAME.md).

# Final round
Four new reviewers examined a frozen copy of the release candidate: sound, sequencer and patching; interface, phones and accessibility; design, model and 3D;
security, licences, release and performance. They found one blocker, in the release set-up, and 16 major problems. All are fixed except where the table says otherwise.

## Sound, sequencer and patching
Every fix has a test in `tests/dsp/groove.test.ts` or `tests/unit/recording.test.ts`. Run against the old code, 18 of its first 19 tests fail; the other one checks straight time.

| # | Finding | Fix |
|---|---|---|
| 1 | Major. A loop made only of effects howled at full level, even after "Stop all sound" | Such a loop is refused, however it is closed |
| 2 | Major. A drawn fade-out jumped back up after the last step | Automated controls stay where the song left them until something is played; a glide holds at the end |
| 3 | Major. A ramp LFO on the amplifier clicked on every beat, in the sound Tide table and the song Night Bus | Edges of ramps, squares and random steps are rounded over 1.5 ms |
| 4 | Major. The arpeggiator ignored swing | It shares the sequencer's swung grid |
| 5 | A legal cable could vanish on reload | Patches are judged whole, not cable by cable |
| 6 | An LFO in tempo sync ignored its RATE jack while playing | fixed |
| 7 | MIDI files ignored probability, muting and the engine's note ends | The file has the notes the engine plays, checked for all three songs |
| 8 | Recording added swing twice | Taken out while recording |
| 9 | A note recorded a little early sounded twice | The sequencer leaves it out that once |
| 10 | Quick taps could miss the arpeggiator | A tap gets the next step |
| 11 | White noise was 3 dB quieter in 96 kHz exports | fixed |
| 12 | The sound Closed loop leaned to the right | Smaller room; all sounds are within 3 dB of the middle on their suggested notes |
| 13 | A second Play made other random choices than an export | Chance and modulation start over with the song |
| note | A source patched past the amplifier sounds until stopped | Normal for a modular; explained in the user guide |

## Interface, phones and accessibility
Tested in `e2e/hands.spec.ts` and `e2e/touch.spec.ts`.

| Finding | Fix |
|---|---|
| Major. Scrolling with a finger on a slider or the automation lane changed the sound | A touch counts only once it moves sideways or lifts |
| Major. After a click on a button, Space pressed that button again instead of playing | Space plays until the keyboard is used to move |
| Major. Pressing a dialog's scrollbar closed it | Only a press outside closes it |
| Major. Drawing a note moved the piano roll away under the pointer | The page scrolls along, and Clear keeps the rows |
| Major. The keys on the screen ignored the octave | They follow it |
| Major. The flat panel had no cable dragging | Added; two presses still work |
| Ten smaller ones: repeated messages not spoken, faint borders, lost focus after Clear, menus keeping the letter keys, forced colours in the lane, small touch targets and others | done |
| An empty project exports a silent file without a warning | Not changed |

## Design, model and 3D
Tested in `e2e/stage.spec.ts`.

| Finding | Fix |
|---|---|
| Major. Turning a knob slowly blurred the picture, because idle time counted as slowness | Only frames that follow one another count. If fewer pixels do not help, as on a 30 Hz screen, sharpness returns |
| Major. The instrument vanished while the window was resized | Drawn at once after every change of size |
| Major. The case's inner rear wall was black | 4,052 vertices moved to a clean white spot of the occlusion texture |
| Cable colours contradicted the design document | Document corrected: colours take turns so that leads can be followed |
| Coarser shadows after a visit to Inside; plugs tinted unlike the renders; idle redraws of the display; stage kept after a lost graphics context | done |

## Security, licences, release and performance
| Finding | Fix |
|---|---|
| Blocker. GitHub's default rules would refuse to publish from a tag | A rule for `v*` tags, set up before the first tag |
| Major. Dexie's NOTICE was missing | Included in `third-party-notices.txt` |
| Major. "Nothing is allocated while it runs" was false: 12 to 41 MB of short-lived memory per second of audio | One source removed and the claim withdrawn. No dropout was traced to it |
| Damaged stored settings or sounds blanked the app; looking at Projects saved a copy from a stale tab; replaced audio was never deleted | done, tested |
| Full storage was reported as a bad audio file | done, not tested |
| A recording was lost if the engine crashed | What was recorded until then can be saved, tested in `tests/unit/host.test.ts` |
| 121 kB of unused code was downloaded | done |
| Two notes with one number, or a number at its limit, made a project that would not open again | Renumbered when a file is opened, tested |
| Public commits would have carried a private e-mail address | A GitHub noreply address is used |
| The Blender file names an unfamiliar picture | Nothing to fix: the name is part of Blender's own factory settings |

Found by the first test runs on GitHub's machines, and fixed: after deleting a project or sound, keyboard focus could land on a button that was just disappearing;
and when Firefox refused WebGL for a moment, the app gave up on 3D at once instead of asking again;
and a control turned back to zero could be stored as minus zero, which a saved file cannot hold. It sounded the same, but the random-edit tests now wait for their result, so such a case fails by name.

Checked and found good: no secrets or private paths in public files, no requests to other hosts, hostile project files are refused, all bundled packages are credited,
116 random playing sessions without a hanging note, 704 random patches without a runaway level.
