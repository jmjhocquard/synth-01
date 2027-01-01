/**
 * The signs on the keys. All are ours, drawn on one 24 by 24 grid with the line of the instrument's own lettering: round ends, few corners.
 * What plays, stops and records is solid, as it is printed on machines; everything else is a line. `Glyph.tsx` has the pictures of modules, waves and sounds.
 */
import type * as React from 'react'

export interface SignProps { size?: number; /** 'fill' closes the shape: a chosen star, a solid key sign. */ weight?: 'regular' | 'bold' | 'fill'; className?: string }
/** `line` is drawn, `solid` is filled. */
const draw = (line: string, solid: string, { size = 20, weight = 'regular', className }: SignProps) => <svg className={className ? `sign ${className}` : 'sign'} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
  {line && <path d={line} style={weight === 'fill' ? { fill: 'currentColor' } : weight === 'bold' ? { strokeWidth: 2.4 } : undefined} />}{solid && <path className="solid" d={solid} />}</svg>
const sign = (line: string, solid = ''): React.FC<SignProps> => (p) => draw(line, solid, p)

// Transport
export const Play = sign('', 'M7 4.6v14.8a.9.9 0 0 0 1.4.7l11-7.4a.9.9 0 0 0 0-1.4l-11-7.4A.9.9 0 0 0 7 4.6z')
export const Pause = sign('', 'M6 5h4v14H6zM14 5h4v14h-4z')
export const Stop = sign('', 'M6 7a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1z')
export const Record = sign('', 'M12 5.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z')
export const Metronome = sign('M8.5 4h7l3.5 16H5zM6.3 14.5h11.4M12 14.5 18.5 5')
export const Repeat = sign('M4 12V9.5A2.5 2.5 0 0 1 6.5 7H19M16 4l3 3-3 3M20 12v2.5a2.5 2.5 0 0 1-2.5 2.5H5M8 14l-3 3 3 3')
/** A note with a line through it: everything that sounds ends. */
export const Quiet = sign('M11 17V4.5l6.5 2.6v3.4M8.3 14.3a2.7 2.7 0 1 1 0 5.4 2.7 2.7 0 0 1 0-5.4zM4 4.5l16 16')
export const SpeakerHigh = sign('M4 9.5v5h3.5L12 18V6L7.5 9.5zM15.5 9.5a4 4 0 0 1 0 5M18.3 7a8 8 0 0 1 0 10')
export const SpeakerSlash = sign('M4 9.5v5h3.5L12 18V6L7.5 9.5zM16 9.5l5 5M21 9.5l-5 5')
export const SpeakerX = SpeakerSlash
export const Microphone = sign('M12 3.5a3 3 0 0 1 3 3V11a3 3 0 0 1-6 0V6.5a3 3 0 0 1 3-3zM5.5 11a6.5 6.5 0 0 0 13 0M12 17.5v3M9 20.5h6')
export const Ear = sign('M6.5 9.5a5.5 5.5 0 0 1 11 0c0 4-3.5 4.5-3.8 7.5A3 3 0 0 1 8 18.2M9.5 10a2.5 2.5 0 0 1 5 0c0 1.8-2 2-2 4')

// Ways and places
export const X = sign('M6 6l12 12M18 6 6 18')
export const Check = sign('M4.5 12.5 9.5 17.5 19.5 7')
export const Plus = sign('M12 5v14M5 12h14')
export const Minus = sign('M5 12h14')
export const List = sign('M4 7h16M4 12h16M4 17h10')
export const CaretDown = sign('M6 9.5l6 6 6-6')
export const CaretLeft = sign('M14.5 6l-6 6 6 6')
export const CaretRight = sign('M9.5 6l6 6-6 6')
export const ArrowUp = sign('M12 20V5M6 11l6-6 6 6')
export const ArrowDown = sign('M12 4v15M6 13l6 6 6-6')
export const ArrowLeft = sign('M20 12H5M11 6l-6 6 6 6')
export const ArrowRight = sign('M4 12h15M13 6l6 6-6 6')
export const ArrowsLeftRight = sign('M4 8h15M16 5l3 3-3 3M20 16H5M8 13l-3 3 3 3')
export const ArrowsOutLineHorizontal = sign('M3.5 5v14M20.5 5v14M7 12h10M9.5 9.5 7 12l2.5 2.5M14.5 9.5 17 12l-2.5 2.5')
export const ArrowSquareOut = sign('M18 13.5V19H5V6h5.5M14 4h6v6M20 4l-8.5 8.5')
export const ArrowCounterClockwise = sign('M5 5v5h5M5.3 10A7.5 7.5 0 1 1 5 15')
export const ArrowClockwise = sign('M19 5v5h-5M18.7 10A7.5 7.5 0 1 0 19 15')
export const ClockCounterClockwise = sign('M5 5v5h5M5.3 10A7.5 7.5 0 1 1 5 15M12.5 8.5v4.2l3 1.8')
export const ArrowsClockwise = sign('M4 4v5h5M20 20v-5h-5M19.5 9.5A8 8 0 0 0 5 8M4.5 14.5A8 8 0 0 0 19 16')
export const ArrowUDownLeft = sign('M8 18l-4-4 4-4M4 14h11a4.5 4.5 0 0 0 0-9H9')
export const CornersOut = sign('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')
export const CornersIn = sign('M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5')
export const ArrowsOutSimple = sign('M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7')
export const MagnifyingGlass = sign('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3 20 20')
export const MagnifyingGlassPlus = sign('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3 20 20M10.5 8v5M8 10.5h5')
export const MagnifyingGlassMinus = sign('M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.3 15.3 20 20M8 10.5h5')
export const DotsThreeVertical = sign('', 'M12 4.2a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM12 10.3a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4zM12 16.4a1.7 1.7 0 1 1 0 3.4 1.7 1.7 0 0 1 0-3.4z')

// Modes and things
export const PianoKeys = sign('M4 5h16v14H4zM9.3 13v6M14.7 13v6M8 5v8h2.6V5M13.4 5v8H16V5')
export const SlidersHorizontal = sign('M4 7h7M16 7h4M4 17h3M12 17h8M13.5 4.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM9.5 14.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z')
export const Plugs = sign('M6.5 4a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM17.5 15a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM6.5 9c0 9 11-3 11 6')
export const PlugsConnected = sign('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM10.5 3.8v2h3v-2M7.5 12h.01M8.8 15.2h.01M12 16.5h.01M15.2 15.2h.01M16.5 12h.01')
export const GridFour = sign('M4 5h4v4H4zM4 15h4v4H4zM16 5h4v4h-4zM10 10h4v4h-4zM16 15h4v4h-4z')
export const Layout = sign('M4 5h16v14H4zM13 5v14M4 13h9')
export const SquaresFour = sign('M4 5h7v6H4zM15 5h5v6h-5zM4 15h5v4H4zM13 15h7v4h-7z')
export const Keyboard = sign('M3 7h18v10H3zM6.5 10.5h.01M10 10.5h.01M14 10.5h.01M17.5 10.5h.01M8 14h8')
export const Cube = sign('M12 3.5 20 8v8l-8 4.5L4 16V8zM4 8l8 4.5L20 8M12 12.5v8')
export const Blueprint = sign('M4 6h16v12H4zM8 6v3M12 6v4M16 6v3M4 12h3')
export const Stack = sign('M12 3.5 20.5 8 12 12.5 3.5 8zM3.5 12 12 16.5 20.5 12M3.5 16 12 20.5 20.5 16')
export const Gear = sign('M12 8.8a3.2 3.2 0 1 1 0 6.4 3.2 3.2 0 0 1 0-6.4zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2')
export const Question = sign('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM9.5 10a2.5 2.5 0 1 1 3.6 2.2c-.8.4-1.1.9-1.1 1.8M12 16.8h.01')
export const Info = sign('M12 3.5a8.5 8.5 0 1 1 0 17 8.5 8.5 0 0 1 0-17zM12 11v5.5M12 7.8h.01')
export const Star = sign('M12 3.8l2.5 5.3 5.8.7-4.3 4 1.1 5.7L12 16.7l-5.1 2.8L8 13.8l-4.3-4 5.8-.7z')
export const Tag = sign('M4 5h7l9 9-6.5 6.5-9.5-9.5zM8 9h.01')
export const Magnet = sign('M5 5v7a7 7 0 0 0 14 0V5h-4.5v7a2.5 2.5 0 0 1-5 0V5zM5 9h4.5M14.5 9H19')
export const CircleDashed = sign('M12 4a8 8 0 0 1 5 1.8M19.6 9.5a8 8 0 0 1-.3 5.6M16.5 18.6a8 8 0 0 1-5.5 1.3M6.8 18.1A8 8 0 0 1 4.2 13.5M4.5 9a8 8 0 0 1 3.2-3.8')
export const SelectionPlus = sign('M4 8V4h4M16 4h4v4M20 12v0M4 16v4h4M12 4h.01M4 12h.01M12 20h.01M17 14v6M14 17h6')

// Files and work
export const FloppyDisk = sign('M12 4v9M8 9.5l4 4 4-4M4 15v4.5h16V15')
export const DownloadSimple = FloppyDisk
export const Export = sign('M12 14V4M8 7.5l4-4 4 4M4 13v6.5h16V13')
export const FilePlus = sign('M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5M12.2 11.5v5.5M9.5 14.2h5.5')
export const FileAudio = sign('M6 3.5h8l4.5 4.5v12.5H6zM14 3.5V8h4.5M9 14v1.5M11.2 12v5.5M13.4 13v3.5M15.6 14v1.5')
export const FolderOpen = sign('M3.5 19V5h6l2 2.5h8V11M3.5 19l3-8h15l-3 8z')
export const Copy = sign('M8.5 8.5H20V20H8.5zM15.5 8.5V4H4v11.5h4.5')
export const PencilSimple = sign('M5 15.5 15.5 5l3.5 3.5L8.5 19H5zM13 7.5l3.5 3.5')
export const Trash = sign('M4.5 7h15M9 7V4h6v3M6.5 7l1 13h9l1-13M10.5 11v5.5M13.5 11v5.5')
export const Waveform = sign('M4 10v4M8 6v12M12 9v6M16 4v16M20 10v4')
export const WaveSine = sign('M3 12c2.5-9.5 6.5-9.5 9 0s6.5 9.5 9 0')
export const MusicNotes = sign('M9 17.5V6l10-2v11.5M9 17.5a2.5 2 0 1 1-5 0 2.5 2 0 0 1 5 0zM19 15.5a2.5 2 0 1 1-5 0 2.5 2 0 0 1 5 0zM9 9.5l10-2')
export const GraduationCap = sign('M12 5 2.5 9.5 12 14l9.5-4.5zM6.5 11.5V16c3 3 8 3 11 0v-4.5M21.5 9.5V15')
