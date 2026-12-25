"""Builds the web font from the instrument's own lettering, so the page and the panel share one alphabet.

    uv run --with fonttools --with brotli --with shapely scripts/build-font.py

The centre lines come from blender/scripts/synth01/font.py. Curves are drawn finer here, a few signs the panel does not need are
added, and small letters show as capitals. Writes src/ui/fonts/synth01-engraved.woff2.
"""
from math import cos, pi, sin
from pathlib import Path

from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import LineString, Point
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parent.parent
UPM, CAP, WEIGHT, GAP = 1000, 700, .165, .30

ns = {}
exec(compile((ROOT / 'blender/scripts/synth01/font.py').read_text(), 'font.py', 'exec'), ns)


def fine(cx, cy, r, a0, a1, n=0):
    k = max(3, int(abs(a1 - a0) / 7.5))
    return [(cx + r * cos((a0 + (a1 - a0) * i / k) * pi / 180), cy + r * sin((a0 + (a1 - a0) * i / k) * pi / 180)) for i in range(k + 1)]


ns['_arc'] = fine
G = ns['_glyphs']()
G['8'] = (.56, [fine(.28, .765, .235, 0, 360), fine(.28, .265, .28, 0, 360)])
dot = [(.03, 0), (.03, .001)]
G.update({
    ',': (.08, [[(.06, .02), (0, -.16)]]),
    ':': (.06, [[(.03, .12), (.03, .121)], [(.03, .66), (.03, .661)]]),
    "'": (.0, [[(0, 1), (0, .78)]]),
    '!': (.06, [[(.03, 1), (.03, .32)], dot]),
    '?': (.52, [[(0, .76)] + fine(.26, .74, .26, 175, -60) + [(.26, .30)], [(.26, 0), (.26, .001)]]),
    '(': (.2, [fine(.62, .5, .62, 128, 232)]),
    ')': (.2, [fine(-.42, .5, .62, 52, -52)]),
    '%': (.72, [fine(.15, .83, .15, 0, 360), fine(.57, .17, .15, 0, 360), [(.58, 1), (.14, 0)]]),
    '=': (.46, [[(0, .36), (.46, .36)], [(0, .64), (.46, .64)]]),
    '\u2212': (.46, [[(0, .5), (.46, .5)]]),
    '\u00d7': (.40, [[(0, .3), (.4, .7)], [(0, .7), (.4, .3)]]),
    '\u2013': (.5, [[(0, .5), (.5, .5)]]),
    '\u2192': (.7, [[(0, .5), (.7, .5)], [(.46, .74), (.7, .5)], [(.7, .5), (.46, .26)]]),
    '\u00b7': (.06, [[(.03, .5), (.03, .501)]]),
})
names = {' ': 'space', '+': 'plus', '-': 'hyphen', '/': 'slash', '.': 'period', '#': 'numbersign', '&': 'ampersand', ',': 'comma', ':': 'colon', "'": 'quotesingle',
         '!': 'exclam', '?': 'question', '(': 'parenleft', ')': 'parenright', '%': 'percent', '=': 'equal', '\u2212': 'minus', '\u00d7': 'multiply', '\u2013': 'endash',
         '\u2192': 'arrowright', '\u00b7': 'periodcentered'}
digits = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine']
FIGURE = .60


def outline(lines, dx):
    shape = unary_union([(LineString(q) if len(set(q)) > 1 and Point(q[0]).distance(Point(q[-1])) + LineString(q).length > .01 else Point(q[0])).buffer(WEIGHT / 2, quad_segs=6) for q in lines])
    shape = shape.simplify(.0012)
    pen = TTGlyphPen(None)
    for poly in getattr(shape, 'geoms', [shape]):
        for ring, clockwise in [(poly.exterior, True), *((r, False) for r in poly.interiors)]:
            pts = [(round((x + dx) * CAP), round(y * CAP)) for x, y in ring.coords[:-1]]
            if ring.is_ccw == clockwise:
                pts.reverse()
            pen.moveTo(pts[0])
            for p in pts[1:]:
                pen.lineTo(p)
            pen.closePath()
    return pen.glyph()


glyphs, metrics, cmap = {}, {}, {}
empty = TTGlyphPen(None).glyph()
glyphs['.notdef'], metrics['.notdef'] = outline([[(0, 0), (.5, 0), (.5, 1), (0, 1), (0, 0)]], .2), (630, 0)
for c, (w, lines) in G.items():
    if c.startswith('~'):
        name, code = f'wave.{c[1:]}', None
    else:
        name, code = (digits[int(c)] if c.isdigit() else names.get(c, c)), ord(c)
    side = (WEIGHT + GAP) / 2
    adv = w + 2 * side
    # Figures share one width, so that numbers stand still while they change.
    if c.isdigit():
        side, adv = (FIGURE + 2 * side - w) / 2, FIGURE + 2 * side
    if c == ' ':
        glyphs[name], metrics[name] = empty, (round(.42 * CAP), 0)
    else:
        glyphs[name] = outline(lines, side)
        metrics[name] = (round(adv * CAP), 0)
    if code:
        cmap[code] = name
        if c.isalpha():
            cmap[ord(c.lower())] = name
order = list(glyphs)
fb = FontBuilder(UPM, isTTF=True)
fb.setupGlyphOrder(order)
fb.setupCharacterMap(cmap)
fb.setupGlyf(glyphs)
glyf = fb.font['glyf']
fb.setupHorizontalMetrics({n: (metrics[n][0], getattr(glyf[n], 'xMin', 0) or 0) for n in order})
fb.setupHorizontalHeader(ascent=880, descent=-220)
fb.setupNameTable({'familyName': 'Synth01 Engraved', 'styleName': 'Regular', 'copyright': 'Copyright 2026 the SYNTH-01 author. MIT licence.',
                   'licenseDescription': 'MIT licence, as the rest of SYNTH-01.', 'version': 'Version 2.000'})
fb.setupOS2(sTypoAscender=880, sTypoDescender=-220, sCapHeight=CAP, sxHeight=CAP, usWinAscent=900, usWinDescent=230)
fb.setupPost()
fea = 'feature kern {\n' + ''.join(f'  pos {a} {b} {v};\n' for a, b, v in [
    *[(a, b, -60) for a in 'A' for b in 'VWYT'], *[(a, 'A', -60) for a in 'VWYTFP'], *[('L', b, -70) for b in 'TVWY'], *[(a, b, -35) for a in 'KRX' for b in 'COGQ'],
    ('T', 'O', -30), ('O', 'T', -20), ('H', 'hyphen', -30), ('hyphen', 'zero', -40),
]) + '} kern;'
addOpenTypeFeaturesFromString(fb.font, fea)
fb.font.flavor = 'woff2'
out = ROOT / 'src/ui/fonts/synth01-engraved.woff2'
fb.save(out)
print(out.name, out.stat().st_size, 'bytes,', len(order), 'glyphs')
