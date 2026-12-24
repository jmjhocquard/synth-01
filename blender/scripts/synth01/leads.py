"""The rendered patch: which leads are plugged in, the curve each one takes, and what it covers. Stdlib only."""
from math import dist, hypot

from . import layout, view
from .spec import *

R_CABLE = 1.6
PLUG_LEN = 27.0        # the lead leaves the plug here, above the panel
BOOT = 13.0            # flexible part of the strain relief, beyond the plug
AUDIO, CV = 'Orange', 'Sage'
MAX_COVER = {'cam:front': .10, 'cam:hero': .25}     # share of a control or jack label a lead may cover; titles: nothing
#        from           to           lead   lift  sag (mm of the curve's handles: off the panel, down the panel)
PATCH = [('mixer.out', 'filter.env', CV, 30, 4), ('vca.out', 'util.a', CV, 30, 12),
         ('drive.out', 'chorus.in', AUDIO, 38, 24), ('chorus.out', 'reverb.in', AUDIO, 38, 24)]


def route(a, b, lift, sag, n=90):
    """Panel mm. Straight through each plug, then one cubic that leaves both along the plug's axis and hangs down-panel."""
    p0, p3 = (*a, PLUG_LEN), (*b, PLUG_LEN)
    # the handles rise along the plug first, so the lead bends gradually and never at the plug
    lean = .16
    p1 = (a[0] + (b[0] - a[0]) * lean, a[1] - sag * .35, PLUG_LEN + lift)
    p2 = (b[0] - (b[0] - a[0]) * lean, b[1] - sag * .35, PLUG_LEN + lift)
    out = [(*a, 0.0), (*a, PLUG_LEN * .5)]
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        w = (u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3)
        hang = sag * (4 * t * u) ** 2                              # flat at the plugs, full in the middle
        q = [sum(k * p[j] for k, p in zip(w, (p0, p1, p2, p3))) for j in range(3)]
        out.append((q[0], q[1] - hang, q[2] - hang * .45))
    return out + [(*b, PLUG_LEN * .5), (*b, 0.0)]


def bend(pts):
    """Smallest radius of curvature along the free lead, mm, and the sharpest turn between two samples, radians."""
    r = 1e9
    for a, b, c in zip(pts[1:], pts[2:], pts[3:-1]):
        p, q, s = dist(a, b), dist(b, c), dist(a, c)
        h = (p + q + s) / 2
        area = max(h * (h - p) * (h - q) * (h - s), 1e-12) ** .5
        r = min(r, p * q * s / (4 * area))
    return r


def report():
    """(problems, lines): what each lead covers in the front and hero views, and its clearances."""
    port = {j['dir'] + j['id']: (j['x'], j['y']) for j in PORTS}
    bad, lines = [], []
    grids = []
    for t in (t for s, t in view.labels() if s == 'panel' and t['kind'] in ('title', 'control', 'jack')):
        x0, y0, x1, y1 = layout.text_box(t)
        G = [(x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * j / 4, 0) for i in range(13) for j in range(5)]
        grids.append((t, x0, x1, y0, y1, {cam: [view.project(cam, view.TO['panel'](g)) for g in G] for cam in ('cam:front', 'cam:hero')}))
    big = [p for p in PARAMS if p['id'] == 'filter.cutoff'][0]
    knobs = [(p['x'], p['y'], KNOBL_R if p['kind'] == 'knobL' else KNOB_R, KNOBL_H if p['kind'] == 'knobL' else KNOB_H)
             for p in PARAMS if p['kind'] in ('knob', 'knobL', 'selector')]
    for a, b, _, *shape in PATCH:
        name = f'{a} > {b}'
        pts = route(port['out' + a], port['in' + b], *shape)
        r = bend(pts)
        gap = min(max(hypot(x - kx, y - ky) - kr, z - kh) for x, y, z in pts[2:-2] for kx, ky, kr, kh in knobs) - R_CABLE
        low = min(z for _, _, z in pts[2:-2]) - R_CABLE
        if r < 9:
            bad.append(f'{name} bends to {r:.1f} mm')
        if min(gap, low) < .3:
            bad.append(f'{name} touches a control or the panel ({gap:.1f}, {low:.1f} mm)')
        over = {}
        for cam in ('cam:front', 'cam:hero'):
            path = []
            for (x, y, z) in pts:
                q = view.project(cam, view.TO['panel']((x, y, z)))
                e = view.project(cam, view.TO['panel']((x + (3.6 if z < PLUG_LEN + 1 else R_CABLE), y, z)))
                path.append((*q, hypot(e[0] - q[0], e[1] - q[1])))
            fine = [tuple(u + (v - u) * k / 2 for u, v in zip(p, q)) for p, q in zip(path, path[1:]) for k in range(2)]
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            for t, x0, x1, y0, y1, G in grids:
                if x1 < min(xs) - 45 or x0 > max(xs) + 45 or y1 < min(ys) - 20 or y0 > max(ys) + 60:
                    continue
                g = G[cam]
                n = sum(any(hypot(px - u, py - v) < w for u, v, w in fine) for px, py in g) / len(g)
                if n and t['kind'] == 'title':
                    bad.append(f"{name} crosses the title {t['text']} in {cam}")
                elif n > MAX_COVER[cam]:
                    over.setdefault(cam, []).append(f"{t['text']} {n:.0%}")
                    bad.append(f"{name} covers {n:.0%} of the label {t['text']} in {cam}")
            c = [view.project(cam, view.TO['panel']((big['x'] + KNOBL_R * i, big['y'] + KNOBL_R * j, KNOBL_H * k))) for i in (-1, 1) for j in (-1, 1) for k in (0, 1)]
            if any(min(q[0] for q in c) < u < max(q[0] for q in c) and min(q[1] for q in c) < v < max(q[1] for q in c) for u, v, _ in fine):
                bad.append(f'{name} crosses the filter knob in {cam}')
        lines.append(f'{name}: tightest bend {r:.1f} mm, clear of controls by {gap:.1f} mm, of the panel by {low:.1f} mm, labels covered {over or "none"}')
    return bad, lines
