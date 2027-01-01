"""Everything printed on the instrument, as text and strokes in surface millimetres, plus the clearance checker."""
from math import cos, dist, hypot, pi, sin

from . import font
from .spec import *

LIGHT, DARK = 'InkLight', 'Ink'


def _text(t, x, y, cap, ink=DARK, anchor='c', weight=WEIGHT, track=0.0, owner='', kind='control'):
    """kind: stage, title, control, jack, mark (positions of a selector), group (modules on the bay) or brand."""
    return dict(text=t, x=x, y=y, cap=cap, ink=ink, anchor=anchor, weight=weight, track=track, owner=owner, kind=kind)


def polar(x, y, r, deg):
    """Clock angle: 0 is away from the player, positive clockwise."""
    a = deg * pi / 180
    return x + r * sin(a), y + r * cos(a)


def text_box(t):
    w = font.width(t['text'], t['cap'], t['track'], t['weight'])
    x0 = t['x'] - (w / 2 if t['anchor'] == 'c' else w if t['anchor'] == 'r' else 0)
    h = t['cap'] * (1 + t['weight']) / 2
    return x0, t['y'] - h, x0 + w, t['y'] + h


def finish_at(surface, x, y):
    """The finish a label is printed on."""
    return 'Plate' if surface == 'panel' else 'Graphite'


# What stands round a selector: a pictogram of font.py where one says it at a glance, a short word otherwise.
NAMES = {'control.mode': ['MONO', 'LEG', 'POLY', 'UNI'], 'noise.color': ['WHT', 'PINK', 'BRN'],
         'oscA.sub': ['-1~sine', '-1~square', '-2~square'],
         'arp.rate': ['32', '16T', '16', '8T', '8', '8D', '4', '4D', '2', '1']}


def positions(p):
    """The texts of a stepped control, one for each position."""
    if p['id'] in NAMES:
        return NAMES[p['id']]
    names = p.get('options') or [str(v) for v in range(int(p['min']), int(p['max']) + 1)]
    return ['~' + n.lower() if '~' + n.lower() in font.GLYPHS else n.upper() for n in names]


MARK_R = 8.1                     # the nearest point of every mark keeps this distance from the middle


def marks(p, ink):
    out, names = [], positions(p)
    for i, t in enumerate(names):
        a = -135 + 270 * i / (len(names) - 1)
        cap = 3.0 if t.startswith('~') else CAP_MARK if len(names) < 8 and len(t) < 4 else 2.25
        w, h = font.width(t, cap, 0, WEIGHT) / 2, cap * (1 + WEIGHT) / 2
        s, c = sin(a * pi / 180), cos(a * pi / 180)
        # pushed out along its angle until its box clears the circle; the first and the last stand beside the knob, clear of its label
        r, at = MARK_R, None
        while not at or hypot(max(abs(at[0]) - w, 0), max(abs(at[1]) - h, 0)) < MARK_R:
            at = r * s, max(r * c, {3: -4.4}.get(len(names), -5.4) if len(names) < 8 else -9)
            r += .05
        out.append(_text(t, p['x'] + at[0], p['y'] + at[1], cap, ink, weight=.17, owner=p['id'], kind='mark'))
    return out


def scale(x, y, n, ink, large=False, bipolar=False, mod=False):
    """The tick marks round a knob: where it begins and ends, zero where there is one, and short ones between."""
    L = []
    for i in range(n + 1):
        major = i in (0, n) or (bipolar and i * 2 == n) or (large and i % 5 == 0)
        r0 = TICKL_IN if large else MOD_TICK if mod else TICK_IN
        r1 = (TICKL_MAJOR if major else TICKL_OUT) if large else (TICK_MAJOR if major else TICK_OUT)
        a = -135 + 270 * i / n
        L.append((ink, [polar(x, y, r0, a), polar(x, y, r1, a)], .5 if major else .34))
    return L


def panel_print():
    """(texts, lines, discs, rings). lines: (ink, pts, width); discs: (ink, x, y, r); rings: (ink, x, y, r0, r1)."""
    T, L, D, R = [], [], [], []
    for s in S['stages']:
        side = -1 if s['x'] > W - 60 else 1                                           # the last name ends at its station
        T.append(_text(s['name'], s['x'] + (STATION[0] + 2) * side, s['y'] + FACE['stage'] - FACE['line'], CAP_STAGE, DARK, 'l' if side > 0 else 'r', weight=.19, track=.1, owner=s['at'], kind='stage'))
    for m in MODULES:
        ink = DARK
        if m['id'] != 'master':                                                      # its station says it
            T.append(_text(TITLES.get(m['title'], m['title']), FACE['titles'][m['id']], m['y'] + TITLE_Y, CAP_TITLE, ink, 'l', track=.05, owner=m['id'], kind='title'))
        for p in m['params']:
            x, y, k = p['x'], p['y'], p['kind']
            if k == 'button':                                                        # its slide says what it is
                continue
            big = p['id'] in LARGE
            dy = LABELL_DY if big else {'fader': FADER_LABEL_DY, 'selector': SELECTOR_DY if k == 'selector' and len(positions(p)) > 6 else LABEL_DY}.get(k, LABEL_DY)
            T.append(_text(p['label'], x, y + dy, CAP_LARGE if big else CAP_LABEL, ink, owner=p['id']))
            if k == 'switch':
                continue
            if k == 'fader':
                for i in range(7):
                    q = y - FADER_TRAVEL + i * FADER_TRAVEL / 3
                    a = 2.3 if i % 3 == 0 else 1.4
                    L.append((ink, [(x + FADER_X - a, q), (x + FADER_X, q)], .5 if i % 3 == 0 else .34))
            elif k == 'selector':
                T += marks(p, ink)
            else:
                L += scale(x, y, 10, ink, big, p['min'] < 0, p['id'] in MOD_KNOBS)
        for js, ly, gy in ((m['inputs'], IN_LABEL_DY, IN_GROUP_DY), (m['outputs'], OUT_LABEL_DY, OUT_GROUP_DY)):
            if not js:
                continue
            for j in js:
                T.append(_text(j['label'], j['x'], j['y'] + ly, CAP_JACK, DARK, owner='jack:' + j['id'], kind='jack'))
            # the group: its name, and a line on both sides of it that spans the jacks
            a, b, y = js[0]['x'] - COLLAR_R, js[-1]['x'] + COLLAR_R, js[0]['y'] + gy
            t = _text(SHORT.get(m['title'], m['title']), (a + b) / 2, y, CAP_GROUP, DARK, owner=m['id'], kind='group')
            T.append(t)
            x0, _, x1, _ = text_box(t)
            if x0 - a > 3:
                L += [(DARK, [(a, y), (x0 - 1.6, y)], .34), (DARK, [(x1 + 1.6, y), (b, y)], .34)]
    return T, L, D, R


STATION = (3.4, 2.0)             # a station on the line: a ring of ink this far out, open this far
TITLES = {'ARPEGGIATOR': 'ARP'}  # the title of a narrow group, as the studio writes it


SHORT = {'OSCILLATOR A': 'OSC A', 'OSCILLATOR B': 'OSC B', 'ENVELOPE 1': 'ENV 1', 'ENVELOPE 2': 'ENV 2', 'PHASER': 'PHAS', 'CHORUS': 'CHOR', 'DELAY': 'DLY', 'REVERB': 'REV', 'OUTPUT': 'OUT'}
TRACE_W, WAY_W, BEND_R, BRIDGE = .42, 2.2, 1.4, .75


def ways():
    """The line of the sound: (signal type, polyline). One stroke from the left edge of the plate to the last station."""
    return [(w['type'], _turned([tuple(q) for q in w['pts']], w['r'])) for w in S['ways']]


def _turned(p, r, n=14):
    """A line of level and upright runs, its corners quarter circles of one radius."""
    out = [p[0]]
    for a, b, c in zip(p, p[1:], p[2:]):
        u, v = ((b[0] - a[0]) / dist(a, b), (b[1] - a[1]) / dist(a, b)), ((c[0] - b[0]) / dist(b, c), (c[1] - b[1]) / dist(b, c))
        m = (b[0] - u[0] * r + v[0] * r, b[1] - u[1] * r + v[1] * r)
        out += [(m[0] - v[0] * r * cos(t) + u[0] * r * sin(t), m[1] - v[1] * r * cos(t) + u[1] * r * sin(t)) for t in (pi / 2 * i / n for i in range(n + 1))]
    return out + [p[-1]]


def collar(kind):
    """Outline of the relief round a jack: round for sound, a hexagon for a control voltage, a square for a gate, a diamond for a pitch."""
    at = lambda r, n, a0: [(r * cos(2 * pi * i / n + a0), r * sin(2 * pi * i / n + a0)) for i in range(n)]
    return {'audio': (at(5.0, 36, 0), 0), 'cv': (at(5.55, 6, 0), 1.15), 'gate': (at(6.4, 4, pi / 4), 1.1), 'pitch': (at(6.6, 4, 0), 1.15)}[kind]


REACH = {'audio': 5.0, 'cv': 4.76, 'gate': 4.45, 'pitch': 6.1}         # of each collar towards the wires


def bay_traces():
    """The wires that are there before anyone plugs a cable: (signal type, polyline). Every bend has one radius, like the letters.
    Where two wires cross, the one that runs along the bay is interrupted, so the eye follows each of them without a doubt."""
    kind = {j['id']: j['type'] for j in PORTS if j['dir'] == 'in'}
    OUT, IN = (lambda t: BAY['out'] - REACH[t['type']] + .5), (lambda d: BAY['in'] + REACH[kind[d['id']]] - .4)
    down = [(k, x, t['y'], end) for k, t in enumerate(BAY['traces'])
            for x, end in [(t['x'], OUT(t))] + [(d['x'], IN(d)) for d in t['to']]]
    out = []
    for k, t in enumerate(BAY['traces']):
        cuts = sorted(x for n, x, y, end in down if n != k and min(y, end) < t['y'] < max(y, end))
        for side in (-1, 1):
            far = sorted((d for d in t['to'] if (d['x'] - t['x']) * side > .2), key=lambda d: abs(d['x'] - t['x']))
            for i, d in enumerate(far):
                x = d['x']
                # the longest wire draws the line; the others join it with a bend of their own
                start = [(t['x'], OUT(t))] if i == len(far) - 1 else [(x - side * 2 * BEND_R, t['y'])]
                pts = start + ([(t['x'], t['y'])] if i == len(far) - 1 else []) + [(x, t['y']), (x, IN(d))]
                out += [(t['type'], q) for q in _bridge(font._bend(pts, BEND_R), t['y'], cuts)]
        out += [(t['type'], [(t['x'], OUT(t)), (t['x'], IN(d))]) for d in t['to'] if abs(d['x'] - t['x']) <= .2]
    return out


def _bridge(pts, y, cuts):
    """Cuts a gap into the run at height y round every x of `cuts`."""
    out, cur = [], [pts[0]]
    for a, b in zip(pts, pts[1:]):
        if abs(a[1] - y) < 1e-6 and abs(b[1] - y) < 1e-6:
            s = 1 if b[0] > a[0] else -1
            for x in sorted((x for x in cuts if min(a[0], b[0]) < x < max(a[0], b[0])), key=lambda x: x * s):
                cur.append((x - s * BRIDGE, y))
                out.append(cur)
                cur = [(x + s * BRIDGE, y)]
        cur.append(b)
    return out + [cur]


def deck_print():
    """The front edge is graphite, so everything on it is printed light."""
    T, L, D, R = [], [], [], []
    st = DECK['steps']
    T.append(_text('SYNTH-01', 8, st['y'], 7.4, LIGHT, weight=.15, track=.08, anchor='l', owner='brand', kind='brand'))
    for w in DECK['wheels']:
        T.append(_text(w['label'], w['x'], w['y'] - WHEEL_SLOT[1] / 2 - 5, CAP_DECK, LIGHT, owner=w['id']))
        L.append((LIGHT, [(w['x'] + WHEEL_SLOT[0] / 2 + 1.8, w['y']), (w['x'] + WHEEL_SLOT[0] / 2 + 4.2, w['y'])], .42))      # the wheel at rest
    for b in DECK['buttons']:
        T.append(_text(b['label'], b['x'], b['y'] + key_size(b)[1] / 2 + LABEL_RISE + POCKET + (key_h(b) - DECK_BTN_H) * 1.4, CAP_DECK, LIGHT, owner=b['id']))
    for k in DECK['knobs']:
        T.append(_text(k['label'], k['x'], k['y'] + LABEL_DY, CAP_DECK, LIGHT, owner=k['id']))
        L += scale(k['x'], k['y'], 10, LIGHT)
    w, h = pocket(STEP_BTN)
    for i in range(st['count']):
        x, y = st['x'] + i * st['pitch'], st['y'] + h / 2 + LABEL_RISE
        T.append(_text(str(i + 1), x, y, CAP_DECK, LIGHT, owner=f'step{i}'))
        if i % 4 == 0 and i:                             # a stroke between two beats
            L.append((LIGHT, [(x - st['pitch'] / 2, y - 1.8), (x - st['pitch'] / 2, y + 1.8)], .5))
    return T, L, D, R


def pad_print():
    """The tray with the pads: a number over each, as over the steps."""
    return [_text(str(i + 1), x, y + PAD[1] / 2 + POCKET + LABEL_RISE, CAP_DECK, LIGHT, owner=f'pad{i}') for i, x, y in pads()], [], [], []


REAR_MID = 31.0                  # the one line on which everything on the back stands, world z


def rear_print():
    """Rear wall text in (x seen from behind, world z)."""
    return [_text('SYNTH-01', -298, REAR_MID, 8.6, weight=.15, track=.06, ink=DARK, anchor='l', owner='rear', kind='brand')]


RATING = (258.0, REAR_MID, 92.0, 24.0)     # x seen from behind, world z, width, height


def rating_print():
    x, z, _, _ = RATING
    line = lambda t, dy, cap: _text(t, x, z + dy, cap, LIGHT, weight=.17, owner='rating', kind='brand')
    return [line('SYNTH-01', 6.6, 3.2), line('AC 100-240 V   30 W', 0, 2.6), line('UNPLUG BEFORE OPENING', -6.4, 2.6)], [(LIGHT, [(x - 36, z + 3.2), (x + 36, z + 3.2)], .22)], [], []


def panel_keepouts():
    """Footprints labels and neighbours must stay out of: ('c', x, y, r, id) or ('r', x0, y0, x1, y1, id)."""
    out = []
    rect = lambda x, y, wh, i: ('r', x - wh[0] / 2, y - wh[1] / 2, x + wh[0] / 2, y + wh[1] / 2, i)
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k in ('knob', 'selector', 'knobL'):
            out.append(('c', x, y, KNOBL_R if p['id'] in LARGE else KNOB_R, p['id']))
        elif k == 'fader':
            w, l, _ = FADER_CAP
            out.append(rect(x, y, (w, l + 2 * FADER_TRAVEL), p['id']))
        else:
            out.append(rect(x, y, SWITCH_SLOT, p['id']))
    for s in S['stages']:
        out.append(('c', s['x'], s['y'], STATION[0], 'station ' + s['name']))
    for j in PORTS:
        out.append(('c', j['x'], j['y'], COLLAR_R, 'jack:' + j['id']))
        if j['dir'] == 'out':
            out.append(('c', j['x'] + LED_OFF[0], j['y'] + LED_OFF[1], LED_R, 'led:out:' + j['id']))
    out.append(('r', *DISPLAY_PLATE[:2], DISPLAY_PLATE[0] + DISPLAY_PLATE[2], DISPLAY_PLATE[1] + DISPLAY_PLATE[3], 'display'))
    return out


def deck_keepouts():
    rect = lambda x, y, wh, i: ('r', x - wh[0] / 2, y - wh[1] / 2, x + wh[0] / 2, y + wh[1] / 2, i)
    out = []
    st = DECK['steps']
    for b in DECK['buttons'] + [dict(id='step', n=i, x=st['x'] + i * st['pitch'], y=st['y']) for i in range(st['count'])]:
        out.append(rect(b['x'], b['y'], pocket(key_size(b)), b['id'] + str(b.get('n', ''))))
    for k in DECK['knobs']:
        out.append(('c', k['x'], k['y'], KNOB_R, k['id']))
    for w in DECK['wheels']:
        out.append(rect(w['x'], w['y'], WHEEL_SLOT, w['id']))
    k = DECK['keys']
    out.append(('r', k['x'] - 1, 0, W, KEY_REAR_Y + 1.5, 'keys'))
    return out


def plate_edges():
    """Distance each panel text keeps from the edge of the plate it is printed on."""
    out = []
    for t in panel_print()[0]:
        x0, y0, x1, y1 = text_box(t)
        x, y = (x0 + x1) / 2, (y0 + y1) / 2
        g = next(min(x0 - px, y0 - py, px + w - x1, py + h - y1) for _, px, py, w, h, _ in plates() if px <= x <= px + w and py <= y <= py + h)
        out.append((g, f"text:{t['text']}@{t['owner']}", 'plate edge'))
    return sorted(out)


def _gap(a, b):
    """Signed clearance between two footprints (approximate for overlaps)."""
    if a[0] == 'c' and b[0] == 'c':
        return hypot(a[1] - b[1], a[2] - b[2]) - a[3] - b[3]
    if a[0] == 'c':
        a, b = b, a
    if b[0] == 'c':
        dx = max(a[1] - b[1], 0, b[1] - a[3])
        dy = max(a[2] - b[2], 0, b[2] - a[4])
        return hypot(dx, dy) - b[3]
    dx = max(a[1] - b[3], b[1] - a[3])
    dy = max(a[2] - b[4], b[2] - a[4])
    return hypot(max(dx, 0), max(dy, 0)) if max(dx, dy) > 0 else max(dx, dy)


def clearances(texts, lines, discs, keepouts, size):
    """Worst gaps between print, controls and edges. Returns [(gap, a, b)] sorted, nearest first."""
    boxes = [('r', *text_box(t), f"text:{t['text']}@{t['owner']}") for t in texts]
    out = []
    for i, a in enumerate(boxes):
        for b in boxes[i + 1:] + keepouts:
            out.append((_gap(a, b), a[-1], b[-1]))
        out.append((min(a[1], a[2], size[0] - a[3], size[1] - a[4]), a[-1], 'edge'))
        for _, pts, w in lines:
            xs, ys = [p[0] for p in pts], [p[1] for p in pts]
            # diagonal ticks are short: sample them
            g = min(_gap(a, ('c', pts[0][0] + (pts[-1][0] - pts[0][0]) * t / 6, pts[0][1] + (pts[-1][1] - pts[0][1]) * t / 6, w / 2)) for t in range(7))
            out.append((g, a[-1], f'line@{xs[0]:.0f},{ys[0]:.0f}'))
        for _, x, y, r in discs:
            out.append((_gap(a, ('c', x, y, r)), a[-1], f'disc@{x:.0f},{y:.0f}'))
    for i, a in enumerate(keepouts):
        for b in keepouts[i + 1:]:
            out.append((_gap(a, b), a[-1], b[-1]))
    return sorted(out, key=lambda t: t[0])


def check():
    T, L, D, _ = panel_print()
    p = sorted(clearances(T, L + [(DARK, q, WAY_W) for _, pts in ways() for q in zip(pts, pts[1:])], D, panel_keepouts(), (W, PANEL_H)) + plate_edges())
    T, L, D, _ = deck_print()
    d = clearances(T, L, D, deck_keepouts(), (W, DECK_D))
    T, L, D, _ = pad_print()
    w, h = pocket(PAD)
    k = DECK['keys']
    q = clearances(T, L, D, [('r', x - w / 2, y - h / 2, x + w / 2, y + h / 2, f'pad{i}') for i, x, y in pads()], (W, KEY_REAR_Y))
    return p, d, q


if __name__ == '__main__':
    for name, c in zip(('panel', 'deck', 'pads'), check()):
        print(name, len(c), *(f'  {g:6.2f}  {a}  <>  {b}' for g, a, b in c[:26]), sep='\n')
