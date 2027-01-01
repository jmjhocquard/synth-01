"""Shared part meshes: every one is built once and instanced by many nodes. Origins follow the naming contract."""
from math import cos, pi, sin

from . import atlas
from .kit import R, T, Build, circle, fillet, ink, offset, rrect
from .spec import *


def _hex_ring(r, n):
    """A hexagon sampled at n points (n a multiple of 6), so it lofts to a circle."""
    out, k = [], n // 6
    for s in range(6):
        a, b = (pi / 3 * s, pi / 3 * (s + 1))
        for i in range(k):
            t = i / k
            q = r * (1 + .008 * t * (1 - t))             # a breath out of line: three points on one line make a triangle without a side to face
            out.append((q * (cos(a) * (1 - t) + cos(b) * t), q * (sin(a) * (1 - t) + sin(b) * t)))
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
    b.box(-w / 2, r0, H - .06, w / 2, r1, H + .03, 'Pcb' if mat == 'Blue' else mat, bottom=False, **({'uv': atlas.swatch('cv')} if mat == 'Blue' else {}))
    b.box(-w / 2, r1 + .1, H - .3, w / 2, rim - .12, H + .03, 'InkLight', bottom=False)
    b.box(-w / 2, rim - .5, z0, w / 2, rim + .06, H - .02, 'InkLight', bottom=False)


def knob(name, cap, index, flange=True):
    """A slim straight-knurled barrel on a thin flange, with a flat inlay. Without the flange it turns in a collar of the plate."""
    b = Build(name)
    H, Q, G = KNOB_H, KNOB_R, KNOB_GRIP_R
    if flange:
        b.lathe([(Q - .25, .15), (Q, .35), (Q, .75), (Q - .2, .95), (G - .5, 1.0)], 'Dark', 36, cap0=True)
    flute = lambda i, k: (-.24 if i % 2 and k in (0, 1) else 0)
    b.lathe([(G, .8 if flange else COLLAR_T + .04), (G, H - .5), (G - .2, H - .12), (G - .42, H), (G - .72, H), (G - .76, H - .32)], 'Dark', 54, wobble=flute)
    b.lathe([(G - .76, H - .32), (G - .86, H - .09), (G - 1.05, H - .04)], cap, 36, cap1=True)
    _index(b, .6, G - .78, G, 1.0, H, .95, index)
    return b


def knob_large(name, cap, index):
    """The knob that leads a stage: the same barrel, and a shallow dish for the fingertip."""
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
    """A light block with one dark line, as on the page: it stands out from its black slot."""
    b = Build('fadercap')
    w, l, h = FADER_CAP
    b.box(-.75, -1.25, -4.0, .75, 1.25, 1.0, 'Dark', bottom=False, top=False)
    prof = [(-l / 2, .7), (l / 2, .7), (l / 2 - .25, h - .9), (l / 2 - .5, h - .25), (l / 2 - 1.0, h)]
    prof += [(1.5, h - .5), (.6, h - .62), (-.6, h - .62), (-1.5, h - .5)]
    prof += [(-l / 2 + 1.0, h), (-l / 2 + .5, h - .25), (-l / 2 + .25, h - .9)]
    loops = []
    for x, d in ((-w / 2, .18), (-w / 2 + .18, 0), (w / 2 - .18, 0), (w / 2, .18)):
        loops.append([(x, y, z) for y, z in offset(prof, d)])
    b.loft(loops, 'Raised')
    b.box(-w / 2 + .02, -.55, h - 1.0, w / 2 - .02, .55, h - .57, 'Dark', bottom=False)
    for s in (-1, 1):
        b.box(s * w / 2 - .04, -.55, 1.4, s * w / 2 + .04, .55, h - .58, 'Dark', bottom=False)
    return b


def slide():
    """The block of a switch, at rest in the middle of its slot. It runs along x and leaves open the letter that holds."""
    b = Build('slide')
    w, l = SWITCH_CAP
    b.prism(rrect(w, l, .9, seg=3), -1.7, SWITCH_H - .5, 'Raised', r=.4, seg=2, bottom=False)
    for x in (-1.3, 0, 1.3):
        b.prism(rrect(.7, l - 1.3, .25, x, 0, 2), SWITCH_H - .6, SWITCH_H, 'Raised', r=.12, seg=1, bottom=False)
    return b


def key(name, w, l, h, mat, rc=2.0, r=.7, lamp=True, sign=None):
    """A block with a real edge. Its lamp sits in a dark slot of its own, so an unlit key still shows that it can light."""
    b = Build(name)
    p = rrect(w, l, rc, seg=3)
    b.prism(p, -2.4, h, mat, r=r, seg=3, bottom=False, top=not lamp)
    if lamp:
        s = rrect(*LAMP, .5, 0, LAMP_IN - l / 2, 4)
        z = lambda q, a: [(x, y, a) for x, y in q]
        b.face(offset(p, r), s, h, mat)
        b.loft([z(s, h), z(s, h - .5)], mat, False, False)
    if sign:                                                # printed on the key, a little behind its middle, where the finger leaves it free
        c, q = (.9 if lamp else 0), 3.1
        shape = {'play': [(-q * .82, c - q), (q, c), (-q * .82, c + q)], 'stop': rrect(2 * q - .9, 2 * q - .9, .5, 0, c, 3), 'record': circle(q - .1, 28, 0, c)}[sign]
        shape = fillet(shape, .5, 3) if sign == 'play' else shape
        b.add([(x, y, h + .03) for x, y in shape], [tuple(range(len(shape)))], 'Red' if sign == 'record' else 'InkLight', flat=True)
    return b


def jack():
    """3.5 mm socket: turned nut, bushing, and a 9 mm deep well."""
    b = Build('jackhw')
    n, t = JACK_NUT_R, COLLAR_T
    knurl = lambda i, k: (-.17 if i % 2 and k in (1, 2) else 0)
    b.lathe([(n - .15, t - .1), (n, t + .1), (n, t + .95), (n - .4, t + 1.3), (2.9, t + 1.3), (2.85, t + 1.55), (2.65, t + 1.75), (2.15, t + 1.75), (1.9, t + 1.5), (1.9, .2)],
            'Steel', 26, wobble=knurl)
    b.lathe([(1.9, .2), (1.9, -9.0), (.1, -9.0)], 'Pcb', 13, uv=atlas.swatch('black'))
    b.lathe([(2.9, -9.3), (2.9, -2.4)], 'Pcb', 10, cap0=True, uv=atlas.swatch('black'))      # black plastic: bright metal shone through the seam behind the plate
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


def note_key(name, w, l, y1, top, mat):
    """A moulded cap, the same for both rows: straight sides, small corners, a soft edge, and a dish so shallow that only the light shows it."""
    b = Build(name)
    poly = fillet([(-w / 2, y1 - l), (w / 2, y1 - l), (w / 2, y1), (-w / 2, y1)], 1.7, 3)
    r, seg, z = 1.1, 3, top - KEY_PIVOT_Z
    loops = [[(x, y, KEY_BOTTOM - KEY_PIVOT_Z) for x, y in poly]]
    for k in range(seg + 1):
        a = pi / 2 * k / seg
        loops.append([(x, y, z - r + r * sin(a)) for x, y in (offset(poly, r * (1 - cos(a))) if k else poly)])
    for inset, deep in ((5.2, .2),):
        g = 1 - inset / (w / 2)
        h = 1 - inset / (l / 2)
        loops.append([(x * g, y1 - l / 2 + (y - y1 + l / 2) * h, z - deep) for x, y in poly])
    b.loft(loops, mat)
    return b


def natural():
    k = DECK['keys']
    return note_key('key.white', k['whiteW'], k['whiteL'], k['whiteL'] - k['depth'], KEY_TOP, 'KeyWhite')


def sharp():
    k = DECK['keys']
    return note_key('key.black', k['blackW'], k['blackL'], 0, KEY_TOP + BLACK_RISE, 'Dark')


def octave(n):
    """The name of an octave, printed on its C where the finger leaves it free. It hangs on the key and goes down with it."""
    b = Build(f'print.C{n}')
    from .font import strokes
    b.lettering(strokes(f'C{n}', 3.4, 0, -DECK['keys']['depth'] + 4.6), 3.4 * .13, KEY_TOP - KEY_PIVOT_Z + .03, 'Ink', uv=ink(3.4))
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
    """name -> (Build)."""
    ks = keys()
    out = {}
    for b in (knob('knob', 'Raised', 'Dark'), knob('knob.mod', 'Raised', 'Blue', False), knob_large('knobL', 'Yellow', 'Dark'), knob_large('knobL.plain', 'Raised', 'Dark'), selector(), fader_cap(), slide(), jack(),
              lamp(), led_floor(), led_dot(), wheel(), *(key(f'btn.{i}', *key_size(q), MACHINE_H, 'Cap', rc=2.2, r=.8, lamp=i != 'stop', sign=i) for q in DECK['buttons'] for i in (q['id'],) if i in ('play', 'stop', 'record')),
              key('btn.small', *PART_BTN, DECK_BTN_H, 'Cap'), key('btn.step', *STEP_BTN, STEP_H, 'Cap'), key('pad', *PAD, PAD_H, 'Cap', rc=3.4, r=1.0), natural(), sharp(), *(octave(k['midi'] // 12 - 1) for k in ks if k['midi'] % 12 == 0), plug()):
        out[b.name] = b
    return out
