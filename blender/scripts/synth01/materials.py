"""Sixteen Principled materials with plain values, plus the baked occlusion, the board map and the brushing of the metal."""
import bpy

from .spec import MATERIALS, ROOT, SPLIT, SPLIT_COLOR, S

TEX = ROOT / 'blender' / 'scripts' / 'textures'
AO_MATS = ('Shell', 'Plate', 'Graphite')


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


def split():
    """Sharps are matt, their bed is black and wheels are rubber. For the scene only: the file keeps one dark plastic, and the browser parts it in the same way."""
    for name, (mesh, rough) in SPLIT.items():
        m = bpy.data.materials['Dark'].copy()
        m.name = name
        bsdf(m).inputs['Roughness'].default_value = rough
        if name in SPLIT_COLOR:
            bsdf(m).inputs['Base Color'].default_value = (*lin(SPLIT_COLOR[name]), 1)
        slots = bpy.data.meshes[mesh].materials
        slots[slots.find('Dark')] = m


def attach_pcb(img):
    m = bpy.data.materials['Pcb']
    t = m.node_tree.nodes.new('ShaderNodeTexImage')
    t.image = img
    t.location = (-400, 200)
    m.node_tree.links.new(t.outputs['Color'], bsdf(m).inputs['Base Color'])


BRUSH_MM = (100.0, 50.0)          # one tile of the brushing, along and across its lines
METALS = {'Shell': .7, 'Plate': .7, 'Graphite': .6}          # how much further a reflection spreads across the brushing than along it


def attach_brush(size):
    """Brushed metal. The occlusion chart has one scale throughout and lies with the width of the instrument, so its UVs, tiled, brush every
    face along its length. The tone multiplies the colour of the finish, and the relief is what light catches on from near."""
    for name, spread in METALS.items():
        nt = bpy.data.materials[name].node_tree
        b = bsdf(bpy.data.materials[name])
        uv, mp = nt.nodes.new('ShaderNodeUVMap'), nt.nodes.new('ShaderNodeMapping')
        uv.uv_map = 'UVMap'
        mp.inputs['Scale'].default_value = (size / BRUSH_MM[0], size / BRUSH_MM[1], 1)
        nt.links.new(uv.outputs[0], mp.inputs['Vector'])
        maps = []
        for k, file in enumerate(('brush', 'relief')):
            t = nt.nodes.new('ShaderNodeTexImage')
            t.image = bpy.data.images.load(str(TEX / f'{file}.webp'), check_existing=True)
            t.image.colorspace_settings.name = 'Non-Color' if k else 'sRGB'
            t.location = (-900, 300 - 900 * k)
            nt.links.new(mp.outputs[0], t.inputs['Vector'])
            maps.append(t)
        mix = nt.nodes.new('ShaderNodeMix')
        mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
        mix.inputs[0].default_value = 1
        mix.inputs[7].default_value = b.inputs['Base Color'].default_value
        nt.links.new(maps[0].outputs['Color'], mix.inputs[6])
        nt.links.new(mix.outputs[2], b.inputs['Base Color'])
        nm, tg = nt.nodes.new('ShaderNodeNormalMap'), nt.nodes.new('ShaderNodeTangent')
        nm.uv_map = tg.uv_map = 'UVMap'
        tg.direction_type = 'UV_MAP'
        nt.links.new(maps[1].outputs['Color'], nm.inputs['Color'])
        nt.links.new(nm.outputs[0], b.inputs['Normal'])
        nt.links.new(tg.outputs[0], b.inputs['Tangent'])
        b.inputs['Anisotropic'].default_value = spread
        b.inputs['Anisotropic Rotation'].default_value = .25          # a highlight is drawn out across the lines, not along them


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
