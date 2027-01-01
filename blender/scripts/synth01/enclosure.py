"""Static enclosure parts: the lid in two planes, its plates, the tray, and everything printed on them."""
from math import cos, pi, sin

from mathutils import Matrix, Vector

from . import atlas, layout
from .kit import FULL, R, T, Build, circle, fillet, ink as shade, offset, rrect
from .parts import hex_screw
from .wiring import rear_wiring
from .spec import *

INK_Z = .05
PLATE_T = 2.0          # a plate reaches through the lid; only its upper PROUD mm are seen
LID = -PROUD           # top of the lid in the panel frame
UNDER = LID - LID_SKIRT        # underside of the lid there
STIFF_Z = UNDER - 1.6          # underside of the panel stiffeners
BLACK = {'uv': atlas.swatch('black')}


def draw(b, items, z=INK_Z, xf=None, uv=None):
    from .font import strokes
    T_, L, D, Rg = items
    for t in T_:
        b.lettering(strokes(t['text'], t['cap'], t['x'], t['y'], t['anchor'], t['track'], t['weight']), t['cap'] * t['weight'], z, t['ink'], xf,
                    uv or shade(t['cap'], {'mark': 'mark', 'stage': 'full', 'title': 'full', 'brand': 'full'}.get(t['kind'], 'label')))
    for ink, pts, w in L:
        b.ribbon(pts, w, z, ink, xf, caps=2, uv=shade(2.4, 'mark'))
    up = lambda poly: [(x, y, z) for x, y in poly]
    for ink, x, y, r in D:
        n = 32 if r > 2 else 10
        b.add(up(circle(r, n, x, y)), [tuple(range(n))], ink, xf=xf, flat=True)
    for ink, x, y, r0, r1 in Rg:
        n = 36
        v = up(circle(r0, n, x, y)) + up(circle(r1, n, x, y))
        b.add(v, [(i, n + i, n + (i + 1) % n, (i + 1) % n) for i in range(n)], ink, xf=xf, flat=True)


def _ring(poly, z):
    return [(x, y, z) for x, y in poly]


def well(b, poly, z0, z1, mat='Pcb', wall=.5, **kw):
    """Closed cup under an opening: walls facing in, floor facing up, and an outer skin seen from inside the case. Black unless told otherwise."""
    if mat == 'Pcb':
        kw.setdefault('uv', atlas.swatch('black'))
    b.loft([_ring(poly, z0), _ring(poly, z1)], mat, False, True, **kw)
    if wall:
        o = offset(poly, -wall)
        b.loft([_ring(o, z1 - wall), _ring(o, z0 - .05)], mat, True, False, **kw)


# --- panel ------------------------------------------------------------------
FOLD = (-SIDE + CORNER + 3.0, W + SIDE - CORNER - 3.0)        # the folded front, between two relief cuts at the corners


def _lid_outline(y0, y1, front):
    """(polygon, rims) of one of the two sheets. The outer corners are round, the edge at the hinge is straight."""
    a, e, n = -SIDE, W + SIDE, 8
    if front:
        arc0 = [(a + CORNER * (1 - cos(t * pi / 2 / n)), y0 + CORNER * (1 - sin(t * pi / 2 / n))) for t in range(n + 1)]          # left side into the front
        arc1 = [(e - CORNER * (1 - sin(t * pi / 2 / n)), y0 + CORNER * (1 - cos(t * pi / 2 / n))) for t in range(n + 1)]          # front into the right side
        u, v = FOLD[0] - .5, FOLD[1] + .5
        cut = [(u, y0), (u, y0 + LIP), (v, y0 + LIP), (v, y0)]
        return arc0 + cut + arc1 + [(e, y1), (a, y1)], [RIM] * (n + 1) + [.02] * 3 + [RIM] * (n + 2) + [.25, RIM]
    arc0 = [(e - CORNER * (1 - cos(t * pi / 2 / n)), y1 - CORNER * (1 - sin(t * pi / 2 / n))) for t in range(n + 1)]
    arc1 = [(a + CORNER * (1 - sin(t * pi / 2 / n)), y1 - CORNER * (1 - cos(t * pi / 2 / n))) for t in range(n + 1)]
    return [(a, y0), (e, y0)] + arc0 + arc1, [.25] + [RIM] * (2 * n + 3)


def fold(b):
    """The front of the lid: the same sheet, bent down. Its two ends show how thick it is."""
    x0, x1 = FOLD
    r, q = LIP, LIP - LID_SKIRT
    arc = lambda k: [(LIP - k * sin(t * pi / 12), -LIP + k * cos(t * pi / 12)) for t in range(7)]
    out = arc(r) + [(0, .4 - LIP_DROP), (.12, .12 - LIP_DROP), (.4, -LIP_DROP)]
    back = [(LID_SKIRT, -LIP_DROP)] + arc(q)[::-1]
    def sheet(row, uv):
        v = [(x, y, z) for y, z in row for x in (x0, x1)]
        b.add(v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(len(row) - 1)], 'Graphite', uv=uv)
    sheet(out, atlas.deck)
    sheet([out[-1]] + back, atlas.OPEN)
    ring = out + back
    n = len(ring)
    b.add([(x0, y, z) for y, z in ring], [tuple(range(n))[::-1]], 'Graphite', uv=atlas.OPEN, flat=True)
    b.add([(x1, y, z) for y, z in ring], [tuple(range(n))], 'Graphite', uv=atlas.OPEN, flat=True)


def _holes(box):
    """Openings for the controls that stand in this box of the panel."""
    x0, y0, x1, y1 = box
    out = []
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if not (x0 <= x <= x1 and y0 <= y <= y1):
            continue
        if k in ('knob', 'selector'):
            out.append((circle(3.4, 12, x, y), .2, None))
        elif k == 'knobL':
            out.append((circle(5.0, 16, x, y), .2, None))
        elif k == 'fader':
            out.append((rrect(*FADER_SLOT, FADER_SLOT[0] / 2 - .01, x, y, 4), .3, None))
        else:
            out.append((rrect(*SWITCH_SLOT, 1.5, x, y, 4), .3, None))
    return out + [(circle(2.5, 12, j['x'], j['y']), .1, None) for j in PORTS if x0 <= j['x'] <= x1 and y0 <= j['y'] <= y1]


def panel():
    b = Build('static.panel')
    tiles = plates()
    # the lid has a window behind every plate: the plates carry the controls
    windows = [(rrect(w - 3, h - 3, 1.0, x + w / 2, y + h / 2, 2), .01, None) for _, x, y, w, h, _ in tiles]
    b.plate(_lid_outline(.25, PANEL_END, False), windows, 'Shell', t=LID_SKIRT, rim_seg=3, xf=T(0, 0, LID), uv=atlas.panel)
    sx, sy = SCREEN
    glass_hole = rrect(sx + .3, sy + .3, 1.9, *SCREEN_C, 5)
    fx, fy, fw, fh = DISPLAY_PLATE
    frame = lambda g: rrect(fw + 2 * g, fh + 2 * g, 2.6, fx + fw / 2, fy + fh / 2, 5)
    for i, x, y, w, h, mat in tiles:
        holes = _holes((x, y, x + w, y + h)) + ([(frame(.12), .1, None)] if i == 'face' else [])
        b.plate(rrect(w, h, 1.6, x + w / 2, y + h / 2, 4), holes, mat, t=PLATE_T, rim=.55, uv=atlas.panel)
    b.plate(frame(0), [(glass_hole, .25, None)], 'Graphite', t=PLATE_T, rim=.25, xf=T(0, 0, .3), uv=atlas.OPEN)           # a fine dark frame round the glass
    x, y, w, h = tiles[0][1:5]
    for px, py in ((6, y + 5), (w - 6, y + 5), (6, y + h - 3.6), (w - 6, y + h - 3.6), (4.6, BAY['y'] + BAY['h'] / 2), (w - 4.6, BAY['y'] + BAY['h'] / 2)):
        hex_screw(b, px, py, .22, 1.9, seg=12)
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k == 'fader':
            well(b, rrect(FADER_SLOT[0] + .1, FADER_SLOT[1] + .1, FADER_SLOT[0] / 2, x, y, 3), -PLATE_T, -9.0)
        elif k in ('button', 'switch'):
            slot(b, x, y, k == 'switch')
        if p['id'] in MOD_KNOBS:
            hexagon = fillet(circle(MOD_R, 6, x, y), [.9] * 6, 3)
            b.loft([_ring(hexagon, -.1), _ring(hexagon, COLLAR_T - .16), _ring(offset(hexagon, .16), COLLAR_T)], 'Pcb', False, True, uv=atlas.swatch('cv'))
    well(b, glass_hole, -.9, -1.3)
    for j in PORTS:
        relief(b, j)
    for _, pts in layout.bay_traces():
        b.ribbon(pts, layout.TRACE_W, INK_Z, 'Ink', caps=4, uv=shade(2.4, 'wire'))
    for kind, pts in layout.ways():
        b.ribbon(pts, layout.WAY_W, INK_Z, 'Pcb', caps=4, uv=atlas.swatch(kind))
    for s in S['stages']:
        x, y, (r1, r0), n = s['x'], s['y'], layout.STATION, 28
        b.add([(*q, INK_Z + .05) for q in circle(r0 + .1, n, x, y)], [tuple(range(n))], 'Plate', uv=atlas.OPEN, flat=True)
        draw(b, ([], [], [], [(layout.DARK, x, y, r0, r1)]), INK_Z + .1)
    # display module behind the window, strapped to the plate
    cx, cy = SCREEN_C
    hx, hy = sx / 2 + 2.5, sy / 2 + 2.5
    b.box(cx - hx, cy - hy, UNDER - 2.4, cx + hx, cy + hy, -2.4, 'Steel', top=False)
    for x in (cx - 80, cx + 80):
        b.box(x - 5, cy - hy - 5, UNDER - 2.9, x + 5, cy + hy + 5, UNDER - 2.4, 'Steel')
    # stiffeners along the seams between the rows: the main board hangs from them
    for y in SEAMS[:2]:
        b.box(6, y - 3, STIFF_Z, W - 6, y + 3, UNDER - .05, 'Steel')
    draw(b, layout.panel_print())
    return b.swatch({'Steel': atlas.swatch('tin')})


def slot(b, x, y, paint):
    """The slot of a switch. Its floor says I on yellow to the left and O on black to the right; the block covers the one that does not hold.
    Where a lamp tells the same, its light guide is the yellow half."""
    w, h = SWITCH_SLOT
    well(b, rrect(w + .1, h + .1, 1.5, x, y, 4), -1.4, SWITCH_FLOOR)
    if paint:
        b.prism(rrect(w / 2 - .2, h - .2, .9, x - SWITCH_TRAVEL, y, 3), SWITCH_FLOOR - .1, SWITCH_FLOOR + .1, 'Pcb', bottom=False, uv=atlas.swatch('audio'))
    for t, dx, sw in (('I', -SWITCH_TRAVEL, 'black'), ('O', SWITCH_TRAVEL, 'gate')):
        draw(b, ([layout._text(t, x + dx, y, 2.7, 'Pcb')], [], [], []), SWITCH_FLOOR + .13, uv=atlas.swatch(sw))


def relief(b, j):
    """The collar of a jack in low relief: full for an output, an outline for an input."""
    poly, r = layout.collar(j['type'])
    poly = fillet(poly, r, 3) if r else poly
    # a gate is neutral: its collar has the ink of the plate, which a finish may turn light
    M, mat, S = T(j['x'], j['y']), 'Ink' if j['type'] == 'gate' else 'Pcb', {'uv': FULL if j['type'] == 'gate' else atlas.swatch(j['type'])}
    t, e = COLLAR_T, .16
    b.loft([_ring(poly, -.1), _ring(poly, t - e), _ring(offset(poly, e), t)], mat, False, False, xf=M, **S)
    top = offset(poly, e)
    if j['dir'] == 'out':
        b.face(top, circle(2.6, 16), t, mat, xf=M, **S)
    else:
        q = offset(poly, .95)
        n = len(q)
        b.add(_ring(top, t) + _ring(q, t), [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, xf=M, **S)
        b.loft([_ring(q, t), _ring(q, -.1)], mat, False, False, xf=M, **S)


def screen():
    b = Build('screen')
    w, h = SCREEN
    # exactly 0..1, v up, so a canvas maps straight on
    b.add([(-w / 2, -h / 2, 0), (w / 2, -h / 2, 0), (w / 2, h / 2, 0), (-w / 2, h / 2, 0)], [(0, 1, 2, 3)], 'Screen',
          uv=lambda p, n: (p[0] / w + .5, p[1] / h + .5), flat=True)
    return b


def glass():
    b = Build('glass')
    p = rrect(*SCREEN, 1.7, 0, 0, 5)
    b.add([(x, y, 0) for x, y in p], [tuple(range(len(p)))], 'Glass', flat=True)
    return b


# --- deck -------------------------------------------------------------------
def deck():
    k = DECK['keys']
    b = Build('static.deck')
    st = DECK['steps']
    keys_ = [dict(q) for q in DECK['buttons']] + [dict(id='step', x=st['x'] + i * st['pitch'], y=st['y']) for i in range(st['count'])]
    pockets = []
    for q in keys_:
        pockets.append((*pocket(key_size(q)), q['x'], q['y']))
    x0, x1, y1 = k['x'] - .5, W - .4, KEY_REAR_Y + 1.2
    holes = [(fillet([(x0, k['y'] - .6), (x1, k['y'] - .6), (x1, y1), (x0, y1)], 1.6, 4), .35, None)]
    holes += [(rrect(*WHEEL_SLOT, 3.4, w['x'], w['y'], 5), .45, None) for w in DECK['wheels']]
    holes += [(rrect(w, h, 2.7, x, y, 4), .3, None) for w, h, x, y in pockets]
    holes += [(circle(3.4, 12, q['x'], q['y']), .2, None) for q in DECK['knobs']]
    b.plate(_lid_outline(0, DECK_D - .25, True), holes, 'Graphite', t=LID_SKIRT, rim_seg=3, uv=atlas.deck)
    fold(b)
    b.box(4, DECK_D - 4, -LID_SKIRT - 1.2, W - 4, DECK_D + 3, -LID_SKIRT - .1, 'Dark')                 # closes the hinge line from below
    for w, h, x, y in pockets:
        well(b, rrect(w + .1, h + .1, 2.7, x, y, 4), -1.0, -1.8)
    for w in DECK['wheels']:
        wheel_box(b, w['x'], w['y'], rrect(WHEEL_SLOT[0] + .1, WHEEL_SLOT[1] + .1, 3.4, w['x'], w['y'], 5))
    draw(b, layout.deck_print())
    return b.swatch({'Steel': atlas.swatch('tin')})


def pad_tray():
    """The other front edge. It drops into the opening of the keys and is screwed down; deck, steps, boards and case stay as they are."""
    b = Build('static.pads')
    x0, x1, y0, y1 = DECK['keys']['x'], W - .9, DECK['keys']['y'] - .1, KEY_REAR_Y + .7
    w, h = pocket(PAD)
    holes = [(rrect(w, h, 4.1, x, y, 4), .3, None) for _, x, y in pads()]
    b.plate(fillet([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], 1.4, 4), holes, 'Graphite', t=LID_SKIRT, rim_seg=3, uv=atlas.OPEN)
    for _, x, y in pads():
        well(b, rrect(w + .1, h + .1, 4.1, x, y, 4), -1.0, -1.8)
    b.box(x0 + 1, y0 + 1, -6.4, x1 - 1, y1 - 1, -5.6, 'Pcb', uv=atlas.swatch('black'))      # its own board closes it from below
    for x in (x0 + 6, x1 - 6):
        for y in (pads()[0][2], pads()[8][2]):
            hex_screw(b, x, y + PAD[1] / 2 + POCKET + LABEL_RISE, .1, 1.7)
    for x in (x0 + 14, (x0 + x1) / 2, x1 - 14):                                              # posts beside the contact board
        for y in (18, 104):
            b.prism(circle(3.4, 6, x, y), FLOOR - DECK_Z, -6.4, 'Dark', bottom=False)
    draw(b, layout.pad_print())
    return b.swatch({'Steel': atlas.swatch('tin')})


def wheel_box(b, x, y, mouth):
    """Moulded housing that carries a wheel: closed cup, axle, rotary sensor, screwed to the lid from below."""
    z0, z1 = -1.2, WHEEL_AXLE_Z - WHEEL_R - .8
    cup = rrect(WHEEL_SLOT[0] + .1, 2 * WHEEL_R + 1.6, 3.4, x, y, 5)
    b.loft([_ring(mouth, z0), _ring(mouth, -4.0), _ring(cup, -4.0), _ring(cup, z1)], 'Pcb', False, True, **BLACK)
    b.loft([_ring(offset(cup, -.8), z1 - .7), _ring(offset(cup, -.8), -LID_SKIRT - .05)], 'Dark', True, False)
    for s in (-1, 1):
        e = y + s * (WHEEL_R + 6.0)
        b.box(x - 7, e - 4.6, -LID_SKIRT - 2.2, x + 7, e + 4.6, -LID_SKIRT - .05, 'Dark')
        hex_screw(b, 0, 0, .3, 2.2, xf=T(x, e, -LID_SKIRT - 2.2) @ R(180, 'X'))
    A = T(x, y, WHEEL_AXLE_Z) @ R(90, 'Y')
    r = WHEEL_SLOT[0] / 2 + .8
    b.lathe([(1.5, -r), (1.5, r)], 'Dark', 10, xf=A)                                  # axle
    b.lathe([(3.0, -r - 1.3), (3.0, -r)], 'Steel', 10, cap0=True, xf=A)               # its clip
    b.lathe([(6.6, r), (6.6, r + 4.6), (6.0, r + 5.2), (2.0, r + 5.2), (2.0, r + 6.6)], 'Steel', 20, cap1=True, xf=A)
    b.tube([(x + r + 3, y + 6.2, WHEEL_AXLE_Z), (x + r + 3, y + 16, WHEEL_AXLE_Z - 3), (x + r + 4, 92, -13), (x + r + 4, 97, -13.2)], 1.1, 'Dark', 6)   # sensor lead to the button board


# --- chassis, world frame ----------------------------------------------------
def outline():
    """Plan of the tray, world mm, counter-clockwise from the rear right corner's flat."""
    h, f = HALF - TUCK, TUCK - DECK_D
    return fillet([(h, REAR_Y), (-h, REAR_Y), (-h, f), (h, f)], CORNER - TUCK, 8)


def wall_top(y):
    """World height of the tray's upper edge, a hairline under the lid."""
    if y <= 0:
        return DECK_Z - LID_SKIRT - LID_GAP
    return PANEL_Z + y * sin(RAKE) / cos(RAKE) - (PROUD + LID_SKIRT + LID_GAP) / cos(RAKE)


FLAT = HALF - CORNER - 6                # the rear wall is a plate between -FLAT and FLAT; the folded wall brings the corners
# rear wall as a plate in (-x, z): built flat, then stood up facing +y
STAND = Matrix(((-1, 0, 0, 0), (0, 0, 1, REAR_Y), (0, 1, 0, 0), (0, 0, 0, 1)))


def io_sockets():
    """Rear connectors: (kind, x as seen from behind, label)."""
    return [('trs', 40, 'LEFT'), ('trs', 62, 'RIGHT'), ('trs', 90, 'PHONES'), ('din', 124, 'MIDI IN'), ('din', 152, 'MIDI OUT'),
            ('usb', 180, 'USB'), ('iec', 214, 'AC IN'), ('rocker', 248, 'POWER')]


IO_W, IO_H, IO_Z = 278.0, 38.0, layout.REAR_MID
IEC_D, ROCKER_D = 22.0, 18.0            # depth of the mains inlet and switch behind the plate


def chassis():
    b = Build('static.chassis')
    full = outline()
    # the folded wall: front, both sides and the rear corners, in one piece
    k = full.index(max(full, key=lambda p: (round(p[1], 3), p[0])))
    ring = [(FLAT, REAR_Y)] + [full[(k - i) % len(full)] for i in range(len(full)) if abs(full[(k - i) % len(full)][0]) > FLAT or full[(k - i) % len(full)][1] < REAR_Y - .01] + [(-FLAT, REAR_Y)]
    path = []
    for p, q in zip(ring, ring[1:]):                      # a point at the hinge, where the lid changes its plane
        path.append(p)
        if p[1] * q[1] < 0:
            path.append((p[0] + (q[0] - p[0]) * p[1] / (p[1] - q[1]), 0.0))
    path.append(ring[-1])
    nrm = []
    for i, p in enumerate(path):
        a, c = Vector(path[max(i - 1, 0)]), Vector(path[min(i + 1, len(path) - 1)])
        t = (c - a).normalized()
        nrm.append((t.y, -t.x))                            # the path runs clockwise, so this points inward
    sgn = 1 if nrm[0][1] < 0 else -1
    row = lambda d, z: [(x + sgn * nx * d, y + sgn * ny * d, z(y)) for (x, y), (nx, ny) in zip(path, nrm)]
    keel = TRAY_Z + KEEL
    _strip(b, [row(0, lambda y: keel), row(0, lambda y: wall_top(y) - .3), row(.3, wall_top), row(WALL, wall_top)], atlas.tray)
    _strip(b, [row(WALL, wall_top), row(WALL, lambda y: keel)], atlas.OPEN)
    # the foot runs round the whole body and draws in
    turn = [(KEEL * (1 - cos(t * pi / 12)), keel - KEEL * sin(t * pi / 12)) for t in range(7)]
    b.loft([_ring(offset(full, d), z) for d, z in turn[::-1]] , 'Shell', False, False, uv=atlas.tray)
    b.loft([_ring(offset(full, WALL), keel), _ring(offset(full, KEEL), TRAY_Z)], 'Shell', False, False, uv=atlas.OPEN)
    # rear wall
    top = wall_top(REAR_Y)
    holes = [(rrect(IO_W - 4, IO_H - 4, 1.5, 0, IO_Z, 2), .01, None)]
    for side in (-1, 1):
        holes += [(rrect(2.2, 22, 1.09, side * (152 + i * 5.4), IO_Z, 3), .35, None) for i in range(10)]
    b.plate(([(-FLAT, keel), (FLAT, keel), (FLAT, top), (-FLAT, top)], [0, 0, .3, 0]), holes, 'Shell', t=WALL, xf=STAND, uv=atlas.rear)
    for side in (-1, 1):                                  # filter pads behind the vents
        b.box(side * 176.3 - 32, IO_Z - 14, -3.6, side * 176.3 + 32, IO_Z + 14, -WALL - .05, 'Pcb', xf=STAND, **BLACK)
    for x in (-FLAT + 3, FLAT - 3):                       # the wall is screwed to the folded corners
        for z in (keel + 5, top - 8):
            hex_screw(b, x, z, .35, SCREW_R, xf=STAND, mat='Dark')
    for side in (-1, 1):                                  # four M3 screws on either side hold the tray to the frame inside
        for i in range(4):
            hex_screw(b, 0, 0, .35, SCREW_R, xf=T(side * (HALF - TUCK), -DECK_D + 24 + (REAR_Y + DECK_D - 48) * i / 3, 21.5) @ R(side * 90, 'Y'), mat='Dark')
    rating_plate(b, STAND)
    io_plate(b, STAND)
    rear_wiring(b, {n: -(x - IO_W / 2 - 5) for _, x, n in io_sockets()}, REAR_Y - IEC_D - 6, REAR_Y - ROCKER_D - 6)
    draw(b, (layout.rear_print(), [], [], []), xf=STAND)
    base(b, full)
    return b.swatch({'InkLight': atlas.swatch('gate')})


def _strip(b, rows, uv):
    """An open strip of wall from rows of points, its outside facing away from the instrument."""
    n = len(rows[0])
    v = [p for r in rows for p in r]
    f = [(r * n + i, (r + 1) * n + i, (r + 1) * n + i + 1, r * n + i + 1) for r in range(len(rows) - 1) for i in range(n - 1)]
    b.add(v, f, 'Shell', uv=uv)


def base(b, full):
    """The base plate closes the tray from below: a dark sheet, a shadow line above it, four feet and the screws that hold it."""
    xs, ys = [p[0] for p in full], [p[1] for p in full]
    d = KEEL + 1.5
    b.prism(rrect(max(xs) - min(xs) - 2 * d, max(ys) - min(ys) - 2 * d, 3, (max(xs) + min(xs)) / 2, (max(ys) + min(ys)) / 2, 4), BASE_Z, FLOOR, 'Dark', r=.3, seg=1, r0=.4)
    for x in (-HALF + 34, HALF - 34):
        for y in (-DECK_D + 30, REAR_Y - 30):
            b.lathe([(8.6, 0), (9.4, .5), (9.8, 1.6), (9.8, BASE_Z)], 'Dark', 32, cap0=True, xf=T(x, y))
    for x, y in BASE_SCREWS:
        hex_screw(b, 0, 0, .1, SCREW_R, xf=T(x, y, BASE_Z) @ R(180, 'X'))
    # bosses of the tray that those screws and the lid's catches grip
    for x, y in BASE_SCREWS:
        if abs(x) > 1:
            b.prism(circle(4.2, 6, x, y), FLOOR, min(wall_top(y) - 9, DECK_Z + KEY_BOTTOM - 7) if y < 0 else wall_top(y) - 9, 'Steel')        # in front they stay under a key that is down


def rating_plate(b, xf):
    """What every mains instrument carries on its back: a small graphite plate."""
    x, z, w, h = layout.RATING
    M = xf @ T(0, 0, .6)
    b.plate(rrect(w, h, 1.2, x, z, 4), [], 'Graphite', t=.6, rim=.2, xf=M, uv=atlas.rear)
    draw(b, layout.rating_print(), xf=M)


def io_plate(b, xf):
    z0 = IO_Z
    put = lambda x: x - IO_W / 2 - 5
    holes = []
    for k, x, _ in io_sockets():
        u = put(x)
        holes.append(({'trs': circle(5.6, 20, u, z0 + 3), 'din': circle(8.2, 28, u, z0 + 3), 'usb': rrect(9.4, 3.6, 1.7, u, z0 + 3, 4),
                       'iec': fillet([(u - 13.6, z0 - 7), (u + 13.6, z0 - 7), (u + 13.6, z0 + 8), (u + 8.6, z0 + 13), (u - 8.6, z0 + 13), (u - 13.6, z0 + 8)], 1.5, 3), 'rocker': rrect(13.4, 19.4, 1.0, u, z0 + 3, 3)}[k], .4, None))
    M = xf @ T(0, 0, PROUD)
    b.plate(rrect(IO_W, IO_H, 1.2, 0, z0, 4), holes, 'Plate', t=2.0, rim=.55, xf=M, uv=atlas.rear)
    for k, x, label in io_sockets():
        C = M @ T(put(x), z0 + 3)
        if k == 'trs':
            b.lathe([(6.6, 0), (6.7, 1.6), (6.3, 2.0), (4.5, 2.0), (4.5, 2.8), (3.4, 2.8), (3.25, 2.4), (3.25, 0)], 'Steel', 6 * 5, xf=C)
            b.lathe([(3.25, 0), (3.25, -14), (.1, -14)], 'Pcb', 20, xf=C, **BLACK)
        elif k == 'din':
            b.lathe([(8.1, -.6), (8.0, .3), (7.2, .3), (7.1, -.2), (7.1, -8), (.1, -8)], 'Pcb', 28, xf=C, **BLACK)
            for i in range(5):
                a = pi * i / 4
                b.lathe([(.7, -8), (.7, -1.5), (.4, -1.1)], 'Steel', 8, cap1=True, xf=C @ T(4.9 * cos(a), 4.9 * sin(a)))
        elif k == 'usb':
            well(b2 := Build('_'), rrect(9.4, 3.6, 1.7, 0, 0, 4), -1, -7, 'Steel', 0)
            b2.box(-3.2, -.45, -7, 3.2, .45, -1.4, 'Dark')
            merge(b, b2, C)
        elif k == 'iec':
            shape = fillet([(-13.4, -9.8), (13.4, -9.8), (13.4, 4.8), (8.4, 9.8), (-8.4, 9.8), (-13.4, 4.8)], 1.5, 3)
            ring = lambda q, z: [(x, y, z) for x, y in q]
            b.loft([ring(shape, -1), ring(shape, .5), ring(offset(shape, 1.2), .5), ring(offset(shape, 1.4), -14)], 'Dark', False, True, xf=C)
            b.box(-9.6, -5.6, -14, 9.6, 5.0, -1.5, 'Dark', r=.4, xf=C, bottom=False)
            for px, py in ((-6, -1.6), (0, 1.8), (6, -1.6)):
                b.box(px - 1, py - 2, -1.5, px + 1, py + 2, -1.44, 'Steel', xf=C, bottom=False)
        else:
            b.box(-6.5, -9.5, -4, 6.5, 9.5, .3, 'Dark', r=.3, xf=C)
            tilt = C @ T(0, 0, .3) @ R(7, 'X')
            b.box(-5.2, -8.0, -3, 5.2, 8.0, 1.6, 'Dark', r=.5, rc=.8, xf=tilt)
            b.box(-.35, 2.8, 1.5, .35, 6.0, 1.68, 'InkLight', xf=tilt)
        # closed body behind the plate; the signal sockets reach the jack board, the mains parts have blade terminals
        w_, h_, d_ = {'trs': (14, 14, 14.2), 'din': (19, 18, 14.2), 'usb': (11, 6, 14.2), 'iec': (29, 25, IEC_D), 'rocker': (15.4, 21.4, ROCKER_D)}[k]
        b.box(-w_ / 2, -h_ / 2, -d_, w_ / 2, h_ / 2, -2.02, 'Dark', xf=C, top=False)
        for px in {'iec': (-7, 0, 7), 'rocker': (-4, 4)}.get(k, ()):
            b.box(px - 2.4, -.4, -d_ - 6, px + 2.4, .4, -d_, 'Steel', xf=C, top=False)
        draw(b, ([layout._text(label, put(x), z0 - 14, 2.6, 'Ink')], [], [], []), xf=M)


def merge(b, src, xf):
    """Copy a finished build in with a rigid transform."""
    rot = xf.to_3x3()
    k = len(b.v)
    b.v += [tuple(xf @ Vector(p)) for p in src.v]
    b.f += [[i + k for i in f] for f in src.f]
    b.m += src.m
    b.n += [[tuple(rot @ Vector(n)) for n in c] for c in src.n]
    b.uv += src.uv
