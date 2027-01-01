"""Builds the text face of the studio from Hubot Sans: the same letters with a plain zero, under a name of its own.

    uv run --with fonttools --with brotli scripts/build-text-font.py <folder with hubot-sans.woff2 and hubot-sans-ext.woff2>

The zero of Hubot Sans carries a bar across its middle. At the size of a value it reads as a theta or an eight, so the bar is taken out.
The Open Font License keeps the name "Hubot" for the original, so the result is called "Synth01 Text". Its licence and its credits stay.
Writes src/ui/fonts/synth01-text.woff2 and synth01-text-ext.woff2.
"""
import sys
from pathlib import Path

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates

OUT = Path(__file__).resolve().parent.parent / 'src/ui/fonts'
NAME = 'Synth01 Text'


def zeros(font):
    """The zero, and the one as wide as every other figure that takes its place in columns."""
    yield 'zero'
    gsub = font['GSUB'].table
    for record in gsub.FeatureList.FeatureRecord:
        if record.FeatureTag == 'tnum':
            for i in record.Feature.LookupListIndex:
                for table in gsub.LookupList.Lookup[i].SubTable:
                    table = getattr(table, 'ExtSubTable', table)
                    if 'zero' in table.mapping:
                        yield table.mapping['zero']
            return


def plain_zero(font, name):
    """Drops the last outline of a zero, the bar, from the glyph and from what the weight axis does to it."""
    glyf = font['glyf']
    zero = glyf[name]
    if zero.numberOfContours != 3:
        raise SystemExit('The zero is not the one this script knows: an outer line, an inner line and a bar.')
    moves = font['gvar'].variations[name]  # Read before the outline gets shorter: it is checked against it.
    points = zero.endPtsOfContours[1] + 1
    gone = zero.endPtsOfContours[2] + 1 - points
    zero.endPtsOfContours = zero.endPtsOfContours[:2]
    zero.numberOfContours = 2
    zero.coordinates = GlyphCoordinates(list(zero.coordinates)[:points])
    zero.flags = zero.flags[:points]
    zero.recalcBounds(glyf)
    for v in moves:
        v.coordinates = v.coordinates[:points] + v.coordinates[points + gone:]


for was, now in (('hubot-sans', 'synth01-text'), ('hubot-sans-ext', 'synth01-text-ext')):
    font = TTFont(Path(sys.argv[1]) / f'{was}.woff2')
    if 'zero' in font.getGlyphOrder():
        for name in list(zeros(font)):
            plain_zero(font, name)
    for n in font['name'].names:
        if n.nameID in (1, 3, 4, 6, 16, 25):
            n.string = (NAME if n.nameID in (1, 4, 16) else NAME.replace(' ', '')) + (' Regular' if n.nameID == 4 else '')
    font.flavor = 'woff2'
    font.save(OUT / f'{now}.woff2')
    print(now, (OUT / f'{now}.woff2').stat().st_size)
