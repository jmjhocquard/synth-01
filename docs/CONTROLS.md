# Controls

Made from `src/spec/instrument.ts` by `scripts/write-controls.ts`. The sound engine, the 3D instrument, the flat drawing, Shape, automation and MIDI all read the same list, so a control has one value everywhere.
In the 3D model a control is the node `ctl:<id>`, with its shaft at the given place in millimetres from the lower-left corner of the panel. Double-press or Delete brings back the default.

## Oscillator A
The classic waves, from sine to pulse. Other modules can shake its pitch or its width, and a sub plays along below.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `oscA.wave` | Waveform | selector | Sine, Triangle, Saw, Pulse | Saw | 117.3, 170.5 | Sine, triangle, saw or pulse. |
| `oscA.octave` | Octave | selector | -2, -1, 0, +1, +2 | 0 | 141.3, 170.5 | Shifts the oscillator by whole octaves. |
| `oscA.tune` | Tune | knob | -12 st to +12 st | 0 st | 86.3, 161.2 | Transposes in semitones. |
| `oscA.fine` | Fine tune | knob | -50.0 ct to +50.0 ct | 0.0 ct | 165.3, 170.5 | Detunes in cents. |
| `oscA.width` | Pulse width | knob | 5% to 95% | 50% | 117.3, 147.5 | Duty cycle of the pulse wave. |
| `oscA.pwm` | Pulse-width modulation | knob | 0% to 100% | 0% | 141.3, 147.5 | How far the PWM input moves the width. |
| `oscA.fm` | FM index | knob | 0% to 100% | 0% | 165.3, 147.5 | Depth of linear through-zero FM. |
| `oscA.sub` | Sub octave | selector | -1 Sine, -1 Square, -2 Square | -1 Sine | 189.3, 147.5 | Shape and depth of the sub oscillator. |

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
| `oscB.table` | Wavetable | selector | Prism, Vowel, Reed, Glass, Alloy, Drawbar | Prism | 293.5, 170.5 | The family of spectra. |
| `oscB.octave` | Octave | selector | -2, -1, 0, +1, +2 | 0 | 269.5, 170.5 | Shifts the oscillator by whole octaves. |
| `oscB.tune` | Tune | knob | -12 st to +12 st | 0 st | 221.5, 170.5 | Transposes in semitones. |
| `oscB.fine` | Fine tune | knob | -50.0 ct to +50.0 ct | +6.0 ct | 245.5, 170.5 | Detunes in cents. |
| `oscB.position` | Scan position | knob | 0% to 100% | 30% | 293.5, 147.5 | Position in the wavetable. |
| `oscB.scan` | Scan modulation | knob | -100% to 100% | 0% | 269.5, 147.5 | How far the scan input moves the position. |
| `oscB.fm` | FM index | knob | 0% to 100% | 0% | 221.5, 147.5 | Depth of linear through-zero FM. |
| `oscB.sync` | Sync to A | switch | Off, On | Off | 245.5, 147.5 | Restarts B on every cycle of A. |

- In `oscB.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `oscB.fm`: audio
- In `oscB.scan`: cv, wired from `lfo2.out` until a cable is plugged in
- Out `oscB.out`: audio

## Noise
Three colours of noise, and a sample-and-hold that keeps one value until the next trigger.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `noise.color` | Noise colour | selector | White, Pink, Brown | Pink | 325.8, 170.5 | White is bright, pink is even, brown is deep. |
| `noise.slew` | Hold slew | knob | 0% to 100% | 0% | 325.8, 147.5 | Smooths the steps of the sample-and-hold. |

- In `noise.in`: cv, wired from `noise.out` until a cable is plugged in
- In `noise.trig`: gate, wired from `control.clock` until a cable is plugged in
- Out `noise.hold`: cv
- Out `noise.out`: audio

## Sampler
Plays a built-in sample or an audio file from your device.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `sampler.sample` | Sample | selector | Felt, Choir, Bottle, Tape, Kit, User | Felt | 406.1, 170.5 | The sound held in memory. The grain cloud shares it. |
| `sampler.tune` | Tune | knob | -24 st to +24 st | 0 st | 358.1, 170.5 | Transposes in semitones. |
| `sampler.mode` | Play mode | selector | Once, Loop, Ping-pong, Reverse | Once | 382.1, 170.5 | How the sample plays. |
| `sampler.start` | Start | knob | 0% to 99% | 0% | 382.1, 147.5 | Where playback begins. |
| `sampler.length` | Length | knob | 1% to 100% | 100% | 406.1, 147.5 | How much of the sample is used. |
| `sampler.level` | Level | knob | 0% to 100% | 80% | 358.1, 147.5 | Output level before the mixer. |

- In `sampler.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `sampler.gate`: gate, wired from `control.gate` until a cable is plugged in
- In `sampler.start`: cv
- Out `sampler.out`: audio

## Grains
Breaks the sample into many small grains that overlap.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `grains.position` | Position | knob | 0% to 100% | 25% | 438.3, 170.5 | Where grains are read from. |
| `grains.size` | Grain size | knob | 10 ms to 500 ms | 120 ms | 462.3, 170.5 | Length of each grain. |
| `grains.density` | Density | knob | 1.0 /s to 60 /s | 18 /s | 486.3, 170.5 | Grains started per second. |
| `grains.spray` | Spray | knob | 0% to 100% | 20% | 438.3, 147.5 | Random spread of the read position. |
| `grains.tune` | Tune | knob | -24 st to +24 st | 0 st | 486.3, 147.5 | Transposes grains in semitones. |
| `grains.scatter` | Pitch scatter | knob | 0% to 100% | 0% | 462.3, 147.5 | Random detune, up to an octave each way. |

- In `grains.pitch`: pitch, wired from `control.pitch` until a cable is plugged in
- In `grains.position`: cv
- Out `grains.out`: audio

## Mixer
Balances the six sound sources before the filter.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `mixer.a` | Oscillator A level | fader | 0% to 100% | 75% | 520, 159.2 | Level of oscillator A. |
| `mixer.b` | Oscillator B level | fader | 0% to 100% | 0% | 539, 159.2 | Level of oscillator B. |
| `mixer.sub` | Sub level | fader | 0% to 100% | 0% | 558, 159.2 | Level of the sub oscillator. |
| `mixer.noise` | Noise level | fader | 0% to 100% | 0% | 577, 159.2 | Level of the noise source. |
| `mixer.sampler` | Sampler level | fader | 0% to 100% | 0% | 596, 159.2 | Level of the sampler. |
| `mixer.grains` | Grains level | fader | 0% to 100% | 0% | 615, 159.2 | Level of the grain cloud. |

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
| `filter.cutoff` | Cutoff | large knob | 20 Hz to 18.0 kHz | 2.40 kHz | 534, 95.4 | The corner frequency. |
| `filter.mode` | Mode | selector | Low 24, Low 12, Band, High, Notch | Low 24 | 589, 104.7 | The filter response. |
| `filter.res` | Resonance | knob | 0% to 100% | 15% | 613, 104.7 | Emphasis at the cutoff. |
| `filter.env` | Envelope amount | knob | -100% to 100% | 30% | 565, 104.7 | How far the envelope moves the cutoff, up to six octaves. |
| `filter.track` | Key tracking | knob | 0% to 100% | 30% | 565, 81.7 | How closely the cutoff follows the keyboard. |
| `filter.drive` | Drive | knob | 0% to 100% | 10% | 613, 81.7 | Saturation inside the filter. |

- In `filter.in`: audio, wired from `mixer.out` until a cable is plugged in
- In `filter.env`: cv, wired from `env1.out` until a cable is plugged in
- In `filter.cv`: cv
- Out `filter.out`: audio

## Envelope 1
Shapes the filter by default.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `env1.attack` | Attack | fader | 1.0 ms to 8.00 s | 4.0 ms | 309.7, 93.4 | Time to rise from silence to full level. |
| `env1.decay` | Decay | fader | 2.0 ms to 12.00 s | 500 ms | 326.3, 93.4 | Time to fall from full level to sustain. |
| `env1.sustain` | Sustain | fader | 0% to 100% | 35% | 342.9, 93.4 | Level held while the key is down. |
| `env1.release` | Release | fader | 2.0 ms to 16.00 s | 350 ms | 359.5, 93.4 | Time to fall to silence after the key is lifted. |

- In `env1.gate`: gate, wired from `control.gate` until a cable is plugged in
- Out `env1.out`: cv

## Envelope 2
Shapes loudness by default.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `env2.attack` | Attack | fader | 1.0 ms to 8.00 s | 4.0 ms | 391, 93.4 | Time to rise from silence to full level. |
| `env2.decay` | Decay | fader | 2.0 ms to 12.00 s | 600 ms | 407.6, 93.4 | Time to fall from full level to sustain. |
| `env2.sustain` | Sustain | fader | 0% to 100% | 70% | 424.2, 93.4 | Level held while the key is down. |
| `env2.release` | Release | fader | 2.0 ms to 16.00 s | 300 ms | 440.8, 93.4 | Time to fall to silence after the key is lifted. |

- In `env2.gate`: gate, wired from `control.gate` until a cable is plugged in
- Out `env2.out`: cv

## VCA
The amplifier: how loud each voice is, and where it sits between the speakers.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `vca.level` | Level | knob | 0% to 100% | 70% | 470.9, 104.7 | Voice loudness. |
| `vca.velocity` | Velocity amount | knob | 0% to 100% | 50% | 470.9, 81.7 | How strongly velocity changes loudness. |
| `vca.spread` | Stereo spread | knob | 0% to 100% | 30% | 494.9, 81.7 | Places voices left and right. |

- In `vca.in`: audio, wired from `filter.out` until a cable is plugged in
- In `vca.cv`: cv, wired from `env2.out` until a cable is plugged in
- In `vca.am`: cv
- Out `vca.out`: audio

## LFO 1
A slow wave for vibrato, sweeps and rhythm.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `lfo1.shape` | Shape | selector | Sine, Triangle, Ramp, Square, Random | Sine | 61, 104.7 | The shape of the movement. |
| `lfo1.rate` | Rate | knob | 0.02 Hz to 40 Hz | 2.20 Hz | 30, 95.4 | Speed. In sync mode this picks a note division. |
| `lfo1.depth` | Depth | knob | 0% to 100% | 100% | 61, 81.7 | Output level. |
| `lfo1.sync` | Tempo sync | switch | Free, Tempo | Free | 85, 81.7 | Locks the rate to the sequencer tempo. |

- In `lfo1.rate`: cv
- In `lfo1.reset`: gate
- Out `lfo1.out`: cv

## LFO 2
A slow wave for vibrato, sweeps and rhythm.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `lfo2.shape` | Shape | selector | Sine, Triangle, Ramp, Square, Random | Sine | 141.1, 104.7 | The shape of the movement. |
| `lfo2.rate` | Rate | knob | 0.02 Hz to 40 Hz | 0.35 Hz | 117.1, 104.7 | Speed. In sync mode this picks a note division. |
| `lfo2.depth` | Depth | knob | 0% to 100% | 100% | 117.1, 81.7 | Output level. |
| `lfo2.sync` | Tempo sync | switch | Free, Tempo | Free | 141.1, 81.7 | Locks the rate to the sequencer tempo. |

- In `lfo2.rate`: cv
- In `lfo2.reset`: gate
- Out `lfo2.out`: cv

## Utility
Makes control signals larger or smaller, turns them over, shifts and adds them.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `util.a` | Amount A | knob | -100% to 100% | 50% | 173.2, 104.7 | Scales or inverts input A. |
| `util.b` | Amount B | knob | -100% to 100% | 50% | 197.2, 104.7 | Scales or inverts input B. |
| `util.offset` | Offset | knob | -100% to 100% | 0% | 173.2, 81.7 | A constant added to the sum. |

- In `util.a`: cv, wired from `lfo1.out` until a cable is plugged in
- In `util.b`: cv, wired from `env1.out` until a cable is plugged in
- Out `util.a`: cv
- Out `util.b`: cv
- Out `util.sum`: cv

## Control
Turns keys, sequencer and MIDI into signals the other modules can use.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `control.mode` | Voice mode | selector | Mono, Legato, Poly, Unison | Poly | 23, 170.5 | One voice, sliding legato, chords, or stacked unison. |
| `control.glide` | Glide | knob | 0.0 ms to 1.00 s | 0.0 ms | 47, 170.5 | Time to slide between notes. |
| `control.detune` | Unison detune | knob | 0% to 100% | 20% | 23, 147.5 | Spread of the stacked voices. |
| `control.bend` | Bend range | knob | 0 st to +12 st | +2 st | 47, 147.5 | Travel of the pitch wheel. |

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
| `arp.on` | Arpeggiator on | button | Off, On | Off | 266.3, 119.3 | Starts the arpeggiator. |
| `arp.mode` | Order | selector | Up, Down, Up-down, Played, Random, Down-up, Chord | Up | 237.3, 104.7 | The order notes are played in. Chord strikes them together. |
| `arp.rate` | Rate | selector | 1/32, 1/16T, 1/16, 1/8T, 1/8, 1/8D, 1/4, 1/4D, 1/2, 1 bar | 1/16 | 264.3, 104.7 | Note division. |
| `arp.octaves` | Octave range | selector | 1 oct to 4 oct | 1 oct | 237.3, 81.7 | How many octaves the pattern climbs. |
| `arp.gate` | Note length | knob | 5% to 100% | 50% | 264.3, 81.7 | How long each note is held. |

## Drive
Adds overtones: warmth at first, then grit.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `drive.on` | Drive on | button | Off, On | Off | 302.4, 53.5 | Switches the effect in or out. |
| `drive.amount` | Drive | knob | 0% to 100% | 35% | 269.4, 29.6 | How hard the signal is pushed. |
| `drive.tone` | Tone | knob | 0% to 100% | 60% | 300.4, 38.9 | Dark to bright. |
| `drive.mix` | Mix | knob | 0% to 100% | 100% | 300.4, 15.9 | Balance of dry and processed sound. |

- In `drive.in`: audio, wired from `vca.out` until a cable is plugged in
- Out `drive.out`: audio

## Phaser
Notches that sweep through the sound and make it swirl.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `phaser.on` | Phaser on | button | Off, On | Off | 362.1, 53.5 | Switches the effect in or out. |
| `phaser.rate` | Rate | knob | 0.02 Hz to 8.00 Hz | 0.25 Hz | 336.1, 38.9 | Sweep speed. |
| `phaser.depth` | Depth | knob | 0% to 100% | 70% | 360.1, 38.9 | Sweep width. |
| `phaser.feedback` | Feedback | knob | 0% to 92% | 40% | 336.1, 15.9 | Sharpens the notches. |
| `phaser.mix` | Mix | knob | 0% to 100% | 50% | 360.1, 15.9 | Balance of dry and processed sound. |

- In `phaser.in`: audio, wired from `drive.out` until a cable is plugged in
- Out `phaser.out`: audio

## Chorus
Detuned copies that widen the sound.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `chorus.on` | Chorus on | button | Off, On | Off | 421.8, 53.5 | Switches the effect in or out. |
| `chorus.rate` | Rate | knob | 0.05 Hz to 6.00 Hz | 0.60 Hz | 395.8, 38.9 | Speed of the drift. |
| `chorus.depth` | Depth | knob | 0% to 100% | 45% | 419.8, 38.9 | Amount of the drift. |
| `chorus.mix` | Mix | knob | 0% to 100% | 50% | 419.8, 15.9 | Balance of dry and processed sound. |

- In `chorus.in`: audio, wired from `phaser.out` until a cable is plugged in
- Out `chorus.out`: audio

## Delay
Ping-pong echoes, free or locked to tempo.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `delay.on` | Delay on | button | Off, On | Off | 505.5, 53.5 | Switches the effect in or out. |
| `delay.time` | Time | knob | 10 ms to 1.50 s | 360 ms | 455.5, 38.9 | Echo spacing. In sync mode this picks a note division. |
| `delay.feedback` | Feedback | knob | 0% to 98% | 42% | 479.5, 38.9 | How long the echoes last. |
| `delay.sync` | Tempo sync | switch | Free, Tempo | Tempo | 503.5, 38.9 | Locks the echoes to tempo. |
| `delay.tone` | Tone | knob | 0% to 100% | 55% | 455.5, 15.9 | Each echo gets darker below the middle. |
| `delay.mix` | Mix | knob | 0% to 100% | 30% | 503.5, 15.9 | Balance of dry and processed sound. |

- In `delay.in`: audio, wired from `chorus.out` until a cable is plugged in
- Out `delay.out`: audio

## Reverb
A space around the sound, from a room to a hall.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `reverb.on` | Reverb on | button | Off, On | Off | 565.3, 53.5 | Switches the effect in or out. |
| `reverb.size` | Size | knob | 0% to 100% | 55% | 539.3, 38.9 | Decay time and scale of the space. |
| `reverb.damp` | Damping | knob | 0% to 100% | 45% | 563.3, 38.9 | How quickly high frequencies fade. |
| `reverb.pre` | Pre-delay | knob | 0.0 ms to 200 ms | 20 ms | 539.3, 15.9 | Gap before the space answers. |
| `reverb.mix` | Mix | knob | 0% to 100% | 25% | 563.3, 15.9 | Balance of dry and processed sound. |

- In `reverb.in`: audio, wired from `delay.out` until a cable is plugged in
- Out `reverb.out`: audio

## Output
The final level. A limiter protects your ears and speakers.

| Id | Name | Kind | Range | Default | x, y | What it does |
|---|---|---|---|---|---|---|
| `master.volume` | Volume | large knob | 0% to 100% | 70% | 606, 29.6 | Level of this part. |

- In `master.in`: audio, wired from `reverb.out` until a cable is plugged in
