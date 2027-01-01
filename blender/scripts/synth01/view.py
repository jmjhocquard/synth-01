"""Cameras and an analytic legibility check: which share of every printed label the controls hide. Stdlib only.

Rays run from a grid of points on each label's box to the camera and are tested against upright cylinders and
boxes, each in the frame of the surface it stands on. Faders and switches count over their whole travel, so the
result holds for any patch. Cables are left out: they move with the patch.
"""
from math import cos, hypot, sin

from . import layout
from .spec import *

SENSOR = 36.0


def orbit(azimuth, elevation, distance, target):
    """Camera place in metres. Azimuth 0 faces the player's side; negative is to the player's left."""
    a, e = radians(azimuth), radians(elevation)
    return tuple(t + distance * k for t, k in zip(target, (cos(e) * sin(a), -cos(e) * cos(a), sin(e))))


def _cam(az, el, dist, target, lens, fstop):
    return orbit(az, el, dist, target), target, lens, fstop


CAMS = {
    'cam:hero': _cam(-27, 44, 1.82, (.006, .044, .030), 68, 18),
    'cam:front': _cam(0, 55, 1.84, (0, .058, .034), 76, 20),
    'cam:detail': _cam(-22, 47, .62, (-.150, .104, .050), 70, 12),
    'cam:keyboard': _cam(-32, 34, .62, (-.200, -.076, .036), 70, 14),
    'cam:side': _cam(-68, 13, 1.95, (-.02, .050, .030), 80, 20),
    'cam:exploded': _cam(-27, 30, 2.9, (.012, .0, .25), 68, 28),
    'cam:top': _cam(0, 89.9, 1.95, (0, .050, .034), 76, 22),
    'cam:sockets': _cam(158, 4, 1.12, (-.045, .262, .040), 70, 18),      # the connectors and the feet
    'cam:rear': _cam(153, 24, 1.95, (.004, .050, .026), 68, 18),
    # the stills of the presentation site
    'cam:site/hero': _cam(-27, 40, 2.0, (-.030, .060, .085), 68, 18),
    'cam:site/wired': _cam(-20, 26, .62, (-.090, .238, .066), 60, 9),
    'cam:site/hands': _cam(-14, 32, .78, (-.060, -.056, .034), 62, 11),
    'cam:site/inside': _cam(-27, 30, 2.8, (-.020, .0, .25), 68, 28),
    'cam:site/back': _cam(158, 12, 1.62, (.004, .240, .070), 64, 18),
}

_c, _s = cos(RAKE), sin(RAKE)
# surface frame -> world mm and back
TO = {'panel': lambda p: (X0 + p[0], p[1] * _c - p[2] * _s, PANEL_Z + p[1] * _s + p[2] * _c),
      'deck': lambda p: (X0 + p[0], p[1] - DECK_D, DECK_Z + p[2])}
FROM = {'panel': lambda w: (w[0] - X0, w[1] * _c + (w[2] - PANEL_Z) * _s, (w[2] - PANEL_Z) * _c - w[1] * _s),
        'deck': lambda w: (w[0] - X0, w[1] + DECK_D, w[2] - DECK_Z)}


def project(cam, w, width=1920):
    """World mm -> pixels from the top left of a 16:10 frame."""
    loc, tgt, lens, _ = CAMS[cam]
    f = [t - l for t, l in zip(tgt, loc)]
    q = hypot(*f)
    f = [v / q for v in f]
    h = hypot(f[0], f[1])
    r = (f[1] / h, -f[0] / h, 0.0)
    u = (r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0])
    d = [a * .001 - b for a, b in zip(w, loc)]
    x, y, z = (sum(a * b for a, b in zip(d, v)) for v in (r, u, f))
    k = lens / SENSOR * width / z
    return width / 2 + x * k, width * .3125 - y * k


def _fit(ids, az, el, lens, fstop, fill=.92, aspect=1.6):
    """A camera that shows these modules of the panel as large as they go, wherever the plan has put them."""
    m = [q for q in MODULES if q['id'] in ids]
    box = [(x, y) for x in (min(q['x'] for q in m), max(q['x'] + q['w'] for q in m)) for y in (m[0]['y'], m[0]['y'] + m[0]['h'])]
    pts = [[c * .001 for c in TO['panel']((x, y, z))] for x, y in box for z in (0, 9)]
    d = orbit(az, el, 1, (0, 0, 0))
    a = radians(az)
    r = (cos(a), sin(a), 0)
    u = (d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0])
    dot = lambda p, q: sum(i * j for i, j in zip(p, q))
    tx = SENSOR / 2 / lens * fill
    t = [sum(p[k] for p in pts) / len(pts) for k in range(3)]
    for _ in range(8):
        q = [(dot(v, d), dot(v, r), dot(v, u)) for v in ([p[k] - t[k] for k in range(3)] for p in pts)]
        far = max(max(f + abs(x) / tx, f + abs(y) * aspect / tx) for f, x, y in q)
        xs, ys = [x / (far - f) for f, x, y in q], [y / (far - f) for f, x, y in q]
        t = [t[k] + far * ((min(xs) + max(xs)) / 2 * r[k] + (min(ys) + max(ys)) / 2 * u[k]) for k in range(3)]
    return _cam(az, el, far, tuple(t), lens, fstop)


CAMS.update({
    'cam:site/source': _fit({'oscA', 'oscB'}, -16, 50, 68, 12),
    'cam:site/motion': _fit({'lfo1', 'lfo2', 'util', 'arp'}, 14, 48, 68, 12),
    'cam:site/tone': _fit({'env2', 'vca', 'filter'}, -20, 46, 68, 12),
    'cam:site/effects': _fit({'drive', 'phaser', 'chorus', 'delay', 'reverb', 'master'}, -10, 48, 64, 14),
})


def occluders():
    """(frame, 'c', x, y, r, z1, id) or (frame, 'b', x0, y0, x1, y1, z1, id), standing on z = 0."""
    out = []
    def knob(fr, x, y, i, r=KNOB_R, grip=KNOB_GRIP_R, h=KNOB_H, skirt=.9):
        out.extend([(fr, 'c', x, y, r, skirt, i), (fr, 'c', x, y, grip, h, i)])
    box = lambda fr, x, y, wh, h, i: out.append((fr, 'b', x - wh[0] / 2, y - wh[1] / 2, x + wh[0] / 2, y + wh[1] / 2, h, i))
    for p in PARAMS:
        x, y, k, i = p['x'], p['y'], p['kind'], p['id']
        if i in LARGE:
            knob('panel', x, y, i, KNOBL_R, KNOBL_GRIP_R, KNOBL_H, 1.1)
        elif k == 'knob':
            knob('panel', x, y, i)
        elif k == 'selector':                # the bar hides a mark only while it points at it
            knob('panel', x, y, i, KNOB_R, 2.1, SELECTOR_H, SELECTOR_BASE)
        elif k == 'fader':
            w, l, h = FADER_CAP
            box('panel', x, y, (w, l + 2 * FADER_TRAVEL), h, i)
        else:
            box('panel', x, y, (SWITCH_CAP[0] + 2 * SWITCH_TRAVEL, SWITCH_CAP[1]), SWITCH_H, i)
    out += [('panel', 'c', j['x'], j['y'], JACK_NUT_R, 2.0, 'jack:' + j['id']) for j in PORTS]
    for b in DECK['buttons']:
        box('deck', b['x'], b['y'], key_size(b), key_h(b), b['id'])
    for k in DECK['knobs']:
        knob('deck', k['x'], k['y'], k['id'])
    for i in range(DECK['steps']['count']):
        box('deck', DECK['steps']['x'] + i * DECK['steps']['pitch'], DECK['steps']['y'], STEP_BTN, STEP_H, f'step{i}')
    for w in DECK['wheels']:
        box('deck', w['x'], w['y'], (WHEEL_W, 27), WHEEL_R + WHEEL_AXLE_Z, w['id'])
    q = DECK['keys']
    for k in keys():
        if k['black']:
            out.append(('deck', 'b', k['x'] - q['blackW'] / 2, KEY_REAR_Y - q['blackL'], k['x'] + q['blackW'] / 2, KEY_REAR_Y, KEY_TOP + BLACK_RISE, f"key{k['midi']}"))
        else:
            out.append(('deck', 'b', k['x'] - q['whiteW'] / 2, q['y'], k['x'] + q['whiteW'] / 2, q['y'] + q['whiteL'], KEY_TOP, f"key{k['midi']}"))
    return out


def _hides(o, p, c):
    """Does occluder o cut the segment from p (on or above the surface) to the camera c? All in o's frame."""
    top = o[-2]
    if p[2] >= top or c[2] <= p[2]:
        return False
    t0, t1 = max(0.0, -p[2] / (c[2] - p[2])), (top - p[2]) / (c[2] - p[2])
    dx, dy = c[0] - p[0], c[1] - p[1]
    if o[1] == 'c':
        t = ((o[2] - p[0]) * dx + (o[3] - p[1]) * dy) / (dx * dx + dy * dy + 1e-12)
        t = min(max(t, t0), t1)
        return hypot(p[0] + dx * t - o[2], p[1] + dy * t - o[3]) < o[4]
    for a, d, lo, hi in ((p[0], dx, o[2], o[4]), (p[1], dy, o[3], o[5])):
        if abs(d) < 1e-9:
            if not lo < a < hi:
                return False
            continue
        u, v = (lo - a) / d, (hi - a) / d
        t0, t1 = max(t0, min(u, v)), min(t1, max(u, v))
    return t0 < t1


def labels():
    """Every printed text on the two playing surfaces: (surface, text dict)."""
    return [('panel', t) for t in layout.panel_print()[0]] + [('deck', t) for t in layout.deck_print()[0]]


def legibility(cam, width=1920, nx=14, ny=5):
    """[{owner, text, kind, visible, cap, stroke, by}] with cap height and stroke in pixels, worst first."""
    loc = [v * 1000 for v in CAMS[cam][0]]
    eye = {f: FROM[f](loc) for f in FROM}
    occ = occluders()
    out = []
    for surf, t in labels():
        x0, y0, x1, y1 = layout.text_box(t)
        hit, by = 0, {}
        mid = FROM['panel'](TO[surf](((x0 + x1) / 2, (y0 + y1) / 2, 0))), FROM['deck'](TO[surf](((x0 + x1) / 2, (y0 + y1) / 2, 0)))
        near = [o for o in occ if hypot((o[2] if o[1] == 'c' else (o[2] + o[4]) / 2) - mid[o[0] == 'deck'][0],
                                        (o[3] if o[1] == 'c' else (o[3] + o[5]) / 2) - mid[o[0] == 'deck'][1]) < 130]
        for i in range(nx):
            for j in range(ny):
                w = TO[surf]((x0 + (x1 - x0) * (i + .5) / nx, y0 + (y1 - y0) * (j + .5) / ny, .05))
                q = {f: FROM[f](w) for f in FROM}
                o = next((o for o in near if _hides(o, q[o[0]], eye[o[0]])), None)
                if o:
                    hit += 1
                    by[o[-1]] = by.get(o[-1], 0) + 1
        a, b = (project(cam, TO[surf]((t['x'], t['y'] + s * t['cap'] / 2, 0)), width) for s in (-1, 1))
        cap = hypot(a[0] - b[0], a[1] - b[1])
        out.append(dict(owner=t['owner'], text=t['text'], kind=t['kind'], visible=1 - hit / (nx * ny), cap=cap, stroke=cap * t['weight'],
                        by=max(by, key=by.get) if by else None))
    return sorted(out, key=lambda r: r['visible'])
