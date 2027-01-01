"""Makes the two maps of the brushed metal, textures/brush.webp and textures/relief.webp. Needed once; the maps are kept in the project.

blender -b --factory-startup --python-exit-code 1 -P blender/scripts/brush.py -- <folder with Metal009_1K-JPG_Color.jpg and Metal009_1K-JPG_NormalGL.jpg>

Source: "Metal 009" by ambientCG, https://ambientcg.com/a/Metal009, CC0 1.0. The lines of the brush are long in one direction only, stains
and clouds are not. So the picture is taken apart into waves, and only the long, thin ones are kept. What is left tiles as the source did.
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
sys.dont_write_bytecode = True

import bpy  # noqa: E402
import numpy as np  # noqa: E402

from synth01.textures import save  # noqa: E402

src = Path(sys.argv[sys.argv.index('--') + 1])


def read(name):
    i = bpy.data.images.load(str(src / name))
    i.colorspace_settings.name = 'Non-Color'
    w, h = i.size
    a = np.empty(w * h * 4, np.float32)
    i.pixels.foreach_get(a)
    return a.reshape(h, w, 4)[..., :3]


def lines(a):
    """Only what runs along the picture: fine across it, at least four times as long as wide. Half the width is enough to hold it."""
    h, w = a.shape
    fy, fx = np.abs(np.fft.fftfreq(h) * h)[:, None], np.abs(np.fft.fftfreq(w) * w)[None]
    fine = np.clip((fy - 7) / 9, 0, 1)
    long = np.clip(1.5 - fx / (.25 * fy + 1e-6), 0, 1)
    a = np.fft.ifft2(np.fft.fft2(a) * fine * long).real
    return (a[:, ::2] + a[:, 1::2]) / 2


tone = lines(read('Metal009_1K-JPG_Color.jpg').mean(-1))
tone /= tone.std()
slope = lines(read('Metal009_1K-JPG_NormalGL.jpg')[..., 1] * 2 - 1)
slope /= slope.std()
h, w = tone.shape
rgba = np.ones((h, w, 4), np.float32)
rgba[..., :3] = np.clip(.92 + .019 * np.clip(tone, -3, 3), 0, 1)[..., None]
save(rgba, 'brush', 78)
n = np.stack([np.zeros_like(slope), np.clip(slope, -3, 3) * .055, np.ones_like(slope)], -1)
n /= np.linalg.norm(n, axis=-1, keepdims=True)
rgba[..., :3] = n * .5 + .5
save(rgba, 'relief', 80)
print('[synth01] brush', w, h, flush=True)
