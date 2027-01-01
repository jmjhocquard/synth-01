"""The board map: solder mask, routed traces, pads and component swatches, drawn from the real control positions."""
import bpy
import numpy as np

from . import atlas, private
from .materials import TEX
from .spec import *

SW = dict(chip=(.055, .055, .06), tin=(.60, .60, .58), pot=(.16, .19, .21), jack=(.09, .10, .10), blue=(.14, .22, .28), film=(.62, .30, .12),
          ceramic=(.55, .47, .36), copper=(.40, .22, .13), connector=(.80, .77, .68), ribbon=(.50, .50, .48), carbon=(.08, .08, .085),
          white=(.80, .78, .72), orange=(.78, .30, .08), black=(.045, .047, .05), gold=(.75, .58, .30), green=(.20, .30, .22))
_rgb = lambda h: tuple(int(h[i:i + 2], 16) / 255 for i in (0, 2, 4))
SW |= dict(audio=_rgb(F['Yellow']), cv=_rgb(F['BlueLight']), pitch=_rgb(F['GreenLight']), gate=_rgb(F['InkLight']))      # collars and the line of the sound
SW |= {k + '-': tuple(.45 * a + .55 * b for a, b in zip(SW[k], _rgb(F['Graphite']))) for k in ('audio', 'cv', 'pitch', 'gate')}      # wires printed on the bay: there, but behind everything else
MASK = np.array((.125, .190, .180))        # dark solder mask, sRGB
TRACE = np.array((.215, .310, .290))
PAD = np.array((.70, .60, .40))
SILK = np.array((.78, .78, .72))


class Canvas:
    def __init__(self, w, h):
        self.a = np.empty((h, w, 3), np.float32)
        self.a[:] = MASK
        self.h, self.w = h, w

    def _blend(self, x0, x1, y0, y1, sdf, col):
        x0, x1 = max(int(x0), 0), min(int(x1) + 1, self.w)
        y0, y1 = max(int(y0), 0), min(int(y1) + 1, self.h)
        if x0 >= x1 or y0 >= y1:
            return
        yy, xx = np.mgrid[y0:y1, x0:x1] + .5
        k = np.clip(.5 - sdf(xx, yy), 0, 1)[..., None]
        self.a[y0:y1, x0:x1] = self.a[y0:y1, x0:x1] * (1 - k) + col * k

    def line(self, p, q, w, col):
        (ax, ay), (bx, by) = p, q
        dx, dy = bx - ax, by - ay
        L = dx * dx + dy * dy + 1e-9
        def sdf(x, y):
            t = np.clip(((x - ax) * dx + (y - ay) * dy) / L, 0, 1)
            return np.hypot(x - ax - t * dx, y - ay - t * dy) - w / 2
        m = w + 2
        self._blend(min(ax, bx) - m, max(ax, bx) + m, min(ay, by) - m, max(ay, by) + m, sdf, col)

    def dot(self, x, y, r, col):
        self._blend(x - r - 2, x + r + 2, y - r - 2, y + r + 2, lambda a, b: np.hypot(a - x, b - y) - r, col)

    def frame(self, x0, y0, x1, y1, w, col):
        for p, q in (((x0, y0), (x1, y0)), ((x1, y0), (x1, y1)), ((x1, y1), (x0, y1)), ((x0, y1), (x0, y0))):
            self.line(p, q, w, col)


def _route(c, a, b, w, col, m):
    """Octilinear trace: straight, 45 degrees, straight."""
    (ax, ay), (bx, by) = a, b
    dx, dy = bx - ax, by - ay
    d = min(abs(dx), abs(dy))
    sx, sy = np.sign(dx), np.sign(dy)
    if abs(dy) >= abs(dx):
        s = (abs(dy) - d) / 2
        pts = [a, (ax, ay + sy * s), (bx, ay + sy * (s + d)), b]
    else:
        s = (abs(dx) - d) / 2
        pts = [a, (ax + sx * s, ay), (ax + sx * (s + d), by), b]
    for p, q in zip(pts, pts[1:]):
        c.line(m(*p), m(*q), w, col)


def draw_pcb():
    s = atlas._S
    c = Canvas(atlas.PCB_W, atlas.PCB_H)
    main = lambda x, y: ((3 + x) * s, (3 + y) * s)          # board mm -> px (rows run upward like UVs)
    deck = lambda x, y: ((3 + x) * s, (atlas.DECKB_V + y) * s)
    rng = np.random.default_rng(1)
    B = lambda p: (p['x'] - 3, p['y'] - BOARD_Y)                  # panel mm -> board mm
    # horizontal buses under each title band
    X, Y = atlas.MAIN
    for y0 in ROWS:
        for i in range(7):
            y = y0 + TITLE_Y - 7 + i * .95 - 3
            c.line(main(4, y), main(X - 4, y), 1.5, TRACE)
    for m in MODULES:
        bus = m['y'] + TITLE_Y - 7 - 3
        nodes = [B(p) for p in m['params']] + [B(p) for p in m['inputs'] + m['outputs']]
        for i, (x, y) in enumerate(nodes):
            for k in (-2.5, 0, 2.5):
                tx = min(max(x + k + rng.uniform(-6, 6), m['x'] + 2), m['x'] + m['w'] - 5)
                _route(c, (x + k, y - 6), (tx, bus + (i % 7) * .95), 1.7, TRACE, main)
        for x, y in nodes:
            for k in (-2.5, 0, 2.5):
                c.dot(*main(x + k, y - 7.0), 3.4, PAD)
                c.dot(*main(x + k, y - 7.0), 1.3, MASK * .5)
        x0, y0 = m['x'] - 2.2, m['y'] - 2.2
        c.frame(*main(x0, y0), *main(x0 + m['w'] - 1.6, y0 + m['h'] - 1.6), 1.1, SILK * .62)
    cx, cy = SCREEN_C[0] - 3, SCREEN_C[1] - BOARD_Y
    for i in range(26):                                     # memory bus fan-out
        o = (i - 12.5) * .9
        _route(c, (cx - 8, cy + 2 + o * .8), (cx + 2 + abs(o) * .4, cy + 2 + o * 1.4), 1.3, TRACE, main)
        _route(c, (cx - 32, cy + 2 + o * .8), (cx - 46, cy + o * 1.2), 1.3, TRACE, main)
    c.frame(*main(cx - 34, cy - 12), *main(cx - 6, cy + 16), 1.2, SILK * .7)
    for x, y in rng.uniform((4, 4), (X - 4, Y - 4), (480, 2)):  # vias
        c.dot(*main(x, y), 1.9, PAD * .8)
        c.dot(*main(x, y), .8, MASK * .5)
    # deck boards share the upper band
    for i in range(12):
        y = 5 + i * 1.1
        c.line(deck(4, y), deck(X - 4, y), 1.5, TRACE)
    for i in range(int((X - 12) / 7.85)):
        x = 8 + i * 7.85
        _route(c, (x, 18 + (i % 2) * 10), (x + rng.uniform(-5, 5), 5 + (i % 12) * 1.1), 1.6, TRACE, deck)
        c.dot(*deck(x, 18 + (i % 2) * 10), 3.2, PAD)
        _route(c, (x, 18 + (i % 2) * 10), (x + 3.9, 46), 1.4, TRACE, deck)
    n = len(atlas.SWATCHES)
    for i, name in enumerate(atlas.SWATCHES):
        c.a[atlas.PCB_H - 20:, i * c.w // n:(i + 1) * c.w // n] = SW[name]
    rgba = np.ones((c.h, c.w, 4), np.float32)
    rgba[..., :3] = c.a
    return save(rgba, 'pcb', 84)


PAINT_MM, PAINT_PX = 24.0, 256       # one tile of the paint grain


def draw_paint(tiles):
    """Tileable normal map of fine powder-coat grain: band-passed noise, built in the frequency domain so it wraps."""
    n = PAINT_PX
    f = np.hypot(*np.meshgrid(np.fft.fftfreq(n) * n, np.fft.fftfreq(n) * n)) / PAINT_MM         # cycles per mm
    band = np.exp(-((np.log(np.maximum(f, 1e-6)) - np.log(2.6)) / .38) ** 2)
    h = np.fft.ifft2(np.fft.fft2(np.random.default_rng(7).normal(size=(n, n))) * band).real
    h /= h.std()
    dx, dy = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / 2, (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / 2
    # undersides all sit on one point of the chart, where the grain has no direction: keep that point flat
    yy, xx = np.mgrid[0:n, 0:n] + .5
    u, w = ((c * tiles % 1) * n for c in atlas.OPEN)
    far = np.hypot((xx - u + n / 2) % n - n / 2, (yy - w + n / 2) % n - n / 2)
    k = np.clip((far - 4) / 4, 0, 1) * .3
    v = np.stack([-dx * k, -dy * k, np.ones_like(h)], -1)
    v /= np.linalg.norm(v, axis=-1, keepdims=True)
    rgba = np.ones((n, n, 4), np.float32)
    rgba[..., :3] = v * .5 + .5
    img = save(rgba, 'paint', 82)
    img.colorspace_settings.name = 'Non-Color'
    return img


def save(rgba, name, quality):
    """Write an sRGB or data image as WebP and load it back as the material texture."""
    TEX.mkdir(parents=True, exist_ok=True)
    h, w = rgba.shape[:2]
    img = bpy.data.images.new(name, w, h, alpha=False)
    img.pixels.foreach_set(rgba.ravel())
    path = str(TEX / f'{name}.webp')
    img.filepath_raw, img.file_format = path, 'WEBP'
    img.save(filepath=path, quality=quality)
    private.strip(TEX / f'{name}.webp')
    bpy.data.images.remove(img)
    return bpy.data.images.load(path)
