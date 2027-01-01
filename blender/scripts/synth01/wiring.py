"""Wiring inside the case, and the small board that carries the rear signal sockets. World frame, mm."""
from math import hypot

from . import atlas
from .kit import R, T, circle
from .spec import *

# main board headers with their ribbons down to the button board: panel x, width
RIBBONS = ((312, 40), (128, 26), (486, 26))
SUPPLY = (-40.0, 40.0)           # ribbon from the main board to the supply board: world x, width
DIGITAL = (10.0, 26.0)           # ribbon from the jack board to the supply board: world x, width
JACK_BOARD_Y = REAR_Y - 14.2     # its rear face touches the socket bodies
SOCKET_Z = 34.0
TERMINAL_Y = REAR_Y - 25.0       # terminal block of the mains on the base plate


def part(b, x0, y0, z0, x1, y1, z1, sw, r=.3, xf=None, bottom=False):
    b.box(x0, y0, z0, x1, y1, z1, 'Pcb', r=r, uv=atlas.swatch(sw), bottom=bottom, xf=xf)


def wire(b, path, r, sw, seg=6):
    b.tube(smooth(path), r, 'Pcb', seg, uv=atlas.swatch(sw))


def smooth(p, n=4):
    """Catmull-Rom through the points, so a lead bends and never kinks."""
    q = [p[0], *p, p[-1]]
    out = []
    for a, b, c, d in zip(q, q[1:], q[2:], q[3:]):
        for i in range(n):
            t = i / n
            out.append(tuple(.5 * (2 * v1 + (v2 - v0) * t + (2 * v0 - 5 * v1 + 4 * v2 - v3) * t * t + (3 * v1 - v0 - 3 * v2 + v3) * t ** 3)
                             for v0, v1, v2, v3 in zip(a, b, c, d)))
    return out + [tuple(p[-1])]


def ribbon(b, xc, width, path, xf=None):
    """Flat cable; path holds (y, z). One edge conductor is marked.
    The two faces have their own vertices, .3 mm apart: Blender drops a second face laid on the same ones."""
    p = [(y, z) for y, z, _ in smooth([(y, z, 0) for y, z in path], 2)]
    n = len(p)
    under = []
    for i, (y, z) in enumerate(p):
        (ya, za), (yb, zb) = p[max(i - 1, 0)], p[min(i + 1, n - 1)]
        l = hypot(yb - ya, zb - za)
        under.append((y - .3 * (zb - za) / l, z + .3 * (yb - ya) / l))
    k = int(width // 2) - 1
    for i in range(k):
        x = xc - k + 1 + i * 2
        v = [(x + s * .88, y, z) for side in (p, under) for s in (-1, 1) for y, z in side]
        q = [(a, a + 1, n + a + 1, n + a) for a in range(n - 1)]
        b.add(v, q + [tuple(2 * n + c for c in f[::-1]) for f in q], 'Pcb', uv=atlas.swatch('orange' if i == 0 else 'ribbon'), flat=True, xf=xf)


def rear_wiring(b, at, iec_y, rocker_y):
    """Chassis side. at: socket label -> world x. Everything here ends on a socket, the tray or a header."""
    z = SOCKET_Z
    # jack board: the audio, MIDI and USB sockets are soldered to it
    y = JACK_BOARD_Y
    x0, x1 = at['USB'] - 10, at['LEFT'] + 10
    b.box(x0, y - 1.6, 17, x1, y, 46, 'Pcb', uv=lambda p, n: atlas.deckb_uv(p[0] - x0 + 40, p[2] - 17))
    back = T(0, y - 1.6, 0) @ R(90, 'X')                              # local x -> x, y -> z, z -> -y
    for x, w, l in ((64, 9, 5), (-6, 8, 8), (-28, 6, 5)):
        part(b, x - w / 2, 27 - l / 2, 0, x + w / 2, 27 + l / 2, 1.5, 'chip', .15, back)
    for i, x in enumerate((84, 90, 96, 42, 48)):
        part(b, x - 1.8, 24, 0, x + 1.8, 30, 4.5, 'film' if i < 3 else 'blue', .3, back)
    for lab in ('LEFT', 'RIGHT', 'PHONES', 'MIDI IN', 'MIDI OUT', 'USB'):
        for d in (-3, 0, 3):
            b.lathe([(.8, 0), (.5, .7)], 'Pcb', 6, cap1=True, uv=atlas.swatch('tin'), xf=back @ T(at[lab] + d, z + (2 if d else -3)))
    x, w = DIGITAL
    part(b, x - w / 2 - 1.5, 19, 0, x + w / 2 + 1.5, 23.6, 5.5, 'connector', .3, back)
    ribbon(b, x, w, [(y - 7.0, 21.3), (y - 11, 21.0), (y - 16, 20.4), (y - 21, 20.0), (y - 25.5, 18.5)])
    # screened audio lead to the output stage
    part(b, 100, 17.5, 0, 112, 23.6, 6, 'black', .3, back)
    wire(b, [(106, y - 7.4, 20.5), (116, y - 10, 18), (138, y - 9, 16), (157, y - 11, 16), (166.5, y - 15.5, 16), (169, y - 20.2, 16)], 2.0, 'black', 8)
    # mains: inlet to switch, switch to a terminal block on the base plate, earth to a stud beside it
    iec, sw = at['AC IN'], at['POWER']
    bx, by = -128.0, TERMINAL_Y
    part(b, bx - 13, by - 5, FLOOR, bx + 13, by + 5, 15, 'white', .6)
    for i in (-1, 0, 1):
        b.lathe([(2.0, 15), (2.0, 15.5), (.1, 15.5)], 'Steel', 8, xf=T(bx + i * 8, by))
    for dx, dz, c in ((7, 1.5, 'film'), (0, -1.5, 'blue')):
        wire(b, [(iec - dx, iec_y + 1, z), (iec - dx - 2, iec_y - 4, z + dz), (iec - 18, iec_y - 5, z + 3 * dz), (sw + 4 + dx / 2, rocker_y - 6, z + 3 * dz), (sw + 4 - dx, rocker_y + 1, z)], 1.2, c)
    for dx, c in ((-4, 'film'), (4, 'blue')):
        wire(b, [(sw + dx, rocker_y + 1, z - 1), (sw + dx - 1, rocker_y - 5, z - 4), (sw + dx - 9, by - 5.5, 25), (bx + 4 + dx, by - 1, 20), (bx + 4 + dx, by, 14.5)], 1.2, c)
    wire(b, [(iec + 7, iec_y + 1, z), (iec + 8, iec_y - 4, z - 4), (iec + 9, iec_y - 3, 21), (iec + 10, by - 3.4, 11.5), (iec + 10, by - .6, 8.0)], 1.2, 'green')
    b.lathe([(4.0, FLOOR), (4.0, FLOOR + .8), (2.6, FLOOR + .8), (2.6, FLOOR + 3), (.1, FLOOR + 3)], 'Steel', 6, xf=T(iec + 10, by))
