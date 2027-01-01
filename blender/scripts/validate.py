"""Checks the delivered GLB against blender/instrument.json. Plain Python 3, no Blender:

    python3 blender/scripts/validate.py [--raw]

--raw reads the uncompressed Blender export, so UVs, normals and triangle winding can be inspected too.
"""
import json
import struct
import sys
from array import array
from math import cos, pi, sin
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
from synth01 import layout, leads, private, view  # noqa: E402
from synth01.spec import *  # noqa: E402,F403

TOL = .05                        # mm
MIN_LABEL_GAP = .3               # mm between any label and any control, jack, tick, label or edge
MIN_CONTROL_GAP = .5
MIN_VISIBLE = {'cam:front': .90, 'cam:hero': .75}     # share of every label the controls must leave open
MIN_CONTRAST = 7.0
MIN_CAP = {'stage': 5.0, 'title': 4.2, 'control': 2.9, 'jack': 2.6, 'mark': 2.2, 'group': 2.6, 'brand': 2.6}
MAX_TRIS, MAX_BYTES, MAX_MATERIALS, TARGET_PRIMS = 350_000, 3_200_000, 16, 66
fails, notes = [], []


def check(ok, msg):
    if not ok:
        fails.append(msg)


def read(path):
    d = path.read_bytes()
    assert d[:4] == b'glTF'
    n = struct.unpack('<I', d[12:16])[0]
    return json.loads(d[20:20 + n]), d[28 + n:], len(d)


def mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(4)) for j in range(4)] for i in range(4)]


def local(n):
    if 'matrix' in n:
        m = n['matrix']
        return [[m[c * 4 + r] for c in range(4)] for r in range(4)]
    x, y, z, w = n.get('rotation', (0, 0, 0, 1))
    s, t = n.get('scale', (1, 1, 1)), n.get('translation', (0, 0, 0))
    r = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
         [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
         [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
    return [[r[i][j] * s[j] for j in range(3)] + [t[i]] for i in range(3)] + [[0, 0, 0, 1]]


def main():
    raw = '--raw' in sys.argv
    path = ROOT / ('blender/scripts/build/synth01.raw.glb' if raw else 'public/models/synth01.glb')
    g, blob, size = read(path)
    nodes = g['nodes']
    world, parent = {}, {}

    def walk(i, m, p):
        n = nodes[i]
        w = mul(m, local(n))
        check(n['name'] not in world, f"duplicate node {n['name']}")
        world[n['name']], parent[n['name']] = (w, n), p
        for c in n.get('children', []):
            walk(c, w, n['name'])

    eye = [[float(i == j) for j in range(4)] for i in range(4)]
    for r in g['scenes'][g.get('scene', 0)]['nodes']:
        walk(r, eye, None)
    check(len(world) == len(nodes), f'{len(nodes) - len(world)} nodes unreachable')

    # expected world frames in Blender axes, then turned like the file root
    c, s = cos(RAKE), sin(RAKE)
    P = lambda x, y, z=0: ((X0 + x, y * c - z * s, PANEL_Z + y * s + z * c), (0, -s, c), (0, c, s))
    D = lambda x, y, z=0: ((X0 + x, y - DECK_D, DECK_Z + z), (0, 0, 1), (0, 1, 0))
    want = {'SYNTH01': None, **{f'layer:{n}': None for n in ('keys', 'deck', 'panel', 'board', 'deckboard', 'power', 'chassis')},
            'pivot:panel': P(0, 0), 'pivot:board': P(0, 0), 'pivot:deck': D(0, 0), 'pivot:keys': D(0, 0), 'proto:plug': None}
    for p in PARAMS:
        want[f"ctl:{p['id']}"] = P(p['x'], p['y'])
        if p['kind'] == 'button':
            want[f"led:{p['id']}"] = P(p['x'] - SWITCH_TRAVEL, p['y'], SWITCH_FLOOR + .1)
    for j in PORTS:
        want[f"jack:{j['dir']}:{j['id']}"] = want[f"jackhw:{j['dir']}:{j['id']}"] = P(j['x'], j['y'])
        if j['dir'] == 'out':
            want[f"led:out:{j['id']}"] = P(j['x'] + LED_OFF[0], j['y'] + LED_OFF[1])
    for b in DECK['buttons'] + DECK['knobs']:
        want[f"deck:{b['id']}"] = D(b['x'], b['y'])
    for b in DECK['buttons']:
        if b['id'] != 'stop':
            want[f"led:{b['id']}"] = D(b['x'], b['y'] - key_size(b)[1] / 2 + LAMP_IN, key_h(b) + LAMP_Z)
    for i in range(DECK['steps']['count']):
        x = DECK['steps']['x'] + i * DECK['steps']['pitch']
        want[f'step:{i}'] = D(x, DECK['steps']['y'])
        want[f'led:step:{i}'] = D(x, DECK['steps']['y'] - STEP_BTN[1] / 2 + LAMP_IN, STEP_H + LAMP_Z)
    for w in DECK['wheels']:
        want[f"wheel:{w['id']}"] = D(w['x'], w['y'], WHEEL_AXLE_Z)
    for k in keys():
        want[f"key:{k['midi']}"] = D(k['x'], KEY_REAR_Y, KEY_PIVOT_Z)
        if k['midi'] % 12 == 0:                                                      # the name of the octave goes down with its key
            want[f"print_{k['midi']}"] = want[f"key:{k['midi']}"]
    for i, x, y in pads():
        want[f'pad:{i}'] = D(x, y)
        want[f'led:pad:{i}'] = D(x, y - PAD[1] / 2 + LAMP_IN, PAD_H + LAMP_Z)
    want['screen:main'] = P(*SCREEN_C, -.5)

    yup = (lambda v: v) if raw else (lambda v: (v[0], v[2], -v[1]))
    worst = 0
    for name, w in want.items():
        if name not in world:
            fails.append(f'missing node {name}')
            continue
        if w is None:
            continue
        m = world[name][0]
        d = max(abs(m[i][3] * 1000 - v) for i, v in enumerate(yup(w[0])))
        worst = max(worst, d)
        check(d <= TOL, f'{name} is {d:.3f} mm off')
        for col, axis in ((2, w[1]), (1, w[2])):
            e = max(abs(m[i][col] - v) for i, v in enumerate(yup(axis)))
            check(e < 1e-4, f'{name} local {"xyz"[col]} axis is off by {e:.5f}')
    extra = sorted(n for n in world if n not in want and not n.startswith(('static.', 'screen:')))
    check(not extra, f'unexpected nodes {extra[:5]}')
    # the display quad must fill its rectangle's centre with 0..1 UVs
    kinds = ('ctl:', 'step:', 'pad:', 'deck:', 'key:', 'wheel:', 'led:', 'jackhw:')
    for n in world:
        if n.startswith(kinds):
            check('mesh' in world[n][1], f'{n} has no mesh')
        if n.startswith('jack:'):
            check('mesh' not in world[n][1], f'{n} should be an empty')

    acc, uses, tris, prims, unique = g['accessors'], {}, 0, 0, 0
    for n in nodes:
        if 'mesh' in n:
            uses[n['mesh']] = uses.get(n['mesh'], 0) + 1
    for i, m in enumerate(g['meshes']):
        for p in m['primitives']:
            t = acc[p['indices']]['count'] // 3
            tris += t * uses.get(i, 0)
            unique += t
            prims += 1
            check('material' in p, f"{m['name']} has a primitive without material")
            for a in ('POSITION', 'NORMAL', 'TEXCOORD_0'):
                check(a in p['attributes'], f"{m['name']} lacks {a}")
    check(len(g['materials']) <= MAX_MATERIALS, f"{len(g['materials'])} materials")
    check(tris <= MAX_TRIS, f'{tris} triangles')
    if not raw:
        check(size <= MAX_BYTES, f'{size} bytes')
    if prims >= TARGET_PRIMS:
        notes.append(f'{prims} primitives, target < {TARGET_PRIMS}')

    # nothing inside may pass through the base plate or the rear wall
    for n in ('static.board', 'static.deckboard', 'static.power', 'static.keybed') if raw else ():
        m, node = world[n]
        lo = min(sum(m[2][k] * q[k] for k in range(3)) + m[2][3]
                 for p in g['meshes'][node['mesh']]['primitives'] for q in points(g, blob, p['attributes']['POSITION']))
        check(lo * 1000 >= FLOOR - .05, f'{n} reaches {lo * 1000:.1f} mm, through the base plate')
        back = max(sum(m[1][k] * q[k] for k in range(3)) + m[1][3]
                   for p in g['meshes'][node['mesh']]['primitives'] for q in points(g, blob, p['attributes']['POSITION']))
        check(back * 1000 <= REAR_Y - WALL, f'{n} reaches {back * 1000:.1f} mm, through the rear wall')

    if raw:
        geometry(g, blob)

    gaps = dict(zip(('panel', 'deck', 'pads'), layout.check()))
    for surf, rows in gaps.items():
        for gap, a, b in rows:
            lim = MIN_LABEL_GAP if a.startswith('text:') else MIN_CONTROL_GAP
            check(gap >= lim, f'{surf}: {a} is {gap:.2f} mm from {b}')
    caps = [t['cap'] for f in (layout.panel_print, layout.deck_print, layout.pad_print) for t in f()[0] if not t['text'].startswith('~')]
    lab = min(r[0] for rows in gaps.values() for r in rows if r[1].startswith('text:'))
    ctl = min((r for rows in gaps.values() for r in rows if not r[1].startswith('text:')), key=lambda r: r[0])
    print(json.dumps({
        'file': str(path.relative_to(ROOT)), 'bytes': size, 'nodes': len(nodes), 'contractNodes': len(want), 'worstPositionErrorMm': round(worst, 5),
        'meshes': len(g['meshes']), 'primitives': prims, 'uniqueTriangles': unique, 'renderedTriangles': tris,
        'materials': [m['name'] for m in g['materials']], 'textures': len(g.get('images', [])),
        'labels': len(caps), 'smallestCapMm': min(caps), 'smallestLabelGapMm': round(lab, 2), 'smallestControlGapMm': [round(ctl[0], 2), ctl[1], ctl[2]],
        'legibility': read_check(), 'privacy': privacy(path),
        'notes': notes, 'failures': fails}, indent=1))
    print('PASS' if not fails else f'FAIL ({len(fails)})')
    sys.exit(bool(fails))


def read_check():
    """Labels: size, ink contrast, and how much of each the controls hide in the two main views."""
    out = {}
    inks = {}
    for surf, t in view.labels() + [('rear', t) for t in layout.rear_print()]:
        check(t['cap'] >= MIN_CAP[t['kind']], f"{t['text']} is {t['cap']} mm high")
        mat = 'Shell' if surf == 'rear' else layout.finish_at(surf, t['x'], t['y'])
        inks[f"{t['ink']} on {mat}"] = round(contrast(t['ink'], mat), 1)
    for k, v in inks.items():
        check(v >= MIN_CONTRAST, f'{k}: contrast {v}:1')
    out['contrast'] = inks
    for cam, need in MIN_VISIBLE.items():
        rows = view.legibility(cam)
        for r in rows:
            if r['visible'] < need:
                (notes.append if r['kind'] == 'mark' else fails.append)(f"{cam}: {r['text']} ({r['owner']}) {r['visible']:.0%} visible behind {r['by']}")
        out[cam] = {k: dict(n=len(q), leastVisible=round(min(r['visible'] for r in q), 2), smallestCapPx=round(min(r['cap'] for r in q), 1),
                            thinnestStrokePx=round(min(r['stroke'] for r in q), 2))
                    for k in MIN_CAP for q in ([r for r in rows if r['kind'] == k],)}
    bad, lines = leads.report()
    fails.extend(bad)
    out['cables'] = lines
    return out


def privacy(glb):
    """No metadata, local path or user name in anything that is published."""
    import getpass
    import subprocess
    words = [w for w in (getpass.getuser(),) if w not in ('root', 'runner', 'user')]
    files = [glb] + sorted((ROOT / 'renders').rglob('*.png')) + sorted((ROOT / 'public' / 'models').glob('*.webp')) + sorted((ROOT / 'blender/scripts/textures').glob('*.webp'))
    for f in files:
        if f.suffix != '.glb':
            check(not private.metadata(f), f'{f.name} carries metadata {private.metadata(f)}')
        hit = private.leaks(f.read_bytes(), words)
        check(not hit, f'{f.name} contains {hit}')
    blend = ROOT / 'blender' / 'synth01.blend'
    if blend.exists():
        try:
            data = subprocess.run(['zstd', '-dcq', str(blend)], capture_output=True, check=True).stdout
            hit = private.leaks(data, words)
            check(not hit, f'synth01.blend contains {hit}')
            files.append(blend)
        except (OSError, subprocess.CalledProcessError):
            notes.append('synth01.blend not scanned: it needs the zstd tool')
    return f'{len(files)} files scanned'


def points(g, blob, i):
    a = g['accessors'][i]
    o = g['bufferViews'][a['bufferView']].get('byteOffset', 0) + a.get('byteOffset', 0)
    q = array('f')
    q.frombytes(blob[o:o + a['count'] * 12])
    return [q[k:k + 3] for k in range(0, len(q), 3)]


def geometry(g, blob):
    """Raw export only: finite unit normals, UV range, and winding that agrees with the normals."""
    def load(i):
        a = g['accessors'][i]
        v = g['bufferViews'][a['bufferView']]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
        t = {5126: 'f', 5123: 'H', 5125: 'I'}[a['componentType']]
        o = v.get('byteOffset', 0) + a.get('byteOffset', 0)
        q = array(t)
        q.frombytes(blob[o:o + a['count'] * n * q.itemsize])
        return [q[k:k + n] for k in range(0, len(q), n)]
    for m in g['meshes']:
        for p in m['primitives']:
            P_, N_, U_, I_ = (load(p['attributes'][k]) for k in ('POSITION', 'NORMAL', 'TEXCOORD_0')), None, None, load(p['indices'])
            P_, N_, U_ = P_
            bad = sum(abs(sum(c * c for c in n) - 1) > .01 for n in N_)
            check(not bad, f"{m['name']}: {bad} bad normals")
            check(all(-1e-4 <= c <= 1.0001 for u in U_ for c in u), f"{m['name']}: UVs outside 0..1")
            flip = zero = 0
            for k in range(0, len(I_), 3):
                a, b, c = (P_[I_[k + j][0]] for j in range(3))
                u, v = [b[i] - a[i] for i in range(3)], [c[i] - a[i] for i in range(3)]
                x = (u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])
                q = sum(i * i for i in x) ** .5
                if q < 1e-13:
                    zero += 1
                    continue
                n = [sum(N_[I_[k + j][0]][i] for j in range(3)) for i in range(3)]
                flip += sum(i * j for i, j in zip(x, n)) < 0
            check(not flip, f"{m['name']} material {p['material']}: {flip} triangles wound against their normals")
            if zero:
                notes.append(f"{m['name']}: {zero} degenerate triangles")


main()
