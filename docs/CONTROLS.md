# Controls

Made from `src/spec/instrument.ts` by `scripts/write-controls.ts`. The sound engine, the 3D instrument, the flat drawing, Shape, automation and MIDI all read the same list, so a control has one value everywhere.
In the 3D model a control is the node `ctl:<id>`, with its shaft at the given place in millimetres from the lower-left corner of the panel. Double-press or Delete brings back the default.

## Oscillator A
The classic waves, from sine to pulse. Other modules can shake its pitch or its width, and a sub plays along below.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `oscA.wave` | Waveform | selector | Sine, Triangle, Saw, Pulse | Saw | 78.1, 103 | Sine, triangle, saw or pulse. |
| `oscA.octave` | Octave | selector | -2, -1, 0, +1, +2 | 0 | 103.1, 103 | Shifts the oscillator by whole octaves. |
| `oscA.tune` | Tune | knob | -12 st to +12 st | 0 st | 128.1, 103 | Transposes in semitones. |
| `oscA.fine` | Fine tune | knob | -50.0 ct to +50.0 ct | 0.0 ct | 153.1, 103 | Detunes in cents. |
| `oscA.width` | Pulse width | knob | 5% to 95% | 50% | 78.1, 79.7 | Duty cycle of the pulse wave. |
| `oscA.pwm` | Pulse-width modulation | knob | 0% to 100% | 0% | 103.1, 79.7 | How far the PWM input moves the width. |
| `oscA.fm` | FM index | knob | 0% to 100% | 0% | 128.1, 79.7 | Depth of linear through-zero FM. |
| `oscA.sub` | Sub octave | selector | -1 Sine, -1 Square, -2 Square | -1 Sine | 153.1, 79.7 | Shape and depth of the sub oscillator. |

- In `oscA.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `oscA.fm`: audio, wired from `oscB.out` until a cable is plugged in
- In `oscA.pwm`: cv, wired from `lfo1.out` until a cable is plugged in
- In `oscA.sync`: audio
- Out `oscA.sub`: audio
- Out `oscA.out`: audio

## Oscillator B
Moves through a row of related waves, from plain to rich.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `oscB.table` | Wavetable | selector | Prism, Vowel, Reed, Glass, Alloy, Drawbar | Prism | 187.7, 103 | The family of spectra. |
| `oscB.octave` | Octave | selector | -2, -1, 0, +1, +2 | 0 | 212.7, 103 | Shifts the oscillator by whole octaves. |
| `oscB.tune` | Tune | knob | -12 st to +12 st | 0 st | 237.7, 103 | Transposes in semitones. |
| `oscB.fine` | Fine tune | knob | -50.0 ct to +50.0 ct | +6.0 ct | 262.7, 103 | Detunes in cents. |
| `oscB.position` | Scan position | knob | 0% to 100% | 30% | 187.7, 79.7 | Position in the wavetable. |
| `oscB.scan` | Scan modulation | knob | -100% to 100% | 0% | 212.7, 79.7 | How far the scan input moves the position. |
| `oscB.fm` | FM index | knob | 0% to 100% | 0% | 237.7, 79.7 | Depth of linear through-zero FM. |
| `oscB.sync` | Sync to A | switch | Off, On | Off | 262.7, 79.7 | Restarts B on every cycle of A. |

- In `oscB.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `oscB.fm`: audio
- In `oscB.scan`: cv, wired from `lfo2.out` until a cable is plugged in
- Out `oscB.out`: audio

## Noise
Three colours of noise, and a sample-and-hold that keeps one value until the next trigger.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `noise.color` | Noise colour | selector | White, Pink, Brown | Pink | 298.8, 103 | White is bright, pink is even, brown is deep. |
| `noise.slew` | Hold slew | knob | 0% to 100% | 0% | 298.8, 79.7 | Smooths the steps of the sample-and-hold. |

- In `noise.in`: cv, wired from `noise.out` until a cable is plugged in
- In `noise.trig`: gate, wired from `control.clock` until a cable is plugged in
- Out `noise.hold`: cv
- Out `noise.out`: audio

## Sampler
Plays a built-in sample or an audio file from your device.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `sampler.sample` | Sample | selector | Felt, Choir, Bottle, Tape, Kit, User | Felt | 335.4, 103 | The sound held in memory. The grain cloud shares it. |
| `sampler.tune` | Tune | knob | -24 st to +24 st | 0 st | 385.4, 103 | Transposes in semitones. |
| `sampler.mode` | Play mode | selector | Once, Loop, Ping-pong, Reverse | Once | 360.4, 103 | How the sample plays. |
| `sampler.start` | Start | knob | 0% to 99% | 0% | 335.4, 79.7 | Where playback begins. |
| `sampler.length` | Length | knob | 1% to 100% | 100% | 360.4, 79.7 | How much of the sample is used. |
| `sampler.level` | Level | knob | 0% to 100% | 80% | 385.4, 79.7 | Output level before the mixer. |

- In `sampler.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `sampler.gate`: gate, wired from `control.gate` until a cable is plugged in
- In `sampler.start`: cv
- Out `sampler.out`: audio

## Grains
Breaks the sample into many small grains that overlap.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `grains.position` | Position | knob | 0% to 100% | 25% | 421, 103 | Where grains are read from. |
| `grains.size` | Grain size | knob | 10 ms to 500 ms | 120 ms | 446, 103 | Length of each grain. |
| `grains.density` | Density | knob | 1.0 /s to 60 /s | 18 /s | 471, 103 | Grains started per second. |
| `grains.spray` | Spray | knob | 0% to 100% | 20% | 421, 79.7 | Random spread of the read position. |
| `grains.tune` | Tune | knob | -24 st to +24 st | 0 st | 471, 79.7 | Transposes grains in semitones. |
| `grains.scatter` | Pitch scatter | knob | 0% to 100% | 0% | 446, 79.7 | Random detune, up to an octave each way. |

- In `grains.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `grains.position`: cv
- Out `grains.out`: audio

## Mixer
Balances the six sound sources before the filter.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `mixer.a` | Oscillator A level | fader | 0% to 100% | 75% | 507.8, 92.6 | Level of oscillator A. |
| `mixer.b` | Oscillator B level | fader | 0% to 100% | 0% | 529.8, 92.6 | Level of oscillator B. |
| `mixer.sub` | Sub level | fader | 0% to 100% | 0% | 551.8, 92.6 | Level of the sub oscillator. |
| `mixer.noise` | Noise level | fader | 0% to 100% | 0% | 573.8, 92.6 | Level of the noise source. |
| `mixer.sampler` | Sampler level | fader | 0% to 100% | 0% | 595.8, 92.6 | Level of the sampler. |
| `mixer.grains` | Grains level | fader | 0% to 100% | 0% | 617.8, 92.6 | Level of the grain cloud. |

- In `mixer.a`: audio, wired from `oscA.out` until a cable is plugged in
- In `mixer.b`: audio, wired from `oscB.out` until a cable is plugged in
- In `mixer.sub`: audio, wired from `oscA.sub` until a cable is plugged in
- In `mixer.noise`: audio, wired from `noise.out` until a cable is plugged in
- In `mixer.sampler`: audio, wired from `sampler.out` until a cable is plugged in
- In `mixer.grains`: audio, wired from `grains.out` until a cable is plugged in
- Out `mixer.out`: audio

## Filter
Takes the high or the low part of the tone away. With a lot of resonance it sings on its own.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `filter.cutoff` | Cutoff | large knob | 20 Hz to 18.0 kHz | 2.40 kHz | 27, 30.5 | The corner frequency. |
| `filter.mode` | Mode | selector | Low 24, Low 12, Band, High, Notch | Low 24 | 90, 41.4 | The filter response. |
| `filter.res` | Resonance | knob | 0% to 100% | 15% | 117, 41.4 | Emphasis at the cutoff. |
| `filter.env` | Envelope amount | knob | -100% to 100% | 30% | 61, 41.4 | How far the envelope moves the cutoff, up to six octaves. |
| `filter.track` | Key tracking | knob | 0% to 100% | 30% | 61, 18.1 | How closely the cutoff follows the keyboard. |
| `filter.drive` | Drive | knob | 0% to 100% | 10% | 117, 18.1 | Saturation inside the filter. |

- In `filter.in`: audio, wired from `mixer.out` until a cable is plugged in
- In `filter.env`: cv, wired from `env1.out` until a cable is plugged in
- In `filter.cv`: cv
- Out `filter.out`: audio

## Envelope 1
Shapes the filter by default.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `env1.attack` | Attack | fader | 1.0 ms to 8.00 s | 4.0 ms | 146.8, 31 | Time to rise from silence to full level. |
| `env1.decay` | Decay | fader | 2.0 ms to 12.00 s | 500 ms | 163.4, 31 | Time to fall from full level to sustain. |
| `env1.sustain` | Sustain | fader | 0% to 100% | 35% | 180, 31 | Level held while the key is down. |
| `env1.release` | Release | fader | 2.0 ms to 16.00 s | 350 ms | 196.6, 31 | Time to fall to silence after the key is lifted. |

- In `env1.gate`: gate, wired from `control.gate` until a cable is plugged in
- Out `env1.out`: cv

## Envelope 2
Shapes loudness by default.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `env2.attack` | Attack | fader | 1.0 ms to 8.00 s | 4.0 ms | 219, 31 | Time to rise from silence to full level. |
| `env2.decay` | Decay | fader | 2.0 ms to 12.00 s | 600 ms | 235.6, 31 | Time to fall from full level to sustain. |
| `env2.sustain` | Sustain | fader | 0% to 100% | 70% | 252.2, 31 | Level held while the key is down. |
| `env2.release` | Release | fader | 2.0 ms to 16.00 s | 300 ms | 268.8, 31 | Time to fall to silence after the key is lifted. |

- In `env2.gate`: gate, wired from `control.gate` until a cable is plugged in
- Out `env2.out`: cv

## VCA
The amplifier: how loud each voice is, and where it sits between the speakers.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `vca.level` | Level | knob | 0% to 100% | 70% | 310.8, 41.4 | Voice loudness. |
| `vca.velocity` | Velocity amount | knob | 0% to 100% | 50% | 298.3, 18.1 | How strongly velocity changes loudness. |
| `vca.spread` | Stereo spread | knob | 0% to 100% | 30% | 323.3, 18.1 | Places voices left and right. |

- In `vca.in`: audio, wired from `filter.out` until a cable is plugged in
- In `vca.cv`: cv, wired from `env2.out` until a cable is plugged in
- In `vca.am`: cv
- Out `vca.out`: audio

## LFO 1
A slow wave for vibrato, sweeps and rhythm.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `lfo1.shape` | Shape | selector | Sine, Triangle, Ramp, Square, Random | Sine | 364.9, 41.4 | The shape of the movement. |
| `lfo1.rate` | Rate | knob | 0.02 Hz to 40 Hz | 2.20 Hz | 389.9, 41.4 | Speed. In sync mode this picks a note division. |
| `lfo1.depth` | Depth | knob | 0% to 100% | 100% | 364.9, 18.1 | Output level. |
| `lfo1.sync` | Tempo sync | switch | Free, Tempo | Free | 389.9, 18.1 | Locks the rate to the sequencer tempo. |

- In `lfo1.rate`: cv
- In `lfo1.reset`: gate
- Out `lfo1.out`: cv

## LFO 2
A slow wave for vibrato, sweeps and rhythm.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `lfo2.shape` | Shape | selector | Sine, Triangle, Ramp, Square, Random | Sine | 436.5, 41.4 | The shape of the movement. |
| `lfo2.rate` | Rate | knob | 0.02 Hz to 40 Hz | 0.35 Hz | 461.5, 41.4 | Speed. In sync mode this picks a note division. |
| `lfo2.depth` | Depth | knob | 0% to 100% | 100% | 436.5, 18.1 | Output level. |
| `lfo2.sync` | Tempo sync | switch | Free, Tempo | Free | 461.5, 18.1 | Locks the rate to the sequencer tempo. |

- In `lfo2.rate`: cv
- In `lfo2.reset`: gate
- Out `lfo2.out`: cv

## Utility
Makes control signals larger or smaller, turns them over, shifts and adds them.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `util.a` | Amount A | knob | -100% to 100% | 50% | 505.1, 41.4 | Scales or inverts input A. |
| `util.b` | Amount B | knob | -100% to 100% | 50% | 530.1, 41.4 | Scales or inverts input B. |
| `util.offset` | Offset | knob | -100% to 100% | 0% | 517.6, 18.1 | A constant added to the sum. |

- In `util.a`: cv, wired from `lfo1.out` until a cable is plugged in
- In `util.b`: cv, wired from `env1.out` until a cable is plugged in
- Out `util.a`: cv
- Out `util.b`: cv
- Out `util.sum`: cv

## Control
Turns keys, sequencer and MIDI into signals the other modules can use.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `control.mode` | Voice mode | selector | Mono, Legato, Poly, Unison | Poly | 17.5, 103 | One voice, sliding legato, chords, or stacked unison. |
| `control.glide` | Glide | knob | 0.0 ms to 1.00 s | 0.0 ms | 42.5, 103 | Time to slide between notes. |
| `control.detune` | Unison detune | knob | 0% to 100% | 20% | 17.5, 79.7 | Spread of the stacked voices. |
| `control.bend` | Bend range | knob | 0 st to +12 st | +2 st | 42.5, 79.7 | Travel of the pitch wheel. |

- Out `control.pitch`: pitch
- Out `control.gate`: gate
- Out `control.velocity`: cv
- Out `control.mod`: cv
- Out `control.random`: cv
- Out `control.clock`: gate

## Arpeggiator
Plays held notes one after another in time.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `arp.on` | Arpeggiator on | button | Off, On | Off | 625.5, 55.6 | Starts the arpeggiator. |
| `arp.mode` | Order | selector | Up, Down, Up-down, Played, Random, Down-up, Chord | Up | 578.1, 41.4 | The order notes are played in. Chord strikes them together. |
| `arp.rate` | Rate | selector | 1/32, 1/16T, 1/16, 1/8T, 1/8, 1/8D, 1/4, 1/4D, 1/2, 1 bar | 1/16 | 609.1, 41.4 | Note division. |
| `arp.octaves` | Octave range | selector | 1 oct to 4 oct | 1 oct | 578.1, 18.1 | How many octaves the pattern climbs. |
| `arp.gate` | Note length | knob | 5% to 100% | 50% | 609.1, 18.1 | How long each note is held. |

## Drive
Adds overtones: warmth at first, then grit.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `drive.on` | Drive on | button | Off, On | Off | 293.1, 178.8 | Switches the effect in or out. |
| `drive.amount` | Drive | knob | 0% to 100% | 35% | 261.1, 164.6 | How hard the signal is pushed. |
| `drive.tone` | Tone | knob | 0% to 100% | 60% | 286.1, 164.6 | Dark to bright. |
| `drive.mix` | Mix | knob | 0% to 100% | 100% | 273.6, 141.3 | Balance of dry and processed sound. |

- In `drive.in`: audio, wired from `vca.out` until a cable is plugged in
- Out `drive.out`: audio

## Phaser
Notches that sweep through the sound and make it swirl.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `phaser.on` | Phaser on | button | Off, On | Off | 354.7, 178.8 | Switches the effect in or out. |
| `phaser.rate` | Rate | knob | 0.02 Hz to 8.00 Hz | 0.25 Hz | 322.7, 164.6 | Sweep speed. |
| `phaser.depth` | Depth | knob | 0% to 100% | 70% | 347.7, 164.6 | Sweep width. |
| `phaser.feedback` | Feedback | knob | 0% to 92% | 40% | 322.7, 141.3 | Sharpens the notches. |
| `phaser.mix` | Mix | knob | 0% to 100% | 50% | 347.7, 141.3 | Balance of dry and processed sound. |

- In `phaser.in`: audio, wired from `drive.out` until a cable is plugged in
- Out `phaser.out`: audio

## Chorus
Detuned copies that widen the sound.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `chorus.on` | Chorus on | button | Off, On | Off | 416.3, 178.8 | Switches the effect in or out. |
| `chorus.rate` | Rate | knob | 0.05 Hz to 6.00 Hz | 0.60 Hz | 384.3, 164.6 | Speed of the drift. |
| `chorus.depth` | Depth | knob | 0% to 100% | 45% | 409.3, 164.6 | Amount of the drift. |
| `chorus.mix` | Mix | knob | 0% to 100% | 50% | 396.8, 141.3 | Balance of dry and processed sound. |

- In `chorus.in`: audio, wired from `phaser.out` until a cable is plugged in
- Out `chorus.out`: audio

## Delay
Ping-pong echoes, free or locked to tempo.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `delay.on` | Delay on | button | Off, On | Off | 501.9, 178.8 | Switches the effect in or out. |
| `delay.time` | Time | knob | 10 ms to 1.50 s | 360 ms | 445.4, 164.6 | Echo spacing. In sync mode this picks a note division. |
| `delay.feedback` | Feedback | knob | 0% to 98% | 42% | 470.4, 164.6 | How long the echoes last. |
| `delay.sync` | Tempo sync | switch | Free, Tempo | Tempo | 495.4, 164.6 | Locks the echoes to tempo. |
| `delay.tone` | Tone | knob | 0% to 100% | 55% | 457.9, 141.3 | Each echo gets darker below the middle. |
| `delay.mix` | Mix | knob | 0% to 100% | 30% | 482.9, 141.3 | Balance of dry and processed sound. |

- In `delay.in`: audio, wired from `chorus.out` until a cable is plugged in
- Out `delay.out`: audio

## Reverb
A space around the sound, from a room to a hall.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `reverb.on` | Reverb on | button | Off, On | Off | 563.5, 178.8 | Switches the effect in or out. |
| `reverb.size` | Size | knob | 0% to 100% | 55% | 531.5, 164.6 | Decay time and scale of the space. |
| `reverb.damp` | Damping | knob | 0% to 100% | 45% | 556.5, 164.6 | How quickly high frequencies fade. |
| `reverb.pre` | Pre-delay | knob | 0.0 ms to 200 ms | 20 ms | 531.5, 141.3 | Gap before the space answers. |
| `reverb.mix` | Mix | knob | 0% to 100% | 25% | 556.5, 141.3 | Balance of dry and processed sound. |

- In `reverb.in`: audio, wired from `delay.out` until a cable is plugged in
- Out `reverb.out`: audio

## Output
The final level. A limiter protects your ears and speakers.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `master.volume` | Volume | large knob | 0% to 100% | 70% | 605.8, 153.7 | Level of this part. |

- In `master.in`: audio, wired from `reverb.out` until a cable is plugged in
