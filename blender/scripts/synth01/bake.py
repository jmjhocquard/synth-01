"""Occlusion atlas for the static enclosure, baked in Cycles on the GPU."""
import bpy
import numpy as np

from .materials import AO_MATS, TEX
from .textures import save

SIZE = 2048
TARGETS = ('static.panel', 'static.deck', 'static.chassis')
MOVES = ('ctl:',)      # fader caps leave their neutral place, so they must not leave a shadow behind


def occlusion(s):
    from .studio import gpu
    sc = gpu()
    w = bpy.data.worlds.new('ao')
    sc.world = w
    w.light_settings.distance = .035
    img = bpy.data.images.new('ao.bake', SIZE, SIZE, alpha=False, float_buffer=True)
    img.colorspace_settings.name = 'Non-Color'
    img.generated_color = (1, 1, 1, 1)
    dump = bpy.data.images.new('ao.dump', 32, 32)
    nodes = []
    for m in bpy.data.materials:
        n = m.node_tree.nodes.new('ShaderNodeTexImage')
        n.image = img if m.name in AO_MATS else dump
        m.node_tree.nodes.active = n
        nodes.append((m, n))
    hidden = [o for o in bpy.data.objects if (o.data and o.data.name in ('fadercap', 'slide', 'glass', 'plug', 'led', 'led.dot'))]
    for o in hidden:
        o.hide_render = True
    for o in bpy.context.view_layer.objects:
        o.select_set(o.name in TARGETS)
    bpy.context.view_layer.objects.active = bpy.data.objects[TARGETS[0]]
    sc.cycles.samples = 512
    sc.render.bake.margin = 4
    bpy.ops.object.bake(type='AO', use_clear=False, margin=4)
    a = np.empty(SIZE * SIZE * 4, np.float32)
    img.pixels.foreach_get(a)
    a = a.reshape(SIZE, SIZE, 4)
    g = a[..., 0]
    k = (g[:-2, 1:-1] + g[2:, 1:-1] + g[1:-1, :-2] + g[1:-1, 2:] + 4 * g[1:-1, 1:-1]) / 8     # one light smoothing pass
    g[1:-1, 1:-1] = k
    print('[synth01] ao min/mean', float(g.min()), float(g.mean()), flush=True)
    out = np.ones_like(a)
    out[..., :3] = np.clip(g, 0, 1)[..., None]
    bpy.data.images.remove(save(out, 'ao', 82))
    for m, n in nodes:
        m.node_tree.nodes.remove(n)
    bpy.data.images.remove(img)
    bpy.data.images.remove(dump)
    for o in hidden:
        o.hide_render = False
