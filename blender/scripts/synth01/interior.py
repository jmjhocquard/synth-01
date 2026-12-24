"""What the Inside view reveals: boards, key bed and power section. Original layout, seated under the real controls."""
from math import cos, pi, sin

from mathutils import Matrix, Vector

from . import atlas
from .kit import R, T, Build, circle, offset, rrect
from .parts import hex_screw, spring
from .spec import *
from .wiring import DIGITAL, RIBBONS, SUPPLY, part, ribbon, wire

PCB_Z = -17.0          # top face of the main board below the panel surface
PCB_T = 1.6
POWER_BACK = PANEL_DY - 205    # the supply sits against the rear wall
SUPPLY_Y = 58 + POWER_BACK     # its header for the main board ribbon

def _can(b, x, y, z, r, h, sw='blue', seg=14, xf=None):
    M = T(x, y, z) if xf is None else xf @ T(x, y, z)
    b.lathe([(r, 0), (r, h * .12), (r * .94, h * .16), (r, h * .2), (r, h - .4), (r - .4, h)], 'Pcb', seg, uv=atlas.swatch(sw), xf=M)
    b.lathe([(r - .4, h), (.1, h)], 'Steel', seg, xf=M)


def _chip(b, x, y, z, w, l, pins, vertical=False, sw='chip', h=1.5):
    M = T(x, y, z) @ (R(90, 'Z') if vertical else R(0, 'Z'))
    part(b, -w / 2, -l / 2, .15, w / 2, l / 2, h, sw, .15, M)
    for s in (-1, 1):
        for i in range(pins):
            px = (i - (pins - 1) / 2) * (w - 1.0) / max(1, pins - 1)
            b.box(px - .22, min(s * l / 2, s * (l / 2 + 1.0)), 0, px + .22, max(s * l / 2, s * (l / 2 + 1.0)), .35, 'Steel', xf=M, bottom=False)


def _board(b, poly, z, uv, x0, y0):
    """poly: outline; (x0, y0): the point that the board map calls its corner."""
    b.prism(poly, z - PCB_T, z, 'Pcb', uv=lambda p, n: uv(p[0] - x0, p[1] - y0))


def _notched(x0, y0, x1, y1, notches, d):
    """Rectangle with bites of depth d out of both sides, so the board passes the screw lugs of the frame."""
    right, left = [], []
    for a, c in notches:
        right += [(x1, a), (x1 - d, a), (x1 - d, c), (x1, c)]
        left += [(x0, a), (x0 + d, a), (x0 + d, c), (x0, c)]
    fix = lambda q: [p for k, p in enumerate(q) if p not in q[:k]]
    return fix([(x0, y0), (x1, y0)] + right + [(x1, y1), (x0, y1)] + left[::-1])


def _standoff(b, x, y, z0, z1):
    b.prism(circle(2.6, 6, x, y), z0, z1, 'Steel')


def board():
    """pivot:board frame, identical to the panel frame."""
    b = Build('static.board')
    z = PCB_Z
    bites = [(0, 9.4)] + [(s - 7.5, s + 7.5) for s in SEAMS]
    out = [(x, max(y, 3)) for x, y in _notched(4.6, 3, W - 4.6, 3 + BOARD_H, bites, LUG - 3.2)]
    out = [p for k, p in enumerate(out) if p != out[k - 1] and not (p[1] == 3 and p[0] in (4.6, W - 4.6))]
    _board(b, out, z, atlas.main_uv, 3, 3)
    top = -2.9                                             # just under the 2.5 mm panel
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k in ('knob', 'knobL'):
            w = 5.0 if k == 'knob' else 8.0
            part(b, x - w, y - w - .8, z, x + w, y + w - .8, z + 6.5, 'pot', .4)
            b.lathe([(w * .8, z + 6.5), (w * .8, z + 7.4), (3.2, z + 7.6), (3.2, top + 2.2), (2.9, top + 2.4)], 'Steel', 14, cap1=True, xf=T(x, y))
            for i in (-1, 0, 1):
                b.box(x + i * 2.5 - .4, y - w - 2.4, z, x + i * 2.5 + .4, y - w - .8, z + .5, 'Steel', bottom=False)
        elif k == 'selector':
            b.lathe([(6.0, z), (6.0, z + 7.5), (5.6, z + 8), (3.2, z + 8.2), (3.2, top + 2.4)], 'Steel', 16, cap1=True, xf=T(x, y))
            for i in range(8):
                a = pi / 4 * i + .2
                b.box(-.5, -.3, z, .5, .3, z + .5, 'Steel', xf=T(x + 7 * cos(a), y + 7 * sin(a)), bottom=False)
        elif k == 'fader':
            part(b, x - 4.2, y - 23, z, x + 4.2, y + 23, z + 6.0, 'tin', .3)
            part(b, x - .8, y - 20, z + 6.0, x + .8, y + 20, z + 6.05, 'black', 0)
            b.box(x - 1.0, y - 3, z + 6, x + 1.0, y + 3, z + 7.2, 'Steel', r=.2, bottom=False)
        elif k == 'switch':
            part(b, x - 4.2, y - 6.2, z, x + 4.2, y + 6.2, z + 8.2, 'jack', .3)
            b.lathe([(2.8, z + 8.2), (2.8, top + 2.0)], 'Steel', 12, cap1=True, xf=T(x, y))
        else:
            part(b, x - 3, y - 3, z, x + 3, y + 3, z + 4, 'black')
            b.lathe([(1.6, z + 4), (1.6, -4.0)], 'Steel', 10, cap1=True, xf=T(x, y))
    for j in PORTS:
        x, y = j['x'], j['y']
        part(b, x - 4.4, y - 5.0, z, x + 4.4, y + 5.0, z + 7.6, 'jack', .4)
        b.lathe([(3.0, z + 7.6), (3.0, z + 9.0), (2.0, z + 9.0), (2.0, z + 5)], 'Steel', 12, xf=T(x, y))
    # signal chips live in the clear band under each module title
    for m in MODULES:
        y = m['y'] + TITLE_Y - 3.6
        x, end = m['x'] + 9, m['x'] + m['w'] - (20 if any(p['kind'] == 'button' for p in m['params']) else 8)
        i = 0
        while x + 6 < end:
            _chip(b, x, y, z, 8.6, 3.9, 7 if i % 3 else 8, sw='chip')
            x += 7.6
            for dy in (-2.4, 2.4):
                part(b, x - .6, y + dy - 1.0, z, x + .6, y + dy + 1.0, z + .9, 'ceramic', .1)
            x += 2.6
            if i % 2 == 0 and x + 4 < end:
                _can(b, x + 2, y, z, 2.6, 6.2)
                x += 6.4
            else:
                part(b, x - .6, y - 2.6, z, x + 1.9, y + 2.6, z + 5.2, 'film', .3)
                x += 4.2
            x += 4.0
            i += 1
    # processor, memory and clock behind the display
    cx, cy = SCREEN_C
    _chip(b, cx - 20, cy + 2, z, 24, 24, 0, h=2.0)
    b.box(cx - 29, cy - 7, z + 2.0, cx - 11, cy + 11, z + 2.25, 'Steel', r=.1, bottom=False)
    for i in range(4):
        _chip(b, cx + 8 + (i % 2) * 17, cy - 8 + (i // 2) * 20, z, 14, 8, 11, h=1.2)
    _chip(b, cx - 52, cy + 14, z, 12, 12, 8)
    _chip(b, cx - 52, cy - 10, z, 10, 6, 7)
    part(b, cx + 44, cy - 6, z, cx + 49, cy + 6, z + 3.4, 'tin', .8)
    for i in range(9):
        part(b, cx - 34 + i * 4, cy - 17.5, z, cx - 32.4 + i * 4, cy - 15, z + .9, 'ceramic', .1)
    for i in range(6):
        _can(b, cx + 56 + (i % 2) * 10, cy - 18 + (i // 2) * 16, z, 3.8, 10.5)
    part(b, cx - 78, cy - 22, z, cx - 70, cy + 22, z + 7, 'connector', .3)          # display header
    # ribbon headers at the lower edge; the cables plug into the rear of the button board's connectors
    inv = (T(X0, 0, DECK_Z) @ Matrix.Rotation(RAKE, 4, 'X')).inverted()               # world -> board frame
    for x0, w in RIBBONS:
        part(b, x0 - w / 2, 4.2, z - 9, x0 + w / 2, 10.4, z - PCB_T, 'connector', 0, bottom=True)
        ribbon(b, X0 + x0, w, [(20.6, 29.6), (22.6, 25.6), (19.5, 20.0), (11, 18.0), (3.5, 21.5), (-.5, 29.0), (-4.6, 32.6)], inv)
    # supply, audio and MIDI ribbon straight down to the supply board
    x0, w = SUPPLY[0] - X0, SUPPLY[1]
    ys = 88.0
    part(b, x0 - w / 2 - 2, ys - 3, z - 9, x0 + w / 2 + 2, ys + 3, z - PCB_T, 'connector', 0, bottom=True)
    q = inv.inverted() @ Vector((x0, ys, z - 9))
    ribbon(b, SUPPLY[0], w, [(q.y, q.z + .4), (q.y + 2.4, q.z - 4), (q.y + 3, (q.z + 26) / 2 + 6), (SUPPLY_Y - 2, 32), (SUPPLY_Y, 26.0)], inv)
    for x in (17, W * .25, W / 2, W * .75, W - 17):          # up to the panel stiffeners
        for y in SEAMS:
            _standoff(b, x, y, z, -4.15)
            hex_screw(b, 0, 0, .5, 2.3, xf=T(x, y, z - PCB_T) @ R(180, 'X'), dark='Steel')
    for x in (30, 214, 420, W - 30):                          # inductors and regulators on the underside
        part(b, x - 6, 100, z - 8, x + 6, 112, z - PCB_T, 'black', 0, bottom=True)
    return b


CONTACTS = ((48, 58), (73, 81))        # contact rows under white and black keys, deck y


def deckboard():
    """World frame. Two boards on the tray: key contacts, and the button strip."""
    b = Build('static.deckboard')
    y0 = -DECK_D
    zc, zs = 20.0, 30.0
    k = DECK['keys']
    xa, xb = X0 + k['x'] - 2, X0 + W - 5.5
    _board(b, [(xa, y0 + 34), (xb, y0 + 34), (xb, y0 + 88), (xa, y0 + 88)], zc, atlas.deckb_uv, xa, y0 + 34)
    # the strip clears the deck ledge on the left and the screw lug at its right rear corner
    xa, xb, ya, yb = X0 + 9.4, X0 + W - 5.5, y0 + 148, y0 + DECK_D - 4
    _board(b, [(xa, ya), (xb, ya), (xb, yb - 11), (xb - 5, yb - 11), (xb - 5, yb), (xa, yb)], zs, atlas.deckb_uv, X0 + 3, ya)
    # rubber contacts: a pressed key just squeezes them
    for q in keys():
        for y in CONTACTS[q['black']]:
            drop = (KEY_REAR_Y - y) * sin(radians(3))
            h = DECK_Z + KEY_BOTTOM - drop - zc + .3
            b.lathe([(3.6, 0), (3.4, 1.2), (2.7, h - 2.6), (2.0, h - 1.4), (1.8, h)], 'Pcb', 10, cap1=True, uv=atlas.swatch('carbon'), xf=T(X0 + q['x'], y0 + y, zc))
    spots = [(q['x'], q['y']) for q in DECK['buttons']]
    st = DECK['steps']
    spots += [(st['x'] + i * st['pitch'], st['y']) for i in range(st['count'])]
    for x, y in spots:
        x, y = X0 + x, y0 + y
        part(b, x - 3, y - 3, zs, x + 3, y + 3, zs + 3.8, 'black')
        b.lathe([(1.7, zs + 3.8), (1.7, DECK_Z - 4.3)], 'Steel', 10, cap1=True, xf=T(x, y))
    for q in DECK['knobs']:
        x, y = X0 + q['x'], y0 + q['y']
        part(b, x - 5, y - 5.8, zs, x + 5, y + 4.2, zs + 6.5, 'pot', .4)
        b.lathe([(3.2, zs + 6.5), (3.2, zs + 14)], 'Steel', 14, cap1=True, xf=T(x, y))
    for i in range(6):
        _chip(b, X0 + 170 + i * 60, y0 + 154, zs, 9, 4, 8)
        part(b, X0 + 181 + i * 60, y0 + 152, zs, X0 + 182.4 + i * 60, y0 + 155, zs + .9, 'ceramic', .1)
    _chip(b, X0 + 530, y0 + 158, zs, 12, 6, 9)
    for x, w in RIBBONS:
        part(b, X0 + x - w / 2, y0 + DECK_D - 10, zs, X0 + x + w / 2, y0 + DECK_D - 4.5, zs + 6, 'connector', .3)
    for x in (126, 250, 375, 500, W - 10):
        _standoff(b, X0 + x, y0 + 38, 11.6, zc - PCB_T)
    for x in (14, 140, 312, 500, W - 10):
        _standoff(b, X0 + x, y0 + 151, 11.6, zs - PCB_T)
    # bright metal here is a few pins and shafts: draw it with the board map and save a draw call
    b.uv = [[atlas.swatch('tin')] * len(f) if m == 'Steel' else u for f, m, u in zip(b.f, b.m, b.uv)]
    b.m = ['Pcb'] * len(b.m)
    return b


def keybed():
    """World frame. Coated steel frame on legs, hinge shelf behind the keys, guide pins and one return spring per key."""
    b = Build('static.keybed')
    y0, M = -DECK_D, 'Charcoal'
    a, e = X0 + DECK['keys']['x'] - 2, X0 + W - 5.5
    ks = keys()
    feet = [(X0 + q['x'], y) for q in ks for y in CONTACTS[q['black']]]
    b.box(a, y0 + 118, 24.0, e, y0 + 144, 25.6, M)                                   # spring bar
    b.box(a, y0 + 140, 25.6, e, y0 + 141.6, 41.2, M)                                 # rear web with the hinge shelf
    b.box(a, y0 + KEY_REAR_Y + .4, 41.2, e, y0 + 141.6, 42.8, M)
    b.box(a, y0 + 10, 24.0, e, y0 + 26, 25.6, M)                                     # front guide bar
    b.box(a, y0 + 62.6, 24.0, e, y0 + 68.4, 25.6, M)                                 # guide bar of the black keys
    xs = []
    for i in range(5):                                                               # ties run between the rubber contacts
        want = a + 3 + (e - a - 6) * i / 4
        x = min((a + 3 + t * .5 for t in range(int((e - a - 6) * 2) + 1)),
                key=lambda x: abs(x - want) + 100 * (min(abs(x - fx) for fx, _ in feet) < 6.8))
        xs.append(x)
        b.box(x - 3, y0 + 26, 24.0, x + 3, y0 + 118, 25.6, M)
    for x in xs:                                                                     # legs, screwed to the tray
        for y in (18, 131):
            b.prism(circle(3.4, 6, x, y0 + y), 11.6, 24.0, M, bottom=False)
            hex_screw(b, x, y0 + y, 26.2, 2.6, dark=M)
    for q in ks:
        x = X0 + q['x']
        spring(b, x, y0 + 122, 25.6, DECK_Z + KEY_BOTTOM, turns=4)
        yg = 18 if not q['black'] else 65.5
        if min(abs(x - v) for v in xs) > 4.5 or q['black']:
            b.box(x - 1.2, y0 + yg - 2.6, 25.6, x + 1.2, y0 + yg + 2.6, 36, 'Steel', r=.4, bottom=False)
    return b


def power():
    """World frame, on the tray behind the hinge, under the rake."""
    b = Build('static.power')
    z = 11.6
    # toroidal transformer: wound segments, steel dish, centre bolt
    cx, cy = -190, 118
    q = 40
    prof = [(16, 4), (17.5, 1), (34, 1), (38, 5), (38, 27), (34, 31), (17.5, 31), (16, 28)]
    b.lathe(prof + [prof[0]], 'Pcb', q * 2, uv=atlas.swatch('copper'), wobble=lambda i, k: (.5 if i % 2 else 0) * (1 if prof[k % 8][0] > 20 else -1), xf=T(cx, cy, z))
    b.lathe([(28, 31.6), (28, 32.4), (14, 32.4), (12, 30.5), (.1, 30.5)], 'Steel', 36, xf=T(cx, cy, z))
    b.lathe([(4.6, 30.5), (4.6, 34.5)], 'Steel', 6, cap1=True, xf=T(cx, cy, z))
    # supply board
    b.prism(rrect(230, 118, 2, 10, 112, 2), z + 5, z + 6.6, 'Pcb', uv=lambda p, n: atlas.main_uv(200 + p[0], p[1]))
    zb = z + 6.6
    for x in (-98, 118):
        for y in (60, 164):
            _standoff(b, x, y, z, z + 5)
    for i in range(4):
        _can(b, -74 + i * 27, 150, zb, 11, 34, 'blue', 22)
    for i in range(3):
        _can(b, 44 + i * 16, 152, zb, 6, 20, 'black', 16)
    # heat sink with regulators
    b.box(-90, 96, zb, 30, 100, zb + 34, 'Steel', r=.4)
    for i in range(20):
        b.box(-89 + i * 6.2, 100, zb, -87.6 + i * 6.2, 122, zb + 34, 'Steel', bottom=False)
    for i in range(4):
        part(b, -80 + i * 28, 91, zb + 8, -70 + i * 28, 96, zb + 24, 'chip', .3)
        for j in (-3, 0, 3):
            b.box(-75.5 + i * 28 + j, 93, zb, -74.5 + i * 28 + j, 93.6, zb + 8, 'Steel', bottom=False)
    # chokes
    for x in (54, 86):
        b.lathe([(4.5, 1), (5, 0), (11, 0), (12, 1.5), (12, 9), (11, 10.5), (5, 10.5), (4.5, 9), (4.5, 1)], 'Pcb', 28, uv=atlas.swatch('copper'),
                wobble=lambda i, k: .4 if i % 2 else 0, xf=T(x, 108, zb))
    part(b, 40, 62, zb, 78, 84, zb + 15, 'orange', .8)                      # safety capacitor
    part(b, 88, 60, zb, 112, 86, zb + 13, 'white', .6)                      # relay
    for i in range(5):
        _chip(b, -84 + i * 22, 70, zb, 10, 5, 7)
    # screened output stage by the rear connectors
    b.box(150, 60, z, 276, 176, z + 20, 'Steel', r=1.0, rc=3)
    for i in range(6):
        b.box(168 + i * 16, 84, z + 20, 172 + i * 16, 152, z + 20.05, 'Pcb', uv=atlas.swatch('black'))
    # mains lead between transformer and board
    for dy, sw in ((-3, 'orange'), (0, 'white'), (3, 'black')):
        wire(b, [(-155, 118 + dy, z + 8), (-140, 116 + dy, z + 13), (-118, 111 + dy, z + 12), (-101, 110 + dy, zb + 2.4)], 1.3, sw)
        wire(b, [(122, 118 + dy, zb + 2.4), (131, 118 + dy, z + 11), (141, 118 + dy, z + 11), (151, 118 + dy, z + 10)], 1.3, sw)
    for y in (110, 118):                                                     # board terminals of those leads
        part(b, *((-103, y - 5, zb, -96, y + 5, zb + 5) if y == 110 else (117, y - 5, zb, 124, y + 5, zb + 5)), 'white')
    # headers for the ribbons to the main board and from the jack board
    part(b, SUPPLY[0] - SUPPLY[1] / 2 - 2, SUPPLY_Y - POWER_BACK - 3, zb, SUPPLY[0] + SUPPLY[1] / 2 + 2, SUPPLY_Y - POWER_BACK + 3, zb + 8, 'connector')
    part(b, DIGITAL[0] - DIGITAL[1] / 2 - 1.5, 164.5, zb, DIGITAL[0] + DIGITAL[1] / 2 + 1.5, 170, zb + 5.4, 'connector')
    # primary leads to the terminal block on the tray
    for dx, c in ((-4, 'film'), (4, 'blue')):
        wire(b, [(-166 + dx, 146, z + 12), (-154 + dx, 160, z + 12), (-134 + dx, 174, z + 8), (-128 + dx, 180, z + 5), (-128 + dx, 183, z + 5)], 1.3, c)
    b.v = [(x, y + POWER_BACK, z) for x, y, z in b.v]
    return b
