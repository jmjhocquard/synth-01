"""UV charts: the shared occlusion atlas for the enclosure and the board map with its colour swatches."""
from math import atan2, pi

from .spec import BOARD_H, DECK_D, DECK_Z, PANEL_DZ, PANEL_H, REAR_Y, W

# charts stacked upward: panel, deck, front rail, rear wall with its nose
_PANEL_V = 4.0
_DECK_V = _PANEL_V + PANEL_H + 16          # room below the deck for its folded edge, unrolled
_FRONT_V = _DECK_V + DECK_D + 6 - 14
_REAR_V = _FRONT_V + 34 + 6
ATLAS_MM = _REAR_V + DECK_Z + PANEL_DZ + 6


def _uv(x, v):
    u, v = (6 + x) / ATLAS_MM, v / ATLAS_MM
    if not (-1e-6 < u < 1.000001 and -1e-6 < v < 1.000001):
        raise ValueError(f'outside the occlusion atlas: {u:.3f} {v:.3f}')
    return u, v


OPEN = (.985, .5)      # unbaked white texel: undersides must not land on the chart of the face above them


def panel(p, n):
    if n[2] < -.5:
        return OPEN
    return _panel(p, n)


def _panel(p, n):
    """Local panel frame, mm. Walls lean outward a little so their charts keep some area."""
    d = max(0.0, -p[2]) * .15
    return _uv(p[0] + n[0] * d, _PANEL_V + p[1] + n[1] * d)


def deck(p, n):
    if n[2] < -.5:
        return OPEN
    d = max(0.0, -p[2]) * .15
    return _uv(p[0] + n[0] * d, _DECK_V + p[1] + n[1] * d)


def fold(r):
    """The deck's folded front edge, unrolled at true length below the deck: over the radius, down the face, then back under."""
    def at(p, n):
        y, z = p[1], p[2]
        round_ = r * atan2(r - y, z + r) if z > -r else r * pi / 2
        return _uv(p[0], _DECK_V + r - round_ - max(0.0, -r - z) - (y if z < -r else 0))
    return at


def front(p, n):
    """World frame: x across, z up, unrolled along the front."""
    return _uv(p[0] + W / 2, _FRONT_V + min(p[2], 34.0) + (abs(p[1]) % 1) * .2)


def nose(p, n):
    """World frame: the rounded top edge, unrolled above the wall it runs into."""
    from .enclosure import wall_top
    return _uv(W / 2 - p[0], _REAR_V + (min(p[2], wall_top()) - 10) * .98 + 1 + (REAR_Y - p[1]) * .9)


def rear(p, n):
    if n[1] < -.5:
        return OPEN
    d = n[0] * .4
    return _uv(p[0] + W / 2 + d, _REAR_V + (p[2] - 10) * .98 + n[2] * .3)


# --- board map: 2048 x 1024, lower band = main board, upper band = deck board, top strip = swatches
PCB_W, PCB_H = 2048, 1024
MAIN = (W - 6, BOARD_H)
DECKB = (W - 6, 60.0)
DECKB_V = MAIN[1] + 9           # start of the deck band, mm
_S = min(PCB_W / (W + 2), (PCB_H - 26) / (DECKB_V + DECKB[1]))            # px per mm
SWATCHES = ['chip', 'tin', 'pot', 'jack', 'blue', 'film', 'ceramic', 'copper', 'connector', 'ribbon',
            'carbon', 'white', 'orange', 'black', 'gold', 'green']


def main_uv(x, y):
    return ((3 + x) * _S / PCB_W, (3 + y) * _S / PCB_H)


def deckb_uv(x, y):
    return ((3 + x) * _S / PCB_W, (DECKB_V + y) * _S / PCB_H)


def swatch(name):
    i = SWATCHES.index(name)
    return ((i + .5) / len(SWATCHES), 1 - 10 / PCB_H)
