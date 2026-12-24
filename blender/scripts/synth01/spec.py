"""Loads blender/instrument.json and holds every dimension the build adds to it. Millimetres."""
import json
from math import cos, radians, sin
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
S = json.loads((ROOT / 'blender' / 'instrument.json').read_text(encoding='utf-8'))
BODY, DECK, MODULES = S['body'], S['deck'], S['modules']
PARAMS = [p for m in MODULES for p in m['params']]
PORTS = [p for m in MODULES for p in m['inputs'] + m['outputs']]

W = BODY['panel']['w']
PANEL_H = BODY['panel']['h']
DECK_D = BODY['deck']['d']
DECK_Z = BODY['deck']['height']
RAKE = radians(BODY['panel']['rakeDeg'])
CHEEK = BODY['cheek']
X0 = -W / 2                      # left edge of deck and panel in world x
PANEL_DY = PANEL_H * cos(RAKE)   # world depth of the raked panel
PANEL_DZ = PANEL_H * sin(RAKE)
REAR_Y = PANEL_DY + 6.6          # rear wall plane, world mm
BASE_Z = 10.0                    # underside of the tray
BOARD_H = PANEL_H - 15           # main board, from y = 3: its far edge must stop short of the rear wall

# --- controls -------------------------------------------------------------
KNOB_R, KNOB_GRIP_R, KNOB_H = 6.0, 5.05, 10.0        # skirt radius, grip radius, height
KNOBL_R, KNOBL_GRIP_R, KNOBL_H = 11.0, 9.65, 13.0
SELECTOR_H = 9.0
TICK_IN, TICK_OUT, TICK_MAJOR = 6.9, 7.8, 8.1
TICKL_IN, TICKL_OUT, TICKL_MAJOR = 12.2, 13.3, 13.8
FADER_TRAVEL = 17.0
FADER_CAP = (9.4, 8.6, 8.0)      # w, l, h
SWITCH_R, SWITCH_H = 3.4, 10.0
BTN, BTN_H = (7.0, 5.0), 2.4     # effect on-buttons
JACK_NUT_R = 3.9
RING_IN = (4.35, 4.85)           # printed ring, inputs
RING_OUT = (3.0, 4.8)            # printed ring, outputs: runs in under the nut, so it reads as one solid collar
LED_OFF = (-5.6, 5.4)            # LED centre from its output jack
LED_R = 1.0
BTN_LED_DX = -6.4

# --- print ----------------------------------------------------------------
CAP_LABEL, CAP_LARGE, CAP_JACK, CAP_TITLE, CAP_MARK, CAP_DECK = 3.5, 3.9, 3.0, 5.0, 2.4, 4.0
WEIGHT = .19                     # stroke, as a share of the cap height
TITLE_X, TITLE_Y = 4.6, 81.0
LABEL_DY, LABELL_DY, JACK_DY = -11.8, -17.4, -7.7
FADER_LABEL_DY = -25.0

# --- deck -----------------------------------------------------------------
KEY_REAR_Y = DECK['keys']['y'] + DECK['keys']['whiteL']
KEY_TOP = 6.2                    # white key top above the deck
KEY_PIVOT_Z = -3.0
KEY_BOTTOM = -11.3               # underside of every key
BLACK_RISE = 10.0                # black key top above the white tops
WHEEL_R, WHEEL_W, WHEEL_AXLE_Z = 20.0, 11.0, -12.0
STEP_BTN, STEP_H = (17.0, 15.0), 2.2
TRANSPORT_BTN, DECK_BTN_H = (15.0, 11.0), 2.1
PART_BTN = TRANSPORT_BTN
# lettering and lamps stand behind the buttons, where no key can cover them
STEP_LABEL, STEP_LED = (1.6, 14.0), (-6.0, 14.0)          # offsets from the button centre
BTN_LABEL, BTN_LED = (1.8, 12.0), (-7.6, 12.0)
STEP_BAR_DY = 18.2

_d = BODY['display']
SCREEN_C = (_d['x'] + _d['w'] / 2, _d['y'] + _d['h'] / 2)
SCREEN = (_d['w'], _d['h'])
BEZEL = (_d['w'] + 2 * _d['bezel'], _d['h'] + 2 * _d['bezel'])
METER = {'x': (17.0, 27.0), 'y0': 18.0, 'pitch': 4.4, 'bar': (6.6, 2.8)}

ROWS = sorted({m['y'] for m in MODULES})
ROW_H = MODULES[0]['h']
# centre lines of the bands between the module rows
SEAMS = [(a + ROW_H + b) / 2 for a, b in zip(ROWS, ROWS[1:])]


def row_of(m):
    return ('low', 'mid', 'top')[ROWS.index(m['y'])]


def _joints(row, n):
    """x of the module joints of a row nearest to n even divisions of the width."""
    ms = [m for m in MODULES if row_of(m) == row]
    xs = [(a['x'] + a['w'] + b['x']) / 2 for a, b in zip(ms, ms[1:])]
    return sorted({min(xs, key=lambda x: abs(x - W * (i + 1) / (n + 1))) for i in range(n)})


PANEL_SCREWS = [(x, y) for y in (4.4, *SEAMS, PANEL_H - 4.4) for x in (4.0, W - 4.0)]
PANEL_SCREWS += [(x, SEAMS[0]) for x in _joints('mid', 2)] + [(x, SEAMS[1]) for x in _joints('top', 3)]
DECK_SCREWS = [(5.0, 7.5), (DECK['keys']['x'] - 8, 7.5),     # clear of the folded front edge
               (5.0, DECK_D - 5), (W - 5.0, DECK_D - 5), (133.0, DECK_D - 5), (531.0, DECK_D - 5)]
SCREW_R = 2.4
LUG = 8.4                        # screw lugs reach this far in from the cheeks

# --- finishes -------------------------------------------------------------
#        name          sRGB      metallic rough
MATERIALS = [
    ('Cream',      'E5DDCC', .15, .44),
    ('CreamDark',  'CDC3AF', .15, .46),
    ('Graphite',   '333231', .15, .48),
    ('Charcoal',   '262625', .00, .48),
    ('Laminate',   '342D28', .00, .55),
    ('Steel',      'BDBAB4', 1.0, .30),
    ('Orange',     'DE5A16', .00, .40),
    ('Sage',       '8DA085', .00, .45),
    ('KeyWhite',   'EAE4D8', .00, .25),
    ('KeyBlack',   '1A1A1A', .00, .25),
    ('PrintDark',  '0E0D0C', .00, .62),
    ('PrintLight', 'F6F1E6', .00, .60),
    ('Led',        '8A8178', .00, .30),
    ('Screen',     '07090A', .00, .22),
    ('Glass',      '0B0D0E', .00, .06),
    ('Pcb',        'FFFFFF', .00, .50),
]


def luminance(name):
    h = next(c for n, c, *_ in MATERIALS if n == name)
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return sum(k * (v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for k, v in zip((.2126, .7152, .0722), c))


def contrast(a, b):
    """WCAG luminance ratio of two finishes."""
    x, y = sorted((luminance(a), luminance(b)))
    return (y + .05) / (x + .05)


SPACE = {'drive', 'phaser', 'chorus', 'delay', 'reverb'}   # effect modules sit on the graphite field
MOD_KNOBS = {'oscA.pwm', 'oscA.fm', 'oscB.scan', 'oscB.fm', 'noise.slew', 'filter.env', 'filter.track',
             'vca.velocity', 'lfo1.rate', 'lfo1.depth', 'lfo2.rate', 'lfo2.depth',
             'util.a', 'util.b', 'util.offset', 'control.bend'}


def options(p):
    """Number of detents of a stepped control."""
    return len(p['options']) if p.get('options') else int(p['max'] - p['min'] + 1)


# --- keyboard -------------------------------------------------------------
WHITE_PC = {0: 'C', 2: 'D', 4: 'E', 5: 'F', 7: 'G', 9: 'A', 11: 'B'}
BLACK_SHIFT = {1: -2.0, 3: 2.0, 6: -2.0, 8: 0.0, 10: 2.0}   # black key centre from the white boundary
TWIN = {'F': 'C', 'B': 'E'}                                 # equal offsets make these white keys the same part


def keys():
    """[{midi, black, x (centre, deck mm), shape}]; shape names the shared mesh."""
    k = DECK['keys']
    out, white = [], 0
    last = k['first'] + k['count'] - 1
    for midi in range(k['first'], last + 1):
        pc = midi % 12
        if pc in WHITE_PC:
            shape = WHITE_PC[pc]
            if midi == last:
                shape = {'C': 'Cend', 'F': 'Cend'}.get(shape, shape)
            shape = TWIN.get(shape, shape)
            out.append(dict(midi=midi, black=False, x=k['x'] + (white + .5) * k['whitePitch'], shape=shape))
            white += 1
        else:
            out.append(dict(midi=midi, black=True, x=k['x'] + white * k['whitePitch'] + BLACK_SHIFT[pc], shape='black'))
    return out
