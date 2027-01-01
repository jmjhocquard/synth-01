"""Lighting, cameras, dressing (patch, cables, lit LEDs, display) and rendering. Nothing here is exported."""
import bpy
from mathutils import Matrix, Vector

from math import log, pi

from . import cables, private
from .assemble import form
from .kit import MM, Build
from .materials import bsdf, lin
from .spec import *
from .view import CAMS

MID = Vector((0, 0.0, .07))


def _light(col, name, loc, target, size, power, color=(1, 1, 1), size_y=None):
    d = bpy.data.lights.new(name, 'AREA')
    d.shape = 'RECTANGLE'
    d.size, d.size_y = size, size_y or size
    d.energy, d.color = power, color
    o = bpy.data.objects.new(name, d)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    col.objects.link(o)
    return o


def setup():
    sc = bpy.context.scene
    col = bpy.data.collections.new('studio')
    sc.collection.children.link(col)
    m = bpy.data.materials.new('Backdrop')
    m.use_nodes = True
    b = bsdf(m)
    b.inputs['Base Color'].default_value = (*lin('C3C3C1'), 1)
    b.inputs['Roughness'].default_value = .7
    # seamless sweep, closed all round so front and rear cameras both see backdrop
    me = bpy.data.meshes.new('backdrop')
    n, prof = 96, [(0, 0), (1.6, 0)] + [(1.6 + 1.2 * _s(t), 1.2 * (1 - _c(t))) for t in range(1, 13)] + [(2.8, 4)]
    from math import cos as c, pi as p, sin as si
    v = [(r * c(2 * p * i / n), r * si(2 * p * i / n), z) for r, z in prof[1:] for i in range(n)]
    f = [tuple(range(n))] + [(k * n + i, (k + 1) * n + i, (k + 1) * n + (i + 1) % n, k * n + (i + 1) % n) for k in range(len(prof) - 2) for i in range(n)]
    me.from_pydata(v, [], f)
    me.polygons.foreach_set('use_smooth', [True] * len(f))
    me.materials.append(m)
    o = bpy.data.objects.new('backdrop', me)
    col.objects.link(o)
    _light(col, 'key', (-1.25, .75, 1.35), (0, .05, .03), 1.2, 38, (1, .985, .96), .8)
    _light(col, 'fill', (1.5, -1.2, 1.2), (0, 0, .03), 1.6, 6.5, (.95, .97, 1))
    _light(col, 'top', (.1, 1.5, 1.35), (0, .08, .04), 2.0, 15, (1, .99, .98), .45)       # its reflection runs along the edges that face the rear
    _light(col, 'rim', (1.2, 1.3, .55), (0, .08, .04), .9, 7, (1, .98, .96), .4)
    _light(col, 'back', (-.5, 1.9, .22), (0, .26, .03), .9, 3, (1, .99, .98), .3)       # the rear wall and the feet
    w = bpy.data.worlds.new('studio')
    w.use_nodes = True
    next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND').inputs[0].default_value = (.315, .318, .32, 1)
    next(x for x in w.node_tree.nodes if x.type == 'BACKGROUND').inputs[1].default_value = .42
    sc.world = w
    for name, (loc, tgt, lens, fs) in CAMS.items():
        d = bpy.data.cameras.new(name)
        d.lens, d.clip_start = lens, .02
        d.dof.use_dof = True
        d.dof.aperture_fstop = fs
        d.dof.focus_distance = (Vector(tgt) - Vector(loc)).length
        c_ = bpy.data.objects.new(name, d)
        c_.location = loc
        c_.rotation_euler = (Vector(tgt) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        col.objects.link(c_)
    sc.camera = bpy.data.objects['cam:hero']
    sc.unit_settings.system, sc.unit_settings.length_unit = 'METRIC', 'MILLIMETERS'
    sc.view_settings.view_transform = 'Khronos PBR Neutral'
    sc.view_settings.exposure = 0
    for p in sc.render.bl_rna.properties:                 # no path, host, date or camera text in the images
        if p.identifier.startswith('use_stamp'):
            setattr(sc.render, p.identifier, False)
    # the saved file opens ready to reproduce the hero
    gpu()
    sc.render.resolution_x, sc.render.resolution_y, sc.render.resolution_percentage = 2400, 1500, 100
    sc.cycles.samples, sc.cycles.adaptive_threshold, sc.cycles.use_denoising, sc.cycles.max_bounces = 384, .01, True, 8


def _s(t):
    return sin(t * 3.14159265 / 24)


def _c(t):
    return cos(t * 3.14159265 / 24)


def emissive(name, rgb, strength, base='101010'):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = bsdf(m)
    b.inputs['Base Color'].default_value = (*lin(base), 1)
    b.inputs['Emission Color'].default_value = (*lin(rgb), 1)
    b.inputs['Emission Strength'].default_value = strength
    return m


def override(o, mat):
    o.material_slots[0].link = 'OBJECT'
    o.material_slots[0].material = mat


def norm(p, v):
    if p['curve'] == 'exp':
        return log(v / p['min']) / log(p['max'] / p['min'])
    return (v - p['min']) / (p['max'] - p['min'])


# A played-in patch: spec defaults with these values on top.
POSE = {'mixer.b': .55, 'mixer.sub': .4, 'mixer.noise': .12, 'mixer.grains': .62, 'mixer.sampler': .3, 'filter.cutoff': 900, 'filter.res': .42, 'filter.mode': 1,
        'oscA.pwm': .6, 'oscA.fm': .35, 'oscA.width': .35, 'oscA.sub': 1, 'oscB.table': 2, 'oscB.octave': 3, 'oscB.position': .62, 'oscB.scan': .4, 'oscB.fm': .2,
        'noise.slew': .55, 'sampler.sample': 1, 'sampler.mode': 1, 'sampler.start': .2, 'sampler.length': .6, 'grains.size': .25, 'grains.spray': .5, 'grains.scatter': .3,
        'env1.attack': .05, 'env1.decay': 1.2, 'env1.sustain': .45, 'env1.release': .9, 'env2.attack': .2, 'env2.sustain': .8, 'env2.release': 2.4, 'lfo1.shape': 1, 'lfo2.shape': 4,
        'lfo2.sync': 1, 'util.a': .7, 'util.b': -.4, 'util.offset': .2, 'control.glide': .25, 'control.mode': 2, 'arp.mode': 2, 'arp.rate': 4, 'arp.octaves': 2, 'drive.amount': .25,
        'phaser.feedback': .7, 'reverb.size': .75, 'reverb.mix': .4, 'delay.mix': .45, 'master.volume': .66}
LIT = {'led:drive.on', 'led:chorus.on', 'led:delay.on', 'led:reverb.on', 'led:play', 'led:part0', 'led:page0', 'led:out:mixer.out', 'led:out:vca.out', 'led:out:drive.out', 'led:out:chorus.out',
       'led:out:control.pitch', 'led:out:env2.out', 'led:out:noise.hold'}
STEPS = {0, 3, 4, 7, 10, 12, 14}
PLAYHEAD = 6


def dress(s):
    """Sets a patch, plugs cables, lights LEDs and the display. Rest pose is rotation 0 on every control."""
    setup()
    faint()
    D = bpy.data.objects
    col = bpy.data.collections.new('dressing')
    bpy.context.scene.collection.children.link(col)
    for p in PARAMS:
        o, k = D[f"ctl:{p['id']}"], p['kind']
        v = norm(p, POSE.get(p['id'], p['def']))
        if k in ('knob', 'knobL', 'selector'):
            o.rotation_euler.z = (135 - 270 * v) * pi / 180
        elif k == 'fader':
            o.location.y += (v - .5) * 2 * FADER_TRAVEL * MM
        else:
            v = float(f"led:{p['id']}" in LIT) if k == 'button' else v
            o.location.x += (v - .5) * 2 * SWITCH_TRAVEL * MM
    D['deck:tempo'].rotation_euler.z = (135 - 270 * (112 - 40) / 200) * pi / 180  # The 112.0 on the display.
    D['deck:swing'].rotation_euler.z = 1.2
    D['wheel:mod'].rotation_euler.x = .28
    for kind, colour in {'audio': 'Yellow', 'cv': 'BlueLight', 'pitch': 'GreenLight', 'gate': 'InkLight'}.items():
        m = bpy.data.materials.new(f'Lead.{kind}')
        m.use_nodes = True
        bsdf(m).inputs['Base Color'].default_value = (*lin(F[colour]), 1)
        bsdf(m).inputs['Roughness'].default_value = .62
    on, now = emissive('Led.on', F['Yellow'], 3), emissive('Led.play', 'FFFFFF', 6)
    of = {'audio': on, 'gate': now, 'cv': emissive('Led.cv', F['BlueLight'], 3), 'pitch': emissive('Led.pitch', F['GreenLight'], 3)}
    kind = {j['id']: j['type'] for j in PORTS if j['dir'] == 'out'}
    for n in LIT:
        override(D[n], of[kind[n[8:]]] if n.startswith('led:out') else on)
    for i in STEPS:
        override(D[f'led:step:{i}'], of['pitch'])                    # set: green; sounding: yellow
    override(D[f'led:step:{PLAYHEAD}'], on)
    display(s, col)
    cables.build(s, col)
    D['proto:plug'].hide_render = True


SEG = {'0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '.': '.', ' ': ''}


def figures(b, text, h, x, y, lit, unlit):
    """Seven-segment figures as on the glass of the app: the segments that are off stay faintly visible. Returns where they end."""
    w, t, g = h * .54, h * .115, h * .035
    for c in text:
        if c == '.':
            b.add([(x - h * .09 + u * t, y + v * t, .02) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))], [(0, 1, 2, 3)], lit, flat=True)
            x += h * .07
            continue
        L, R_, B_, M, T_ = x + t / 2, x + w - t / 2, y + t / 2, y + h / 2, y + h - t / 2
        q = g + t / 2
        lines = {'a': ((L + q, T_), (R_ - q, T_)), 'g': ((L + q, M), (R_ - q, M)), 'd': ((L + q, B_), (R_ - q, B_)), 'f': ((L, M + q), (L, T_ - q)), 'b': ((R_, M + q), (R_, T_ - q)),
                 'e': ((L, B_ + q), (L, M - q)), 'c': ((R_, B_ + q), (R_, M - q))}
        for k, p in lines.items():
            b.ribbon(list(p), t, .02 if k in SEG[c] else 0, lit if k in SEG[c] else unlit, caps=2)
        x += w + h * .15
    return x


def faint():
    """The printed wires of the bay are a shade of the plate, in the browser as in the renders (`print` in src/three/surface.ts)."""
    nt = bpy.data.materials['Ink'].node_tree
    b = bsdf(bpy.data.materials['Ink'])
    uv, sep, near, mix = (nt.nodes.new(t) for t in ('ShaderNodeUVMap', 'ShaderNodeSeparateXYZ', 'ShaderNodeMath', 'ShaderNodeMix'))
    uv.uv_map, near.operation, mix.data_type = 'UVMap', 'COMPARE', 'RGBA'
    near.inputs[1].default_value, near.inputs[2].default_value = .25, .05
    own = [s for s in mix.inputs if s.type == 'RGBA']
    own[0].default_value, own[1].default_value = b.inputs['Base Color'].default_value, [i + (p - i) * .62 for i, p in zip((*lin(F['Ink']), 1), (*lin(F['Plate']), 1))]
    nt.links.new(uv.outputs[0], sep.inputs[0])
    nt.links.new(sep.outputs[1], near.inputs[0])
    nt.links.new(near.outputs[0], mix.inputs['Factor'])
    nt.links.new(next(s for s in mix.outputs if s.type == 'RGBA'), b.inputs['Base Color'])


def display(s, col):
    """A plausible screen for the renders, drawn with the panel alphabet; the web app draws its own. Same places as src/ui/display.ts."""
    ui, dim, acc, off = emissive('Ui.light', 'ECEEEA', 1.5), emissive('Ui.dim', '8C918E', .7), emissive('Ui.accent', F['Yellow'], 2.2), emissive('Ui.off', '1B1D1D', 1)
    b = Build('display.demo')
    w, h = 232, 50                                       # drawn at this size and scaled to the glass
    x0, x1 = -w / 2 + 6, w / 2 - 6
    b.text('A', 6.2, 0, acc.name, x0, h / 2 - 8.5, 'l')
    b.text('HARBOUR FOG', 6.2, 0, ui.name, x0 + 8.5, h / 2 - 8.5, 'l')
    b.ribbon([(x0, -6), (x0 + 112, -6)], .2, 0, dim.name, caps=1)
    f = lambda t: .62 * sin(2 * pi * t * 3) + .28 * sin(2 * pi * t * 6 + .8) + .16 * sin(2 * pi * t * 15 + 2.1) * (1 - t * .4)
    b.ribbon([(x0 + 112 * i / 300, -6 + 12.5 * f(i / 300)) for i in range(301)], .8, .02, acc.name, caps=3)
    b.text('CUTOFF', 4.2, 0, dim.name, x0 + 122, h / 2 - 8.5, 'l')
    end = figures(b, '900', 20, x0 + 122, -14, ui.name, off.name)
    b.text('HZ', 8, 0, ui.name, end + 2.2, -10, 'l')
    for k, lvl in enumerate((.72, .66)):
        x = x1 - 9 + k * 5
        b.add([(x, -19, 0), (x + 3, -19, 0), (x + 3, 16, 0), (x, 16, 0)], [(0, 1, 2, 3)], dim.name, flat=True)
        b.add([(x, -19, .03), (x + 3, -19, .03), (x + 3, -19 + 35 * lvl, .03), (x, -19 + 35 * lvl, .03)], [(0, 1, 2, 3)], ui.name, flat=True)
    o = bpy.data.objects.new('display.demo', b.mesh())
    o.parent = s.pivot['panel']
    o.location = [c * MM for c in (*SCREEN_C, -.45)]
    o.scale = [SCREEN[0] / w, SCREEN[1] / h, 1]
    col.objects.link(o)


def wipe(o, prop, value):
    """Set a path. Blender keeps the bytes behind the terminator, so fill the buffer before writing the short one."""
    setattr(o, prop, b'_' * 1000 if isinstance(value, bytes) else '_' * 1000)
    setattr(o, prop, value)


def save(s):
    form('keys', True)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.file.pack_all()
    for i in bpy.data.images:                              # packed; the path is only a label now
        if i.source == 'FILE':
            short = f'//scripts/textures/{i.name}'
            for q in (i, *i.packed_files):
                wipe(q, 'filepath', short)
    for scr in bpy.data.screens:                           # file browsers remember the last folder
        for a in scr.areas:
            for sp in a.spaces:
                if sp.type == 'FILE_BROWSER' and sp.params:
                    wipe(sp.params, 'directory', b'//')
    wipe(bpy.context.scene.render, 'filepath', '//../renders/')
    # a copy records the path of the open file, which has none, instead of the place it is written to
    assert not bpy.data.filepath
    bpy.ops.wm.save_as_mainfile(filepath=str(ROOT / 'blender' / 'synth01.blend'), compress=True, copy=True, relative_remap=False)


def gpu():
    p = bpy.context.preferences.addons['cycles'].preferences
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    for kind in ('OPTIX', 'CUDA', 'HIP', 'METAL', 'ONEAPI'):
        try:
            p.compute_device_type = kind
        except TypeError:
            continue
        p.refresh_devices()
        for d in p.devices:
            d.use = d.type == kind
        if any(d.use for d in p.devices):
            sc.cycles.device = 'GPU'
            break
    return sc


def render(s, spec):
    """cam[:width[:samples[:x0,y0,x1,y1]]] — the last part crops, in 0..1 from the lower left."""
    a = spec.split(':')
    name, w, spp = a[0], int(a[1]) if len(a) > 1 else 1200, int(a[2]) if len(a) > 2 else 64
    sc = gpu()
    shape, name = ('pads', name[5:]) if name.startswith('pads/') else ('keys', name)          # `pads/hero`: the same camera, the other front edge
    form(shape)
    sc.camera = bpy.data.objects[f'cam:{name}']
    final = spp >= 256
    sc.render.resolution_x, sc.render.resolution_y = w, round(w * .625)
    sc.render.resolution_percentage = 100
    sc.render.use_border = sc.render.use_crop_to_border = len(a) > 3
    if len(a) > 3:
        sc.render.border_min_x, sc.render.border_min_y, sc.render.border_max_x, sc.render.border_max_y = map(float, a[3].split(','))
    sc.cycles.samples = spp
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.adaptive_threshold = .01 if final else .04
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 8
    apart = name in ('exploded', 'site/inside')
    sc.frame_set(100 if apart else 1)          # the explode action holds 1.0 from frame 90
    for o in bpy.data.collections['dressing'].objects:    # leads stay put when the layers part
        if o.name != 'display.demo' and not o.hide_viewport:
            o.hide_render = apart
    out = ROOT / ('renders' if final else 'blender/scripts/build')
    name = a[0]
    (out / name).parent.mkdir(parents=True, exist_ok=True)
    sc.render.image_settings.file_format = 'PNG'
    sc.render.filepath = str(out / f'{name}.png')
    bpy.ops.render.render(write_still=True)
    private.strip(out / f'{name}.png')
    sc.render.filepath = '//../renders/'
