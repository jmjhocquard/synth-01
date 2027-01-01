"""Loads blender/instrument.json and holds every dimension the build adds to it. Millimetres."""
import json
from math import cos, radians, sin
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
S = json.loads((ROOT / 'blender' / 'instrument.json').read_text(encoding='utf-8'))
BODY, BAY, DECK, MODULES, SEAM = S['body'], S['bay'], S['deck'], S['modules'], S['seam']
PARAMS = [p for m in MODULES for p in m['params']]
PORTS = [p for m in MODULES for p in m['inputs'] + m['outputs']]

FACE = S['face']                 # the one plate that carries glass and controls: x, y, w, h, and the heights of its print in a row
LEADS = set(S['lead'])           # knobs as large as cutoff and volume, with a plain cap: each leads its stage
LARGE = LEADS | {p['id'] for p in PARAMS if p['kind'] == 'knobL'}

# --- body -----------------------------------------------------------------
# A tray of bead-blasted aluminium with a lid in two planes: the level deck and, behind it, the panel with its slight rake.
# z = 0 of the panel frame is the top of the plates, which stand PROUD of the lid; z = 0 of the deck frame is the lid itself.
W = BODY['panel']['w']
PANEL_H = BODY['panel']['h']
DECK_D = BODY['deck']['d']
DECK_Z = BODY['deck']['height']
RAKE = radians(BODY['panel']['rakeDeg'])
SIDE = BODY['cheek']             # lid beyond the plates on either side
HALF = BODY['width'] / 2
X0 = -W / 2                      # left edge of deck and panel in world x
PROUD = .8                       # plates above the lid
PANEL_Z = DECK_Z + PROUD         # world height of the panel frame at the hinge
PANEL_DY = PANEL_H * cos(RAKE)   # world depth of the raked panel
PANEL_DZ = PANEL_H * sin(RAKE)
CORNER = 10.0                    # vertical corners, in plan
LID_SKIRT = 2.0                  # the lid is one sheet, and its edge shows it
LIP_DROP = 10.0                  # how far its front is folded down
LID_GAP = 1.1                     # shadow line between lid and tray
TUCK = 2.2                       # the tray stands back from the lid on every side
LIP = 2.6                        # outer radius of the fold
RIM = .75                        # every other edge of the lid
PANEL_END = PANEL_H + 1.7        # rear edge of the lid, panel mm
REAR_Y = PANEL_END * cos(RAKE) + (PROUD + LID_SKIRT) * sin(RAKE) - TUCK   # rear wall plane, world mm
REAR_Z = PANEL_Z + PANEL_END * sin(RAKE) - PROUD * cos(RAKE)              # top of the lid at the rear
WALL = 1.6                       # sheet of the tray
BASE_Z = 4.6                     # underside of the base plate; below it only the feet
FLOOR = BASE_Z + 1.6             # its inner face
TRAY_Z = 5.2                     # lower edge of the tray, a shadow line above the base plate
KEEL = 7.0                       # radius that draws the foot of the tray in, so that the body seems to float
BOARD_Y, BOARD_H = 4.0, 255.0          # main board: first and last edge, panel mm
PCB_Z = -17.0                    # top face of the main board below the plates

# --- controls -------------------------------------------------------------
KNOB_R, KNOB_GRIP_R, KNOB_H = 5.9, 4.9, 9.0          # flange radius, barrel radius, height
KNOBL_R, KNOBL_GRIP_R, KNOBL_H = 12.3, 11.0, 11.0
SELECTOR_H, SELECTOR_BASE = 7.2, 2.3
TICK_IN, TICK_OUT, TICK_MAJOR = 6.7, 7.6, 8.1
TICKL_IN, TICKL_OUT, TICKL_MAJOR = 13.3, 14.4, 15.0
FADER_TRAVEL = 12.0
FADER_CAP = (10.6, 8.0, 7.0)     # w, l, h
FADER_SLOT = (2.2, 2 * FADER_TRAVEL + 3.4)
SWITCH_TRAVEL = 3.05             # the slide, either way of the middle; to the right is on
SWITCH_SLOT, SWITCH_CAP, SWITCH_H = (12.0, 5.8), (5.5, 5.0), 3.0
SWITCH_FLOOR = -1.9              # the floor of the slot: yellow under the I, black under the O
JACK_NUT_R = 3.6
COLLAR_R, COLLAR_T = 5.0, .5     # printed in relief round a jack; the shape says which kind of signal
LED_OFF = (-6.0, 3.6)            # lamp of an output from its jack
LED_R = .85
LAMP = (6.0, 1.3)                # lamp of a key: a slot in its top at the foot, towards the player; it goes down with the key
LAMP_IN, LAMP_Z = 2.1, -.16      # from that edge to the middle of the slot; the light below the top of the key
MOD_R = 6.6                      # blue hexagon under a knob of modulation, like the collar of its jack
MOD_TICK = 7.1

# --- print ----------------------------------------------------------------
CAP_LABEL, CAP_LARGE, CAP_JACK, CAP_TITLE, CAP_MARK, CAP_DECK, CAP_GROUP, CAP_STAGE = 3.3, 3.8, 2.7, 4.2, 2.5, 3.5, 2.7, 5.2
WEIGHT = .205                    # stroke, as a share of the cap height
TITLE_Y = FACE['title']
LABEL_DY, SELECTOR_DY, LABELL_DY = -9.7, -11.2, -18.4
FADER_LABEL_DY, FADER_X = -20.8, -7.0
IN_LABEL_DY, IN_GROUP_DY = -7.8, -11.9
OUT_LABEL_DY, OUT_GROUP_DY = 7.6, 11.7

# --- deck -----------------------------------------------------------------
KEY_REAR_Y = DECK['keys']['y'] + DECK['keys']['depth']
KEY_TOP = 4.6                    # top of the naturals above the deck
KEY_PIVOT_Z = -3.0
KEY_BOTTOM = -8.0                # underside of every key
BLACK_RISE = 1.6                 # the sharps stand this much higher
KEY_TRAVEL = 2.6                 # every key goes straight down
KEY_BED = -1.0                   # the black bed between the caps
WHEEL_R, WHEEL_W, WHEEL_AXLE_Z = 17.0, 12.0, -10.0
WHEEL_SLOT = (14.0, 34.0)
STEP_BTN, STEP_H = (18.0, 11.0), 2.6
PAD, PAD_H = (DECK['pads']['w'], DECK['pads']['h']), 3.6
PART_BTN, DECK_BTN_H = (12.7, 11.0), 2.6
MACHINE_H = 4.4                  # play, stop and record are tall: they go down and are found without looking
POCKET = .7                      # free round a key in its recess
LABEL_RISE = 3.3                 # middle of a key's label above the recess

_d = BODY['display']
SCREEN_C = (_d['x'] + _d['w'] / 2, _d['y'] + _d['h'] / 2)
SCREEN = (_d['w'], _d['h'])
DISPLAY_PLATE = (_d['x'] - _d['bezel'], _d['y'] - _d['bezel'], _d['w'] + 2 * _d['bezel'], _d['h'] + 2 * _d['bezel'])   # x, y, w, h

ROWS = sorted({m['y'] for m in MODULES})
ROW_H = MODULES[0]['h']
# centre lines of the seams between the rows of plates
SEAMS = [y + ROW_H + SEAM / 2 for y in ROWS]


def plates():
    """(id, x, y, w, h, finish) of the two plates on the panel: the face with everything to turn, and the patch bay behind it."""
    return [('face', FACE['x'], FACE['y'], FACE['w'], FACE['h'], 'Plate'), ('bay', BAY['x'], BAY['y'], BAY['w'], BAY['h'], 'Plate')]


def pads():
    """(index, x, y) on the deck. The first is at the left in front, as on the page."""
    q = DECK['pads']
    return [(i, q['x'] + i % q['across'] * q['pitchX'], q['y'] + i // q['across'] * q['pitchY']) for i in range(q['count'])]


def key_size(b):
    """(w, h) of a deck button; the steps are the button 'step'."""
    i = b if isinstance(b, str) else b['id']
    return STEP_BTN if i == 'step' else (b['w'], b['h'])


def key_h(b):
    return STEP_H if b['id'] == 'step' else MACHINE_H if b['id'] in ('play', 'stop', 'record') else DECK_BTN_H


def pocket(wh):
    return wh[0] + 2 * POCKET, wh[1] + 2 * POCKET


SCREW_R = 2.75                    # head of an M3 screw
BASE_SCREWS = [(x, y) for x in (-HALF + 18, 0, HALF - 18) for y in (-DECK_D + 14, 52, REAR_Y - 14)]     # world mm, seen from below

# --- finishes -------------------------------------------------------------
# Names follow src/three/skins.ts, which gives the coloured ones their values in every finish.
F = {k: v.lstrip('#').upper() for k, v in S['finish'].items()}
#        name          sRGB            metallic rough
MATERIALS = [
    ('Shell',      F['Shell'],     .90, .36),
    ('Plate',      F['Plate'],     .80, .34),
    ('Graphite',   F['Graphite'],  .70, .40),
    ('Raised',     F['Raised'],    .00, .54),
    ('KeyWhite',   F['KeyWhite'],  .00, .26),
    ('Dark',       F['Dark'],      .00, .50),
    ('Steel',      'E0E2E1',       1.0, .24),
    ('Yellow',     F['Yellow'],    .00, .52),
    ('Cap',        F['Cap'],       .00, .50),
    ('Red',        F['Red'],       .00, .50),
    ('Ink',        F['Ink'],       .00, .60),
    ('InkLight',   F['InkLight'],  .00, .60),
    ('Led',        '6E706E',       .00, .30),
    ('Screen',     '07090A',       .00, .22),
    ('Glass',      '0B0D0E',       .00, .05),
    ('Pcb',        'FFFFFF',       .00, .50),
]
# One dark plastic in the file, four in the hand: `SPLIT` in src/three/surface.ts repeats this for the browser.
SPLIT = {'KeyBlack': ('key.black', .62), 'KeyBed': ('static.keybed', .85), 'Rubber': ('wheel', .80)}          # name: (mesh, roughness)
SPLIT_COLOR = {'KeyBlack': '4E5052', 'KeyBed': '0D0E0F'}                    # as `make` in src/three/skins.ts


def luminance(name):
    h = next(c for n, c, *_ in MATERIALS if n == name)
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return sum(k * (v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4) for k, v in zip((.2126, .7152, .0722), c))


def contrast(a, b):
    """WCAG luminance ratio of two finishes."""
    x, y = sorted((luminance(a), luminance(b)))
    return (y + .05) / (x + .05)


MOD_KNOBS = set(S['capMod'])          # knobs on a blue collar: how far something else moves the sound


def options(p):
    """Number of detents of a stepped control."""
    return len(p['options']) if p.get('options') else int(p['max'] - p['min'] + 1)


# --- keyboard -------------------------------------------------------------
WHITE_PC = (0, 2, 4, 5, 7, 9, 11)


def keys():
    """[{midi, black, x (centre, deck mm), shape}]; shape names the shared mesh."""
    k = DECK['keys']
    out, white = [], 0
    last = k['first'] + k['count'] - 1
    for midi in range(k['first'], last + 1):
        pc = midi % 12
        if pc in WHITE_PC:
            out.append(dict(midi=midi, black=False, x=k['x'] + (white + .5) * k['whitePitch'], shape='white'))
            white += 1
        else:
            out.append(dict(midi=midi, black=True, x=k['x'] + white * k['whitePitch'], shape='black'))
    return out
