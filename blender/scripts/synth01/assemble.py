"""Places every named node of the contract and returns the joined and shared meshes."""
import bpy
from mathutils import Matrix

from . import enclosure, interior
from .kit import MM, T
from .parts import shared
from .spec import *

LAYERS = ('keys', 'deck', 'panel', 'board', 'deckboard', 'power', 'chassis')
# Suggested exploded offsets in metres, Blender world axes (z up, player at -y).
EXPLODE = {'panel': [0, -.16, .46], 'board': [0, -.04, .235], 'keys': [0, -.15, .10], 'deck': [0, -.15, .19],
           'deckboard': [0, -.15, .03], 'power': [0, 0, .10], 'chassis': [0, 0, 0]}


class Scene:
    def __init__(self):
        self.sc = bpy.context.scene
        self.col = {}
        self.meshes = {}
        self.ledger = []

    def collection(self, name, parent=None):
        if name not in self.col:
            c = bpy.data.collections.new(name)
            (self.col[parent] if parent else self.sc.collection).children.link(c)
            self.col[name] = c
        return self.col[name]

    def node(self, name, parent, col, data=None, mm=(0, 0, 0), rot=None, size=.004):
        o = bpy.data.objects.new(name, data)
        if o.name != name:
            raise RuntimeError(f'duplicate node name {name}')
        if data is None:
            o.empty_display_size = size
        o.parent = parent
        o.location = [c * MM for c in mm]
        if rot is not None:
            o.rotation_euler = rot
        self.col[col].objects.link(o)
        return o


def build():
    s = Scene()
    s.collection('SYNTH-01')
    root = s.node('SYNTH01', None, 'SYNTH-01', size=.05)
    layer, pivot = {}, {}
    for n in LAYERS:
        s.collection(n, 'SYNTH-01')
        layer[n] = s.node(f'layer:{n}', root, n, size=.03)
        layer[n]['explode'] = EXPLODE[n]
    for n in ('panel', 'board'):
        pivot[n] = s.node(f'pivot:{n}', layer[n], n, mm=(X0, 0, DECK_Z), rot=(RAKE, 0, 0), size=.03)
    for n in ('deck', 'keys'):
        pivot[n] = s.node(f'pivot:{n}', layer[n], n, mm=(X0, -DECK_D, DECK_Z), size=.03)

    M = {}
    def reg(b):
        M[b.name] = b.mesh()
        s.ledger.append((b.name, b.tris(), len(set(b.m))))
        return M[b.name]
    for b in shared().values():
        reg(b)

    P, D, K = pivot['panel'], pivot['deck'], pivot['keys']
    for b, par, col in ((enclosure.panel(), P, 'panel'), (enclosure.deck(), D, 'deck'), (enclosure.chassis(), layer['chassis'], 'chassis'),
                        (interior.board(), pivot['board'], 'board'), (interior.deckboard(), layer['deckboard'], 'deckboard'),
                        (interior.keybed(), layer['keys'], 'keys'), (interior.power(), layer['power'], 'power')):
        s.node(b.name, par, col, reg(b))
    s.node('screen:main', P, 'panel', reg(enclosure.screen()), (*SCREEN_C, -.9))
    s.node('screen:glass', P, 'panel', reg(enclosure.glass()), (*SCREEN_C, .3))

    kind = {'selector': 'selector', 'fader': 'fadercap', 'switch': 'toggle', 'button': 'btn.fx'}
    for p in PARAMS:
        k = p['kind']
        if k == 'knob':
            me = 'knob.mod' if p['id'] in MOD_KNOBS else 'knob'
        elif k == 'knobL':
            me = 'knobL.cutoff' if p['id'] == 'filter.cutoff' else 'knobL'
        else:
            me = kind[k]
        s.node(f"ctl:{p['id']}", P, 'panel', M[me], (p['x'], p['y'], 0))
        if k == 'button':
            s.node(f"led:{p['id']}", P, 'panel', M['led'], (p['x'] + BTN_LED_DX, p['y'], 0))
    for j in PORTS:
        n = f"{j['dir']}:{j['id']}"
        e = s.node(f'jack:{n}', P, 'panel', None, (j['x'], j['y'], 0))
        s.node(f'jackhw:{n}', e, 'panel', M['jackhw'])
        if j['dir'] == 'out':
            s.node(f'led:{n}', P, 'panel', M['led'], (j['x'] + LED_OFF[0], j['y'] + LED_OFF[1], 0))
    m = next(m for m in MODULES if m['id'] == 'master')
    for side, x in zip('LR', METER['x']):
        for i in range(12):
            s.node(f'led:meter:{side}:{i}', P, 'panel', M['ledbar'], (m['x'] + x, m['y'] + METER['y0'] + i * METER['pitch'], .12))

    for b in DECK['buttons']:
        s.node(f"deck:{b['id']}", D, 'deck', M['btn.record' if b['id'] == 'record' else 'btn.deck'], (b['x'], b['y'], 0))
        if b['id'] != 'stop':
            s.node(f"led:{b['id']}", D, 'deck', M['led'], (b['x'] + BTN_LED[0], b['y'] + BTN_LED[1], 0))
    for b in DECK['knobs']:
        s.node(f"deck:{b['id']}", D, 'deck', M['knob'], (b['x'], b['y'], 0))
    st = DECK['steps']
    for i in range(st['count']):
        x = st['x'] + i * st['pitch']
        s.node(f'step:{i}', D, 'deck', M['btn.step'], (x, st['y'], 0))
        s.node(f'led:step:{i}', D, 'deck', M['led'], (x + STEP_LED[0], st['y'] + STEP_LED[1], 0))
    for w in DECK['wheels']:
        s.node(f"wheel:{w['id']}", D, 'deck', M['wheel'], (w['x'], w['y'], WHEEL_AXLE_Z))
    for k in keys():
        s.node(f"key:{k['midi']}", K, 'keys', M[f"key.{k['shape']}"], (k['x'], KEY_REAR_Y, KEY_PIVOT_Z))
    s.collection('proto', 'SYNTH-01')
    s.node('proto:plug', root, 'proto', M['plug'], (0, PANEL_DY + 215, 14))
    s.root, s.layer, s.pivot, s.M = root, layer, pivot, M
    bpy.context.view_layer.update()
    return s
