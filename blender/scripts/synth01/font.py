"""SYNTH-01 Trace: an original single-stroke alphabet. Cap height 1, baseline 0.

Every letter is laid like one of the printed wires of the patch bay: straight runs, and corners bent at one radius instead of cut.
Bowls are full half circles. Joins stay sharp only where two runs really meet.
Glyphs are lists of polylines; `ribbon` turns a line into flat triangles.
"""
from math import acos, atan2, cos, hypot, pi, sin, tan

SEG = 5          # segments per quarter bowl
GAP = 0.34       # side gap between glyph boxes, in cap heights
BEND = .17       # radius of a bent corner


def _arc(cx, cy, r, a0, a1, n=SEG):
    return [(cx + r * cos((a0 + (a1 - a0) * i / n) * pi / 180), cy + r * sin((a0 + (a1 - a0) * i / n) * pi / 180))
            for i in range(n + 1)]


def _bend(pts, r=BEND, closed=False):
    """A line through these points with its corners bent. r: one radius, or one for each inner corner."""
    n = len(pts)
    ks = range(n) if closed else range(1, n - 1)
    rs = dict(zip(ks, r if hasattr(r, '__len__') else [r] * n))
    out = []
    for k in range(n):
        p = pts[k]
        q = rs.get(k, 0)
        if not q:
            out.append(p)
            continue
        a, b = pts[k - 1], pts[(k + 1) % n]
        la, lb = hypot(a[0] - p[0], a[1] - p[1]), hypot(b[0] - p[0], b[1] - p[1])
        u, v = ((a[0] - p[0]) / la, (a[1] - p[1]) / la), ((b[0] - p[0]) / lb, (b[1] - p[1]) / lb)
        half = acos(max(-1, min(1, u[0] * v[0] + u[1] * v[1]))) / 2
        q = min(q, .5 * min(la, lb) * tan(half)) if min(la, lb) < 2.02 * q / tan(half) else q
        m = hypot(u[0] + v[0], u[1] + v[1])
        cx, cy = p[0] + (u[0] + v[0]) / m * q / sin(half), p[1] + (u[1] + v[1]) / m * q / sin(half)
        t = q / tan(half)
        a0 = atan2(p[1] + u[1] * t - cy, p[0] + u[0] * t - cx)
        a1 = atan2(p[1] + v[1] * t - cy, p[0] + v[0] * t - cx)
        d = (a1 - a0 + pi) % (2 * pi) - pi
        out += _arc(cx, cy, q, a0 * 180 / pi, (a0 + d) * 180 / pi, max(2, round(abs(d) / .42)))
    return out + out[:1] if closed else out


def _peak(pts, r):
    """A zigzag whose bent corners still reach the lines they are meant for: each corner is pushed out by what the bend takes off it."""
    q = [list(p) for p in pts]
    for _ in range(12):
        for k in range(1, len(pts) - 1):
            a, p, b = q[k - 1], q[k], q[k + 1]
            la, lb = hypot(a[0] - p[0], a[1] - p[1]), hypot(b[0] - p[0], b[1] - p[1])
            half = acos(((a[0] - p[0]) * (b[0] - p[0]) + (a[1] - p[1]) * (b[1] - p[1])) / la / lb) / 2
            p[1] = pts[k][1] + (1 if pts[k][1] > pts[k - 1][1] else -1) * (r / sin(half) - r)
    return _bend([tuple(p) for p in q], r)


def _ring(x, y, r, n=12):
    return _arc(x, y, r, 0, 360, n)


def _glyphs():
    g = {}
    w, h = .64, .32                                    # width and radius of the round letters
    top, low = _arc(h, 1 - h, h, 0, 180, 10), _arc(h, h, h, 180, 360, 10)
    oval = top + low
    g['O'] = (w, [oval + oval[:1]])
    z = .29
    oval0 = _arc(z, 1 - z, z, 0, 180, 10) + _arc(z, z, z, 180, 360, 10)
    g['0'] = (.58, [oval0 + oval0[:1]])
    g['Q'] = (w, [oval + oval[:1], [(.40, .24), (.68, -.05)]])
    g['C'] = (w, [_arc(h, 1 - h, h, 12, 180, 10) + _arc(h, h, h, 180, 348, 10)])
    g['G'] = (w, [_arc(h, 1 - h, h, 18, 180, 9) + _arc(h, h, h, 180, 360, 10) + [(w, .47)], [(w, .47), (.37, .47)]])
    g['D'] = (w, [_bend([(0, 0), (w, 0), (w, 1), (0, 1)], .34), [(0, 1), (0, 0)]])
    g['U'] = (w, [[(0, 1)] + low + [(w, 1)]])
    g['J'] = (.48, [[(.48, 1)] + _arc(.24, .24, .24, 0, -165, 8)])
    q = .255
    g['S'] = (.60, [_arc(.60 - q, 1 - q, q, 20, 90, 4) + _arc(q, 1 - q, q, 90, 270, 9) + _arc(.60 - q, q, q, 90, -90, 9) + _arc(q, q, q, 270, 200, 4)])
    bowl = _arc(w - .275, .725, .275, 90, -90, 9)
    g['P'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + bowl + [(0, .45)]])
    g['R'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + bowl + [(0, .45)], [(.33, .45), (w, 0)]])
    g['B'] = (w, [[(0, 0), (0, 1)], [(0, 1)] + _arc(.35, .765, .235, 90, -90, 8) + [(0, .53)], [(.34, .53)] + _arc(w - .265, .265, .265, 90, -90, 9) + [(0, 0)]])
    g['A'] = (.68, [_peak([(0, 0), (.34, 1), (.68, 0)], .09), [(.10, .30), (.58, .30)]])
    g['V'] = (.66, [_peak([(0, 1), (.33, 0), (.66, 1)], .09)])
    g['W'] = (.98, [_peak([(0, 1), (.25, 0), (.49, .74), (.73, 0), (.98, 1)], .07)])
    g['M'] = (.78, [[(0, 0), (0, 1)], _bend([(0, 1), (.39, .22), (.78, 1)], .09), [(.78, 1), (.78, 0)]])
    g['N'] = (.64, [[(0, 0), (0, 1)], [(0, 1), (.64, 0)], [(.64, 0), (.64, 1)]])
    g['E'] = (.54, [_bend([(.54, 1), (0, 1), (0, 0), (.54, 0)]), [(0, .51), (.46, .51)]])
    g['F'] = (.52, [_bend([(.52, 1), (0, 1), (0, 0)]), [(0, .49), (.43, .49)]])
    g['H'] = (.62, [[(0, 0), (0, 1)], [(.62, 0), (.62, 1)], [(0, .51), (.62, .51)]])
    g['I'] = (.0, [[(0, 0), (0, 1)]])
    g['K'] = (.60, [[(0, 0), (0, 1)], [(.57, 1), (0, .39)], [(.20, .60), (.60, 0)]])
    g['L'] = (.50, [_bend([(0, 1), (0, 0), (.50, 0)])])
    g['T'] = (.60, [[(0, 1), (.6, 1)], [(.3, 1), (.3, 0)]])
    g['X'] = (.62, [[(0, 0), (.62, 1)], [(0, 1), (.62, 0)]])
    g['Y'] = (.64, [[(0, 1), (.32, .45)], [(.64, 1), (.32, .45)], [(.32, .45), (.32, 0)]])
    g['Z'] = (.58, [_bend([(0, 1), (.58, 1), (0, 0), (.58, 0)], .09)])
    g['1'] = (.25, [_bend([(0, .76), (.25, 1), (.25, 0)], .04)])
    g['2'] = (.56, [_arc(.28, .72, .28, 170, -38, 9) + _bend([(.47, .50), (0, 0), (.56, 0)], .07)[1:]])
    g['3'] = (.56, [_arc(.28, .76, .24, 155, -90, 10) + [(.22, .52)], [(.28, .52)] + _arc(.30, .26, .26, 90, -90, 9) + _arc(.26, .26, .26, -90, -160, 4)])
    g['4'] = (.60, [_bend([(.40, 1), (0, .28), (.60, .28)], .09), [(.44, .58), (.44, 0)]])
    g['5'] = (.56, [_bend([(.51, 1), (.06, 1), (.03, .57)], .10) + _arc(.26, .30, .30, 112, -90, 9) + _arc(.26, .26, .26, -90, -158, 4)])
    six = _ring(.28, .30, .28, 14)
    g['6'] = (.56, [six, [(0, .30)] + _arc(.56, .30, .56, 168, 112, 4) + [(.47, 1)]])
    g['9'] = (.56, [[(.56 - x, 1 - y) for x, y in line] for line in g['6'][1]])
    g['7'] = (.54, [_bend([(0, 1), (.54, 1), (.17, 0)], .10)])
    g['8'] = (.56, [_ring(.28, .765, .235, 12), _ring(.28, .265, .265, 13)])
    g['+'] = (.46, [[(0, .5), (.46, .5)], [(.23, .27), (.23, .73)]])
    g['-'] = (.38, [[(0, .5), (.38, .5)]])
    g['/'] = (.42, [[(0, -.06), (.42, 1.06)]])
    g['.'] = (.06, [[(.03, 0), (.03, .001)]])
    g['#'] = (.62, [[(.14, .04), (.24, .96)], [(.40, .04), (.50, .96)], [(.02, .33), (.58, .33)], [(.06, .67), (.62, .67)]])
    g['&'] = (.68, [[(.68, 0), (.14, .64)] + _arc(.29, .795, .205, 220, 90, 5) + _arc(.29, .795, .205, 90, -50, 5) +
                    [(.12, .43)] + _arc(.24, .24, .24, 140, 270, 5) + [(.42, .04), (.64, .38)]])
    g[' '] = (.30, [])
    g.update(_signs())
    return g


def _signs():
    """Pictograms for the positions of a selector, each on one cap square. Drawn with the same bent wire as the letters."""
    g, n = {}, 12
    def sign(name, *lines):
        g['~' + name] = (1, list(lines))
    sign('sine', [(i / n, .5 + .42 * sin(2 * pi * i / n)) for i in range(n + 1)])
    sign('triangle', _bend([(0, .5), (.25, .95), (.75, .05), (1, .5)], .05))
    sign('saw', _bend([(0, .5), (.5, .95), (.5, .05), (1, .5)], .03))
    sign('ramp', _bend([(0, .5), (.5, .95), (.5, .05), (1, .5)], .03))
    sign('pulse', _bend([(0, .08), (0, .92), (.34, .92), (.34, .08), (1, .08)], .07))
    sign('square', _bend([(0, .08), (0, .92), (.5, .92), (.5, .08), (1, .08), (1, .5)], .07))
    sign('random', _bend([(0, .35), (.25, .35), (.25, .92), (.52, .92), (.52, .08), (.78, .08), (.78, .62), (1, .62)], .05))
    # wavetables
    sign('prism', _bend([(0, .12), (.5, .95), (1, .12)], .07, True))
    sign('vowel', _arc(.5, .14, .62, 36, 144, 7), _arc(.5, .86, .62, 216, 324, 7))
    sign('reed', _arc(1.06, .5, .76, 139, 221, 7), _arc(-.06, .5, .76, -41, 41, 7), [(.5, .26), (.5, .74)])
    sign('glass', _bend([(.16, 1), (.16, .42), (.84, .42), (.84, 1)], .30), [(.5, .42), (.5, 0)], [(.24, 0), (.76, 0)])
    sign('alloy', _ring(.32, .5, .30), _ring(.68, .5, .30))
    sign('drawbar', [(.12, 1), (.12, .42)], [(.5, 1), (.5, .05)], [(.88, 1), (.88, .62)], [(0, .42), (.24, .42)], [(.38, .05), (.62, .05)], [(.76, .62), (1, .62)])
    # built-in samples
    sign('felt', [(.5, 0), (.5, .52)], _bend([(.12, .52), (.88, .52), (.88, 1), (.12, 1)], .2, True))
    sign('choir', _ring(.5, .76, .2, 9), _ring(.2, .27, .2, 9), _ring(.8, .27, .2, 9))
    sign('bottle', _bend([(.22, 0), (.78, 0), (.78, .55), (.60, .72), (.60, 1), (.40, 1), (.40, .72), (.22, .55)], .08, True))
    sign('tape', _bend([(0, .15), (1, .15), (1, .85), (0, .85)], .12, True), _ring(.28, .5, .1, 7), _ring(.72, .5, .1, 7))
    sign('kit', _arc(.5, .74, .5, 180, 360, 9)[:0] + [(.5 + .5 * cos(t * pi / 8), .74 + .2 * sin(t * pi / 8)) for t in range(17)],
         [(0, .74), (0, .24)] + [(.5 + .5 * cos(pi + t * pi / 8), .24 + .2 * sin(pi + t * pi / 8)) for t in range(9)] + [(1, .74)])
    sign('user', _bend([(0, 0), (1, 0), (1, 1), (0, 1)], .2, True), [(.5, .28), (.5, .72)], [(.28, .5), (.72, .5)])
    # ways to play a sample
    head = lambda x, y, d: [(x - d * .24, y + .24), (x, y), (x - d * .24, y - .24)]
    sign('once', [(0, .5), (.72, .5)], head(.72, .5, 1), [(1, .2), (1, .8)])
    sign('loop', _arc(.5, .5, .42, 60, 350, 12), [(.52, .68), (.71, .865)], [(.71, .865), (.78, .60)])
    sign('ping-pong', [(0, .5), (1, .5)], head(1, .5, 1), head(0, .5, -1))
    sign('reverse', [(.28, .5), (1, .5)], head(.28, .5, -1), [(0, .2), (0, .8)])
    # filter responses
    sign('low 24', _bend([(0, .78), (.55, .78), (.78, .05)], .16))
    sign('low 12', _bend([(0, .78), (.38, .78), (1, .05)], .2))
    sign('band', _bend([(0, .05), (.5, 1.05), (1, .05)], .12))
    sign('high', _bend([(1, .78), (.45, .78), (.22, .05)], .16))
    sign('notch', _bend([(0, .78), (.34, .78), (.5, .02), (.66, .78), (1, .78)], [.1, .05, .1]))
    # order of the arpeggiator
    sign('up', [(.1, .05), (.9, .92)], [(.52, .92), (.9, .92)], [(.9, .92), (.9, .52)])
    sign('down', [(.1, .95), (.9, .08)], [(.52, .08), (.9, .08)], [(.9, .08), (.9, .48)])
    sign('up-down', _bend([(0, .08), (.5, .98), (1, .08)], .05))
    sign('down-up', _bend([(0, .92), (.5, .02), (1, .92)], .05))
    sign('played', _bend([(.12, 0), (.88, 0), (.88, 1), (.12, 1)], .12, True), [(.5, 0), (.5, .42)], [(.34, 1), (.34, .42), (.66, .42), (.66, 1)])
    sign('chance', _arc(.5, .70, .28, 170, -60, 8) + [(.5, .36)], [(.5, .05), (.5, .051)])
    sign('chord', [(.1, .1), (.9, .1)], [(.1, .5), (.9, .5)], [(.1, .9), (.9, .9)])
    return g


GLYPHS = _glyphs()


def chars(text):
    """Signs of a label. A pictogram is written ~name~ and may stand among letters; the last ~ may be left out."""
    out = []
    for k, part in enumerate(text.split('~')):
        out += ['~' + part] if k % 2 else list(part)
    return out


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
                quad = (k - 2, k - 1, k + 1, k)
                # Inside a tight bend the two edges of a stroke cross: both halves still have to face up.
                halves = [(t, (verts[t[1]][0] - verts[t[0]][0]) * (verts[t[2]][1] - verts[t[0]][1]) - (verts[t[2]][0] - verts[t[0]][0]) * (verts[t[1]][1] - verts[t[0]][1]))
                          for t in ((quad[0], quad[1], quad[2]), (quad[0], quad[2], quad[3]))]
                faces += [quad] if min(a for _, a in halves) > 0 else [t if a > 0 else t[::-1] for t, a in halves if abs(a) > 1e-9]
        for end, d in ((0, (-dirs[0][0], -dirs[0][1])), (n - 1, dirs[-1])):
            px, py = run[end]
            a0 = atan2(d[1], d[0]) - pi / 2
            k = len(verts)
            verts += [(px + h * cos(a0 + pi * j / caps), py + h * sin(a0 + pi * j / caps)) for j in range(caps + 1)]
            faces.append(tuple(range(k, k + caps + 1)))
        level += [r] * (len(verts) - len(level))
    return verts, faces, level
