"""The rendered patch: which leads are plugged in, the curve each one takes, and what it covers. Stdlib only."""
from math import dist, hypot

from . import layout, view
from .spec import *

R_CABLE = 2.1
PLUG_LEN = 27.0        # the lead leaves the plug here, above the panel
BOOT = 13.0            # flexible part of the strain relief, beyond the plug
MAX_COVER = .30        # share of a jack label a lead may cover; nothing else on the panel at all
#        from                to              lift sag bow (mm: how far the curve rises out of the plugs, falls between them, and leans to the rear)
PATCH = [('control.mod', 'grains.position', 62, 56, 6), ('env2.out', 'filter.cv', 54, 16, 4), ('drive.out', 'master.in', 62, 30, 6)]


def route(a, b, lift, sag, bow, n=90):
    """Panel mm. Straight through each plug, then one cubic that leaves both along the plug's axis and falls towards the panel between them."""
    p0, p3 = (*a, PLUG_LEN), (*b, PLUG_LEN)
    lean = .2
    p1 = (a[0] + (b[0] - a[0]) * lean, a[1], PLUG_LEN + lift)
    p2 = (b[0] - (b[0] - a[0]) * lean, b[1], PLUG_LEN + lift)
    out = [(*a, 0.0), (*a, PLUG_LEN * .5)]
    for i in range(n + 1):
        t = i / n
        u = 1 - t
        w = (u ** 3, 3 * u * u * t, 3 * u * t * t, t ** 3)
        hang = (4 * t * u) ** 2                              # flat at the plugs, full in the middle
        q = [sum(k * p[j] for k, p in zip(w, (p0, p1, p2, p3))) for j in range(3)]
        out.append((q[0], q[1] + bow * hang, q[2] - sag * hang))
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
    texts = [t for s, t in view.labels() if s == 'panel']
    for a, b, *shape in PATCH:
        name = f'{a} > {b}'
        pts = route(port['out' + a], port['in' + b], *shape)
        r, low = bend(pts), min(z for _, _, z in pts[2:-2]) - R_CABLE
        ys = [p[1] for p in pts]
        if r < 9:
            bad.append(f'{name} bends to {r:.1f} mm')
        if low < .3:
            bad.append(f'{name} touches the panel ({low:.1f} mm)')
        if min(ys) - R_CABLE < BAY['y'] or max(ys) + R_CABLE > PANEL_H:
            bad.append(f'{name} leaves the patch bay')
        over = {}
        for cam in ('cam:front', 'cam:hero'):
            path = []
            for (x, y, z) in pts:
                q = view.project(cam, view.TO['panel']((x, y, z)))
                e = view.project(cam, view.TO['panel']((x + (3.6 if z < PLUG_LEN + 1 else R_CABLE), y, z)))
                path.append((*q, hypot(e[0] - q[0], e[1] - q[1])))
            fine = [tuple(u + (v - u) * k / 2 for u, v in zip(p, q)) for p, q in zip(path, path[1:]) for k in range(2)]
            for t in texts:
                x0, y0, x1, y1 = layout.text_box(t)
                g = [view.project(cam, view.TO['panel']((x0 + (x1 - x0) * i / 12, y0 + (y1 - y0) * j / 4, 0))) for i in range(13) for j in range(5)]
                n = sum(any(hypot(px - u, py - v) < w for u, v, w in fine) for px, py in g) / len(g)
                if n and t['kind'] not in ('jack', 'group'):
                    bad.append(f"{name} covers {t['text']} in {cam}")
                elif n > MAX_COVER:
                    over.setdefault(cam, []).append(f"{t['text']} {n:.0%}")
        lines.append(f'{name}: tightest bend {r:.1f} mm, clear of the panel by {low:.1f} mm, labels of the bay covered {over or "none"}')
    return bad, lines
