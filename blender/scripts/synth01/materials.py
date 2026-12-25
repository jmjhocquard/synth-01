"""Sixteen Principled materials with plain values, plus the baked occlusion, the board map and the paint grain."""
import bpy

from .spec import MATERIALS, ROOT, S

TEX = ROOT / 'blender' / 'scripts' / 'textures'
AO_MATS = ('Cream', 'CreamDark', 'Graphite')


def lin(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [v / 12.92 if v <= .04045 else ((v + .055) / 1.055) ** 2.4 for v in c]


def bsdf(mat):
    return next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')


def make():
    for name, rgb, metal, rough in MATERIALS:
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = bsdf(m)
        b.inputs['Base Color'].default_value = (*lin(rgb), 1)
        b.inputs['Metallic'].default_value = metal
        b.inputs['Roughness'].default_value = rough
        m.diffuse_color = (*lin(rgb), 1)
        m.use_backface_culling = name not in ('Glass',)
        if name == 'Glass':
            b.inputs['Alpha'].default_value = .10
            m.surface_render_method = 'BLENDED'


def wear():
    """The colours of the default skin, for the .blend and the renders only: the model keeps its own, and the browser dresses it in the same way."""
    skin = S['finish']
    case = bpy.data.objects['static.chassis']
    for slot in (sl for o in (case, *case.children_recursive) for sl in o.material_slots if sl.material):
        name = {'Cream': 'Case', 'PrintDark': 'CaseInk'}.get(slot.material.name)
        if name:
            if name not in bpy.data.materials:
                slot.material.copy().name = name
            slot.material = bpy.data.materials[name]
    for name, rgb in skin.items():
        m = bpy.data.materials[name]
        bsdf(m).inputs['Base Color'].default_value = m.diffuse_color = (*lin(rgb.lstrip('#')), 1)


def attach_pcb(img):
    m = bpy.data.materials['Pcb']
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = img
    t.location = (-400, 200)
    m.node_tree.links.new(t.outputs['Color'], bsdf(m).inputs['Base Color'])


def attach_paint(img, tiles, strength=.28):
    """Fine grain on the painted metal: the occlusion chart has one scale throughout, so tiling its UVs keeps the grain even."""
    for name in AO_MATS:
        nt = bpy.data.materials[name].node_tree
        uv, mp = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeMapping')
        t, nm = nt.nodes.new('ShaderNodeTexImage'), nt.nodes.new('ShaderNodeNormalMap')
        uv.uv_map = nm.uv_map = 'UVMap'
        mp.inputs['Scale'].default_value = (tiles, tiles, 1)
        nm.inputs['Strength'].default_value = strength
        t.image = img
        for k, n in enumerate((uv, mp, t, nm)):
            n.location = (-1100 + 220 * k, -650)
        nt.links.new(uv.outputs[0], mp.inputs['Vector'])
        nt.links.new(mp.outputs[0], t.inputs['Vector'])
        nt.links.new(t.outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], bsdf(bpy.data.materials[name]).inputs['Normal'])


def attach_ao(img):
    """Occlusion for glTF only: the exporter reads the 'glTF Material Output' group; Cycles ignores it."""
    g = bpy.data.node_groups.get('glTF Material Output')
    if not g:
        g = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree')
        g.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
        g.nodes.new('NodeGroupInput')
    for name in AO_MATS:
        nt = bpy.data.materials[name].node_tree
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image, t.location = img, (-700, -300)
        s = nt.nodes.new('ShaderNodeSeparateColor')
        s.location = (-400, -300)
        o = nt.nodes.new('ShaderNodeGroup')
        o.node_tree, o.location = g, (-100, -300)
        nt.links.new(t.outputs['Color'], s.inputs[0])
        nt.links.new(s.outputs[0], o.inputs['Occlusion'])
