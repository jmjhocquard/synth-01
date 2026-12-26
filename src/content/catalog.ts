/**
 * Where each sound belongs. Banks are collections with a subject of their own; genres say in which music a sound has a job, and a sound
 * may have several; the words describe what is heard. How a sound is made is not written here: `technique` reads it from the patch.
 */
export interface Bank { id: string; name: string; about: string }
export const BANKS: readonly Bank[] = [
  { id: 'bench', name: 'First Bench', about: 'Plain sounds that show one idea each. Good places to start patching.' },
  { id: 'night', name: 'Night Transit', about: 'Moving basses, neon strings and echoes for the road after dark.' },
  { id: 'saturday', name: 'Saturday Hall', about: 'Organs, stabs and round basses that belong on a dance floor.' },
  { id: 'concrete', name: 'Wet Concrete', about: 'Acid lines, steel and overdrive from the bottom of the building.' },
  { id: 'rooms', name: 'Small Rooms', about: 'Played instruments heard up close: struck, plucked, blown and bowed.' },
  { id: 'glass', name: 'Glass and Bells', about: 'Clear, ringing sounds, from toy to clock tower.' },
  { id: 'weather', name: 'Weather', about: 'Slow air, water and light. Hold a chord and wait.' },
  { id: 'halls', name: 'Long Halls', about: 'Voices, organs and dark swells with a big space behind them.' },
  { id: 'oddjobs', name: 'Odd Jobs', about: 'Machines that talk, stutter and misbehave, and noises for between the notes.' },
]
export const GENRES = [
  'Acid', 'Ambient', 'Breakbeat', 'Cinematic', 'Classical', 'Dark ambient', 'Deep house', 'Disco', 'Dream pop', 'Drum & bass', 'Dub', 'Dub techno', 'EBM', 'Electro', 'Experimental', 'Funk', 'Hip-hop', 'House', 'IDM',
  'Industrial', 'Italo disco', 'Jazz', 'Lo-fi', 'New wave', 'Pop', 'Shoegaze', 'Soul', 'Synthwave', 'Techno', 'Trance', 'Trip-hop', 'UK garage',
] as const
export type Genre = (typeof GENRES)[number]
export const CHARACTERS = [
  'Aggressive', 'Airy', 'Bright', 'Clean', 'Cold', 'Dark', 'Deep', 'Dirty', 'Dreamy', 'Dry', 'Evolving', 'Expressive', 'Glassy', 'Metallic', 'Noisy', 'Percussive', 'Rhythmic', 'Round', 'Soft', 'Vintage', 'Warm', 'Wide',
] as const
export type Character = (typeof CHARACTERS)[number]
export interface Card { bank: string; genres: readonly Genre[]; character: readonly Character[]; /** What kind of instrument it is, closer than its category. */ kind: string }

/** id: bank | kind | genres | character */
const CARDS: Record<string, string> = {
  init: 'bench|saw bass|Techno, Electro|Bright, Clean, Dry',
  cellar: 'saturday|sub bass|House, Deep house|Warm, Round, Deep',
  squelch: 'concrete|acid bass|Acid, Techno|Aggressive, Expressive, Dry',
  girder: 'concrete|FM bass|Electro, Industrial|Metallic, Dark, Dry',
  reese: 'night|reese bass|Drum & bass, Techno|Dark, Evolving, Deep',
  floor: 'weather|sub bass|Ambient, Dub techno, Dub|Deep, Clean, Soft',
  copper: 'concrete|acid bass|Acid, Techno|Aggressive, Dirty, Metallic',
  elastic: 'saturday|plucked bass|Funk, Disco|Round, Percussive, Expressive',
  lowtalk: 'oddjobs|talking bass|Electro, IDM|Rhythmic, Expressive, Dark',
  corner: 'saturday|organ bass|House, UK garage|Percussive, Round, Dry',
  traffic: 'night|FM bass|Electro, Hip-hop|Dry, Deep, Percussive',
  longneck: 'rooms|fretless bass|Jazz, Dream pop|Warm, Expressive, Round',
  steelcap: 'concrete|sequence bass|EBM, Industrial, New wave|Aggressive, Dry, Percussive',
  vinylseat: 'night|octave bass|Italo disco, Disco, Synthwave|Round, Bright, Percussive',
  wasp: 'concrete|growl bass|Drum & bass, Breakbeat|Aggressive, Dirty, Evolving',
  trunk: 'saturday|booming bass|Hip-hop, Electro|Deep, Round, Percussive',
  felt: 'rooms|soft piano|Ambient, Classical, Cinematic|Soft, Warm, Clean',
  stage: 'rooms|electric piano|Soul, Jazz, Deep house|Warm, Round, Expressive',
  chapel: 'halls|organ|Soul, Cinematic|Warm, Wide, Expressive',
  clav: 'saturday|clavinet|Funk, Disco|Bright, Percussive, Dry',
  toyshop: 'glass|toy piano|Lo-fi, IDM|Metallic, Soft, Vintage',
  eleventh: 'saturday|house organ|House, UK garage|Percussive, Round, Bright',
  reedbox: 'rooms|reed piano|Soul, Trip-hop|Expressive, Warm, Vintage',
  market: 'glass|bells|Ambient, Cinematic|Glassy, Cold, Wide',
  quill: 'rooms|harpsichord|Classical, Pop|Bright, Vintage, Percussive',
  cassette: 'rooms|tape piano|Lo-fi, Hip-hop, Trip-hop|Vintage, Warm, Dreamy',
  motel: 'glass|vibraphone|Jazz, Trip-hop, Lo-fi|Soft, Metallic, Dreamy',
  kite: 'night|legato lead|Synthwave, New wave|Expressive, Warm, Bright',
  sync: 'concrete|sync lead|Electro, Techno|Aggressive, Bright, Dirty',
  whistle: 'weather|whistle|Ambient, Cinematic|Clean, Airy, Expressive',
  unison: 'night|stacked lead|Synthwave, Trance|Wide, Bright, Aggressive',
  lamppost: 'night|soft lead|Dream pop, Trip-hop|Soft, Warm, Dreamy',
  motorway: 'night|wide lead|Synthwave, Pop|Wide, Bright, Vintage',
  bottleflute: 'rooms|flute|Ambient, Cinematic|Airy, Soft, Expressive',
  grinder: 'concrete|feedback lead|Techno, Industrial|Aggressive, Dirty, Noisy',
  hands: 'halls|theremin|Cinematic, Experimental|Clean, Expressive, Dreamy',
  smalltalk: 'oddjobs|vowel lead|IDM, Electro|Expressive, Bright, Dry',
  doorbell: 'oddjobs|ring lead|Experimental, IDM|Metallic, Cold, Bright',
  loadingbay: 'concrete|rave lead|Breakbeat, Techno|Aggressive, Wide, Dark',
  rosin: 'rooms|bowed string|Classical, Cinematic|Expressive, Warm, Soft',
  tinsoldier: 'rooms|trumpet|Jazz, Cinematic, Pop|Bright, Expressive, Clean',
  lantern: 'glass|glass pluck|Ambient, Deep house|Glassy, Soft, Dreamy',
  nightbus: 'night|echo pluck|Synthwave, Electro|Bright, Rhythmic, Wide',
  kalimba: 'glass|thumb piano|Ambient, Lo-fi|Metallic, Soft, Percussive',
  fence: 'rooms|plucked string|Pop, Cinematic|Bright, Dry, Percussive',
  steps: 'rooms|marimba|Ambient, Classical|Soft, Percussive, Warm',
  fogchord: 'night|dub chord|Dub techno, Dub|Dark, Wide, Rhythmic',
  saturday: 'saturday|chord stab|House, UK garage|Bright, Percussive, Vintage',
  icicles: 'glass|bell pluck|Ambient, IDM|Glassy, Cold, Wide',
  muted: 'saturday|muted guitar|Funk, Disco|Dry, Percussive, Rhythmic',
  bluehour: 'night|wide pluck|Trance, Pop|Bright, Wide, Dreamy',
  pinched: 'rooms|pizzicato|Classical, Pop|Soft, Percussive, Warm',
  arpeggio: 'night|arpeggio|Electro, Synthwave|Rhythmic, Evolving, Bright',
  arcade: 'oddjobs|chip arpeggio|Electro, IDM|Bright, Rhythmic, Vintage',
  nightdrive: 'night|bass sequence|Synthwave, Italo disco|Rhythmic, Dark, Evolving',
  gutter: 'weather|random drops|Ambient, IDM|Soft, Evolving, Wide',
  conveyor: 'concrete|acid sequence|Acid, Techno|Rhythmic, Evolving, Dirty',
  townclock: 'glass|bell arpeggio|Ambient, Cinematic|Glassy, Wide, Soft',
  relay: 'oddjobs|random sequence|IDM, Experimental|Metallic, Rhythmic, Percussive',
  ladder: 'night|long sequence|Ambient, Techno, Trance|Rhythmic, Evolving, Warm',
  harbour: 'halls|dark pad|Dark ambient, Cinematic|Dark, Wide, Evolving',
  choir: 'halls|choir|Cinematic, Ambient|Airy, Wide, Warm',
  strings: 'halls|tape strings|Lo-fi, Cinematic, Shoegaze|Vintage, Warm, Evolving',
  pump: 'saturday|ducking pad|House, Deep house|Rhythmic, Wide, Warm',
  windows: 'night|string machine|Synthwave, New wave, Disco|Vintage, Wide, Bright',
  lake: 'glass|glass pad|Ambient, Dream pop|Glassy, Cold, Evolving',
  murmur: 'halls|vowel pad|Dark ambient, Trip-hop|Dark, Evolving, Soft',
  longtide: 'weather|phasing pad|Ambient, Dub techno|Wide, Evolving, Warm',
  station: 'halls|organ pad|Ambient, Cinematic|Wide, Warm, Dreamy',
  twosuns: 'halls|sinking pad|Cinematic, Synthwave|Dark, Wide, Evolving',
  railing: 'halls|brass|Synthwave, Cinematic, New wave|Warm, Bright, Expressive',
  blanket: 'weather|guitar wall|Shoegaze, Dream pop|Dirty, Wide, Dreamy',
  thread: 'weather|wavering pad|Dream pop, Lo-fi|Vintage, Dreamy, Soft',
  cloud: 'weather|voice cloud|Ambient, Cinematic|Airy, Evolving, Wide',
  shards: 'oddjobs|glass grains|IDM, Experimental|Glassy, Bright, Percussive',
  drone: 'concrete|feedback drone|Dark ambient, Industrial|Dark, Evolving, Dirty',
  static: 'oddjobs|radio noise|Experimental, IDM|Noisy, Rhythmic, Cold',
  attic: 'weather|wind|Ambient, Cinematic|Airy, Noisy, Cold',
  shingle: 'weather|sea|Ambient, Cinematic|Noisy, Evolving, Soft',
  powerlines: 'concrete|hum|Dark ambient, Industrial|Dark, Deep, Dirty',
  foundreel: 'halls|tape grains|Dark ambient, Trip-hop|Vintage, Dark, Evolving',
  dust: 'weather|piano grains|Ambient, Cinematic|Soft, Airy, Dreamy',
  ice: 'halls|slow voices|Dark ambient, Cinematic|Cold, Deep, Evolving',
  hull: 'concrete|metal drone|Industrial, Dark ambient|Metallic, Dark, Evolving',
  machineshop: 'oddjobs|drum grains|IDM, Industrial|Rhythmic, Dirty, Percussive',
  liftoff: 'oddjobs|riser|Techno, Trance|Noisy, Evolving, Bright',
  lastfloor: 'oddjobs|fall|Cinematic, Techno|Dark, Evolving, Wide',
  toyray: 'oddjobs|laser|Electro, Experimental|Bright, Percussive, Vintage',
  crossing: 'oddjobs|alarm|Experimental, Dub|Rhythmic, Vintage, Dry',
  answering: 'oddjobs|computer talk|IDM, Experimental|Rhythmic, Vintage, Bright',
  hatch: 'oddjobs|impact|Cinematic, Industrial|Dark, Deep, Percussive',
  insects: 'weather|night field|Ambient, Cinematic|Noisy, Bright, Rhythmic',
  siren: 'saturday|siren|Dub, Breakbeat|Expressive, Bright, Vintage',
  inhale: 'oddjobs|swell|House, Techno, Cinematic|Airy, Noisy, Evolving',
  kit: 'bench|drum kit|House, Pop, Hip-hop|Dry, Clean, Percussive',
  boom: 'bench|kick|House, Techno|Round, Percussive, Deep',
  hats: 'bench|closed hat|House, Techno|Noisy, Bright, Percussive',
  snare: 'bench|snare|Electro, Pop|Noisy, Percussive, Dry',
  tom: 'bench|tom|Electro, Techno|Round, Percussive, Warm',
  clap: 'bench|clap|House, Electro, Hip-hop|Noisy, Percussive, Bright',
  rim: 'bench|rim shot|House, Dub techno|Dry, Percussive, Clean',
  openhat: 'bench|open hat|House, Techno, Disco|Noisy, Bright, Airy',
  cowbell: 'saturday|cowbell|Electro, Disco, House|Metallic, Percussive, Vintage',
  ricebox: 'rooms|shaker|House, Lo-fi, Funk|Noisy, Soft, Rhythmic',
  tray: 'concrete|crash|Techno, Industrial|Metallic, Noisy, Wide',
  bulkhead: 'concrete|metal hit|Industrial, EBM|Metallic, Aggressive, Dark',
  concrete: 'concrete|drum kit|Techno, Breakbeat, Trip-hop|Dark, Aggressive, Dirty',
  sleeve: 'rooms|soft drum kit|Jazz, Lo-fi, Soul, Funk|Soft, Warm, Vintage',
  ride: 'concrete|ride|Techno, Jazz|Metallic, Bright, Noisy',
  change: 'oddjobs|clicks|IDM, Experimental|Dry, Percussive, Metallic',
  warehouse: 'concrete|kick|Techno, Industrial|Dark, Aggressive, Deep',
}
const list = (s: string) => s.split(',').map((x) => x.trim())
export function cardOf(id: string): Card {
  const [bank, kind, genres, character] = (CARDS[id] ?? '|||').split('|')
  return { bank, kind, genres: list(genres) as Genre[], character: list(character) as Character[] }
}
export const CARD_IDS = Object.keys(CARDS)
/** Names that sounds had before 2.3, when they said too little about what is heard. Projects made then still find their sound by them. */
export const FORMER: Readonly<Record<string, string>> = {
  'Ship hull': 'hull',
  'Slow collision': 'reese',
  'Wet cardboard': 'squelch',
  'Late stage': 'stage',
  'Traffic light': 'traffic',
  'Under the floor': 'floor',
  'Low talk': 'lowtalk',
  'Corner shop organ': 'corner',
  'Eleventh floor': 'eleventh',
  'Four of us': 'unison',
  'Hands in the air': 'hands',
  'Small talk': 'smalltalk',
  Gutter: 'gutter',
  'Relay room': 'relay',
  Shortwave: 'static',
  'Closed loop': 'drone',
  'Under the ice': 'ice',
  'Lift off': 'liftoff',
  'Last floor': 'lastfloor',
  'Level crossing': 'crossing',
  'Answering machine': 'answering',
  'Cellar hatch': 'hatch',
  'Breath in': 'inhale',
  'Loose change': 'change',
  'Empty station': 'station',
}

export const TECHNIQUES = ['Subtractive', 'FM', 'Wavetable', 'Sampled', 'Granular', 'Noise', 'Hard sync', 'Amplitude modulation', 'Cables'] as const
export type Technique = (typeof TECHNIQUES)[number]
/** How a sound is made, read from its settings and cables, so it stays true when a sound is changed and saved again. */
export function technique(p: { params: Readonly<Record<string, number>>; cables: readonly { from: string; to: string }[] }): Technique[] {
  const v = (id: string) => p.params[id] ?? 0, into = (id: string) => p.cables.find((c) => c.to === id)?.from, audio = (from?: string) => !!from && /^(osc|noise\.out|sampler|grains|mixer|filter)/.test(from)
  // Oscillator B reaches the FM input of A without a cable; A only counts where it is heard or feeds something.
  const a = v('mixer.a') > 0 || v('mixer.sub') > 0 || p.cables.some((c) => c.from.startsWith('oscA.')), b = v('mixer.b') > 0 || p.cables.some((c) => c.from === 'oscB.out')
  const fm = (a && v('oscA.fm') > 0 && audio(into('oscA.fm') ?? 'oscB.out')) || (b && v('oscB.fm') > 0 && audio(into('oscB.fm')))
  const out: Technique[] = []
  if (v('mixer.a') > 0 && !fm) out.push('Subtractive')
  if (fm) out.push('FM')
  if (b) out.push('Wavetable')
  if (v('mixer.sampler') > 0) out.push('Sampled')
  if (v('mixer.grains') > 0) out.push('Granular')
  if (v('mixer.noise') > 0) out.push('Noise')
  if (v('oscB.sync') > 0 || into('oscA.sync')) out.push('Hard sync')
  if (audio(into('vca.am'))) out.push('Amplitude modulation')
  if (p.cables.length) out.push('Cables')
  return out
}
export const VOICES = ['One note', 'Chords', 'Stacked'] as const
/** How many notes sound together: MONO and LEGATO one, POLY several, UNISON one note from several voices. */
export const voicesOf = (params: Readonly<Record<string, number>>): (typeof VOICES)[number] => (['One note', 'One note', 'Chords', 'Stacked'] as const)[Math.round(params['control.mode'] ?? 2)] ?? 'Chords'
