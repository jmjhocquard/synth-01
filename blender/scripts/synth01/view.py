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
    'cam:hero': _cam(-24, 35, 1.84, (.004, .004, .072), 68, 18),
    'cam:front': _cam(0, 35, 1.86, (0, .004, .088), 80, 20),
    'cam:detail': _cam(-20, 42, .64, (-.072, .083, .104), 70, 12),
    'cam:keyboard': _cam(-30, 33, .59, (-.226, -.102, .056), 72, 14),
    'cam:side': _cam(-78, 13, 1.75, (-.01, .012, .098), 80, 20),
    'cam:exploded': _cam(-27, 28, 2.84, (.012, -.05, .305), 68, 28),
    'cam:rear': _cam(153, 22, 1.78, (.012, .03, .092), 66, 18),
}

_c, _s = cos(RAKE), sin(RAKE)
# surface frame -> world mm and back
TO = {'panel': lambda p: (X0 + p[0], p[1] * _c - p[2] * _s, DECK_Z + p[1] * _s + p[2] * _c),
      'deck': lambda p: (X0 + p[0], p[1] - DECK_D, DECK_Z + p[2])}
FROM = {'panel': lambda w: (w[0] - X0, w[1] * _c + (w[2] - DECK_Z) * _s, (w[2] - DECK_Z) * _c - w[1] * _s),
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


def occluders():
    """(frame, 'c', x, y, r, z1, id) or (frame, 'b', x0, y0, x1, y1, z1, id), standing on z = 0."""
    out = []
    def knob(fr, x, y, i, r=KNOB_R, grip=KNOB_GRIP_R, h=KNOB_H, skirt=2.7):
        out.extend([(fr, 'c', x, y, r, skirt, i), (fr, 'c', x, y, grip, h, i)])
    for p in PARAMS:
        x, y, k, i = p['x'], p['y'], p['kind'], p['id']
        if k in ('knob', 'selector'):
            knob('panel', x, y, i, h=SELECTOR_H if k == 'selector' else KNOB_H)
        elif k == 'knobL':
            knob('panel', x, y, i, KNOBL_R, KNOBL_GRIP_R, KNOBL_H, 3.6)
        elif k == 'fader':
            w, l, h = FADER_CAP
            out.append(('panel', 'b', x - w / 2, y - FADER_TRAVEL - l / 2, x + w / 2, y + FADER_TRAVEL + l / 2, h, i))
        elif k == 'switch':
            q = SWITCH_H * sin(radians(14)) + 1.6
            out.append(('panel', 'b', x - 1.6, y - q, x + 1.6, y + q, SWITCH_H, i))
        else:
            out.append(('panel', 'b', x - BTN[0] / 2, y - BTN[1] / 2, x + BTN[0] / 2, y + BTN[1] / 2, BTN_H, i))
    out += [('panel', 'c', j['x'], j['y'], JACK_NUT_R, 2.2, 'jack:' + j['id']) for j in PORTS]
    out += [('panel', 'b', x0, 0, x1, PANEL_H, 2.6, 'cheek') for x0, x1 in ((-CHEEK, 0), (W, W + CHEEK))]
    box = lambda x, y, wh, h, i: out.append(('deck', 'b', x - wh[0] / 2, y - wh[1] / 2, x + wh[0] / 2, y + wh[1] / 2, h, i))
    for b in DECK['buttons']:
        box(b['x'], b['y'], TRANSPORT_BTN, DECK_BTN_H, b['id'])
    for k in DECK['knobs']:
        knob('deck', k['x'], k['y'], k['id'])
    for i in range(DECK['steps']['count']):
        box(DECK['steps']['x'] + i * DECK['steps']['pitch'], DECK['steps']['y'], STEP_BTN, STEP_H, f'step{i}')
    for w in DECK['wheels']:
        box(w['x'], w['y'], (WHEEL_W, 32), WHEEL_R + WHEEL_AXLE_Z, w['id'])
    q = DECK['keys']
    for k in keys():
        if k['black']:
            out.append(('deck', 'b', k['x'] - q['blackW'] / 2, KEY_REAR_Y - q['blackL'], k['x'] + q['blackW'] / 2, KEY_REAR_Y, KEY_TOP + BLACK_RISE, f"key{k['midi']}"))
        else:
            out.append(('deck', 'b', k['x'] - q['whiteW'] / 2, q['y'], k['x'] + q['whiteW'] / 2, KEY_REAR_Y, KEY_TOP, f"key{k['midi']}"))
    out += [('deck', 'b', x0, -3, x1, DECK_D, 2.6, 'cheek') for x0, x1 in ((-CHEEK, 0), (W, W + CHEEK))]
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
                                        (o[3] if o[1] == 'c' else (o[3] + o[5]) / 2) - mid[o[0] == 'deck'][1]) < 130 or 'cheek' in o]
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
