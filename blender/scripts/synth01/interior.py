"""What the Inside view reveals: boards, key bed and power section. Original layout, seated under the real controls."""
from math import cos, pi, sin

from mathutils import Matrix, Vector

from . import atlas
from .kit import R, T, Build, circle, offset, rrect
from .parts import hex_screw, spring
from .spec import *
from .wiring import DIGITAL, JACK_BOARD_Y, RIBBONS, SUPPLY, TERMINAL_Y, part, ribbon, wire

PCB_T = 1.6
POWER_BACK = JACK_BOARD_Y - 195.8        # the supply is laid out from a line of its own and sits against the rear wall
SUPPLY_Y = 58 + POWER_BACK               # its header for the main board ribbon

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


def _standoff(b, x, y, z0, z1):
    b.prism(circle(2.6, 6, x, y), z0, z1, 'Steel')


def board():
    """pivot:board frame, identical to the panel frame."""
    b = Build('static.board')
    z = PCB_Z
    _board(b, [(4.6, BOARD_Y), (W - 4.6, BOARD_Y), (W - 4.6, BOARD_Y + BOARD_H), (4.6, BOARD_Y + BOARD_H)], z, atlas.main_uv, 3, BOARD_Y)
    top = -2.9                                             # bushings end inside the plates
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
            part(b, x - 4.2, y - 18, z, x + 4.2, y + 18, z + 6.0, 'tin', .3)
            part(b, x - .8, y - 15, z + 6.0, x + .8, y + 15, z + 6.05, 'black', 0)
            b.box(x - 1.0, y - 3, z + 6, x + 1.0, y + 3, z + 7.2, 'Steel', r=.2, bottom=False)
        else:
            part(b, x - 6.2, y - 4.2, z, x + 6.2, y + 4.2, z + 8.2, 'jack', .3)
            b.box(x - .8, y - 1, z + 8.2, x + .8, y + 1, -3.45, 'Steel', bottom=False)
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
    # buffers of the patch bay, in the band between outputs and inputs
    for i in range(24):
        x, y = 20 + i * 25.6, (BAY['in'] + BAY['out']) / 2
        _chip(b, x, y, z, 8.6, 3.9, 7)
        for dx in (-7, 7):
            part(b, x + dx - .6, y - 1.0, z, x + dx + .6, y + 1.0, z + .9, 'ceramic', .1)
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
        _can(b, cx + 56 + (i % 2) * 10, cy - 18 + (i // 2) * 16, z, 3.8, 8.2)
    part(b, cx - 78, cy - 22, z, cx - 70, cy + 22, z + 7, 'connector', .3)          # display header
    # ribbon headers at the lower edge; the cables plug into the rear of the button board's connectors
    inv = (T(X0, 0, PANEL_Z) @ Matrix.Rotation(RAKE, 4, 'X')).inverted()               # world -> board frame
    for x0, w in RIBBONS:
        part(b, x0 - w / 2, 4.2, z - 9, x0 + w / 2, 10.4, z - PCB_T, 'connector', 0, bottom=True)
        ribbon(b, X0 + x0, w, [(10.2, 12.2), (9.0, 9.8), (5.0, 8.6), (.5, 9.6), (-2.2, 13.5), (-3.0, 19.0), (-5.0, 23.0)], inv)
    # supply, audio and MIDI ribbon straight down to the supply board
    x0, w = SUPPLY[0] - X0, SUPPLY[1]
    ys = 88.0
    part(b, x0 - w / 2 - 2, ys - 3, z - 9, x0 + w / 2 + 2, ys + 3, z - PCB_T, 'connector', 0, bottom=True)
    q = inv.inverted() @ Vector((x0, ys, z - 9))
    ribbon(b, SUPPLY[0], w, [(q.y, q.z + .4), (q.y + 1.6, q.z - 3.0), (q.y + 7, q.z - 3.6), (q.y + 13, q.z + 1.0), (SUPPLY_Y - 2.5, 25.2), (SUPPLY_Y, 20.9)], inv)
    for x in (12, W * .25, W / 2, W * .75, W - 12):          # up to the panel stiffeners
        for y in SEAMS[:2]:
            _standoff(b, x, y, z, -PROUD - LID_SKIRT - 1.65)
            hex_screw(b, 0, 0, .5, 2.3, xf=T(x, y, z - PCB_T) @ R(180, 'X'), dark='Steel')
    for x in (30, 214, 420, W - 30):                          # inductors and regulators on the underside
        part(b, x - 6, 100, z - 8, x + 6, 112, z - PCB_T, 'black', 0, bottom=True)
    return b


CONTACTS = ((44, 54), (72.5, 80))      # contact rows under naturals and sharps, deck y


def deckboard():
    """World frame. Two boards on the tray: key contacts, and the button strip."""
    b = Build('static.deckboard')
    y0 = -DECK_D
    zc, zs = 11.4, 21.0
    k = DECK['keys']
    xa, xb = X0 + k['x'] - 2, X0 + W - 5.5
    _board(b, [(xa, y0 + 30), (xb, y0 + 30), (xb, y0 + 84), (xa, y0 + 84)], zc, atlas.deckb_uv, xa, y0 + 30)
    xa, xb, ya, yb = X0 + 3.5, X0 + W - 3.5, y0 + KEY_REAR_Y + 4.5, y0 + DECK_D - 4
    yl, xl = y0 + DECK['knobs'][0]['y'] - 10, X0 + DECK['keys']['x'] - 5                     # wider at the left, under tempo and swing
    _board(b, [(xa, yl), (xl, yl), (xl, ya), (xb, ya), (xb, yb), (xa, yb)], zs, atlas.deckb_uv, X0 + 3, yl)
    # rubber contacts: a pressed key just squeezes them
    for q in keys():
        for y in CONTACTS[q['black']]:
            h = DECK_Z + KEY_BOTTOM - KEY_TRAVEL - zc + .3
            b.lathe([(3.6, 0), (3.4, 1.2), (2.7, h - 2.6), (2.0, h - 1.4), (1.8, h)], 'Pcb', 10, cap1=True, uv=atlas.swatch('carbon'), xf=T(X0 + q['x'], y0 + y, zc))
    spots = [(q['x'], q['y']) for q in DECK['buttons']]
    st = DECK['steps']
    spots += [(st['x'] + i * st['pitch'], st['y']) for i in range(st['count'])]
    for x, y in spots:
        x, y = X0 + x, y0 + y
        part(b, x - 3, y - 3, zs, x + 3, y + 3, zs + 3.8, 'black')
        b.lathe([(1.7, zs + 3.8), (1.7, DECK_Z - 2.4)], 'Steel', 10, cap1=True, xf=T(x, y))
    for q in DECK['knobs']:
        x, y = X0 + q['x'], y0 + q['y']
        part(b, x - 5, y - 5.8, zs, x + 5, y + 4.2, zs + 6.5, 'pot', .4)
        b.lathe([(3.2, zs + 6.5), (3.2, DECK_Z - .4)], 'Steel', 14, cap1=True, xf=T(x, y))
    for i in range(6):
        _chip(b, X0 + st['x'] + (i * 2 + .5) * st['pitch'], y0 + 117, zs, 9, 4, 8)
        part(b, X0 + st['x'] + (i * 2 + .5) * st['pitch'] - .7, y0 + 122, zs, X0 + st['x'] + (i * 2 + .5) * st['pitch'] + .7, y0 + 125, zs + .9, 'ceramic', .1)
    _chip(b, X0 + 564, y0 + 123, zs, 5, 12, 9)
    for x, w in RIBBONS:
        part(b, X0 + x - w / 2, y0 + DECK_D - 10, zs, X0 + x + w / 2, y0 + DECK_D - 4.5, zs + 6, 'connector', .3)
    for x in (126, 250, 375, 500, W - 10):
        _standoff(b, X0 + x, y0 + 34, FLOOR, zc - PCB_T)
    for x in (14, 140, 312, 500, W - 10):
        _standoff(b, X0 + x, y0 + 128, FLOOR, zs - PCB_T)
    # bright metal here is a few pins and shafts: draw it with the board map and save a draw call
    b.swatch({'Steel': atlas.swatch('tin')})
    b.m = ['Pcb'] * len(b.m)
    return b


def keybed():
    """World frame. The black bed between the caps, and under it a coated steel frame on legs with a guide pin and a return spring for every key."""
    b = Build('static.keybed')
    y0, M = -DECK_D, 'Dark'
    a, e = X0 + DECK['keys']['x'] - 2, X0 + W - 5.5
    ks = keys()
    feet = [(X0 + q['x'], y) for q in ks for y in CONTACTS[q['black']]]
    top = DECK_Z + KEY_BOTTOM                                                        # underside of the keys
    zg = 14.0                                                                        # the frame, above the contact board
    b.box(a, y0 + 92, zg, e, y0 + KEY_REAR_Y + 3.2, zg + 1.6, M)                               # springs and pins of the sharps
    b.box(a, y0 + KEY_REAR_Y + 1.8, zg + 1.6, e, y0 + KEY_REAR_Y + 3.2, 30.6, M)                           # rear web with its shelf
    b.box(a, y0 + KEY_REAR_Y + .3, 29.2, e, y0 + KEY_REAR_Y + 1.8, 30.6, M)
    b.box(a, y0 + 10, zg, e, y0 + 26, zg + 1.6, M)                                   # front guide bar
    b.box(a, y0 + 58.6, zg, e, y0 + 64.4, zg + 1.6, M)                               # springs of the naturals
    xs = []
    for i in range(5):                                                               # ties run between the rubber contacts
        want = a + 3 + (e - a - 6) * i / 4
        x = min((a + 3 + t * .5 for t in range(int((e - a - 6) * 2) + 1)),
                key=lambda x: abs(x - want) + 100 * (min(abs(x - fx) for fx, _ in feet) < 6.8))
        xs.append(x)
        b.box(x - 3, y0 + 26, zg, x + 3, y0 + 92, zg + 1.6, M)
    for x in xs:                                                                     # legs, screwed to the tray
        for y in (18, 104):
            b.prism(circle(3.4, 6, x, y0 + y), FLOOR, zg, M, bottom=False)
            hex_screw(b, x, y0 + y, zg + 2.2, 2.6, dark=M)
    for q in ks:
        x = X0 + q['x']
        spring(b, x, y0 + (97.5 if q['black'] else 61.5), zg + 1.6, top, turns=3)
        yg = 106 if q['black'] else 18
        if min(abs(x - v) for v in xs) > 4.5:
            b.box(x - 1.2, y0 + yg - 2.6, zg + 1.6, x + 1.2, y0 + yg + 2.6, top + 1.5, 'Steel', r=.4, bottom=False)
    # the bed: what shows between the caps and where there is no sharp
    k, air = DECK['keys'], .06
    bed = lambda p, q, r, s: b.box(X0 + p, y0 + q, DECK_Z + KEY_BED - 1.4, X0 + r, y0 + s, DECK_Z + KEY_BED, M, bottom=False)
    x1, mid, back = W - .5, k['y'] + k['whiteL'] + air, KEY_REAR_Y - k['blackL'] - air
    bed(k['x'] - .4, mid, x1, back)
    gap = (k['whitePitch'] - k['whiteW']) / 2 - air
    for i in range(1, sum(not q['black'] for q in ks)):
        bed(k['x'] + i * k['whitePitch'] - gap, k['y'], k['x'] + i * k['whitePitch'] + gap, mid)
    left = k['x'] - .4
    for q in [*(q for q in ks if q['black']), dict(x=x1 + k['blackW'] / 2 + air)]:
        bed(left, back, q['x'] - k['blackW'] / 2 - air, KEY_REAR_Y + 1)
        left = q['x'] + k['blackW'] / 2 + air
    return b


def power():
    """World frame, on the tray behind the hinge, under the rake."""
    b = Build('static.power')
    z = FLOOR
    # toroidal transformer: wound segments, steel dish, centre bolt
    cx, cy = -190, 118
    q = 40
    prof = [(16, 3.5), (17.5, 1), (34, 1), (38, 4.5), (38, 18.5), (34, 22), (17.5, 22), (16, 19.5)]
    b.lathe(prof + [prof[0]], 'Pcb', q * 2, uv=atlas.swatch('copper'), wobble=lambda i, k: (.5 if i % 2 else 0) * (1 if prof[k % 8][0] > 20 else -1), xf=T(cx, cy, z))
    b.lathe([(28, 22.6), (28, 23.4), (14, 23.4), (12, 21.8), (.1, 21.8)], 'Steel', 36, xf=T(cx, cy, z))
    b.lathe([(4.6, 21.8), (4.6, 25.4)], 'Steel', 6, cap1=True, xf=T(cx, cy, z))
    # supply board
    b.prism(rrect(230, 118, 2, 10, 112, 2), z + 5, z + 6.6, 'Pcb', uv=lambda p, n: atlas.main_uv(200 + p[0], p[1]))
    zb = z + 6.6
    for x in (-98, 118):
        for y in (60, 164):
            _standoff(b, x, y, z, z + 5)
    for i in range(4):
        _can(b, -74 + i * 27, 150, zb, 11, 25, 'blue', 22)
    for i in range(3):
        _can(b, 44 + i * 16, 152, zb, 6, 17, 'black', 16)
    # heat sink with regulators
    b.box(-90, 96, zb, 30, 100, zb + 20, 'Steel', r=.4)
    for i in range(20):
        b.box(-89 + i * 6.2, 100, zb, -87.6 + i * 6.2, 122, zb + 20, 'Steel', bottom=False)
    for i in range(4):
        part(b, -80 + i * 28, 91, zb + 4, -70 + i * 28, 96, zb + 17, 'chip', .3)
        for j in (-3, 0, 3):
            b.box(-75.5 + i * 28 + j, 93, zb, -74.5 + i * 28 + j, 93.6, zb + 4, 'Steel', bottom=False)
    # chokes
    for x in (54, 86):
        b.lathe([(4.5, 1), (5, 0), (11, 0), (12, 1.5), (12, 9), (11, 10.5), (5, 10.5), (4.5, 9), (4.5, 1)], 'Pcb', 28, uv=atlas.swatch('copper'),
                wobble=lambda i, k: .4 if i % 2 else 0, xf=T(x, 108, zb))
    part(b, 40, 62, zb, 78, 84, zb + 13, 'orange', .8)                      # safety capacitor
    part(b, 88, 60, zb, 112, 86, zb + 12, 'white', .6)                      # relay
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
