"""Patch cables: each lead is one smooth curve out of its plugs, and a Geometry Nodes tool skins it."""
import bpy

from .leads import BOOT, PATCH, PLUG_LEN, R_CABLE, report, route
from .spec import *


def node_group(plug):
    """Reusable tool. Input: any curve. Plugs sit at both ends; a relief sleeve tapers from each plug onto the lead."""
    ng = bpy.data.node_groups.new('SYNTH-01 Patch Cable', 'GeometryNodeTree')
    ng.is_modifier = True
    I = ng.interface
    I.new_socket('Geometry', in_out='INPUT', socket_type='NodeSocketGeometry')
    for nm, ty, v in (('Radius', 'NodeSocketFloat', R_CABLE * .001), ('Relief Radius', 'NodeSocketFloat', .0025), ('Relief Length', 'NodeSocketFloat', (PLUG_LEN + BOOT) * .001),
                      ('Resolution', 'NodeSocketInt', 180), ('Plug', 'NodeSocketObject', plug), ('Cable Material', 'NodeSocketMaterial', None),
                      ('Relief Material', 'NodeSocketMaterial', bpy.data.materials['Dark'])):
        so = I.new_socket(nm, in_out='INPUT', socket_type=ty)
        if v is not None:
            so.default_value = v
        if ty == 'NodeSocketFloat':
            so.subtype = 'DISTANCE'
    I.new_socket('Geometry', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    N, L = ng.nodes, ng.links

    def add(t, x, y, **props):
        n = N.new(t)
        n.location = (x, y)
        for k, v in props.items():
            setattr(n, k, v)
        return n

    gi, go = add('NodeGroupInput', -1000, 0), add('NodeGroupOutput', 900, 0)
    G = gi.outputs
    rs = add('GeometryNodeResampleCurve', -800, 200)
    L.new(G['Geometry'], rs.inputs['Curve'])
    L.new(G['Resolution'], rs.inputs['Count'])
    join = add('GeometryNodeJoinGeometry', 500, 0)

    def skin(curve, radius, y, sides, mat, taper=None):
        ci = add('GeometryNodeCurvePrimitiveCircle', -200, y - 160)
        ci.inputs['Resolution'].default_value = sides
        L.new(radius, ci.inputs['Radius'])
        cm = add('GeometryNodeCurveToMesh', 0, y)
        L.new(curve, cm.inputs['Curve'])
        L.new(ci.outputs['Curve'], cm.inputs['Profile Curve'])
        cm.inputs['Fill Caps'].default_value = True
        if taper:                                            # 1 at the plug, down to the lead's own radius at the far end
            par = add('GeometryNodeSplineParameter', -640, y - 260)
            mr = add('ShaderNodeMapRange', -440, y - 260)
            L.new(par.outputs['Factor'], mr.inputs['Value'])
            for k, v in zip(('From Min', 'From Max', 'To Min', 'To Max'), taper):
                mr.inputs[k].default_value = v
            L.new(mr.outputs['Result'], cm.inputs['Scale'])
        ss = add('GeometryNodeSetShadeSmooth', 150, y)
        L.new(cm.outputs['Mesh'], ss.inputs[0])
        sm = add('GeometryNodeSetMaterial', 300, y)
        L.new(ss.outputs[0], sm.inputs['Geometry'])
        L.new(mat, sm.inputs['Material'])
        L.new(sm.outputs['Geometry'], join.inputs[0])

    skin(rs.outputs['Curve'], G['Radius'], 200, 16, G['Cable Material'])
    ln = add('GeometryNodeCurveLength', -620, -420)
    L.new(rs.outputs['Curve'], ln.inputs[0])
    back = add('ShaderNodeMath', -440, -420, operation='SUBTRACT')
    L.new(ln.outputs[0], back.inputs[0])
    L.new(G['Relief Length'], back.inputs[1])
    for at_end in (False, True):
        tr = add('GeometryNodeTrimCurve', -420, -100 - 160 * at_end)
        try:
            tr.mode = 'LENGTH'
        except AttributeError:
            next(i for i in tr.inputs if i.type == 'MENU').default_value = 'Length'
        L.new(rs.outputs['Curve'], tr.inputs['Curve'])
        s, e = [i for i in tr.inputs if i.type == 'VALUE' and i.name in ('Start', 'End')][-2:]
        if at_end:
            L.new(back.outputs[0], s)
            L.new(ln.outputs[0], e)
        else:
            s.default_value = 0
            L.new(G['Relief Length'], e)
        fine = add('GeometryNodeResampleCurve', -240, -100 - 160 * at_end)
        L.new(tr.outputs['Curve'], fine.inputs['Curve'])
        fine.inputs['Count'].default_value = 40
        ends = (PLUG_LEN / (PLUG_LEN + BOOT), 1.0)
        thin = (R_CABLE + .2) / 2.5
        skin(fine.outputs['Curve'], G['Relief Radius'], -200 - 300 * at_end, 16, G['Relief Material'],
             (0, 1 - ends[0], thin, 1) if at_end else (ends[0], 1, 1, thin))
    # plugs: +Z of the plug follows the lead away from the jack
    ob = add('GeometryNodeObjectInfo', -200, 700)
    L.new(G['Plug'], ob.inputs['Object'])
    ob.inputs['As Instance'].default_value = True
    tan = add('GeometryNodeInputTangent', -800, 900)
    for first in (True, False):
        y = 520 + 260 * first
        sel = add('GeometryNodeCurveEndpointSelection', -400, y)
        sel.inputs['Start Size'].default_value = int(first)
        sel.inputs['End Size'].default_value = int(not first)
        sc = add('ShaderNodeVectorMath', -600, y, operation='SCALE')
        L.new(tan.outputs[0], sc.inputs[0])
        sc.inputs['Scale'].default_value = 1 if first else -1
        al = add('FunctionNodeAlignRotationToVector', -400, y - 120, axis='Z')
        L.new(sc.outputs[0], al.inputs['Vector'])
        ip = add('GeometryNodeInstanceOnPoints', 100, y)
        L.new(rs.outputs['Curve'], ip.inputs['Points'])
        L.new(sel.outputs[0], ip.inputs['Selection'])
        L.new(ob.outputs['Geometry'], ip.inputs['Instance'])
        L.new(al.outputs[0], ip.inputs['Rotation'])
        L.new(ip.outputs[0], join.inputs[0])
    L.new(join.outputs[0], go.inputs[0])
    return ng


def build(s, col):
    port = {j['dir'] + j['id']: (j['x'], j['y']) for j in PORTS}
    # the tool wants a plug at the origin, so it gets its own unparented copy
    plug = bpy.data.objects.new('cable.plug', s.M['plug'])
    col.objects.link(plug)
    plug.hide_render = plug.hide_viewport = True
    ng = node_group(plug)
    ident = {i.name: i.identifier for i in ng.interface.items_tree if i.in_out == 'INPUT'}
    kind = {j['id']: j['type'] for j in PORTS if j['dir'] == 'out'}
    for a, b, *shape in PATCH:
        pts = route(port['out' + a], port['in' + b], *shape)
        cu = bpy.data.curves.new(f'cable:{a}>{b}', 'CURVE')
        cu.dimensions = '3D'
        sp = cu.splines.new('POLY')
        sp.points.add(len(pts) - 1)
        sp.points.foreach_set('co', [c for x, y, z in pts for c in (x * .001, y * .001, z * .001, 1)])
        o = bpy.data.objects.new(cu.name, cu)
        o.parent = s.pivot['panel']
        col.objects.link(o)
        mod = o.modifiers.new('Patch Cable', 'NODES')
        mod.node_group = ng
        getattr(mod.properties.inputs, ident['Cable Material']).value = bpy.data.materials[f'Lead.{kind[a]}']
        getattr(mod.properties.inputs, ident['Relief Material']).value = bpy.data.materials['Dark']
    for line in report()[1]:
        print('[synth01] cable', line, flush=True)
