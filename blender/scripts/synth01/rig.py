"""Mechanical limits, the exploded view and its action."""
from math import radians

import bpy

from .assemble import EXPLODE
from .spec import *


def limit_rot(o, axis, lo, hi):
    c = o.constraints.new('LIMIT_ROTATION')
    c.owner_space = 'LOCAL'
    c.use_transform_limit = True
    for a in 'xyz':
        setattr(c, f'use_limit_{a}', True)
        setattr(c, f'min_{a}', radians(lo) if a == axis else 0)
        setattr(c, f'max_{a}', radians(hi) if a == axis else 0)


def limit_loc(o, axis, lo, hi):
    c = o.constraints.new('LIMIT_LOCATION')
    c.owner_space = 'LOCAL'
    c.use_transform_limit = True
    for i, a in enumerate('xyz'):
        base = o.location[i]
        setattr(c, f'use_min_{a}', True)
        setattr(c, f'use_max_{a}', True)
        setattr(c, f'min_{a}', base + (lo * .001 if a == axis else 0))
        setattr(c, f'max_{a}', base + (hi * .001 if a == axis else 0))


def apply(s):
    D = bpy.data.objects
    for p in PARAMS:
        o, k = D[f"ctl:{p['id']}"], p['kind']
        if k in ('knob', 'knobL', 'selector'):
            limit_rot(o, 'z', -135, 135)
        elif k == 'fader':
            limit_loc(o, 'y', -FADER_TRAVEL, FADER_TRAVEL)
        elif k in ('switch', 'button'):
            limit_loc(o, 'x', -SWITCH_TRAVEL, SWITCH_TRAVEL)
    for b in DECK['knobs']:
        limit_rot(D[f"deck:{b['id']}"], 'z', -135, 135)
    for n in [f"deck:{b['id']}" for b in DECK['buttons']] + [f'step:{i}' for i in range(DECK['steps']['count'])] + [f'pad:{i}' for i, *_ in pads()]:
        limit_loc(D[n], 'z', -1.2, 0)
    for w in DECK['wheels']:
        limit_rot(D[f"wheel:{w['id']}"], 'x', -30, 30)
    for k in keys():
        limit_loc(D[f"key:{k['midi']}"], 'z', -KEY_TRAVEL, 0)

    root = s.root
    root['explode'] = 0.0
    root.id_properties_ui('explode').update(min=0.0, max=1.0, soft_min=0.0, soft_max=1.0, description='Separates the layers along their normals')
    for n, v in EXPLODE.items():
        for i, d in enumerate(v):
            if not d:
                continue
            f = s.layer[n].driver_add('location', i).driver
            f.type = 'SCRIPTED'
            q = f.variables.new()
            q.name = 'e'
            q.targets[0].id = root
            q.targets[0].data_path = '["explode"]'
            f.expression = f'e * {d:.5f}'
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, 210
    for f, v in ((1, 0.0), (90, 1.0), (130, 1.0), (210, 0.0)):
        root['explode'] = v
        root.keyframe_insert('["explode"]', frame=f)
    root.animation_data.action.name = 'explode'
    sc.frame_set(1)
