"""Static enclosure parts: panel, deck, chassis, cheeks and everything printed on them."""
from math import atan2, cos, hypot, pi, sin

from mathutils import Matrix, Vector

from . import atlas, layout
from .kit import R, T, Build, circle, fillet, offset, rrect
from .parts import hex_screw
from .wiring import rear_wiring
from .spec import *

PLATE_T = 2.5
INK_Z = .05
STIFF_Z = -4.1         # underside of the panel stiffeners
CHEEK_PROUD = 2.6


def draw(b, items, z=INK_Z, xf=None, uv=None):
    from .font import strokes
    T_, L, D, Rg = items
    for t in T_:
        b.lettering(strokes(t['text'], t['cap'], t['x'], t['y'], t['anchor'], t['track'], t['weight']), t['cap'] * t['weight'], z, t['ink'], xf, uv)
    for ink, pts, w in L:
        b.ribbon(pts, w, z, ink, xf, caps=2)
    up = lambda poly: [(x, y, z) for x, y in poly]
    for ink, x, y, r in D:
        n = 32 if r > 2 else 10
        b.add(up(circle(r, n, x, y)), [tuple(range(n))], ink, xf=xf, flat=True)
    for ink, x, y, r0, r1 in Rg:
        n = 36
        v = up(circle(r0, n, x, y)) + up(circle(r1, n, x, y))
        b.add(v, [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], ink, xf=xf, flat=True)


def well(b, poly, z0, z1, mat='PrintDark', wall=.5):
    """Closed cup under an opening: walls facing in, floor facing up, and an outer skin seen from inside the case."""
    ring = lambda q, z: [(x, y, z) for x, y in q]
    b.loft([ring(poly, z0), ring(poly, z1)], mat, False, True)
    if wall:
        o = offset(poly, -wall)
        b.loft([ring(o, z1 - wall), ring(o, z0 - .05)], mat, True, False)


def skin(b, path, side, t, mat, **kw):
    """The inner face of a folded sheet: path is its outer (y, z) line, side +1 or -1 says which way is in."""
    q = []
    for i in range(len(path)):
        (y0, z0), (y1, z1) = path[max(i - 1, 0)], path[min(i + 1, len(path) - 1)]
        k = hypot(y1 - y0, z1 - z0)
        q.append((path[i][0] - side * (z1 - z0) / k * t, path[i][1] + side * (y1 - y0) / k * t))
    n = len(q)
    a = W / 2 - .4
    v = [(x, y, z) for x in (-a, a) for y, z in q]
    f = [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)]
    b.add(v, [g[::-1] for g in f] if side > 0 else f, mat, **kw)


# --- panel ------------------------------------------------------------------
def grooves():
    """Vertical module boundaries, x and y range."""
    out = []
    for a, b in zip(MODULES, MODULES[1:]):
        if a['y'] != b['y']:
            continue
        if (a['id'] in SPACE) != (b['id'] in SPACE):
            continue                                   # the finish change is the boundary
        x = (a['x'] + a['w'] + b['x']) / 2
        out.append((x, a['y'] + 5, a['y'] + a['h'] - 4.5))
    return out


def panel():
    b = Build('static.panel')
    holes = []
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k in ('knob', 'selector'):
            holes.append((circle(3.6, 12, x, y), .3, None))
        elif k == 'knobL':
            holes.append((circle(5.0, 16, x, y), .3, None))
        elif k == 'switch':
            holes.append((circle(2.9, 12, x, y), .3, None))
        elif k == 'fader':
            holes.append((rrect(2.6, 2 * FADER_TRAVEL + 7, 1.29, x, y, 3), .45, None))
        else:
            holes.append((rrect(BTN[0] + .7, BTN[1] + .7, 1.7, x, y, 3), .35, None))
    for j in PORTS:
        holes.append((circle(3.1, 12, j['x'], j['y']), .2, None))
    for x, y in PANEL_SCREWS:
        holes.append((circle(2.55, 18, x, y), .35, None))
    cx, cy = SCREEN_C
    bez = rrect(BEZEL[0] + .5, BEZEL[1] + .5, 3.2, cx, cy, 4)
    holes.append((bez, .4, None))
    gr = [rrect(.7, y1 - y0, .33, x, (y0 + y1) / 2, 2) for x, y0, y1 in grooves()]
    holes += [(g, .01, .45) for g in gr]
    outer = [(.4, .6), (W - .4, .6), (W - .4, PANEL_H), (.4, PANEL_H)]
    b.plate(outer, holes, 'Cream', t=PLATE_T, rim=.7, regions=layout.panel_fields(), uv=atlas.panel)
    for g in gr:                                        # paint-filled floor of each engraved line
        b.add([(x, y, -.4) for x, y in g], [tuple(range(len(g)))], 'PrintDark')
    for x, y in PANEL_SCREWS:
        hex_screw(b, x, y, -.12, SCREW_R)
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k == 'fader':
            well(b, rrect(2.7, 2 * FADER_TRAVEL + 7.1, 1.33, x, y, 3), -PLATE_T, -9.0)
        elif k == 'button':
            well(b, rrect(BTN[0] + .8, BTN[1] + .8, 1.7, x, y, 3), -PLATE_T, -4.5)
        elif k == 'switch':
            b.lathe([(SWITCH_R - .1, 0), (SWITCH_R, .2), (SWITCH_R, 1.1), (3.0, 1.5), (2.5, 1.5), (2.4, 2.2), (2.1, 2.4), (1.75, 2.4), (1.6, .8)],
                    'Steel', 24, wobble=lambda i, k: (-.25 if i % 4 == 0 and k in (1, 2) else 0), xf=T(x, y))
            b.lathe([(1.6, .8), (.1, .8)], 'PrintDark', 12, xf=T(x, y))
            b.lathe([(2.85, -2.7), (2.85, 0)], 'Steel', 12, cap0=True, xf=T(x, y))
    # display: a raised housing whose inner slope falls to the window
    o = rrect(*BEZEL, 3.0, cx, cy, 4)
    q = rrect(SCREEN[0] + .6, SCREEN[1] + .6, 1.4, cx, cy, 4)
    ring = lambda poly, z: [(x, y, z) for x, y in poly]
    b.loft([ring(o, -PLATE_T), ring(o, 1.1), ring(offset(o, .4), 1.5), ring(offset(o, 2.6), 1.5), ring(q, .5), ring(offset(q, .25), .35), ring(offset(q, .25), -1.2)],
           'PrintDark', False, False)
    # display module behind the window, strapped to the panel
    sx, sy = SCREEN[0] / 2 + 3, SCREEN[1] / 2 + 3
    b.box(cx - sx, cy - sy, -5.4, cx + sx, cy + sy, -1.25, 'Steel', top=False)
    for x in (cx - 70, cx + 70):
        b.box(x - 5, cy - 44, -5.95, x + 5, cy + 42, -5.4, 'Steel')
        for y in (cy - 44, cy + 38.6):
            b.box(x - 5, y, -5.95, x + 5, y + 3.4, -PLATE_T, 'Steel')
    # stiffeners along the row seams: the inner screws clamp them and the main board hangs from them
    for y in SEAMS:
        b.box(13, y - 5, STIFF_Z, W - 13, y + 5, -PLATE_T - .05, 'Steel')
        for s in (-1, 1):
            b.box(13, y + s * 4.3 - .7, STIFF_Z - 2.6, W - 13, y + s * 4.3 + .7, STIFF_Z, 'Steel')
    m = next(m for m in MODULES if m['id'] == 'master')
    x0, x1 = m['x'] + METER['x'][0], m['x'] + METER['x'][1]
    ya, yb = m['y'] + METER['y0'], m['y'] + METER['y0'] + 11 * METER['pitch']
    b.prism(rrect(x1 - x0 + METER['bar'][0] + 1.8, yb - ya + METER['bar'][1] + 1.8, 1.0, (x0 + x1) / 2, (ya + yb) / 2, 3),
            -.1, .12, 'PrintDark', bottom=False)
    draw(b, layout.panel_print())
    return b


def screen():
    b = Build('screen')
    w, h = SCREEN
    # exactly 0..1, v up, so a canvas maps straight on
    b.add([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [(0, 1, 2, 3)], 'Screen',
          uv=lambda p, n: (p[0] / w + .5, p[1] / h + .5), flat=True)
    return b


def glass():
    b = Build('glass')
    p = rrect(SCREEN[0] + .1, SCREEN[1] + .1, 1.2, 0, 0, 4)
    b.add([(x, y, 0) for x, y in p], [tuple(range(len(p)))], 'Glass', flat=True)
    return b


# --- deck -------------------------------------------------------------------
DECK_R = 4.0


def deck():
    k = DECK['keys']
    b = Build('static.deck')
    kx, ky = k['x'] - 1.0, KEY_REAR_Y + 1.2
    a, e = .4, W - .4
    outer = [(a, DECK_R), (e, DECK_R), (e, k['y'] - .6)]
    corner = fillet([(e, k['y'] - .6), (kx, k['y'] - .6), (kx, ky), (e, ky)], [0, 1.4, 1.4, 0], 4)
    outer = outer[:2] + corner + [(e, DECK_D - .5), (a, DECK_D - .5)]
    rims = [0.0] + [.55] * (len(outer) - 1)
    holes = []
    for w in DECK['wheels']:
        holes.append((rrect(WHEEL_W + 7.0, 45, 3.0, w['x'], w['y'], 4), .4, None))
    for q in DECK['buttons']:
        holes.append((rrect(TRANSPORT_BTN[0] + .9, TRANSPORT_BTN[1] + .9, 2.2, q['x'], q['y'], 4), .4, None))
    st = DECK['steps']
    xs = [st['x'] + i * st['pitch'] for i in range(st['count'])]
    holes += [(rrect(STEP_BTN[0] + .9, STEP_BTN[1] + .9, 2.6, x, st['y'], 4), .4, None) for x in xs]
    holes += [(circle(3.6, 12, q['x'], q['y']), .3, None) for q in DECK['knobs']]
    holes += [(circle(2.55, 18, x, y), .35, None) for x, y in DECK_SCREWS]
    x0, y0, x1, y1, r = layout.step_field()
    field = rrect(x1 - x0, y1 - y0, r, (x0 + x1) / 2, (y0 + y1) / 2, 4)
    b.plate((outer, rims), holes, 'Cream', t=PLATE_T, regions=[(field, 'CreamDark')], uv=atlas.deck)
    # folded front edge
    arc = [(DECK_R - DECK_R * sin(t * pi / 12), DECK_R * cos(t * pi / 12) - DECK_R) for t in range(7)] + [(0, -13.0), (1.6, -13.0)]
    v = [(x, y, z) for x in (a, e) for y, z in arc]
    n = len(arc)
    b.add(v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], 'Cream', uv=atlas.fold(DECK_R))
    skin(b, arc[:-1], 1, 1.6, 'Cream', uv=atlas.OPEN, xf=T(W / 2))
    for q in DECK['buttons']:
        well(b, rrect(TRANSPORT_BTN[0] + 1, TRANSPORT_BTN[1] + 1, 2.2, q['x'], q['y'], 3), -PLATE_T, -6)
    for x in xs:
        well(b, rrect(STEP_BTN[0] + 1, STEP_BTN[1] + 1, 2.6, x, st['y'], 3), -PLATE_T, -6)
    for w in DECK['wheels']:
        # proud collar around each wheel, then a deep dark well
        o, q = rrect(WHEEL_W + 6.6, 44.6, 2.8, w['x'], w['y'], 4), rrect(WHEEL_W + 1.6, 38.5, 1.0, w['x'], w['y'], 4)
        ring = lambda poly, z: [(x, y, z) for x, y in poly]
        b.loft([ring(o, -PLATE_T), ring(o, .5), ring(offset(o, .35), .85), ring(offset(q, -.35), .85), ring(q, .5), ring(q, -3)], 'PrintDark', False, False)
        wheel_box(b, w['x'], w['y'], q)
    for x, y in DECK_SCREWS:
        hex_screw(b, x, y, -.12, SCREW_R)
    draw(b, layout.deck_print())
    return b


def wheel_box(b, x, y, mouth):
    """Moulded housing that carries a wheel: closed cup, axle, rotary sensor, two ears screwed to the deck from below."""
    cup = rrect(WHEEL_W + 2.4, 2 * WHEEL_R + 3, 1.0, x, y, 4)
    ring = lambda q, z: [(px, py, z) for px, py in q]
    z1 = WHEEL_AXLE_Z - WHEEL_R - 1.2
    b.loft([ring(mouth, -3), ring(cup, -3), ring(cup, z1)], 'PrintDark', False, True)
    b.loft([ring(offset(cup, -.8), z1 - .8), ring(offset(cup, -.8), -PLATE_T - .05)], 'PrintDark', True, False)
    for s in (-1, 1):
        e = y + s * (WHEEL_R + 6.4)
        b.box(x - 7, e - 4.6, -PLATE_T - 2.4, x + 7, e + 4.6, -PLATE_T - .05, 'PrintDark')
        u = x + s * (WHEEL_W / 2 + 4.1)                      # side flange: closes the rest of the slot from below
        b.box(u - 3.4, y - WHEEL_R - 6, -PLATE_T - 2.4, u + 3.4, y + WHEEL_R + 6, -PLATE_T - .05, 'PrintDark')
        hex_screw(b, 0, 0, .3, 2.2, xf=T(x, e, -PLATE_T - 2.4) @ R(180, 'X'))
    A = T(x, y, WHEEL_AXLE_Z) @ R(90, 'Y')
    r = WHEEL_W / 2 + 2.0
    b.lathe([(1.5, -r), (1.5, r)], 'PrintDark', 10, xf=A)                             # axle, blackened inside the well
    b.lathe([(1.5, -r - 2.2), (1.5, -r)], 'Steel', 10, cap0=True, xf=A)               # its end and clip
    b.lathe([(3.2, -r - 1.3), (3.2, -r)], 'Steel', 10, cap0=True, xf=A)
    b.lathe([(7.0, r), (7.0, r + 5.0), (6.4, r + 5.6), (2.0, r + 5.6), (2.0, r + 7.0)], 'Steel', 20, cap1=True, xf=A)
    # sensor lead to the button board
    b.tube([(x + r + 3, y + 6.6, WHEEL_AXLE_Z), (x + r + 3, y + 16, WHEEL_AXLE_Z - 3), (x + r + 4, 140, -20), (x + r + 4, 150, -15.2)], 1.1, 'PrintDark', 6)


# --- chassis, world frame ----------------------------------------------------
def body_profile():
    """Outer (y, z) skin of the instrument from front bottom over the top to rear bottom, before cheek offset."""
    return [(-DECK_D, BASE_Z), (-DECK_D, DECK_Z), (0, DECK_Z), (PANEL_DY + 1.6, DECK_Z + PANEL_DZ + 1.6 * PANEL_DZ / PANEL_DY), (REAR_Y, DECK_Z + PANEL_DZ + .8), (REAR_Y, BASE_Z)]


CHEEK_BOLTS = [(24 - DECK_D, 22), (-14, 22), (REAR_Y - 26, 34), (REAR_Y - 26, DECK_Z + PANEL_DZ - 50)]


def cheek_outline():
    g = CHEEK_PROUD
    top = DECK_Z + g
    c, s = cos(RAKE), sin(RAKE)
    # panel line shifted out along its normal
    q0, q1 = Vector((-s * g, DECK_Z + c * g)), Vector((PANEL_DY - s * g, DECK_Z + PANEL_DZ + c * g))
    hinge_y = q0.x + (top - q0.y) / s * c
    ry = REAR_Y + g
    apex_z = q0.y + (ry - q0.x) * s / c
    pts = [(-DECK_D - g + 5, 7.0), (ry - 5, 7.0), (ry, 12.0), (ry, apex_z), (hinge_y, top), (-DECK_D - g, top), (-DECK_D - g, 12.0)]
    return fillet(pts, [2, 2, 2, 9, 46, 8, 2], 8)


def io_sockets():
    """Rear connectors: (kind, x as seen from behind, label)."""
    return [('trs', 40, 'LEFT'), ('trs', 62, 'RIGHT'), ('trs', 90, 'PHONES'), ('din', 124, 'MIDI IN'), ('din', 152, 'MIDI OUT'),
            ('usb', 180, 'USB'), ('iec', 214, 'AC IN'), ('rocker', 248, 'POWER')]


IO_W, IO_H, IO_Z = 278.0, 40.0, 42.0
SEAM_Z = 98.0                           # joint of the two sheets of the rear wall
IEC_D, ROCKER_D = 22.0, 18.0            # depth of the mains inlet and switch behind the plate


def _nose():
    """(y, z) of the rounded rear top edge, from the panel's end down into the wall."""
    d = Vector((cos(RAKE), sin(RAKE)))
    nn = Vector((-d.y, d.x))
    start = Vector((PANEL_DY, DECK_Z + PANEL_DZ)) + d * .9
    r = 3.2
    # arc centre sits r inside both the rake line and the wall
    s = (REAR_Y - r - start.x + nn.x * r) / d.x
    c = start + d * max(s, 0) - nn * r
    a0 = atan2(nn.y, nn.x)
    arc = [(start.x, start.y)] + [(c.x + r * cos(a0 * (1 - t / 8)), c.y + r * sin(a0 * (1 - t / 8))) for t in range(9)]
    return [(start.x - nn.x * 2.0, start.y - nn.y * 2.0)] + arc


def wall_top():
    return _nose()[-1][1]


def chassis():
    b = Build('static.chassis')
    # tray: folded steel, dark, one sheet with upturned front and rear flanges
    y0, y1 = -DECK_D + 3.0, REAR_Y - 2.0
    b.prism([(-W / 2 + .6, y0), (W / 2 - .6, y0), (W / 2 - .6, y1), (-W / 2 + .6, y1)], BASE_Z, BASE_Z + 1.6, 'Charcoal', r0=.4)
    frame(b, y0, y1)
    # front rail below the deck fold, behind a shadow gap
    zt, zb = DECK_Z - 13.8, BASE_Z + 4.0
    yf = -DECK_D
    prof = [(yf + 1.6, zt), (yf + .5, zt), (yf + .15, zt - .15), (yf, zt - .5), (yf, zb + 1.5), (yf + .45, zb + .45), (yf + 1.5, zb), (yf + 3.2, zb)]
    n = len(prof)
    v = [(x, y, z) for x in (-W / 2 + .4, W / 2 - .4) for y, z in prof]
    b.add(v, [(i, i + 1, n + i + 1, n + i) for i in range(n - 1)], 'Cream', uv=atlas.front)
    # rear cover: nose radius flowing from the rake into the vertical wall
    prof = _nose()
    n = len(prof)
    v = [(x, y, z) for x in (-W / 2 + .4, W / 2 - .4) for y, z in prof]
    b.add(v, [(n + i, n + i + 1, i + 1, i) for i in range(n - 1)], 'Cream', uv=atlas.nose)
    skin(b, prof[1:], -1, 1.6, 'Cream', uv=atlas.OPEN)
    # rear wall as a plate in (−x, z): build flat, then stand it up facing +y
    stand = Matrix(((-1, 0, 0, 0), (0, 0, 1, REAR_Y), (0, 1, 0, 0), (0, 0, 0, 1)))
    zb, top = BASE_Z + 4.0, wall_top()
    vz, sx, sz = top - 58, W / 2 - 8, (22, top - 18)              # vent centre, screw places
    a, e = -W / 2 + .4, W / 2 - .4
    # two sheets, one above the other, with a shadow gap between them and a strip behind it that both are screwed to
    screws = [(x, z) for x in (-sx, sx) for z in sz] + [(x, SEAM_Z + d) for x in (-104, 104) for d in (-7, 7)]
    holes = [(rrect(IO_W + .6, IO_H + .6, 3.2, 0, IO_Z, 4), .5, None)]
    vents = []
    for side in (-1, 1):
        vents += [(rrect(2.6, 42, 1.29, side * (150 + i * 6.4), vz, 3), .5, None) for i in range(20)]
    for x, z in screws:
        (holes if z < SEAM_Z else vents).append((circle(2.55, 18, x, z), .35, None))
        hex_screw(b, x, z, -.12, SCREW_R, xf=stand, dark='Charcoal')
    for lo, hi, rims, cut in ((zb, SEAM_Z - .7, [.8, 0, .25, 0], holes), (SEAM_Z + .7, top, [.25, 0, 0, 0], vents)):
        b.plate(([(a, lo), (e, lo), (e, hi), (a, hi)], rims), cut, 'Cream', t=2.0, xf=stand, uv=lambda p, q: atlas.rear(p, q))
    b.box(LUG + 8 - W / 2, SEAM_Z - 12, -3.6, W / 2 - LUG - 8, SEAM_Z + 12, -2.05, 'Charcoal', xf=stand)
    rating_plate(b, stand)
    for side in (-1, 1):                                  # filter pads held against the wall behind the vents
        b.box(side * 211 - 67, vz - 25, -4.5, side * 211 + 67, vz + 25, -2.05, 'Charcoal', xf=stand)
        for x in (-63.5, 63.5):
            hex_screw(b, 0, 0, .4, 2.0, xf=stand @ T(side * 211 + x, vz, -4.5) @ R(180, 'X'), dark='Charcoal')
    io_plate(b, stand)
    rear_wiring(b, {n: -(x - IO_W / 2 - 6) for _, x, n in io_sockets()}, REAR_Y - 1.6 - IEC_D - 6, REAR_Y - 1.6 - ROCKER_D - 6)
    draw(b, (layout.rear_print(), [], [], []), xf=stand)
    for x in (36 - W / 2, W / 2 - 36):                    # feet
        for y in (28 - DECK_D, REAR_Y - 30):
            b.lathe([(9.0, 0), (10.6, .8), (11.0, 2.0), (11.0, BASE_Z)], 'Charcoal', 28, cap0=True, xf=T(x, y))
    cheeks(b)
    return b


def rating_plate(b, xf):
    """What every mains instrument carries on its back, riveted on."""
    x, z, w, h = layout.RATING
    M = xf @ T(0, 0, .7)
    b.plate(rrect(w, h, 2.0, x, z, 4), [], 'Charcoal', t=.7, rim=.25, xf=M)
    for side in (-1, 1):
        b.lathe([(1.5, 0), (1.35, .45), (.8, .75), (.1, .8)], 'Steel', 14, xf=M @ T(x + side * (w / 2 - 4), z))
    draw(b, layout.rating_print(), xf=M)


def io_plate(b, xf):
    z0 = IO_Z
    put = lambda x: x - IO_W / 2 - 6
    holes = []
    for k, x, _ in io_sockets():
        u = put(x)
        holes.append(({'trs': circle(5.6, 20, u, z0 + 3), 'din': circle(8.2, 28, u, z0 + 3), 'usb': rrect(9.4, 3.6, 1.7, u, z0 + 3, 4),
                       'iec': fillet([(u - 13.6, z0 - 7), (u + 13.6, z0 - 7), (u + 13.6, z0 + 8), (u + 8.6, z0 + 13), (u - 8.6, z0 + 13), (u - 13.6, z0 + 8)], 1.5, 3), 'rocker': rrect(13.4, 19.4, 1.0, u, z0 + 3, 3)}[k], .4, None))
    M = xf @ T(0, 0, -1.6)
    b.plate(rrect(IO_W, IO_H, 3.0, 0, z0, 4), holes, 'Charcoal', t=2.0, rim=.4, xf=M)
    for k, x, label in io_sockets():
        C = M @ T(put(x), z0 + 3)
        if k == 'trs':
            b.lathe([(6.6, 0), (6.7, 1.6), (6.3, 2.0), (4.5, 2.0), (4.5, 2.8), (3.4, 2.8), (3.25, 2.4), (3.25, 0)], 'Steel', 6 * 5, xf=C)
            b.lathe([(3.25, 0), (3.25, -14), (.1, -14)], 'Charcoal', 20, xf=C)
        elif k == 'din':
            b.lathe([(8.1, -.6), (8.0, .3), (7.2, .3), (7.1, -.2), (7.1, -8), (.1, -8)], 'Charcoal', 28, xf=C)
            for i in range(5):
                a = pi * i / 4
                b.lathe([(.7, -8), (.7, -1.5), (.4, -1.1)], 'Steel', 8, cap1=True, xf=C @ T(4.9 * cos(a), 4.9 * sin(a)))
        elif k == 'usb':
            well(b2 := Build('_'), rrect(9.4, 3.6, 1.7, 0, 0, 4), -1, -7, 'Steel', 0)
            b2.box(-3.2, -.45, -7, 3.2, .45, -1.4, 'Charcoal')
            merge(b, b2, C)
        elif k == 'iec':
            shape = fillet([(-13.4, -9.8), (13.4, -9.8), (13.4, 4.8), (8.4, 9.8), (-8.4, 9.8), (-13.4, 4.8)], 1.5, 3)
            ring = lambda q, z: [(x, y, z) for x, y in q]
            b.loft([ring(shape, -1), ring(shape, .5), ring(offset(shape, 1.2), .5), ring(offset(shape, 1.4), -14)], 'Charcoal', False, True, xf=C)
            b.box(-9.6, -5.6, -14, 9.6, 5.0, -1.5, 'Charcoal', r=.4, xf=C, bottom=False)
            for px, py in ((-6, -1.6), (0, 1.8), (6, -1.6)):
                b.box(px - 1, py - 2, -1.5, px + 1, py + 2, -1.44, 'Steel', xf=C, bottom=False)
        else:
            b.box(-6.5, -9.5, -4, 6.5, 9.5, .3, 'Charcoal', r=.3, xf=C)
            tilt = C @ T(0, 0, .3) @ R(7, 'X')
            b.box(-5.2, -8.0, -3, 5.2, 8.0, 1.6, 'Charcoal', r=.5, rc=.8, xf=tilt)
            b.box(-.35, 2.8, 1.5, .35, 6.0, 1.68, 'PrintLight', xf=tilt)
        # closed body behind the plate; the signal sockets reach the jack board, the mains parts have blade terminals
        w_, h_, d_ = {'trs': (14, 14, 14.2), 'din': (19, 18, 14.2), 'usb': (11, 6, 14.2), 'iec': (29, 25, IEC_D), 'rocker': (15.4, 21.4, ROCKER_D)}[k]
        b.box(-w_ / 2, -h_ / 2, -d_, w_ / 2, h_ / 2, -2.02, 'Charcoal', xf=C, top=False)
        for px in {'iec': (-7, 0, 7), 'rocker': (-4, 4)}.get(k, ()):
            b.box(px - 2.4, -.4, -d_ - 6, px + 2.4, .4, -d_, 'Steel', xf=C, top=False)
        draw(b, ([layout._text(label, put(x), z0 - 12, 2.6, 'PrintLight')], [], [], []), xf=M)
    for x in (-IO_W / 2 + 5, IO_W / 2 - 5):
        for z in (z0 - IO_H / 2 + 5, z0 + IO_H / 2 - 5):
            hex_screw(b, x, z, .5, 2.0, xf=M, dark='Charcoal')


def frame(b, y0, y1):
    """Folded steel frame on the tray: flanges, a plate behind each cheek, and a tapped lug under every enclosure screw."""
    h, x1, zb, zt = W / 2, W / 2 - .6, BASE_Z + 1.6, DECK_Z - PLATE_T - .1
    M = 'Charcoal'
    b.box(-x1, y0, zb, x1, y0 + 1.6, zt, M)                                          # front flange
    b.box(-x1, y0, zt - 1.5, X0 + 115, y0 + 11, zt, M)                               # its lip under the two front deck screws
    b.box(-x1, y1 - 1.6, zb, x1, y1, 20.5, M)                                        # rear flange: closes the joint with the wall
    b.box(-x1, -11.0, zt - 2.0, x1, 2.8, zt, M)                                      # cross rail: rear deck screws, and backs the hinge gap
    b.box(-x1, 1.4, zt - 6.0, x1, 2.8, zt - 2.0, M)
    c, s = cos(RAKE), sin(RAKE)
    under = lambda p: (p * c + 2.7 * s, DECK_Z + p * s - 2.7 * c)                    # just below the panel sheet
    side = [(y0, zb), (y1, zb), (y1, wall_top() - 10), under(PANEL_H - 4), under(2), (under(2)[0] - 1.5, zt), (y0, zt)]
    PF = T(X0, 0, DECK_Z) @ Matrix.Rotation(RAKE, 4, 'X')
    for k in (1, -1):
        place = Matrix(((0, 0, k, k * h), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        b.prism(side, -.6, .45, M, xf=place)
        for y, z in CHEEK_BOLTS:                                                     # nuts of the cheek bolts
            b.lathe([(3.9, -2.8), (3.9, -.6)], 'Steel', 6, cap0=True, xf=place @ T(y, z))
        lug = lambda u, v: (u, v) if k < 0 else (W - v, W - u)                       # panel x range on either side
        u, v = lug(.6, LUG)
        for y in (6.0, *SEAMS, PANEL_H - 5.5):
            b.box(u, y - 5, -4.3, v, y + 5, -PLATE_T - .1, M, xf=PF)
        b.box(X0 + u, y1 - 1.6, 20.5, X0 + v + (6 if k < 0 else 0), y1, wall_top() - 12, M) if k < 0 else \
            b.box(X0 + u - 6, y1 - 1.6, 20.5, X0 + v, y1, wall_top() - 12, M)          # rear wall screws
        if k < 0:
            b.box(X0 + u, y0 + 11, zt - 1.5, X0 + v, -11, zt, M)                     # deck ledge, left


def merge(b, src, xf):
    """Copy a finished build in with a rigid transform."""
    rot = xf.to_3x3()
    k = len(b.v)
    b.v += [tuple(xf @ Vector(p)) for p in src.v]
    b.f += [[i + k for i in f] for f in src.f]
    b.m += src.m
    b.n += [[tuple(rot @ Vector(n)) for n in c] for c in src.n]
    b.uv += src.uv


def cheeks(b):
    """12 mm through-dyed paper laminate, two leaves around a 1.6 mm cream liner, pulled in by three bolts."""
    o = cheek_outline()
    bolts = CHEEK_BOLTS
    for side in (1, -1):
        # plate frame: local x -> world y, local y -> world z, local z -> world +x (mirrored for the left cheek)
        place = lambda x: Matrix(((0, 0, side, side * (W / 2 + x)), (1, 0, 0, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
        holes = [(circle(4.6, 24, y, z), .5, 3.2) for y, z in bolts]
        b.plate(o, holes, 'Laminate', t=6.2, rim=1.8, rim_seg=4, xf=place(CHEEK))
        for y, z in bolts:
            b.add([(p[0], p[1], -3.2) for p in circle(4.6, 24, y, z)], [tuple(range(24))], 'Laminate', xf=place(CHEEK))
            hex_screw(b, y, z, -.5, 3.9, xf=place(CHEEK), seg=24, dark='Charcoal')
        ring = lambda q, z: [(x, y, z) for x, y in q]
        i1, i2 = offset(o, .25), o
        b.loft([ring(i1, 4.2), ring(i1, 5.8)], 'PrintLight', False, False, xf=place(0))
        b.loft([ring(offset(o, .5), .5), ring(i2, 1.0), ring(i2, 4.2)], 'Laminate', True, True, xf=place(0))
