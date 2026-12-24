"""SYNTH-01 Grotesk Engraved: an original single-stroke alphabet. Cap height 1, baseline 0.

Characteristics: squared bowls, flat vertices on A M N V W, terminals cut by a round tool.
Glyphs are lists of polylines; `ribbons` turns a string into flat triangles.
"""
from math import atan2, cos, hypot, pi, sin

SEG = 4          # segments per quarter bowl
GAP = 0.35       # side gap between glyph boxes, in cap heights


def _arc(cx, cy, r, a0, a1, n=SEG):
    return [(cx + r * cos((a0 + (a1 - a0) * i / n) * pi / 180), cy + r * sin((a0 + (a1 - a0) * i / n) * pi / 180))
            for i in range(n + 1)]


def _rr(x0, y0, x1, y1, r):
    """Quarter bowls of a rounded box, counter-clockwise."""
    return dict(tr=_arc(x1 - r, y1 - r, r, 0, 90), tl=_arc(x0 + r, y1 - r, r, 90, 180),
                bl=_arc(x0 + r, y0 + r, r, 180, 270), br=_arc(x1 - r, y0 + r, r, 270, 360))


def _glyphs():
    g = {}
    w = .62
    b = _rr(0, 0, w, 1, .27)
    ring = b['tr'] + b['tl'] + b['bl'] + b['br']
    g['O'] = (w, [ring + ring[:1]])
    g['0'] = (.56, [(lambda q: q + q[:1])(sum(_rr(0, 0, .56, 1, .26).values(), []))])
    g['Q'] = (w, [ring + ring[:1], [(.38, .24), (.66, -.06)]])
    g['C'] = (w, [[(w, .71)] + b['tr'] + b['tl'] + b['bl'] + b['br'] + [(w, .29)]])
    g['G'] = (w, [[(w, .73)] + b['tr'] + b['tl'] + b['bl'] + b['br'] + [(w, .46)], [(w, .46), (.36, .46)]])
    d = _rr(-.4, 0, w, 1, .32)
    g['D'] = (w, [[(0, 0), (w - .32, 0)] + d['br'] + d['tr'] + [(0, 1)], [(0, 1), (0, 0)]])
    g['U'] = (w, [[(0, 1), (0, .27)] + b['bl'] + b['br'] + [(w, 1)]])
    g['J'] = (.5, [[(.5, 1), (.5, .25)] + _arc(.25, .25, .25, 0, -90) + _arc(.25, .25, .25, -90, -170)])
    s = _arc(.3525, .7625, .2375, 10, 90) + _arc(.2375, .7625, .2375, 90, 180) + _arc(.2375, .7625, .2375, 180, 270)
    s += _arc(w - .2625, .2625, .2625, 90, 0) + _arc(w - .2625, .2625, .2625, 0, -90) + _arc(.25, .25, .25, 270, 190)
    g['S'] = (w, [s])
    p = _arc(w - .27, .73, .27, 90, 0) + _arc(w - .27, .73, .27, 0, -90)
    g['P'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + p + [(0, .46)]])
    g['R'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + p + [(0, .46)], [(.32, .46), (w, 0)]])
    b1 = _arc(.34, .765, .235, 90, 0, 3) + _arc(.34, .765, .235, 0, -90, 3)
    b2 = _arc(w - .265, .265, .265, 90, 0) + _arc(w - .265, .265, .265, 0, -90)
    g['B'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + b1 + [(0, .53)], [(.3, .53)] + b2 + [(0, 0)]])
    g['A'] = (.68, [[(0, 0), (.265, 1)], [(.265, 1), (.415, 1)], [(.415, 1), (.68, 0)], [(.09, .32), (.59, .32)]])
    g['V'] = (.66, [[(0, 1), (.26, 0)], [(.26, 0), (.40, 0)], [(.40, 0), (.66, 1)]])
    g['W'] = (.94, [[(0, 1), (.2, 0)], [(.2, 0), (.28, 0)], [(.28, 0), (.47, .78)], [(.47, .78), (.66, 0)],
                    [(.66, 0), (.74, 0)], [(.74, 0), (.94, 1)]])
    g['M'] = (.76, [[(0, 0), (0, 1)], [(0, 1), (.33, .3)], [(.33, .3), (.43, .3)], [(.43, .3), (.76, 1)], [(.76, 1), (.76, 0)]])
    g['N'] = (.64, [[(0, 0), (0, 1)], [(0, 1), (.64, 0)], [(.64, 0), (.64, 1)]])
    g['E'] = (.52, [[(.52, 1), (0, 1)], [(0, 1), (0, 0)], [(0, 0), (.52, 0)], [(0, .52), (.44, .52)]])
    g['F'] = (.50, [[(.5, 1), (0, 1)], [(0, 1), (0, 0)], [(0, .5), (.42, .5)]])
    g['H'] = (.62, [[(0, 0), (0, 1)], [(.62, 0), (.62, 1)], [(0, .52), (.62, .52)]])
    g['I'] = (.0, [[(0, 0), (0, 1)]])
    g['K'] = (.60, [[(0, 0), (0, 1)], [(.57, 1), (0, .40)], [(.2, .60), (.60, 0)]])
    g['L'] = (.48, [[(0, 1), (0, 0)], [(0, 0), (.48, 0)]])
    g['T'] = (.60, [[(0, 1), (.6, 1)], [(.3, 1), (.3, 0)]])
    g['X'] = (.62, [[(0, 0), (.62, 1)], [(0, 1), (.62, 0)]])
    g['Y'] = (.64, [[(0, 1), (.32, .46)], [(.64, 1), (.32, .46)], [(.32, .46), (.32, 0)]])
    g['Z'] = (.58, [[(0, 1), (.58, 1)], [(.58, 1), (0, 0)], [(0, 0), (.58, 0)]])
    g['1'] = (.24, [[(0, .78), (.24, 1)], [(.24, 1), (.24, 0)]])
    g['2'] = (.56, [[(0, .74)] + _arc(.28, .72, .28, 175, 90) + _arc(.28, .72, .28, 90, -35) + [(0, 0)], [(0, 0), (.56, 0)]])
    g['3'] = (.56, [_arc(.27, .755, .245, 160, 90) + _arc(.27, .755, .245, 90, -90) + [(.2, .51)],
                    [(.27, .51)] + _arc(.30, .255, .255, 90, -90) + _arc(.26, .255, .255, -90, -165)])
    g['4'] = (.60, [[(.38, 1), (0, .28)], [(0, .28), (.60, .28)], [(.44, .56), (.44, 0)]])
    g['5'] = (.56, [[(.50, 1), (.06, 1)], [(.06, 1), (.03, .56)], [(.03, .56), (.24, .62)] + _arc(.25, .31, .31, 80, -90) + _arc(.25, .27, .27, -90, -160)])
    six = _arc(.28, .31, .28, 0, 360, 14)
    g['6'] = (.56, [six, [(0, .31), (.02, .5), (.12, .74), (.34, 1)]])
    g['9'] = (.56, [[(.56 - x, 1 - y) for x, y in six], [(.56, .69), (.54, .5), (.44, .26), (.22, 0)]])
    g['7'] = (.54, [[(0, 1), (.54, 1)], [(.54, 1), (.17, 0)]])
    g['8'] = (.56, [[(.28 + .235 * cos(t * pi / 6), .765 + .235 * sin(t * pi / 6)) for t in range(13)],
                    [(.28 + .28 * cos(t * pi / 6), .265 + .265 * sin(t * pi / 6)) for t in range(13)]])
    g['+'] = (.46, [[(0, .5), (.46, .5)], [(.23, .27), (.23, .73)]])
    g['-'] = (.38, [[(0, .5), (.38, .5)]])
    g['/'] = (.42, [[(0, -.06), (.42, 1.06)]])
    g['.'] = (.06, [[(.03, 0), (.03, .001)]])
    g['#'] = (.62, [[(.14, .04), (.24, .96)], [(.40, .04), (.50, .96)], [(.02, .33), (.58, .33)], [(.06, .67), (.62, .67)]])
    g['&'] = (.68, [[(.68, 0), (.14, .64)] + _arc(.29, .795, .205, 220, 90, 5) + _arc(.29, .795, .205, 90, -50, 5) +
                    [(.12, .43)] + _arc(.24, .24, .24, 140, 270, 5) + [(.42, .04), (.64, .38)]])
    g[' '] = (.30, [])
    # waveform pictograms, one cap square
    n = 10
    g['~sine'] = (1, [[(i / n, .5 + .42 * sin(2 * pi * i / n)) for i in range(n + 1)]])
    g['~triangle'] = (1, [[(0, .5), (.25, .92)], [(.25, .92), (.75, .08)], [(.75, .08), (1, .5)]])
    g['~saw'] = (1, [[(0, .1), (.8, .9)], [(.8, .9), (.8, .1)], [(.8, .1), (1, .3)]])
    g['~ramp'] = g['~saw']
    g['~pulse'] = (1, [[(0, .1), (0, .9)], [(0, .9), (.38, .9)], [(.38, .9), (.38, .1)], [(.38, .1), (1, .1)], [(1, .1), (1, .5)]])
    g['~square'] = (1, [[(0, .1), (0, .9)], [(0, .9), (.5, .9)], [(.5, .9), (.5, .1)], [(.5, .1), (1, .1)], [(1, .1), (1, .5)]])
    g['~random'] = (1, [[(0, .3), (.25, .3)], [(.25, .3), (.25, .85)], [(.25, .85), (.5, .85)], [(.5, .85), (.5, .1)],
                        [(.5, .1), (.75, .1)], [(.75, .1), (.75, .6)], [(.75, .6), (1, .6)]])
    return g


GLYPHS = _glyphs()


def chars(text):
    return [text] if text.startswith('~') else list(text)


def width(text, cap, track=0.0, weight=.19):
    cs = chars(text)
    return cap * (sum(GLYPHS[c][0] for c in cs) + (GAP + track) * (len(cs) - 1) + weight)


def strokes(text, cap, x=0.0, y=0.0, anchor='c', track=0.0, weight=.19):
    """Polylines in mm. y is the vertical centre of the caps."""
    total = width(text, cap, track, weight)
    pen = x - (total / 2 if anchor == 'c' else total if anchor == 'r' else 0) + cap * weight / 2
    out = []
    for c in chars(text):
        gw, lines = GLYPHS[c]
        out += [[(pen + px * cap, y + (py - .5) * cap) for px, py in line] for line in lines]
        pen += (gw + GAP + track) * cap
    return out


def ribbon(line, w, caps=5):
    """Flat ribbon with round caps: (verts, faces, run of each vert). Splits at sharp corners so joins stay round."""
    pts = [line[0]]
    for p in line[1:]:
        if hypot(p[0] - pts[-1][0], p[1] - pts[-1][1]) > 1e-7:
            pts.append(p)
    verts, faces, level = [], [], []
    if len(pts) == 1:
        pts.append((pts[0][0], pts[0][1] + 1e-6))
    runs, cur = [], [pts[0]]
    for i in range(1, len(pts)):
        cur.append(pts[i])
        if i < len(pts) - 1:
            a = atan2(pts[i][1] - pts[i - 1][1], pts[i][0] - pts[i - 1][0])
            b = atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0])
            d = abs((b - a + pi) % (2 * pi) - pi)
            if d > .9:
                runs.append(cur)
                cur = [pts[i]]
    runs.append(cur)
    h = w / 2
    for r, run in enumerate(runs):
        n, base = len(run), len(verts)
        dirs = []
        for i in range(n - 1):
            dx, dy = run[i + 1][0] - run[i][0], run[i + 1][1] - run[i][1]
            q = hypot(dx, dy)
            dirs.append((dx / q, dy / q))
        for i, (px, py) in enumerate(run):
            d0, d1 = dirs[max(0, i - 1)], dirs[min(n - 2, i)]
            tx, ty = d0[0] + d1[0], d0[1] + d1[1]
            q = hypot(tx, ty)
            tx, ty = tx / q, ty / q
            m = h / max(.5, tx * d1[0] + ty * d1[1])
            verts += [(px - ty * m, py + tx * m), (px + ty * m, py - tx * m)]
            if i:
                k = base + 2 * i
                faces.append((k - 2, k - 1, k + 1, k))
        for end, d in ((0, (-dirs[0][0], -dirs[0][1])), (n - 1, dirs[-1])):
            px, py = run[end]
            a0 = atan2(d[1], d[0]) - pi / 2
            k = len(verts)
            verts += [(px + h * cos(a0 + pi * j / caps), py + h * sin(a0 + pi * j / caps)) for j in range(caps + 1)]
            faces.append(tuple(range(k, k + caps + 1)))
        level += [r] * (len(verts) - len(level))
    return verts, faces, level
