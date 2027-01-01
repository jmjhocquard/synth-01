"""Shared part meshes: every one is built once and instanced by many nodes. Origins follow the naming contract."""
from math import cos, pi, sin

from . import atlas
from .kit import R, T, Build, circle, fillet, offset, rrect
from .spec import *


def _hex_ring(r, n):
    """A hexagon sampled at n points (n a multiple of 6), so it lofts to a circle."""
    out, k = [], n // 6
    for s in range(6):
        a, b = (pi / 3 * s, pi / 3 * (s + 1))
        for i in range(k):
            t = i / k
            out.append((r * (cos(a) * (1 - t) + cos(b) * t), r * (sin(a) * (1 - t) + sin(b) * t)))
    return out


def hex_screw(b, x, y, z=0.0, r=2.3, xf=None, mat='Steel', seg=18, sock=.52, dark='Pcb'):
    """Flat hex-socket head, top at z. The socket is dark, so it still reads as a hole under flat light."""
    M = T(x, y, z) if xf is None else xf @ T(x, y, z)
    ring = lambda q, h: [(px, py, h) for px, py in circle(q, seg)]
    hx = lambda q, h: [(px, py, h) for px, py in _hex_ring(q, seg)]
    b.loft([ring(r * 1.08, -r * .62), ring(r, -r * .5), ring(r, -.22), ring(r - .2, 0), hx(r * sock + .12, 0), hx(r * sock, -.12)],
           mat, cap1=False, xf=M)
    b.loft([hx(r * sock, -.12), hx(r * sock, -r * .55)], dark, cap0=False, xf=M, **({'uv': atlas.swatch('black')} if dark == 'Pcb' else {}))
    return b


def _index(b, r0, r1, rim, z0, H, w, mat):
    """The index line: over the inlay in a colour that shows on it, then light over the rim and down the barrel."""
    b.box(-w / 2, r0, H - .06, w / 2, r1, H + .03, mat, bottom=False)
    b.box(-w / 2, r1 + .1, H - .3, w / 2, rim - .12, H + .03, 'InkLight', bottom=False)
    b.box(-w / 2, rim - .5, z0, w / 2, rim + .06, H - .02, 'InkLight', bottom=False)


def knob(name, cap, index, flange=True):
    """A slim straight-knurled barrel on a thin flange, with a flat inlay. Without the flange it turns in a collar of the plate."""
    b = Build(name)
    H, Q, G = KNOB_H, KNOB_R, KNOB_GRIP_R
    if flange:
        b.lathe([(Q - .25, .15), (Q, .35), (Q, .75), (Q - .2, .95), (G - .5, 1.0)], 'Dark', 36, cap0=True)
    flute = lambda i, k: (-.24 if i % 2 and k in (0, 1) else 0)
    b.lathe([(G, .8 if flange else .3), (G, H - .5), (G - .2, H - .12), (G - .42, H), (G - .72, H), (G - .76, H - .32)], 'Dark', 60, wobble=flute)
    b.lathe([(G - .76, H - .32), (G - .86, H - .09), (G - 1.05, H - .04)], cap, 36, cap1=True)
    _index(b, .6, G - .78, G, 1.0, H, .95, index)
    return b


def knob_large(name, cap, index):
    """The one large knob of a plate: the same barrel, and a shallow dish for the fingertip."""
    b = Build(name)
    H, Q, G = KNOBL_H, KNOBL_R, KNOBL_GRIP_R
    b.lathe([(Q - .3, .15), (Q, .45), (Q, .9), (Q - .25, 1.15), (G - .6, 1.2)], 'Dark', 64, cap0=True)
    flute = lambda i, k: (-.27 if i % 2 and k in (0, 1) else 0)
    b.lathe([(G, .9), (G, H - .7), (G - .25, H - .15), (G - .55, H), (G - 1.0, H), (G - 1.05, H - .4)], 'Dark', 128, wobble=flute)
    R_, D = G - 1.05, 1.15
    dish = lambda r: H - .1 - D * (1 - (r / R_) ** 2)
    b.lathe([(R_, H - .4), (R_ - .12, H - .12)] + [(r, dish(r)) for r in (R_ - .4, R_ * .82, R_ * .62, R_ * .4, R_ * .2)], cap, 64, cap1=True)
    w, n = 1.25, 6
    line = [(x, r, dish(r) + .05) for x in (-w / 2, w / 2) for r in [3.2 + (R_ - .35 - 3.2) * i / n for i in range(n + 1)]]
    b.add(line, [(n + 1 + i, n + 2 + i, i + 1, i) for i in range(n)], index)
    _index(b, R_ - .36, R_ + .02, G, 1.2, H, w, index)
    return b


def selector():
    """A bar with a pointer for stepped controls: tells steps from a knob by touch and at a glance."""
    b = Build('selector')
    Q, H, B = KNOB_R, SELECTOR_H, SELECTOR_BASE
    b.lathe([(Q - .25, .15), (Q, .35), (Q, B - .7), (Q - .2, B - .25), (Q - .7, B)], 'Dark', 40, cap0=True, cap1=True)
    bar = fillet([(-2.1, -5.1), (2.1, -5.1), (2.1, 5.2), (-2.1, 5.2)], [1.5, 1.5, 1.1, 1.1], 3)
    z = lambda pts, h: [(x, y, h) for x, y in pts]
    b.loft([z(offset(bar, -.12), B - .1), z(offset(bar, .1), H - .7), z(offset(bar, .25), H - .25), z(offset(bar, .6), H)], 'Dark', cap0=False)
    b.box(-.5, .2, H - .1, .5, 4.72, H + .03, 'InkLight', bottom=False)
    b.box(-.5, 4.4, B + .1, .5, 5.2, H - .02, 'InkLight', bottom=False)
    return b


def fader_cap():
    b = Build('fadercap')
    w, l, h = FADER_CAP
    b.box(-.75, -2.6, -4.0, .75, 2.6, 1.0, 'Dark', bottom=False, top=False)
    prof = [(-l / 2, .7), (l / 2, .7), (l / 2 - .3, h - .8), (l / 2 - .5, h - .25), (l / 2 - .9, h)]
    prof += [(1.7, h - .55), (.6, h - .72), (-.6, h - .72), (-1.7, h - .55)]
    prof += [(-l / 2 + .9, h), (-l / 2 + .5, h - .25), (-l / 2 + .3, h - .8)]
    loops = []
    for x, d in ((-w / 2, .18), (-w / 2 + .18, 0), (w / 2 - .18, 0), (w / 2, .18)):
        loops.append([(x, y, z) for y, z in offset(prof, d)])
    b.loft(loops, 'Dark')
    b.box(-w / 2 + .02, -.45, h - 1.0, w / 2 - .02, .45, h - .67, 'InkLight', bottom=False)
    for s in (-1, 1):
        b.box(s * w / 2 - .04, -.45, 1.4, s * w / 2 + .04, .45, h - .68, 'InkLight', bottom=False)
    return b


def slide():
    """The block of a switch, at rest in the middle of its slot. It runs along x and leaves open the letter that holds."""
    b = Build('slide')
    w, l = SWITCH_CAP
    b.prism(rrect(w, l, .9, seg=3), -1.7, SWITCH_H - .5, 'Raised', r=.4, seg=2, bottom=False)
    for x in (-1.3, 0, 1.3):
        b.prism(rrect(.7, l - 1.3, .25, x, 0, 2), SWITCH_H - .6, SWITCH_H, 'Raised', r=.12, seg=1, bottom=False)
    return b


def key(name, w, l, h, mat, rc=2.0, r=.7, lamp=True):
    """A block with a real edge. Its lamp sits in a dark slot of its own, so an unlit key still shows that it can light."""
    b = Build(name)
    p = rrect(w, l, rc, seg=3)
    b.prism(p, -2.4, h, mat, r=r, seg=3, bottom=False, top=not lamp)
    if lamp:
        s = rrect(*LAMP, .5, 0, LAMP_IN - l / 2, 4)
        z = lambda q, a: [(x, y, a) for x, y in q]
        b.face(offset(p, r), s, h, mat)
        b.loft([z(s, h), z(s, h - .5)], mat, False, False)
    return b


def jack():
    """3.5 mm socket: turned nut, bushing, and a 9 mm deep well."""
    b = Build('jackhw')
    n, t = JACK_NUT_R, COLLAR_T
    knurl = lambda i, k: (-.17 if i % 2 and k in (1, 2) else 0)
    b.lathe([(n - .15, t - .1), (n, t + .1), (n, t + .95), (n - .4, t + 1.3), (2.9, t + 1.3), (2.85, t + 1.55), (2.65, t + 1.75), (2.15, t + 1.75), (1.9, t + 1.5), (1.9, .2)],
            'Steel', 26, wobble=knurl)
    b.lathe([(1.9, .2), (1.9, -9.0), (.1, -9.0)], 'Pcb', 13, uv=atlas.swatch('black'))
    b.lathe([(2.9, -9.3), (2.9, -2.4)], 'Steel', 10, cap0=True)
    return b


def lamp():
    """A light guide in the slot of a key, along x. Its top is the origin."""
    b = Build('led')
    b.prism(rrect(LAMP[0] - .02, LAMP[1] - .02, .49, seg=4), -.5, 0, 'Led', r=.12, seg=1, bottom=False)
    return b


def led_floor():
    """The lit half of the slot of a switch. Its top is the origin."""
    b = Build('led.on')
    b.prism(rrect(SWITCH_SLOT[0] / 2 - .2, SWITCH_SLOT[1] - .2, .9, seg=3), -.3, 0, 'Led', bottom=False)
    return b


def led_dot():
    b = Build('led.dot')
    q = LED_R
    b.lathe([(q, -.1), (q, .15), (q * .82, .42), (q * .45, .58)], 'Led', 14, cap1=True)
    return b


def wheel():
    """Ribbed roller. Axle along local X; the marker faces +Z in neutral."""
    b = Build('wheel')
    q, w = WHEEL_R, WHEEL_W
    seg = 96
    prof = [(3, -w / 2 + .8), (q - 3.2, -w / 2 + .8), (q - 2.6, -w / 2), (q - 1.1, -w / 2), (q - .35, -w / 2 + .35), (q, -w / 2 + 1.1),
            (q, w / 2 - 1.1), (q - .35, w / 2 - .35), (q - 1.1, w / 2), (q - 2.6, w / 2), (q - 3.2, w / 2 - .8), (3, w / 2 - .8)]
    grip = lambda i, k: (-.55 if i % 2 and k in (4, 5, 6, 7) and 2 < i < seg - 2 else 0)
    # lathe is about Z with angle 0 on +X; turn Z onto X and +X onto +Z
    xf = R(90, 'Y') @ R(180, 'Z')
    b.lathe(prof, 'Dark', seg, wobble=grip, xf=xf)
    b.box(-w / 2 + 1.1, -.7, q - .7, w / 2 - 1.1, .7, q + .1, 'InkLight', r=.1, bottom=False)
    return b


def white_key(shape, blacks):
    """blacks: signed x offsets of neighbouring black keys from this key's centre."""
    k = DECK['keys']
    w, l, gap = k['whiteW'] / 2, k['whiteL'], .9
    cut = k['blackL'] + gap
    left = max((x + k['blackW'] / 2 + gap for x in blacks if x < 0), default=-w)
    right = min((x - k['blackW'] / 2 - gap for x in blacks if x > 0), default=w)
    pts, rad = [(-w, -l), (w, -l)], [2.2, 2.2]
    if right < w:
        pts += [(w, -cut), (right, -cut)]
        rad += [1.8, 1.0]
    pts += [(right, 0), (left, 0)]
    rad += [0, 0]
    if left > -w:
        pts += [(left, -cut), (-w, -cut)]
        rad += [1.0, 1.8]
    b = Build(f'key.{shape}')
    top = KEY_TOP - KEY_PIVOT_Z
    poly = fillet(pts, rad, 3)
    b.prism(poly, KEY_BOTTOM - KEY_PIVOT_Z, top, 'KeyWhite', r=1.3, seg=3, top=False)
    # a shallow dish where the finger lands, in the part of the key that is in front of the sharps
    y0, y1 = -l + 5.5, -cut - 4.0
    hole = rrect(2 * w - 5.4, y1 - y0, 4.5, 0, (y0 + y1) / 2, 4)
    b.face(offset(poly, 1.3), hole, top, 'KeyWhite')
    z = lambda d, h: [(x, y, top - h) for x, y in offset(hole, d)]
    b.loft([z(0, 0), z(.9, .03), z(1.9, .11), z(3.0, .21), z(4.2, .28)], 'KeyWhite', cap0=False)
    return b


def black_key():
    """A short graphite sharp: flat on top, its front falling in one round."""
    k = DECK['keys']
    w, l = k['blackW'], k['blackL']
    top = KEY_TOP - KEY_PIVOT_Z + BLACK_RISE
    low = top - BLACK_RISE + .4
    b = Build('key.black')
    def loop(hw, y0, y1, z, r):
        return [(x, y, z) for x, y in fillet([(-hw, y0), (hw, y0), (hw, y1), (-hw, y1)], [r, r, .3, .3], 4)]
    # as deep as the white keys: a shorter body lets their lit side walls show through the gap below it
    loops = [loop(w / 2, -l, 0, KEY_BOTTOM - KEY_PIVOT_Z, 2.0), loop(w / 2, -l, 0, low, 2.0)]
    rise = top - low
    for a in (22, 45, 66, 80, 90):
        q = a * pi / 180
        loops.append(loop(w / 2 - .9 * sin(q) ** 3 - 1.0 * (1 - cos(q)), -l + 7.0 * (1 - cos(q)), -.8 * (1 - cos(q)), low + rise * sin(q), 2.2))
    b.loft(loops, 'Dark')
    return b


def plug():
    """Inserted: origin on the panel plane, tip along -Z, cable leaves at z = 27."""
    b = Build('plug')
    b.lathe([(.35, -13.6), (1.2, -12.6), (1.72, -11.6), (1.3, -10.6), (1.3, -10.2), (1.75, -9.8), (1.75, 2.4), (3.0, 2.4)], 'Steel', 14, cap0=True)
    kn = lambda i, k: (-.14 if i % 2 and k in (2, 3) else 0)
    b.lathe([(2.6, 2.3), (3.35, 2.3), (3.55, 2.6), (3.55, 14.6), (3.3, 15.2), (2.9, 15.4)], 'Dark', 28, wobble=kn)
    # ribbed strain relief, thinning to just over the lead's own radius
    prof = [(2.9, 15.3)]
    for i in range(5):
        z = 16.0 + i * 2.1
        r = 2.9 - i * .1
        prof += [(r, z), (r, z + 1.2), (r - .32, z + 1.4), (r - .32, z + 1.9)]
    prof += [(2.5, 26.4), (2.35, 27.0), (1.8, 27.0)]
    b.lathe(prof, 'Dark', 14, cap1=True)
    return b


def spring(b, x, y, z0, z1, r=2.2, wire=.35, turns=5):
    n = turns * 6
    path = [(x + r * cos(2 * pi * i / 6), y + r * sin(2 * pi * i / 6), z0 + (z1 - z0) * i / n) for i in range(n + 1)]
    b.tube(path, wire, 'Steel', seg=3)


def shared():
    """name -> (Build). White key shapes are derived from the keyboard table."""
    ks = keys()
    out = {}
    for b in (knob('knob', 'Raised', 'Ink'), knob('knob.mod', 'Raised', 'Blue', False), knob_large('knobL', 'Yellow', 'Dark'), selector(), fader_cap(), slide(), jack(),
              lamp(), led_floor(), led_dot(), wheel(), key('btn.deck', *TRANSPORT_BTN, DECK_BTN_H, 'Dark'),
              key('btn.stop', *TRANSPORT_BTN, DECK_BTN_H, 'Dark', lamp=False), key('btn.record', *TRANSPORT_BTN, DECK_BTN_H, 'Red'), key('btn.small', *PART_BTN, DECK_BTN_H, 'Dark'),
              key('btn.step', *STEP_BTN, STEP_H, 'Raised'), black_key(), plug()):
        out[b.name] = b
    blacks = [k['x'] for k in ks if k['black']]
    for k in ks:
        name = f"key.{k['shape']}"
        if name not in out:
            near = [b - k['x'] for b in blacks if abs(b - k['x']) < 16]
            out[name] = white_key(k['shape'], near)
    return out
