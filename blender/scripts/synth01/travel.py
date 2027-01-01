"""Moves every part over its whole way and looks for places where it runs through another part.

The poses are those of `posed` in src/three/model.ts. A part is compared with the plates, with what stands next to it at rest, and with a
neighbour that moves as well at both of its ends. What a part touches already at rest (a shaft in its board, a lamp in its slot) is named apart.
"""
from math import pi

import bpy
from mathutils import Euler, Matrix, Vector
from mathutils.bvhtree import BVHTree

from .kit import MM
from .spec import *

SWEEP = 135 * pi / 180


def poses(name):
    """Name of the way, and the matrices at five places along it."""
    V = (0, .25, .5, .75, 1)
    turn = lambda v: Euler((0, 0, SWEEP - v * 2 * SWEEP)).to_matrix().to_4x4()
    at = lambda *p: Matrix.Translation(Vector(p) * MM)
    if name.startswith('ctl:'):
        k = next(p['kind'] for p in PARAMS if p['id'] == name[4:])
        if k in ('knob', 'knobL', 'selector'):
            return 'turn', [turn(v) for v in V]
        if k == 'fader':
            return 'fader', [at(0, (v - .5) * 2 * FADER_TRAVEL, 0) for v in V]
        return 'slide', [at((v - .5) * 2 * SWITCH_TRAVEL, 0, 0) for v in V]
    if name in ('deck:tempo', 'deck:swing'):
        return 'turn', [turn(v) for v in V]
    if name.startswith(('deck:', 'step:', 'pad:')):
        return 'press', [at(0, 0, -1.2 * v) for v in V]
    if name.startswith('key:'):
        return 'key', [at(0, 0, -KEY_TRAVEL * v) for v in V]
    if name.startswith('wheel:'):
        return 'wheel', [Euler((-(v * 2 - 1) * .5, 0, 0)).to_matrix().to_4x4() for v in V]
    return None, []


def check(s):
    bpy.context.view_layer.update()
    objs = [o for o in bpy.data.objects if o.data and o.type == 'MESH' and not o.name.startswith('proto')]
    raw = {}

    def tree(o, m):
        if o.data.name not in raw:
            raw[o.data.name] = ([v.co.copy() for v in o.data.vertices], [tuple(p.vertices) for p in o.data.polygons])
        v, f = raw[o.data.name]
        w = o.matrix_world @ m
        pts = [w @ p for p in v]
        box = [(min(p[i] for p in pts), max(p[i] for p in pts)) for i in range(3)]
        return BVHTree.FromPolygons(pts, f), box

    near = lambda a, b: all(p[0] <= q[1] and q[0] <= p[1] for p, q in zip(a, b))
    side = lambda n: 'pads' if n.startswith(('pad:', 'led:pad:', 'static.pads')) else 'keys' if n.startswith(('key:', 'static.keybed')) else ''
    I = Matrix()
    rest = {o.name: tree(o, I) for o in objs}
    moving = {o.name: poses(o.name) for o in objs}
    ends = {o.name: [tree(o, m) for m in moving[o.name][1]] for o in objs if moving[o.name][0]}
    tally, through, still = {}, {}, {}
    for n, steps in ends.items():
        kind = moving[n][0]
        tally[kind] = tally.get(kind, 0) + 1
        for q, (t, b) in rest.items():
            if q == n or {side(n), side(q)} == {'pads', 'keys'} or q.startswith('led:') and q[4:] in (n, n.split(':', 1)[1]):
                continue
            others = [rest[q]] + ([ends[q][0], ends[q][-1]] if q in ends else [])
            hit = [i for i, (a, c) in enumerate(steps) if any(near(c, d) and a.overlap(e) for e, d in others)]
            if not hit:
                continue
            kinds = f"{kind} {bpy.data.objects[n].data.name} / {q if q.startswith('static') else bpy.data.objects[q].data.name}"
            atrest = near(rest[n][1], b) and bool(rest[n][0].overlap(t))
            (still if atrest and len(hit) == len(steps) else through).setdefault(kinds, []).append((n, hit))
    print('[travel] moved', tally, 'parts', sum(tally.values()), 'at', 5, 'places each', flush=True)
    for title, d in (('touch at rest and all the way', still), ('run through on the way', through)):
        print(f'[travel] {title}: {sum(len(v) for v in d.values())}', flush=True)
        for k, v in sorted(d.items()):
            print('[travel]   ', k, len(v), v[:3], flush=True)


def places(s, part, other, step):
    """Where two parts meet, in millimetres on the deck or the world, for one of the five places."""
    bpy.context.view_layer.update()
    o, q = bpy.data.objects[part], bpy.data.objects[other]
    w = o.matrix_world @ poses(part)[1][step]
    a = [w @ v.co for v in o.data.vertices]
    b = [q.matrix_world @ v.co for v in q.data.vertices]
    fa, fb = [tuple(p.vertices) for p in o.data.polygons], [tuple(p.vertices) for p in q.data.polygons]
    mid = lambda v, f: [round(sum(v[i][k] for i in f) / len(f) * 1000, 2) for k in range(3)]
    hits = BVHTree.FromPolygons(a, fa).overlap(BVHTree.FromPolygons(b, fb))
    mats = {q.data.materials[q.data.polygons[j].material_index].name for _, j in hits}
    return len(hits), mats, [(mid(a, fa[i]), mid(b, fb[j])) for i, j in hits[:4]]
