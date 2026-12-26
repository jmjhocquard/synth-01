"""Everything printed on the instrument, as text and strokes in surface millimetres, plus the clearance checker."""
from math import cos, hypot, pi, sin

from . import font
from .spec import *

LIGHT, DARK = 'PrintLight', 'PrintDark'


def _text(t, x, y, cap, ink=DARK, anchor='c', weight=WEIGHT, track=0.0, owner='', kind='control'):
    """kind: title, control, jack, mark (option and scale marks) or brand."""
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


def panel_fields():
    """Masked-anodise fields: the shaping row and the effects block. [(polygon, finish)]"""
    fx = [m for m in MODULES if m['id'] in SPACE]
    box = lambda x0, y0, x1, y1: [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    x0, x1 = min(m['x'] for m in fx) - .9, max(m['x'] + m['w'] for m in fx) + .9
    return [(box(1.2, SEAMS[0], W - 1.2, SEAMS[1]), 'CreamDark'), (box(x0, 1.6, x1, SEAMS[0] - .001), 'Graphite')]


def step_field():
    """The stone field under the step buttons: x0, y0, x1, y1, radius."""
    st = DECK['steps']
    return st['x'] - STEP_BTN[0] / 2 - 3.5, st['y'] - 11, st['x'] + 15 * st['pitch'] + STEP_BTN[0] / 2 + 3.5, st['y'] + STEP_BAR_DY + 3.2, 2.4


def finish_at(surface, x, y):
    """The finish a label is printed on."""
    fields = panel_fields() if surface == 'panel' else [([(a, b), (c, d)], 'CreamDark') for a, b, c, d, _ in (step_field(),)]
    for poly, mat in fields:
        xs, ys = zip(*poly)
        if min(xs) <= x <= max(xs) and min(ys) <= y <= max(ys):
            return mat
    return 'Cream'


def panel_print():
    """(texts, lines, discs, rings). lines: (ink, pts, width); discs: (ink, x, y, r); rings: (ink, x, y, r0, r1)."""
    T, L, D, R = [], [], [], []
    for m in MODULES:
        ink = LIGHT if m['id'] in SPACE else DARK
        T.append(_text(m['title'], m['x'] + TITLE_X, m['y'] + TITLE_Y, CAP_TITLE, ink, 'l', owner=m['id'], kind='title'))
        for p in m['params']:
            x, y, k = p['x'], p['y'], p['kind']
            if k in ('knob', 'selector', 'switch'):
                if p['label']:
                    T.append(_text(p['label'], x, y + LABEL_DY, CAP_LABEL, ink, owner=p['id']))
                if k == 'switch':
                    D.append((ink, x, y + 7.4, .8))
            elif k == 'knobL':
                T.append(_text(p['label'], x, y + LABELL_DY, CAP_LARGE, ink, owner=p['id']))
            elif k == 'fader':
                T.append(_text(p['label'], x, y + FADER_LABEL_DY, CAP_LABEL, ink, owner=p['id']))
                for i in range(11):
                    q = y - FADER_TRAVEL + i * FADER_TRAVEL / 5
                    a = 6.5 if i % 5 == 0 else 5.9
                    L.append((ink, [(x - a, q), (x - 5.1, q)], .38 if i % 5 == 0 else .26))
            if k in ('knob', 'knobL'):
                big = k == 'knobL'
                bipolar = p['min'] < 0
                n = 20 if big else 10
                for i in range(n + 1):
                    major = i in (0, n) or (bipolar and i * 2 == n) or (big and i % 5 == 0)
                    r0 = TICKL_IN if big else TICK_IN
                    r1 = (TICKL_MAJOR if major else TICKL_OUT) if big else (TICK_MAJOR if major else TICK_OUT)
                    a = -135 + 270 * i / n
                    L.append((ink, [polar(x, y, r0, a), polar(x, y, r1, a)], .46 if major else .28))
            if k == 'selector':
                n = options(p)
                for i in range(n):
                    a = -135 + 270 * i / (n - 1)
                    D.append((ink, *polar(x, y, 7.4, a), .55))
                    if p['key'] in ('wave', 'shape'):
                        T.append(_text('~' + p['options'][i].lower(), *polar(x, y, 10.9, a), CAP_MARK, ink, weight=.15, owner=p['id'], kind='mark'))
                    if p['key'] == 'octave' and i in (0, 2, 4):
                        T.append(_text(p['options'][i], *polar(x, y, 11.0, a), CAP_MARK, ink, owner=p['id'], kind='mark'))
        for j in m['inputs'] + m['outputs']:
            T.append(_text(j['label'], j['x'], j['y'] + JACK_DY, CAP_JACK, ink, owner='jack:' + j['id'], kind='jack'))
            if j['dir'] == 'in':
                R.append((ink, j['x'], j['y'], *RING_IN))
            else:
                R.append((ink, j['x'], j['y'], *RING_OUT))
        if m['id'] == 'master':
            ym = m['y'] + METER['y0']
            xl, xr = (m['x'] + v for v in METER['x'])
            for s, x in (('L', xl), ('R', xr)):
                T.append(_text(s, x, ym - 5.6, CAP_LABEL, ink, owner='meter', kind='mark'))
            for i, s in ((11, '0'), (8, '-6'), (5, '-18'), (2, '-36')):
                T.append(_text(s, xr + 7.0, ym + i * METER['pitch'], CAP_MARK, ink, 'l', owner='meter', kind='mark'))
                L.append((ink, [(xr + 4.6, ym + i * METER['pitch']), (xr + 5.9, ym + i * METER['pitch'])], .3))
    return T, L, D, R


def deck_print():
    T, L, D, R = [], [], [], []
    mid = DECK['keys']['x'] / 2 - 1
    T.append(_text('SYNTH-01 MK II', mid, 32, 6.6, weight=.16, track=.08, owner='brand', kind='brand'))
    T.append(_text('MODULAR SOUND LABORATORY', mid, 21.6, 3.0, track=.17, owner='brand', kind='brand'))
    for w in DECK['wheels']:
        T.append(_text(w['label'], w['x'], w['y'] - 28.4, CAP_DECK, owner=w['id']))
    for b in DECK['buttons']:
        dx, dy = BTN_LABEL
        T.append(_text(b['label'], b['x'] + (0 if b['id'] == 'stop' else dx), b['y'] + dy, CAP_DECK, owner=b['id']))
    for k in DECK['knobs']:
        T.append(_text(k['label'], k['x'], k['y'] - 11.4, CAP_DECK, owner=k['id']))
        for i in range(11):
            a = -135 + 27 * i
            L.append((DARK, [polar(k['x'], k['y'], TICK_IN, a), polar(k['x'], k['y'], TICK_MAJOR if i % 10 == 0 else TICK_OUT, a)], .46 if i % 10 == 0 else .28))
    st = DECK['steps']
    for i in range(st['count']):
        x = st['x'] + i * st['pitch']
        T.append(_text(str(i + 1), x + STEP_LABEL[0], st['y'] + STEP_LABEL[1], CAP_DECK, owner=f'step{i}'))
        if i % 4 == 0:
            y = st['y'] + STEP_BAR_DY
            L.append((DARK, [(x - STEP_BTN[0] / 2 + .3, y), (x + 3 * st['pitch'] + STEP_BTN[0] / 2 - .3, y)], .45))
    return T, L, D, R


def rear_print():
    """Rear wall text in (x seen from behind, world z). The connector plate has its own."""
    return [_text('SYNTH-01 MK II', -304, 60, 6.4, weight=.16, track=.08, ink=DARK, anchor='l', owner='rear', kind='brand'),
            _text('MODULAR SOUND LABORATORY', -304, 51.4, 2.6, track=.05, ink=DARK, anchor='l', owner='rear', kind='brand')]


RATING = (238.0, 42.0, 100.0, 26.0)     # x seen from behind, world z, width, height


def rating_print():
    x, z, _, _ = RATING
    line = lambda t, dy, cap: _text(t, x, z + dy, cap, LIGHT, owner='rating', kind='brand')
    return [line('SYNTH-01 MK II', 6.6, 3.4), line('AC 100-240 V   30 W', .2, 2.6), line('UNPLUG BEFORE OPENING', -6.6, 2.6)], [(LIGHT, [(x - 40, z + 3.3), (x + 40, z + 3.3)], .25)], [], []


def panel_keepouts():
    """Footprints labels and neighbours must stay out of: ('c', x, y, r, id) or ('r', x0, y0, x1, y1, id)."""
    out = [('c', x, y, SCREW_R, f'screw{i}') for i, (x, y) in enumerate(PANEL_SCREWS)]
    for p in PARAMS:
        x, y, k = p['x'], p['y'], p['kind']
        if k in ('knob', 'selector'):
            out.append(('c', x, y, KNOB_R, p['id']))
        elif k == 'knobL':
            out.append(('c', x, y, KNOBL_R, p['id']))
        elif k == 'switch':
            out.append(('c', x, y, SWITCH_R, p['id']))
        elif k == 'fader':
            w, l, _ = FADER_CAP
            out.append(('r', x - w / 2, y - FADER_TRAVEL - l / 2, x + w / 2, y + FADER_TRAVEL + l / 2, p['id']))
        else:
            out.append(('r', x - BTN[0] / 2, y - BTN[1] / 2, x + BTN[0] / 2, y + BTN[1] / 2, p['id']))
            out.append(('c', x + BTN_LED_DX, y, LED_R, 'led:' + p['id']))
    for j in PORTS:
        out.append(('c', j['x'], j['y'], (RING_IN if j['dir'] == 'in' else RING_OUT)[1], 'jack:' + j['id']))
        if j['dir'] == 'out':
            out.append(('c', j['x'] + LED_OFF[0], j['y'] + LED_OFF[1], LED_R, 'led:out:' + j['id']))
    m = next(m for m in MODULES if m['id'] == 'master')
    for x in METER['x']:
        w, h = METER['bar']
        out.append(('r', m['x'] + x - w / 2, m['y'] + METER['y0'] - h / 2, m['x'] + x + w / 2,
                    m['y'] + METER['y0'] + 11 * METER['pitch'] + h / 2, 'meter'))
    cx, cy = SCREEN_C
    out.append(('r', cx - BEZEL[0] / 2, cy - BEZEL[1] / 2, cx + BEZEL[0] / 2, cy + BEZEL[1] / 2, 'display'))
    return out


def deck_keepouts():
    out = [('c', x, y, SCREW_R, f'screw{i}') for i, (x, y) in enumerate(DECK_SCREWS)]
    rect = lambda x, y, wh, i: ('r', x - wh[0] / 2, y - wh[1] / 2, x + wh[0] / 2, y + wh[1] / 2, i)
    for b in DECK['buttons']:
        small = b['id'][:4] in ('part', 'page')
        out.append(rect(b['x'], b['y'], PART_BTN if small else TRANSPORT_BTN, b['id']))
        if small or b['id'] in ('play', 'record'):
            out.append(('c', b['x'] + BTN_LED[0], b['y'] + BTN_LED[1], LED_R, 'led:' + b['id']))
    for k in DECK['knobs']:
        out.append(('c', k['x'], k['y'], KNOB_R, k['id']))
    st = DECK['steps']
    for i in range(st['count']):
        x = st['x'] + i * st['pitch']
        out += [rect(x, st['y'], STEP_BTN, f'step{i}'), ('c', x + STEP_LED[0], st['y'] + STEP_LED[1], LED_R, f'led:step{i}')]
    for w in DECK['wheels']:
        out.append(rect(w['x'], w['y'], (19, 46), w['id']))
    k = DECK['keys']
    out.append(('r', k['x'] - 1, 0, W, KEY_REAR_Y + 1.5, 'keys'))
    return out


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
    p = clearances(T, L, D, panel_keepouts(), (W, PANEL_H))
    T, L, D, _ = deck_print()
    d = clearances(T, L, D, deck_keepouts(), (W, DECK_D))
    return p, d


if __name__ == '__main__':
    for name, c in zip(('panel', 'deck'), check()):
        print(name, len(c), *(f'  {g:6.2f}  {a}  <>  {b}' for g, a, b in c[:26]), sep='\n')
