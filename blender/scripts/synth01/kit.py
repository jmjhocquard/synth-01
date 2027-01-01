"""Mesh kit: explicit bevelled geometry with area-weighted corner normals. Authoring units are millimetres."""
from math import atan2, cos, hypot, pi, sin, tan

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.geometry import delaunay_2d_cdt

MM = 0.001
STACK = .008            # mm between overlapping ink strokes
SMOOTH = cos(52 * pi / 180)


def ink(cap, kind='label'):
    """Print carries in its UVs how the browser draws it from far: the height of the letters, and what becomes of them when they get too small to
    be read (`print` in src/three/surface.ts): a label stays as a shade, a mark goes, a wire is faint from near as well."""
    return min(cap / 16, 1), {'mark': 0.0, 'wire': .25, 'label': .5, 'full': 1.0}[kind]


FULL = ink(16, 'full')


# --- 2D ---------------------------------------------------------------------
def circle(r, n=24, cx=0.0, cy=0.0, a0=0.0):
    return [(cx + r * cos(a0 + 2 * pi * i / n), cy + r * sin(a0 + 2 * pi * i / n)) for i in range(n)]


def fillet(points, radii, seg=5):
    """Round the corners of a counter-clockwise polygon. radii: one value or one per point."""
    n = len(points)
    if not hasattr(radii, '__len__'):
        radii = [radii] * n
    out = []
    for i, r in enumerate(radii):
        p, a, b = Vector(points[i]), Vector(points[i - 1]), Vector(points[(i + 1) % n])
        if r <= 0:
            out.append(tuple(p))
            continue
        u, v = (a - p).normalized(), (b - p).normalized()
        half = u.angle(v) / 2
        t = r / tan(half)
        c = p + (u + v).normalized() * (r / sin(half))
        s, e = p + u * t - c, p + v * t - c
        a0, a1 = atan2(s.y, s.x), atan2(e.y, e.x)
        d = (a1 - a0 + pi) % (2 * pi) - pi
        out += [(c.x + r * cos(a0 + d * k / seg), c.y + r * sin(a0 + d * k / seg)) for k in range(seg + 1)]
    return out


def rrect(w, h, r=0.0, cx=0.0, cy=0.0, seg=4):
    p = [(cx - w / 2, cy - h / 2), (cx + w / 2, cy - h / 2), (cx + w / 2, cy + h / 2), (cx - w / 2, cy + h / 2)]
    return fillet(p, r, seg) if r else p


def offset(poly, d):
    """Inward offset of a CCW polygon; d is one distance or one per edge (edge i runs from point i)."""
    n = len(poly)
    ds = d if hasattr(d, '__len__') else [d] * n
    lines = []
    for i in range(n):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
        q = hypot(x1 - x0, y1 - y0) or 1e-12
        tx, ty = (x1 - x0) / q, (y1 - y0) / q
        lines.append((x0 - ty * ds[i], y0 + tx * ds[i], tx, ty))
    out = []
    for i in range(n):
        ax, ay, atx, aty = lines[i - 1]
        bx, by, btx, bty = lines[i]
        det = atx * bty - aty * btx
        if abs(det) < 1e-5:
            out.append((bx, by))
        else:
            s = ((bx - ax) * bty - (by - ay) * btx) / det
            out.append((ax + atx * s, ay + aty * s))
    return out


def inside(p, poly):
    x, y = p
    c = False
    j = len(poly) - 1
    for i in range(len(poly)):
        (xi, yi), (xj, yj) = poly[i], poly[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi:
            c = not c
        j = i
    return c


# --- builder ----------------------------------------------------------------
class Build:
    """Collects parts. Each part is welded and shaded on its own, then joined into one mesh."""

    def __init__(self, name):
        self.name = name
        self.v, self.f, self.m, self.n, self.uv = [], [], [], [], []

    def swatch(self, mats):
        """Draws the parts of these materials with the board map, in the colour of a swatch: small or hidden ones are not worth a draw call each."""
        self.uv = [[mats[m]] * len(f) if m in mats else u for f, m, u in zip(self.f, self.m, self.uv)]
        self.m = ['Pcb' if m in mats else m for m in self.m]
        return self

    def add(self, verts, faces, mat, xf=None, uv=None, flat=False):
        """uv: None (box projection), callable(point, normal) -> (u, v), or a constant (u, v)."""
        if uv is None and isinstance(mat, str) and mat.startswith('Ink'):
            uv = FULL
        key, remap, vs = {}, [], []
        for p in verts:
            q = tuple(p) if len(p) == 3 else (p[0], p[1], 0.0)
            k = (round(q[0], 4), round(q[1], 4), round(q[2], 4))
            if k not in key:
                key[k] = len(vs)
                vs.append(q)
            remap.append(key[k])
        fs = []
        for f in faces:
            g = []
            for i in f:
                j = remap[i]
                if not g or g[-1] != j:
                    g.append(j)
            if len(g) > 1 and g[0] == g[-1]:
                g.pop()
            if len(g) > 2:
                fs.append(g)
        if xf is not None:
            flip = xf.to_3x3().determinant() < 0
            vs = [tuple(xf @ Vector(p)) for p in vs]
            if flip:
                fs = [f[::-1] for f in fs]
        P = np.array(vs)
        nrm, area, fkeep = [], [], []
        for f in fs:
            q = P[f]
            c = np.cross(q[:-1] - q[0], q[1:] - q[0]).sum(0)   # Newell about the first corner
            a = np.linalg.norm(c)
            if a < 1e-9:
                continue
            fkeep.append(f)
            nrm.append(c / a)
            area.append(a / 2)
        fs = fkeep
        group = {}
        keys = []
        for f, n, a in zip(fs, nrm, area):
            k = (round(n[0], 2), round(n[1], 2), round(n[2], 2), round(float(n @ P[f[0]]), 1))
            keys.append(k)
            group[k] = group.get(k, 0) + a
        by_vert = {}
        for i, f in enumerate(fs):
            for j in f:
                by_vert.setdefault(j, []).append(i)
        base = len(self.v)
        mats = mat if isinstance(mat, list) else None
        kept = 0
        for i, f in enumerate(fs):
            n = nrm[i]
            corner = []
            for j in f:
                if flat:
                    corner.append(tuple(n))
                    continue
                near = {keys[k]: (group[keys[k]], k) for k in by_vert[j] if nrm[k] @ n > SMOOTH}
                a, k = max(near.values())
                if a > .6 * sum(q for q, _ in near.values()):      # a broad flat owns its rim: keep it dead flat
                    corner.append(tuple(nrm[k]))
                    continue
                s = sum(nrm[k] * a for a, k in near.values())
                corner.append(tuple(s / np.linalg.norm(s)))
            self.f.append([base + j for j in f])
            self.m.append(mats[i] if mats else mat)
            self.n.append(corner)
            if uv is None:
                ax = int(np.argmax(np.abs(n)))
                a, b = [(1, 2), (0, 2), (0, 1)][ax]
                self.uv.append([(vs[j][a], vs[j][b]) for j in f] + ['box'])
            elif callable(uv):
                self.uv.append([uv(vs[j], n) for j in f])
            else:
                self.uv.append([uv] * len(f))
            kept += 1
        self.v += vs
        return self

    # primitives -------------------------------------------------------------
    def loft(self, loops, mat, cap0=True, cap1=True, **kw):
        """Skin equal-length closed loops of 3D points; loops run CCW seen from the last loop's side."""
        n = len(loops[0])
        verts = [p for lp in loops for p in lp]
        faces = []
        for r in range(len(loops) - 1):
            a, b = r * n, (r + 1) * n
            faces += [(a + i, a + (i + 1) % n, b + (i + 1) % n, b + i) for i in range(n)]
        if cap0:
            faces.append(tuple(range(n))[::-1])
        if cap1:
            faces.append(tuple(range(len(verts) - n, len(verts))))
        return self.add(verts, faces, mat, **kw)

    def lathe(self, profile, mat, seg=24, cap0=False, cap1=False, wobble=None, **kw):
        """Revolve (r, z) points about Z. The outside faces out when the profile climbs."""
        loops = []
        for k, (r, z) in enumerate(profile):
            lp = []
            for i in range(seg):
                a = 2 * pi * i / seg
                q = r + (wobble(i, k) if wobble else 0)
                lp.append((q * cos(a), q * sin(a), z))
            loops.append(lp)
        return self.loft(loops, mat, cap0, cap1, **kw)

    def prism(self, poly, z0, z1, mat, r=0.0, seg=2, r0=0.0, bottom=True, top=True, **kw):
        """Extrude a CCW polygon with a rounded top rim of radius r and a chamfered bottom rim r0."""
        loops = []
        if r0:
            loops.append([(x, y, z0) for x, y in offset(poly, r0)])
            loops.append([(x, y, z0 + r0) for x, y in poly])
        else:
            loops.append([(x, y, z0) for x, y in poly])
        if r:
            for k in range(seg + 1):
                a = pi / 2 * k / seg
                o = offset(poly, r * (1 - cos(a))) if k else poly
                loops.append([(x, y, z1 - r + r * sin(a)) for x, y in o])
        else:
            loops.append([(x, y, z1) for x, y in poly])
        return self.loft(loops, mat, bottom, top, **kw)

    def face(self, outer, inner, z, mat, **kw):
        """A level face between two outlines."""
        pts = [Vector(p) for p in outer + inner]
        n, m = len(outer), len(inner)
        edges = [(i, (i + 1) % n) for i in range(n)] + [(n + i, n + (i + 1) % m) for i in range(m)]
        vs, _, fs, src, *_ = delaunay_2d_cdt(pts, edges, [], 0, 1e-5)
        exact = outer + inner
        v = [(*(exact[s[0]] if s else tuple(p)), z) for p, s in zip(vs, src)]
        out = []
        for f in fs:
            c = (sum(v[i][0] for i in f) / 3, sum(v[i][1] for i in f) / 3)
            a = (v[f[1]][0] - v[f[0]][0]) * (v[f[2]][1] - v[f[0]][1]) - (v[f[2]][0] - v[f[0]][0]) * (v[f[1]][1] - v[f[0]][1])
            if abs(a) > 1e-7 and inside(c, outer) and not inside(c, inner):
                out.append(tuple(f) if a > 0 else tuple(f)[::-1])
        return self.add(v, out, mat, **kw)

    def box(self, x0, y0, z0, x1, y1, z1, mat, r=0.0, rc=0.0, **kw):
        kw.setdefault('seg', 1)
        w, h = x1 - x0, y1 - y0
        return self.prism(rrect(w, h, rc, (x0 + x1) / 2, (y0 + y1) / 2, 2), z0, z1, mat, r=r, **kw)

    def tube(self, path, r, mat, seg=8, caps=True, **kw):
        P = [Vector(p) for p in path]
        t = (P[1] - P[0]).normalized()
        u = t.orthogonal().normalized()
        loops = []
        for i, p in enumerate(P):
            t2 = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            u = (t.rotation_difference(t2) @ u)
            u = (u - t2 * u.dot(t2)).normalized()
            t = t2
            w = t.cross(u)
            loops.append([tuple(p + (u * cos(2 * pi * k / seg) + w * sin(2 * pi * k / seg)) * r) for k in range(seg)])
        return self.loft(loops, mat, caps, caps, **kw)

    def ribbon(self, line, w, z, mat, xf=None, caps=5, uv=None):
        from .font import ribbon
        v, f, level = ribbon(line, w, caps)
        return self.add([(x, y, z + STACK * k) for (x, y), k in zip(v, level)], f, mat, xf=xf, flat=True, uv=uv)

    def lettering(self, lines, w, z, mat, xf=None, uv=None):
        """One text. Strokes that cross are stacked, so no two ink faces share a plane."""
        from .font import ribbon
        k = 0
        for line in lines:
            self.ribbon(line, w, z + STACK * (k % 12), mat, xf, uv=uv)
            k += ribbon(line, w)[2][-1] + 1
        return self

    def text(self, s, cap, z, mat, x=0.0, y=0.0, anchor='c', track=0.0, weight=.13, xf=None):
        from .font import strokes
        return self.lettering(strokes(s, cap, x, y, anchor, track, weight), cap * weight, z, mat, xf)

    def plate(self, outer, holes, mat, t=2.5, rim=.5, rim_seg=2, regions=(), xf=None, uv=None, back=True, edge_mat=None):
        """Flat sheet, top at z=0, with rounded rims.

        outer: CCW polygon, or (polygon, rims) with a rim radius per edge. holes: [(CCW polygon, rim, depth|None)].
        regions: [(polygon, material)] flush fields in another finish.
        """
        poly, rims = outer if isinstance(outer, tuple) else (outer, [rim] * len(outer))
        top_outer = offset(poly, rims)
        loops = [top_outer] + [offset(h, -r) for h, r, _ in holes]
        pts, edges = [], []
        for lp in loops + [r for r, _ in regions]:
            b = len(pts)
            pts += [Vector(p) for p in lp]
            edges += [(b + i, b + (i + 1) % len(lp)) for i in range(len(lp))]
        vs, _, fs, src, *_ = delaunay_2d_cdt(pts, edges, [], 0, 1e-5)
        boxes = [(min(p[0] for p in h), min(p[1] for p in h), max(p[0] for p in h), max(p[1] for p in h), h) for h in loops[1:]]
        exact = [p for lp in loops + [r for r, _ in regions] for p in lp]
        verts = [(*exact[s[0]], 0.0) if s else (v.x, v.y, 0.0) for v, s in zip(vs, src)]   # undo float32 rounding
        faces, mats = [], []
        for f in fs:
            cx, cy = sum(vs[i].x for i in f) / 3, sum(vs[i].y for i in f) / 3
            a = (vs[f[1]].x - vs[f[0]].x) * (vs[f[2]].y - vs[f[0]].y) - (vs[f[2]].x - vs[f[0]].x) * (vs[f[1]].y - vs[f[0]].y)
            if abs(a) < 1e-7 or not inside((cx, cy), top_outer):
                continue
            if any(x0 < cx < x1 and y0 < cy < y1 and inside((cx, cy), h) for x0, y0, x1, y1, h in boxes):
                continue
            faces.append(tuple(f) if a > 0 else tuple(f)[::-1])
            mats.append(next((m for r, m in regions if inside((cx, cy), r)), mat))
        nt = len(faces)

        def wall(loop_fn, base_poly, z_end, inner, m):
            lps = []
            for k in range(rim_seg + 1):
                a = pi / 2 * k / rim_seg
                lps.append(loop_fn(k, 1 - sin(a), 1 - cos(a)))
            lps.append([(x, y, z_end) for x, y in base_poly])
            n = len(base_poly)
            b = len(verts)
            for lp in lps:
                verts.extend(lp)
            for r in range(len(lps) - 1):
                for i in range(n):
                    j = (i + 1) % n
                    q = (b + r * n + i, b + r * n + j, b + (r + 1) * n + j, b + (r + 1) * n + i)
                    faces.append(q if inner else q[::-1])
                    mats.append(m)
            return lps[-1]

        wall(lambda k, o, d: [(x, y, -max(rims) * d) for x, y in offset(poly, [q * o for q in rims])], poly, -t, False, edge_mat or mat)
        for h, r, depth in holes:
            c = (sum(p[0] for p in h) / len(h), sum(p[1] for p in h) / len(h))
            m = next((m for g, m in regions if inside(c, g)), mat)
            wall(lambda k, o, d, h=h, r=r: [(x, y, -r * d) for x, y in offset(h, -r * o)], h, -(depth or t), True, m)
        if back:
            # underside: same triangulation flipped, inner loops approximated by the top ones
            b = len(verts)
            verts += [(v[0], v[1], -t) for v in verts[:len(vs)]]
            for f in faces[:nt]:
                faces.append(tuple(b + i for i in f[::-1]))
                mats.append(edge_mat or mat)
        return self._add_multi(verts, faces, mats, xf, uv)

    def _add_multi(self, verts, faces, mats, xf, uv):
        """add() with one material per face, robust to faces dropped while welding."""
        b0 = len(self.f)
        P = np.array(verts)
        good, gm = [], []
        for f, m in zip(faces, mats):
            q = np.round(P[list(f)], 4)
            c = np.cross(q[:-1] - q[0], q[1:] - q[0]).sum(0)
            if np.linalg.norm(c) >= 1e-6:
                good.append(f)
                gm.append(m)
        self.add(verts, good, 'tmp', xf=xf, uv=uv)
        if len(self.f) - b0 != len(good):
            raise RuntimeError(f'{self.name}: welding changed the face count {len(good)} -> {len(self.f) - b0}')
        self.m[b0:] = gm
        return self

    # output -----------------------------------------------------------------
    def tris(self):
        return sum(len(f) - 2 for f in self.f)

    def mesh(self):
        me = bpy.data.meshes.new(self.name)
        me.from_pydata([(x * MM, y * MM, z * MM) for x, y, z in self.v], [], self.f)
        names = list(dict.fromkeys(self.m))
        for n in names:
            me.materials.append(bpy.data.materials[n])
        idx = {n: i for i, n in enumerate(names)}
        me.polygons.foreach_set('material_index', [idx[m] for m in self.m])
        me.polygons.foreach_set('use_smooth', [True] * len(self.f))
        box = [u for face in self.uv if face and face[-1] == 'box' for u in face[:-1]]
        lay = me.uv_layers.new(name='UVMap')
        flat = []
        if box:
            a = np.array(box)
            lo, span = a.min(0), max((a.max(0) - a.min(0)).max(), 1e-6)
        for face in self.uv:
            if face and face[-1] == 'box':
                flat += [c for u in face[:-1] for c in ((u[0] - lo[0]) / span, (u[1] - lo[1]) / span)]
            else:
                flat += [c for u in face for c in u]
        lay.data.foreach_set('uv', flat)
        me.normals_split_custom_set([n for face in self.n for n in face])
        me.validate()
        if len(me.polygons) != len(self.f):
            raise ValueError(f'{len(self.f) - len(me.polygons)} faces dropped: two faces share the same vertices')
        me.update()
        return me


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def R(deg, axis):
    return Matrix.Rotation(deg * pi / 180, 4, axis)
