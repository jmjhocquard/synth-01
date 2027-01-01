"""Draws the figures of the glass: fourteen segments and a point, slightly leaning. Writes src/ui/fonts/synth01-segment.woff2.

    uv run --with fonttools --with brotli scripts/build-segment-font.py

`~` is the whole figure with every segment, `|` the same with only the seven a number needs: laid under a reading in a faint colour
they show the segments that are out. Every sign has the same width, a point and a colon have none of a figure.
"""
from math import hypot, tan, radians
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen

UPM, W, H, T, GAP, LEAN = 1000, 430, 720, 78, 9, tan(radians(6))
SIDE = 62
L, R, B, M, U = SIDE + T / 2, SIDE + W - T / 2, T / 2, H / 2, H - T / 2
C = (L + R) / 2


def bar(a, b, t=T):
    """A segment between two corners: pointed at both ends, so that six of them close a ring with even joints."""
    (x0, y0), (x1, y1) = a, b
    n = hypot(x1 - x0, y1 - y0)
    dx, dy = (x1 - x0) / n, (y1 - y0) / n
    g, h = GAP * .72, t / 2
    p = lambda along, across: (x0 + dx * along - dy * across, y0 + dy * along + dx * across)
    return [p(g, 0), p(g + h, h), p(n - g - h, h), p(n - g, 0), p(n - g - h, -h), p(g + h, -h)]


def slash(a, b):
    """A diagonal cut level at top and bottom, kept clear of the ring."""
    (x0, y0), (x1, y1) = a, b
    w = T * .86
    s = 1 if x1 > x0 else -1
    return [(x0, y0), (x0 + s * w * .55, y0), (x1, y1 + w * .9), (x1, y1), (x1 - s * w * .55, y1), (x0, y0 - w * .9)]


e = T / 2 + GAP
SEG = {
    'a': bar((L, U), (R, U)), 'b': bar((R, U), (R, M)), 'c': bar((R, M), (R, B)), 'd': bar((L, B), (R, B)), 'e': bar((L, M), (L, B)), 'f': bar((L, U), (L, M)),
    'g': bar((L, M), (C, M)), 'h': bar((C, M), (R, M)),
    'i': slash((L + e, U - e), (C - e, M + e)), 'j': bar((C, U - T * .35), (C, M)), 'k': slash((R - e, U - e), (C + e, M + e)),
    'l': slash((C - e, M - e), (L + e, B + e)), 'm': bar((C, M), (C, B + T * .35)), 'n': slash((C + e, M - e), (R - e, B + e)),
}
SIGNS = {
    '0': 'abcdef', '1': 'bc', '2': 'abghed', '3': 'abhgcd', '4': 'fghbc', '5': 'afghcd', '6': 'afghecd', '7': 'abc', '8': 'abcdefgh', '9': 'abcdfgh',
    'A': 'abcefgh', 'B': 'abcdhjm', 'C': 'afed', 'D': 'abcdjm', 'E': 'afedgh', 'F': 'afegh', 'G': 'afedch', 'H': 'febcgh', 'I': 'adjm', 'J': 'bcde', 'K': 'fegkn',
    'L': 'fed', 'M': 'efikbc', 'N': 'efinbc', 'O': 'abcdef', 'P': 'abfegh', 'Q': 'abcdefn', 'R': 'abfeghn', 'S': 'afghcd', 'T': 'ajm', 'U': 'fedcb', 'V': 'felk',
    'W': 'feln cb'.replace(' ', ''), 'X': 'ikln', 'Y': 'ikm', 'Z': 'akld', '-': 'gh', '−': 'gh', '+': 'ghjm', '/': 'kl', '\\': 'in', '_': 'd', '*': 'ghjmikln', '~': 'abcdefghijklmn', '|': 'abcdefgh',
    '%': 'fgjkl mhc'.replace(' ', ''), '#': 'bcjmghd', "'": 'j', '"': 'fj', '=': 'dgh', '<': 'kn', '>': 'il', '(': 'kn', ')': 'il', '[': 'afed', ']': 'abcd', '?': 'abhm', ' ': '',
}
lean = lambda pts: [(round(x + y * LEAN), round(y)) for x, y in pts]


def glyph(polys):
    pen = TTGlyphPen(None)
    for p in polys:
        q = lean(p)
        if sum((q[i][0] * q[(i + 1) % len(q)][1] - q[(i + 1) % len(q)][0] * q[i][1]) for i in range(len(q))) > 0:
            q = q[::-1]
        pen.moveTo(q[0])
        for c in q[1:]:
            pen.lineTo(c)
        pen.closePath()
    return pen.glyph()


glyphs, widths, cmap = {'.notdef': glyph([])}, {'.notdef': W + 2 * SIDE}, {}
for ch, segs in SIGNS.items():
    n = f'u{ord(ch):04X}'
    glyphs[n], widths[n], cmap[ord(ch)] = glyph([SEG[s] for s in segs]), W + 2 * SIDE, n
    if ch.isalpha():
        cmap[ord(ch.lower())] = n
dot = lambda y: [(0, y), (T, y), (T, y + T), (0, y + T)]
for ch, ys in {'.': [0], ',': [0], ':': [H * .24, H * .62], '·': [M - T / 2]}.items():
    n = f'u{ord(ch):04X}'
    glyphs[n], widths[n], cmap[ord(ch)] = glyph([dot(y) for y in ys]), T, n

order = list(glyphs)
fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
fb.setupHorizontalMetrics({n: (widths[n], glyphs[n].xMin if glyphs[n].numberOfContours else 0) for n in order})
fb.setupHorizontalHeader(ascent=H + 60, descent=-60)
fb.setupNameTable({'familyName': 'SYNTH-01 Segments', 'styleName': 'Regular', 'copyright': 'SYNTH-01, MIT'})
fb.setupOS2(sTypoAscender=H + 60, sTypoDescender=-60, sTypoLineGap=0, usWinAscent=H + 60, usWinDescent=60, sCapHeight=H, sxHeight=H)
fb.setupPost()
fb.font.flavor = 'woff2'
out = Path(__file__).resolve().parent.parent / 'src/ui/fonts/synth01-segment.woff2'
fb.save(out)
print(out.stat().st_size, 'bytes,', len(order), 'signs')
