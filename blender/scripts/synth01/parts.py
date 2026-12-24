"""Shared part meshes: every one is built once and instanced by many nodes. Origins follow the naming contract."""
from math import cos, pi, sin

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


def hex_screw(b, x, y, z=0.0, r=2.3, xf=None, mat='Steel', seg=18, sock=.52, dark='PrintDark'):
    """Flat hex-socket head, top at z. The socket is dark, so it still reads as a hole under flat light."""
    M = T(x, y, z) if xf is None else xf @ T(x, y, z)
    ring = lambda q, h: [(px, py, h) for px, py in circle(q, seg)]
    hx = lambda q, h: [(px, py, h) for px, py in _hex_ring(q, seg)]
    b.loft([ring(r * 1.08, -r * .62), ring(r, -r * .5), ring(r, -.22), ring(r - .2, 0), hx(r * sock + .12, 0), hx(r * sock, -.12)],
           mat, cap1=False, xf=M)
    b.loft([hx(r * sock, -.12), hx(r * sock, -r * .55)], dark, cap0=False, xf=M)
    return b


def knob(name, cap, pointer='Orange'):
    b = Build(name)
    b.lathe([(4.3, 0), (4.3, .9)], 'Charcoal', 12, cap0=True)
    # the skirt runs in under the grip: the flutes are cut deeper than its edge and would leave slits
    b.lathe([(4.3, .9), (5.75, .9), (KNOB_R, 1.15), (KNOB_R, 2.3), (5.75, 2.65), (4.5, 2.75)], 'Charcoal', 40)
    H = KNOB_H
    grip = lambda i, k: (-.26 if i % 2 and k in (0, 1) else 0)
    b.lathe([(5.05, 2.4), (4.75, H - 1.0), (4.72, H - .75), (4.55, H - .25), (4.25, H), (3.95, H), (3.85, H - .1), (3.85, H - .5)],
            'Charcoal', 48, wobble=grip)
    b.lathe([(3.86, H - .5), (3.70, H - .28), (3.45, H - .25)], cap, 32, cap1=True)
    b.prism(rrect(.95, 3.0, .3, 0, 2.05, 2), H - .3, H - .08, pointer, r=.08, seg=1, bottom=False)
    b.prism(rrect(.95, .9, 0, 0, 5.35), 2.3, 2.95, pointer, r=.08, seg=1, bottom=False)
    return b


def knob_large(name, cap, pointer):
    b = Build(name)
    H, Q = KNOBL_H, KNOBL_R
    b.lathe([(8, 0), (8, 1.0)], 'Charcoal', 28, cap0=True)
    b.lathe([(8, 1.0), (Q - .3, 1.0), (Q, 1.3), (Q, 3.0), (Q - .3, 3.4), (9.0, 3.6)], 'Charcoal', 64)
    grip = lambda i, k: (-.32 if i % 2 and k in (0, 1) else 0)
    b.lathe([(9.65, 3.2), (9.1, H - 1.3), (9.05, H - 1.0), (8.8, H - .3), (8.35, H), (7.9, H), (7.75, H - .15), (7.75, H - .7)],
            'Charcoal', 80, wobble=grip)
    b.lathe([(7.76, H - .7), (7.55, H - .4), (7.2, H - .35)], cap, 48, cap1=True)
    b.prism(rrect(1.3, 5.2, .4, 0, 4.6, 2), H - .4, H - .12, pointer, r=.1, seg=1, bottom=False)
    b.prism(rrect(1.3, 1.1, 0, 0, 10.2), 3.0, 3.75, pointer, r=.1, seg=1, bottom=False)
    return b


def selector():
    """Bar-grip knob for stepped controls: tells detents from continuous travel by touch and at a glance."""
    b = Build('selector')
    b.lathe([(4.3, 0), (4.3, .9)], 'Charcoal', 12, cap0=True)
    b.lathe([(4.3, .9), (5.75, .9), (KNOB_R, 1.15), (KNOB_R, 3.2), (5.7, 3.65), (5.2, 3.7)], 'Charcoal', 40, cap1=True)
    bar = fillet([(-2.0, -5.3), (2.0, -5.3), (2.0, 3.6), (.9, 5.5), (-.9, 5.5), (-2.0, 3.6)], [1.4, 1.4, 1.1, 1.0, 1.0, 1.1], 3)
    lo, hi = offset(bar, -.15), offset(bar, .25)
    H = SELECTOR_H
    z = lambda pts, h: [(x, y, h) for x, y in pts]
    b.loft([z(lo, 3.6), z(hi, H - .8), z(offset(hi, .2), H - .25), z(offset(hi, .65), H)], 'Charcoal', cap0=False)
    b.prism(rrect(.95, 4.0, .3, 0, 2.55, 2), H - .2, H + .1, 'Orange', r=.08, seg=1, bottom=False)
    return b


def fader_cap():
    b = Build('fadercap')
    w, l, h = FADER_CAP
    b.box(-.8, -3.0, -4.0, .8, 3.0, 1.0, 'Charcoal', bottom=False, top=False)
    prof = [(-l / 2, .9), (l / 2, .9), (l / 2 - .5, h - .9), (l / 2 - .75, h - .25), (l / 2 - 1.2, h)]
    prof += [(1.9, h - 1.1), (.75, h - 1.35), (-.75, h - 1.35), (-1.9, h - 1.1)]
    prof += [(-l / 2 + 1.2, h), (-l / 2 + .75, h - .25), (-l / 2 + .5, h - .9)]
    loops = []
    for x, d in ((-w / 2, .45), (-w / 2 + .15, .13), (-w / 2 + .45, 0), (w / 2 - .45, 0), (w / 2 - .15, .13), (w / 2, .45)):
        loops.append([(x, y, z) for y, z in offset(prof, d)])
    b.loft(loops, 'Charcoal')
    b.box(-w / 2 + .5, -.42, h - 1.6, w / 2 - .5, .42, h - 1.22, 'Orange', r=.06, bottom=False)
    return b


def toggle():
    b = Build('toggle')
    b.lathe([(1.15, -.5), (1.15, 2.0), (1.0, 2.6), (1.45, SWITCH_H - 2.6), (1.62, SWITCH_H - 1.6), (1.45, SWITCH_H - .6), (.9, SWITCH_H)], 'Steel', 16, cap1=True)
    return b


def cap_button(name, w, l, h, mat, rc=1.2, r=.7, drop=2.5, dish=0.0):
    b = Build(name)
    p = rrect(w, l, rc, seg=3)
    b.prism(p, -drop, h, mat, r=r, seg=3, bottom=False, top=not dish)
    if dish:
        e = offset(p, r)
        z = lambda q, a: [(x, y, a) for x, y in q]
        b.loft([z(e, h), z(offset(p, r + .5), h - dish * .6), z(offset(p, r + 1.1), h - dish)], mat, cap0=False)
    return b


def jack():
    """3.5 mm socket: turned nut, bushing, and a 9 mm deep well."""
    b = Build('jackhw')
    n = JACK_NUT_R
    knurl = lambda i, k: (-.16 if i % 2 and k in (1, 2) else 0)
    b.lathe([(n - .1, 0), (n, .2), (n, 1.35), (n - .35, 1.75), (3.0, 1.75), (2.95, 2.0), (2.75, 2.2), (2.1, 2.2), (1.85, 2.0), (1.85, .6)],
            'Steel', 28, wobble=knurl)
    b.lathe([(1.85, .6), (1.85, -9.0)], 'PrintDark', 12)
    b.lathe([(1.85, -9.0), (.1, -9.0)], 'PrintDark', 12)
    b.lathe([(2.9, -9.3), (2.9, -2.4)], 'Steel', 10, cap0=True)
    return b


def led():
    b = Build('led')
    b.lathe([(1.0, 0), (1.0, .25), (.86, .55), (.5, .78)], 'Led', 14, cap1=True)
    return b


def led_bar():
    b = Build('ledbar')
    w, h = METER['bar']
    b.prism(rrect(w, h, .4, seg=2), 0, .55, 'Led', r=.18, seg=1, bottom=False)
    return b


def wheel():
    """Axle along local X; the marker faces +Z in neutral."""
    b = Build('wheel')
    q, w = WHEEL_R, WHEEL_W
    seg = 96
    prof = [(3, -w / 2 + .8), (q - 3.2, -w / 2 + .8), (q - 2.6, -w / 2), (q - .9, -w / 2), (q - .25, -w / 2 + .3), (q, -w / 2 + .9),
            (q, w / 2 - .9), (q - .25, w / 2 - .3), (q - .9, w / 2), (q - 2.6, w / 2), (q - 3.2, w / 2 - .8), (3, w / 2 - .8)]
    grip = lambda i, k: (-.5 if i % 2 and k in (4, 5, 6, 7) and 2 < i < seg - 2 else 0)
    # lathe is about Z with angle 0 on +X; turn Z onto X and +X onto +Z
    xf = R(90, 'Y') @ R(180, 'Z')
    b.lathe(prof, 'Charcoal', seg, wobble=grip, xf=xf)
    b.box(-w / 2 + .9, -.75, q - .7, w / 2 - .9, .75, q + .12, 'Orange', r=.12, bottom=False)
    return b


def white_key(shape, blacks):
    """blacks: signed x offsets of neighbouring black keys from this key's centre."""
    k = DECK['keys']
    w, l, gap = k['whiteW'] / 2, k['whiteL'], 1.0
    cut = k['blackL'] + gap
    left = max((x + k['blackW'] / 2 + gap for x in blacks if x < 0), default=-w)
    right = min((x - k['blackW'] / 2 - gap for x in blacks if x > 0), default=w)
    pts, rad = [(-w, -l), (w, -l)], [1.4, 1.4]
    if right < w:
        pts += [(w, -cut), (right, -cut)]
        rad += [1.6, .8]
    pts += [(right, 0), (left, 0)]
    rad += [0, 0]
    if left > -w:
        pts += [(left, -cut), (-w, -cut)]
        rad += [.8, 1.6]
    b = Build(f'key.{shape}')
    top = KEY_TOP - KEY_PIVOT_Z
    # convex corner radii exceed the 1.1 mm rim, so the inset top never folds over itself
    b.prism(fillet(pts, rad, 3), KEY_BOTTOM - KEY_PIVOT_Z, top, 'KeyWhite', r=1.1, seg=3)
    return b


def black_key():
    k = DECK['keys']
    w, l = k['blackW'], k['blackL']
    top = KEY_TOP - KEY_PIVOT_Z + BLACK_RISE
    b = Build('key.black')
    def loop(hw, y0, y1, z, r):
        return [(x, y, z) for x, y in fillet([(-hw, y0), (hw, y0), (hw, y1), (-hw, y1)], [r, r, .3, .3], 3)]
    # as deep as the white keys: a shorter body lets their lit side walls show through the gap below it
    b.loft([loop(w / 2, -l, 0, KEY_BOTTOM - KEY_PIVOT_Z, 1.2), loop(w / 2, -l, 0, top - BLACK_RISE + .4, 1.2),
            loop(w / 2 - 1.05, -l + 4.4, 0, top - 1.2, 1.4), loop(w / 2 - 1.3, -l + 4.9, -.4, top - .45, 1.4),
            loop(w / 2 - 1.95, -l + 5.7, -1.0, top, 1.2)], 'KeyBlack')
    return b


def plug():
    """Inserted: origin on the panel plane, tip along -Z, cable leaves at z = 27."""
    b = Build('plug')
    b.lathe([(.35, -13.6), (1.2, -12.6), (1.72, -11.6), (1.3, -10.6), (1.3, -10.2), (1.75, -9.8), (1.75, 2.4), (3.0, 2.4)], 'Steel', 14, cap0=True)
    kn = lambda i, k: (-.14 if i % 2 and k in (2, 3) else 0)
    b.lathe([(2.6, 2.3), (3.35, 2.3), (3.55, 2.6), (3.55, 14.6), (3.3, 15.2), (2.9, 15.4)], 'Charcoal', 28, wobble=kn)
    # ribbed strain relief, thinning to just over the lead's own radius
    prof = [(2.9, 15.3)]
    for i in range(5):
        z = 16.0 + i * 2.1
        r = 2.85 - i * .17
        prof += [(r, z), (r, z + 1.2), (r - .32, z + 1.4), (r - .32, z + 1.9)]
    prof += [(2.12, 26.4), (2.0, 27.0), (1.5, 27.0)]
    b.lathe(prof, 'Charcoal', 14, cap1=True)
    return b


def spring(b, x, y, z0, z1, r=2.2, wire=.35, turns=5):
    n = turns * 6
    path = [(x + r * cos(2 * pi * i / 6), y + r * sin(2 * pi * i / 6), z0 + (z1 - z0) * i / n) for i in range(n + 1)]
    b.tube(path, wire, 'Steel', seg=3)


def shared():
    """name -> (Build). White key shapes are derived from the keyboard table."""
    ks = keys()
    out = {}
    for b in (knob('knob', 'KeyWhite'), knob('knob.mod', 'Sage'), knob_large('knobL.cutoff', 'Orange', 'PrintLight'),
              knob_large('knobL', 'KeyWhite', 'Orange'), selector(), fader_cap(), toggle(), jack(), led(), led_bar(), wheel(),
              cap_button('btn.fx', *BTN, BTN_H, 'KeyWhite', 1.5, .6), cap_button('btn.deck', *TRANSPORT_BTN, DECK_BTN_H, 'Charcoal', 2.2, .7, 3, .25),
              cap_button('btn.record', *TRANSPORT_BTN, DECK_BTN_H, 'Orange', 2.2, .7, 3, .25),
              cap_button('btn.step', *STEP_BTN, STEP_H, 'KeyWhite', 2.6, .9, 3, .35), black_key(), plug()):
        out[b.name] = b
    blacks = [k['x'] for k in ks if k['black']]
    for k in ks:
        name = f"key.{k['shape']}"
        if name not in out:
            near = [b - k['x'] for b in blacks if abs(b - k['x']) < 16]
            out[name] = white_key(k['shape'], near)
    return out
