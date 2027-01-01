"""UV charts: the shared occlusion atlas for the enclosure and the board map with its colour swatches."""
from .spec import BOARD_H, BOARD_Y, DECK_D, DECK_Z, HALF, LIP, LIP_DROP, PANEL_END, REAR_Y, REAR_Z, RIM, SIDE, W

# charts stacked upward: panel, deck, rear wall, sides (left and right share one), front; each with room for its turned-down edges
_EDGE = 5.0
_PANEL_V = _EDGE
_DECK_V = _PANEL_V + PANEL_END + _EDGE + LIP_DROP + 2
_REAR_V = _DECK_V + DECK_D + _EDGE + 1
_SIDE_V = _REAR_V + REAR_Z + 2
_FRONT_V = _SIDE_V + REAR_Z + 2
ATLAS_MM = max(_FRONT_V + DECK_Z + 2, 2 * HALF + 2 * _EDGE)


def _uv(x, v):
    """x: mm from the middle of the instrument."""
    u, v = (x + ATLAS_MM / 2) / ATLAS_MM, v / ATLAS_MM
    if not (-1e-6 < u < 1.000001 and -1e-6 < v < 1.000001):
        raise ValueError(f'outside the occlusion atlas: {u:.3f} {v:.3f}')
    return u, v


OPEN = (.5, .985)     # unbaked white texel: undersides must not land on the chart of the face above them


def _sheet(v0, edge):
    """Chart of a level sheet in its own frame. Turned-down outer edges are unrolled at full length; the walls of holes lean outward a little
    so that they keep some area."""
    def at(p, n):
        if n[2] < -.5:
            return OPEN
        d = max(0.0, -p[2]) * (1 if edge(p) else .15)
        return _uv(p[0] - W / 2 + n[0] * d, v0 + p[1] + n[1] * d)
    return at


panel = _sheet(_PANEL_V, lambda p: p[0] < -SIDE + RIM or p[0] > W + SIDE - RIM or p[1] > PANEL_END - RIM)
deck = _sheet(_DECK_V, lambda p: p[0] < -SIDE + RIM or p[0] > W + SIDE - RIM or p[1] < LIP)


def tray(p, n):
    """World frame: the outer walls of the tray, each seen from its own side."""
    if abs(n[0]) > abs(n[1]):
        return _uv(p[1] - (REAR_Y - DECK_D) / 2, _SIDE_V + p[2])
    return _uv(p[0], (_FRONT_V if n[1] < 0 else _REAR_V) + p[2])


def rear(p, n):
    """World frame: the rear wall and the plates on it."""
    if n[1] < -.5:
        return OPEN
    return _uv(p[0] + n[0] * .4, _REAR_V + p[2] + n[2] * .3)


# --- board map: 2048 x 1024, lower band = main board, upper band = deck board, top strip = swatches
PCB_W, PCB_H = 2048, 1024
MAIN = (W - 6, BOARD_H)
DECKB = (W - 6, 60.0)
DECKB_V = MAIN[1] + 9           # start of the deck band, mm
_S = min(PCB_W / (W + 2), (PCB_H - 26) / (DECKB_V + DECKB[1]))            # px per mm
SWATCHES = ['chip', 'tin', 'pot', 'jack', 'blue', 'film', 'ceramic', 'copper', 'connector', 'ribbon',
            'carbon', 'white', 'orange', 'black', 'gold', 'green', 'audio', 'cv', 'pitch', 'gate', 'audio-', 'cv-', 'pitch-', 'gate-']      # the last four: the same, printed fine and faint


def main_uv(x, y):
    return ((3 + x) * _S / PCB_W, (3 + y) * _S / PCB_H)


def deckb_uv(x, y):
    return ((3 + x) * _S / PCB_W, (DECKB_V + y) * _S / PCB_H)


def swatch(name):
    i = SWATCHES.index(name)
    return ((i + .5) / len(SWATCHES), 1 - 10 / PCB_H)
