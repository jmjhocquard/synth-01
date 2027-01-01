"""One command rebuilds SYNTH-01. Run in Blender 5.3:

blender -b --factory-startup --python-exit-code 1 -P blender/scripts/build.py -- [glb] [ao] [blend] [render=<cam>[:w[:samples]]]...

glb     export blender/scripts/build/synth01.raw.glb (Z-up node frames; scripts/optimize-glb.ts finishes it)
ao      re-bake the occlusion atlas (otherwise blender/scripts/textures/ao.webp is reused). Needed after any change to lettering,
        panel, deck or case: the old shapes stay visible as shadows. Takes four minutes without a graphics card
blend   rig, dress and save blender/synth01.blend
render  render a camera of the dressed scene: 256 samples and up go to renders/, previews to blender/scripts/build/
"""
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

import bpy  # noqa: E402

from synth01 import assemble, atlas, materials, textures  # noqa: E402
from synth01.spec import ROOT  # noqa: E402


def log(*a):
    print('[synth01]', *a, flush=True)


def export_glb(s):
    out = ROOT / 'blender' / 'scripts' / 'build'
    out.mkdir(parents=True, exist_ok=True)
    for o in bpy.context.view_layer.objects:
        o.select_set(o.name in s.export)
    bpy.ops.export_scene.gltf(filepath=str(out / 'synth01.raw.glb'), export_format='GLB', use_selection=True, export_yup=False, export_apply=False,
                              export_animations=False, export_extras=True, export_image_format='AUTO', export_materials='EXPORT', export_normals=True,
                              export_texcoords=True, export_cameras=False, export_lights=False)
    log('raw glb', (out / 'synth01.raw.glb').stat().st_size)


def yield_cpu():
    """The machine is shared: run this process, and only this one, at idle priority."""
    if sys.platform == 'win32':
        import ctypes
        k = ctypes.WinDLL('kernel32')
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.SetPriorityClass.argtypes = ctypes.c_void_p, ctypes.c_uint32
        log('idle priority', bool(k.SetPriorityClass(k.GetCurrentProcess(), 0x40)))
    else:
        import os
        os.nice(15)


def main():
    yield_cpu()
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['glb']
    t = time.time()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    materials.make()
    materials.attach_pcb(textures.draw_pcb())
    s = assemble.build()
    materials.attach_brush(atlas.ATLAS_MM)
    s.export = {o.name for o in bpy.data.objects}
    log(f'assembled in {time.time() - t:.1f}s')
    users = {}
    for o in bpy.data.objects:
        if o.data:
            users[o.data.name] = users.get(o.data.name, 0) + 1
    total = 0
    for name, tris, prims in s.ledger:
        total += tris * users.get(name, 0)
        log(f'{name:18} {tris:7} tris x{users.get(name, 0):3}  {prims} prims')
    log('rendered triangles', total, 'primitives', sum(p for *_, p in s.ledger), 'nodes', len(s.export))
    ao = materials.TEX / 'ao.webp'
    if 'ao' in args:
        from synth01 import bake
        bake.occlusion(s)
    if ao.exists():
        img = bpy.data.images.load(str(ao))
        img.colorspace_settings.name = 'Non-Color'
        materials.attach_ao(img)
    if 'glb' in args:
        export_glb(s)
    if 'travel' in args:
        from synth01 import travel
        travel.check(s)
    shots = [a[7:] for a in args if a.startswith('render=')]
    if 'blend' in args or shots:
        from synth01 import rig, studio
        rig.apply(s)
        materials.split()
        studio.dress(s)
        if 'blend' in args:
            studio.save(s)
        for shot in shots:
            studio.render(s, shot)
    log(f'done in {time.time() - t:.1f}s')


main()
