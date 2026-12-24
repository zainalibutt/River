"""The coaches of the night train: two of them, one with its lamps lit and one with the game's own room inside.

Run in Blender's background mode. Everything is made here in the space of the finished file: metres, x along the
train, y up, z out towards the camera. Writes coach.glb, to be packed afterwards with pack.mjs.
"""

from __future__ import annotations

import math
import os
import sys

import bmesh
import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from glb import Glb, weld  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(ROOT, "apps", "web", "public", "assets", "stylised", "train", "coach.glb")

BAY, SILL, HEAD, SKIN = 2.05, 0.98, 1.98, 2.625
HALF = 6.85
PIERS = [-5.125, -3.075, -1.025, 1.025, 3.075, 5.125]
EAVES, CROWN, REACH = 2.965, 3.75, 2.75


def lin(h):
    c = np.array([int(h[i : i + 2], 16) / 255 for i in (0, 2, 4)])
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


# What a part is painted, how it shines, and what light it has of its own.
def paint(h, gloss=0.0, glow=0.0):
    return (lin(h), gloss, glow)


IRON = paint("36425a", 0.8)
DARK = paint("252d3f", 0.35)
STEEL = paint("76839a", 1.5)
OXBLOOD = paint("7c1a2d", 0.5)
DEEP = paint("641426", 0.5)
GOLD = paint("b98c4a", 1.5)
OLD = paint("8c6a3a", 1.3)
SNOW = paint("dfe9f5", 0.0)
ICE = paint("a9c4dc", 1.0)
RUBY = paint("ff1c24", 0.5, 2.5)
AMBER = paint("ffb04e", 0.0, 1.2)
CLOTH = paint("7a1420", 0.0, 0.0)


# ---------------------------------------------------------------- triangles, each corner with all it needs
class Soup:
    def __init__(self, pos, nor, col, fin):
        self.pos, self.nor, self.col, self.fin = pos, nor, col, fin

    def __len__(self):
        return len(self.pos)

    def turn(self, m):
        m = np.asarray(m, float)
        pos = self.pos @ m.T
        nor = self.nor @ np.linalg.inv(m)
        nor /= np.linalg.norm(nor, axis=2, keepdims=True) + 1e-12
        col, fin = self.col, self.fin
        if np.linalg.det(m) < 0:
            pos, nor, col, fin = pos[:, ::-1], nor[:, ::-1], col[:, ::-1], fin[:, ::-1]
        return Soup(pos, nor, col, fin)

    def at(self, x=0.0, y=0.0, z=0.0):
        return Soup(self.pos + np.array([x, y, z]), self.nor, self.col, self.fin)

    def scale(self, x=1.0, y=1.0, z=1.0):
        return self.turn(np.diag([x, y, z]))

    def rx(self, a):
        c, s = math.cos(a), math.sin(a)
        return self.turn([[1, 0, 0], [0, c, -s], [0, s, c]])

    def ry(self, a):
        c, s = math.cos(a), math.sin(a)
        return self.turn([[c, 0, s], [0, 1, 0], [-s, 0, c]])

    def rz(self, a):
        c, s = math.cos(a), math.sin(a)
        return self.turn([[c, -s, 0], [s, c, 0], [0, 0, 1]])

    def keep(self, which):
        return Soup(self.pos[which], self.nor[which], self.col[which], self.fin[which])

    def painted(self, of):
        """A fresh coat, for the triangles as they stand."""
        col = np.broadcast_to(np.asarray(of[0], float), self.pos.shape).copy()
        fin = np.empty((len(self), 3, 2))
        fin[..., 0], fin[..., 1] = of[1], of[2]
        return Soup(self.pos, self.nor, col, fin)


def join(parts):
    parts = [p for p in parts if p is not None and len(p)]
    return Soup(*(np.concatenate([getattr(p, k) for p in parts]) for k in ("pos", "nor", "col", "fin")))


def make(verts, faces, of, angle=40.0):
    """Faces to painted triangles. Normals lean to the bigger faces, so a bevel shades round and a flat stays flat."""
    verts = np.asarray(verts, float)
    key = np.round(verts, 5) + 0.0
    _, first, back = np.unique(key, axis=0, return_index=True, return_inverse=True)
    verts, back = verts[first], back.ravel()
    if isinstance(faces, np.ndarray):
        tri = back[faces]
        if tri.shape[1] == 4:
            tri = np.concatenate([tri[:, [0, 1, 2]], tri[:, [0, 2, 3]]])
    else:
        tri = np.array([[back[f[0]], back[f[i]], back[f[i + 1]]] for f in faces for i in range(1, len(f) - 1)])
    tri = tri[(tri[:, 0] != tri[:, 1]) & (tri[:, 1] != tri[:, 2]) & (tri[:, 0] != tri[:, 2])]
    pos = verts[tri]
    area = np.cross(pos[:, 1] - pos[:, 0], pos[:, 2] - pos[:, 0])
    size = np.linalg.norm(area, axis=1)
    good = size > 1e-10
    tri, pos, area, size = tri[good], pos[good], area[good], size[good]
    unit = area / size[:, None]
    corner = tri.ravel()
    face = np.repeat(np.arange(len(tri)), 3)
    order = np.argsort(corner, kind="stable")
    sums = np.zeros((len(corner), 3))
    ids, start, count = np.unique(corner[order], return_index=True, return_counts=True)
    limit = math.cos(math.radians(angle))
    for k in np.unique(count):
        at = order[start[count == k][:, None] + np.arange(k)]
        u, a = unit[face[at]], area[face[at]]
        near = np.einsum("nik,njk->nij", u, u) > limit
        sums[at] = np.einsum("nij,njk->nik", near, a)
    nor = sums / (np.linalg.norm(sums, axis=1, keepdims=True) + 1e-15)
    return Soup(pos, nor.reshape(-1, 3, 3), None, None).painted(of)


def grid(points, of, angle=60.0, loop_u=False, loop_v=False, flip=False):
    """A sheet over points[u][v]."""
    points = np.asarray(points, float)
    nu, nv = points.shape[:2]
    i, j = np.meshgrid(np.arange(nu if loop_u else nu - 1), np.arange(nv if loop_v else nv - 1), indexing="ij")
    i, j = i.ravel(), j.ravel()
    i1, j1 = (i + 1) % nu, (j + 1) % nv
    f = np.stack([i * nv + j, i1 * nv + j, i1 * nv + j1, i * nv + j1], 1)
    if flip:
        f = f[:, ::-1]
    return make(points.reshape(-1, 3), f, of, angle)


def refine(soup, long, times=4):
    """Cuts long triangles, so that shade held at the corners has corners to be held at."""
    for _ in range(times):
        pos = soup.pos
        side = np.linalg.norm(pos[:, [1, 2, 0]] - pos, axis=2)
        # An edge is cut or not by its own length alone, so neighbours agree.
        cut = side > long
        if not cut.any():
            break
        out = {k: [] for k in ("pos", "nor", "col", "fin")}
        n = cut.sum(1)
        for k in out:
            a = getattr(soup, k)
            out[k].append(a[n == 0])
        for case in (1, 2, 3):
            pick = np.flatnonzero(n == case)
            if not len(pick):
                continue
            lead = np.argmax(cut[pick], 1) if case == 1 else np.argmin(cut[pick], 1) if case == 2 else np.zeros(len(pick), int)
            turn = (lead[:, None] + np.arange(3)) % 3
            for k in out:
                a = getattr(soup, k)[pick[:, None], turn]
                m = (a + a[:, [1, 2, 0]]) / 2
                if k == "nor":
                    m /= np.linalg.norm(m, axis=2, keepdims=True) + 1e-12
                A, B, C, ab, bc, ca = a[:, 0], a[:, 1], a[:, 2], m[:, 0], m[:, 1], m[:, 2]
                made = {1: [(A, ab, C), (ab, B, C)], 2: [(A, B, bc), (A, bc, ca), (ca, bc, C)], 3: [(A, ab, ca), (ab, B, bc), (ca, bc, C), (ab, bc, ca)]}[case]
                out[k] += [np.stack(t, 1) for t in made]
        soup = Soup(*(np.concatenate(out[k]) for k in ("pos", "nor", "col", "fin")))
    return soup


# ---------------------------------------------------------------- shapes
def box(w, h, d, x, y, z, of, b=0.008):
    half = np.array([w, h, d]) / 2
    b = min(b, half.min() * 0.6)
    ids, verts = {}, []
    for s in np.ndindex(2, 2, 2):
        for a in range(3):
            sign = np.array(s) * 2 - 1
            size = half - b
            size[a] = half[a]
            ids[s, a] = len(verts)
            verts.append(sign * size)
    faces = []
    for a in range(3):
        u, v = (a + 1) % 3, (a + 2) % 3
        for s in (0, 1):
            ring = []
            for p, q in ((0, 0), (1, 0), (1, 1), (0, 1)):
                c = [0, 0, 0]
                c[a], c[u], c[v] = s, p, q
                ring.append(ids[tuple(c), a])
            faces.append(ring)
        for p, q in ((0, 0), (1, 0), (1, 1), (0, 1)):
            c0, c1 = [0, 0, 0], [0, 0, 0]
            c0[u] = c1[u] = p
            c0[v] = c1[v] = q
            c1[a] = 1
            c0, c1 = tuple(c0), tuple(c1)
            faces.append([ids[c0, u], ids[c1, u], ids[c1, v], ids[c0, v]])
    for s in np.ndindex(2, 2, 2):
        faces.append([ids[s, 0], ids[s, 1], ids[s, 2]])
    verts = np.array(verts)
    out = []
    for f in faces:
        c = verts[f]
        n = np.cross(c[1] - c[0], c[2] - c[0])
        out.append(f if n @ c.mean(0) > 0 else f[::-1])
    return make(verts + [x, y, z], out, of, 66)


def lathe(profile, of, sides=16, angle=40.0, phase=0.0):
    """Turned about the upright axis. The profile runs from the bottom to the top."""
    t = np.arange(sides) / sides * 2 * math.pi + phase
    ring = np.stack([np.cos(t), np.zeros(sides), -np.sin(t)], 1)
    r = np.array(profile, float)
    points = ring[None] * np.maximum(r[:, 0], 0)[:, None, None]
    points[..., 1] = r[:, 1][:, None]
    return grid(points, of, angle, loop_v=True, flip=True)


def ball(r, of, sides=12, rings=7):
    t = np.linspace(-math.pi / 2, math.pi / 2, rings)
    return lathe(np.stack([np.cos(t) * r, np.sin(t) * r], 1), of, sides, 80)


def rivet(r, of, sides=8):
    """A domed head standing out along z."""
    return lathe([(r, 0), (r * 0.68, r * 0.58), (0, r * 0.8)], of, sides, 80).rx(math.pi / 2)


def screw(r, of):
    """A slotted head, let into its washer."""
    rim = lathe([(r * 1.35, 0), (r * 1.3, r * 0.22), (r * 1.05, r * 0.26), (r, r * 0.45), (r * 0.8, r * 0.62), (0, r * 0.68)], of, 14, 35).rx(math.pi / 2)
    return join([rim, box(r * 1.5, r * 0.26, r * 0.05, 0, 0, r * 0.69, paint("120d08"), 0.0002).rz(0.5)])


def sweep(path, profile, of, closed=False, angle=35.0, hoop=False, caps=True):
    """A moulding carried along a line in the plane of the wall. Profile: how far to the left of the way, and how far out."""
    path, profile = np.asarray(path, float), np.asarray(profile, float)
    if closed:
        ahead, behind = np.roll(path, -1, 0) - path, path - np.roll(path, 1, 0)
    else:
        step = np.diff(path, axis=0)
        ahead, behind = np.vstack([step, step[-1:]]), np.vstack([step[:1], step])
    ahead = ahead / np.linalg.norm(ahead, axis=1, keepdims=True)
    behind = behind / np.linalg.norm(behind, axis=1, keepdims=True)
    left = lambda d: np.stack([-d[:, 1], d[:, 0]], 1)
    mid = left(ahead) + left(behind)
    mid /= np.linalg.norm(mid, axis=1, keepdims=True)
    mid /= np.maximum((mid * left(ahead)).sum(1), 0.45)[:, None]
    points = np.zeros((len(path), len(profile), 3))
    points[..., :2] = path[:, None] + mid[:, None] * profile[None, :, :1]
    points[..., 2] = profile[None, :, 1]
    parts = [grid(points, of, angle, loop_u=closed, loop_v=hoop, flip=False)]
    if caps and not closed and len(profile) > 2:
        parts += [make(points[0], [list(range(len(profile)))[::1]], of), make(points[-1], [list(range(len(profile)))[::-1]], of)]
    return join(parts)


def tube(path, r, of, sides=8, ends=True, closed=False, flat=1.0):
    """A bar along a line in space; r may change on the way."""
    path = np.asarray(path, float)
    n = len(path)
    r = np.broadcast_to(np.asarray(r, float), (n,))
    along = np.roll(path, -1, 0) - np.roll(path, 1, 0) if closed else np.gradient(path, axis=0)
    along /= np.linalg.norm(along, axis=1, keepdims=True) + 1e-12
    side = np.cross(along[0], [0.0, 0, 1] if abs(along[0][2]) < 0.9 else [1.0, 0, 0])
    side /= np.linalg.norm(side)
    points = []
    t = np.arange(sides) / sides * 2 * math.pi + math.pi / sides
    for i in range(n):
        side = side - along[i] * (side @ along[i])
        side /= np.linalg.norm(side)
        up = np.cross(along[i], side)
        points.append(path[i] + r[i] * (np.cos(t)[:, None] * side + np.sin(t)[:, None] * up * flat))
    points = np.array(points)
    parts = [grid(points, of, 62 if sides > 5 else 100, loop_u=closed, loop_v=True, flip=True)]
    if ends and not closed:
        parts += [make(points[0], [list(range(sides))[::-1]], of), make(points[-1], [list(range(sides))], of)]
    return join(parts)


def plate(loops, front, back, of, bevel=0.01, long=0.0, angle=35.0):
    """A sheet with shaped holes: the first line is its edge, the others are cut from it. No back to it."""
    data = bpy.data.curves.new("plate", "CURVE")
    data.dimensions, data.fill_mode = "2D", "FRONT"
    data.extrude = (front - back) / 2
    data.bevel_depth, data.bevel_resolution, data.offset = bevel, 0, -bevel
    data.extrude = max((front - back) / 2 - bevel, 0.0005)
    for loop in loops:
        line = data.splines.new("POLY")
        line.points.add(len(loop) - 1)
        for p, (x, y) in zip(line.points, loop):
            p.co = (x, y, 0, 1)
        line.use_cyclic_u = True
    thing = bpy.data.objects.new("plate", data)
    bpy.context.collection.objects.link(thing)
    bpy.context.view_layer.update()
    mesh = bpy.data.meshes.new_from_object(thing.evaluated_get(bpy.context.evaluated_depsgraph_get()))
    n = len(mesh.vertices)
    verts = np.empty(n * 3)
    mesh.vertices.foreach_get("co", verts)
    verts = verts.reshape(-1, 3)
    faces = [list(p.vertices) for p in mesh.polygons]
    bpy.data.objects.remove(thing)
    bpy.data.curves.remove(data)
    bpy.data.meshes.remove(mesh)
    top = verts[:, 2].max()
    # The bevel behind is never seen.
    faces = [f for f in faces if verts[f, 2].max() > 0]
    soup = make(verts, faces, of, angle)
    # Face outward: the flat of the sheet must look along z.
    flat = np.abs(soup.nor[:, 0, 2]) > 0.99
    if flat.any() and soup.nor[flat][:, 0, 2].mean() < 0:
        soup = Soup(soup.pos[:, ::-1], -soup.nor[:, ::-1], soup.col, soup.fin)
    soup = soup.at(0, 0, front - top)
    return refine(soup, long, 5) if long else soup


# ---------------------------------------------------------------- lines of the pointed style
def bezier(*p, n=10):
    p = np.array(p, float)
    t = np.linspace(0, 1, n)[:, None]
    return (1 - t) ** 3 * p[0] + 3 * t * (1 - t) ** 2 * p[1] + 3 * t * t * (1 - t) * p[2] + t**3 * p[3]


def smooth(points, n=6, closed=False):
    """A round line through every point."""
    p = np.asarray(points, float)
    if closed:
        a, b, c, d = np.roll(p, 1, 0), p, np.roll(p, -1, 0), np.roll(p, -2, 0)
    else:
        e = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
        a, b, c, d = e[:-3], e[1:-2], e[2:-1], e[3:]
    t = np.arange(n)[:, None, None] / n
    out = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
    out = out.transpose(1, 0, 2).reshape(-1, p.shape[1])
    return out if closed else np.vstack([out, p[-1]])


def ogee(w, foot, top, n=8):
    """Half of the hood, from its foot on the right to its point: bowed out, then drawn up."""
    s = top - foot
    a = bezier((w, foot), (w * 0.97, foot + s * 0.42), (w * 0.62, foot + s * 0.56), (w * 0.36, foot + s * 0.655), n=n)
    b = bezier((w * 0.36, foot + s * 0.655), (w * 0.17, foot + s * 0.73), (w * 0.045, foot + s * 0.82), (0, top), n=n)
    return np.vstack([a, b[1:]])


def whole(half):
    """Right half of an arch to the whole of it, going round from the right foot."""
    return np.vstack([half, (half * [-1, 1])[::-1][1:]])


def lancet(x, w, low, spring, n=7, sharp=1.05):
    """A tall pointed light, anticlockwise from its lower left."""
    r = w * sharp
    centre = w / 2 - r
    end = math.acos(-centre / r)
    t = np.linspace(0, end, n)
    arc = np.stack([centre + r * np.cos(t), spring + r * np.sin(t)], 1)
    arc[-1, 0] = 0
    return np.vstack([[(-w / 2, low), (w / 2, low)], whole(arc)]) + [x, 0]


def panel(loop, z, of):
    """A flat piece in the shape of a line, with corners inside it for the shade to be held at."""
    loop = np.asarray(loop, float)
    loop = loop if area(loop) > 0 else loop[::-1]
    mid = (loop.min(0) + loop.max(0)) / 2
    rows = np.array([mid + (loop - mid) * k for k in (1.0, 0.82, 0.4, 0.0)])
    return grid(np.dstack([rows, np.full(rows.shape[:2], z)]), of, loop_v=True, flip=True)


def foils(x, y, r, lobes, n=7, phase=math.pi / 2, reach=0.52):
    """Quatrefoil, trefoil and so on, r from the middle to the tip of a leaf."""
    d, own = r * reach, r * (1 - reach)
    half = math.pi / lobes
    if d * math.sin(half) > own:
        own = d * math.sin(half) * 1.03
    rho = d * math.cos(half) + math.sqrt(own**2 - (d * math.sin(half)) ** 2)
    end = math.atan2(rho * math.sin(half), rho * math.cos(half) - d)
    out = []
    for k in range(lobes):
        a = phase + 2 * math.pi * k / lobes
        for t in np.linspace(-end, end, n)[:-1]:
            out.append((x + d * math.cos(a) + own * math.cos(a + t), y + d * math.sin(a) + own * math.sin(a + t)))
    return np.array(out)


def ring(x, y, r, n=24):
    t = np.arange(n) / n * 2 * math.pi
    return np.stack([x + r * np.cos(t), y + r * np.sin(t)], 1)


def noise(p, seed=0.0):
    """Soft lumps, about -1 to 1, at a scale of one."""
    p = np.asarray(p, float) + seed * 17.31
    i = np.floor(p)
    f = p - i
    f = f * f * (3 - 2 * f)
    total = 0
    for c in np.ndindex(*(2,) * p.shape[-1]):
        c = np.array(c)
        h = np.sin(((i + c) * np.array([127.1, 311.7, 74.7])[: p.shape[-1]]).sum(-1)) * 43758.5453
        total = total + (h - np.floor(h)) * np.prod(np.where(c == 1, f, 1 - f), axis=-1)
    return total * 2 - 1


# ---------------------------------------------------------------- ornament
def bead(r, n=5):
    """Half a round, as a moulding profile."""
    t = np.linspace(math.pi, 0, n)
    return np.stack([np.cos(t) * r, np.sin(t) * r], 1)


def crocket(size, of):
    """A curled leaf, leaning out along x."""
    path = smooth([(0, 0, 0), (0.55, 0.15, 0), (1.0, 0.55, 0), (0.95, 1.0, 0), (0.62, 1.02, 0)], 2) * size
    return tube(path, np.interp(np.linspace(0, 1, len(path)), [0, 0.5, 0.8, 1], [0.24, 0.17, 0.24, 0.02]) * size, of, 4, False)


def fleuron(size, of, sides=8):
    """The flower on the point of a hood or a spire. Stands on y = 0."""
    parts = [lathe(np.array([(0.10, 0), (0.09, 0.5), (0.2, 0.58), (0.2, 0.66), (0.09, 0.74), (0.13, 1.0), (0.26, 1.25), (0.2, 1.5), (0.07, 1.72), (0, 2.1)]) * size, of, sides, 50)]
    parts += [crocket(0.34 * size, of).at(0.08 * size, 0.62 * size, 0).ry(a) for a in (0, math.pi / 2, math.pi, -math.pi / 2)]
    return join(parts)


def pinnacle(w, high, of, tip, fine=True):
    """Square shaft, four little gables, a crocketed spire and its flower. Stands on y = 0."""
    body = high * 0.34
    q = math.pi / 4
    r = w / 2 * math.sqrt(2)
    parts = [lathe([(r * 1.18, 0), (r * 1.18, 0.02), (r, 0.035), (r, body), (r * 1.12, body + 0.008), (r * 1.12, body + 0.02), (r * 0.8, body + 0.035)], of, 4, 20, q)]
    parts.append(lathe([(r * 0.8, body + 0.03), (r * 0.10, high * 0.86), (r * 0.10, high * 0.88)], of, 4, 20, q))
    gable = plate([[(-w * 0.62, 0), (w * 0.62, 0), (0, w * 1.5)]], 0.012, -0.012, of, 0.004)
    for k in range(4):
        parts.append(gable.at(0, body - w * 0.1, w / 2 + 0.004).ry(k * math.pi / 2))
    if fine:
        for k in range(4):
            for i in range(3):
                t = 0.16 + i * 0.28
                at = r * (0.8 - 0.7 * t) * 0.97
                parts.append(crocket(w * (0.34 - 0.05 * i), of).at(at, body + 0.03 + (high * 0.86 - body - 0.03) * t, 0).ry(q + k * math.pi / 2))
        slot = plate([lancet(0, w * 0.42, body * 0.2, body * 0.62, 4)], 0.003, -0.003, tip, 0.001)
        parts += [slot.at(0, 0, w / 2 + 0.002).ry(a) for a in (0, math.pi / 2, -math.pi / 2)]
    parts.append(fleuron(w * 0.62, tip, 6).at(0, high * 0.86, 0))
    return join(parts)


def scroll(turns, r0, r1, n=26):
    """A line winding in from the origin."""
    t = np.linspace(0, 1, n)
    r = r0 + (r1 - r0) * t**0.8
    a = t * turns * 2 * math.pi
    p = np.stack([r * np.cos(a), r * np.sin(a), 0 * t], 1)
    return p - p[0]


def lantern(size, glass, of, tip):
    """Six-sided, glazed, with a pointed cap. Hangs from y = 0."""
    s = size
    parts = [lathe(np.array([(0.0, -2.62), (0.10, -2.5), (0.16, -2.42), (0.10, -2.34), (0.34, -2.24), (0.62, -2.18), (0.62, -2.08), (0.5, -2.04)]) * s, of, 6, 30)]
    parts.append(lathe(np.array([(0.46, -2.06), (0.56, -1.7), (0.60, -1.06), (0.5, -1.0)]) * s, glass, 6, 20))
    parts.append(lathe(np.array([(0.5, -1.02), (0.78, -1.0), (0.80, -0.92), (0.62, -0.84), (0.46, -0.66), (0.32, -0.42), (0.14, -0.28), (0.10, -0.16), (0.16, -0.1), (0.08, 0)]) * s, of, 6, 30))
    for k in range(6):
        a = k * math.pi / 3
        c, d = math.cos(a), -math.sin(a)
        parts.append(tube(np.array([(0.5 * c, -2.08, 0.5 * d), (0.60 * c, -1.7, 0.60 * d), (0.645 * c, -1.02, 0.645 * d)]) * s, 0.05 * s, tip, 5))
        parts.append(crocket(0.2 * s, tip).at(0.76 * s, -0.96 * s, 0).ry(a))
    return join(parts)


def snowcap(w, d, h, seed, nu=14, nv=6):
    """A pillow of snow lying on a ledge, middle at the origin."""
    u, v = np.meshgrid(np.linspace(-1, 1, nu), np.linspace(-1, 1, nv), indexing="ij")
    lie = np.maximum(1 - u**4, 0) ** 0.5 * np.maximum(1 - v**4, 0) ** 0.5
    lump = 0.75 + 0.35 * noise(np.stack([u * w * 7, v * 1.5], -1), seed)
    p = np.stack([u * w / 2, lie * h * lump, v * d / 2], -1)
    return grid(p, SNOW, 80, flip=True)


# ---------------------------------------------------------------- one side of the coach
def frame(x, w, hero):
    """The moulded frame round an opening. Nothing of it stands inside."""
    a, low, high = w / 2, SILL, HEAD
    loop = np.array([(x - a, low), (x - a, high), (x + a, high), (x + a, low)])
    n = 10 if hero else 5
    t = np.linspace(0, 1, n)
    hollow = np.stack([0.030 + 0.052 * t, 2.636 - 0.014 * np.sin(t * math.pi) + 0.052 * t**2], 1)
    roll = np.stack([0.097 - 0.013 * np.cos(np.linspace(0, math.pi, n)), 2.690 + 0.014 * np.sin(np.linspace(0, math.pi, n))], 1)
    parts = [
        sweep(loop, [(0, 2.622), (0, 2.640), (0.006, 2.647), (0.018, 2.647), (0.024, 2.640), (0.024, 2.630)], paint("c08f48", 1.5, 0.05), True, 30),
        sweep(loop, np.vstack([[(0.024, 2.632)], hollow, [(0.084, 2.690)]]), IRON, True, 40),
        sweep(loop, roll, GOLD, True, 60),
        sweep(loop, [(0.110, 2.690), (0.118, 2.684), (0.122, 2.660), (0.122, 2.60)], IRON, True, 30),
    ]
    head = screw(0.0085, OLD) if hero else rivet(0.009, OLD, 6)
    m = 0.046
    # The lamplight catches the inside of it, most on the inner edge.
    reveal = sweep(loop, [(0, 2.50), (0, 2.545), (0, 2.622)], paint("8a4424", 0.5, 0.2), True, 30)
    reveal.fin[..., 1] = 0.06 + 0.50 * ((2.622 - reveal.pos[..., 2]) / 0.122) ** 1.6
    parts.append(reveal)
    # Screws at the corners and the quarters; between them, close to, a run of small flowers.
    around = [(sx * (a + m), y) for sx in (-1, 1) for y in (low - m, low + 0.25, low + 0.75, high + m)]
    around += [(dx * w, y) for dx in (-0.25, 0.25) for y in (low - m, high + m)]
    for n_, (dx, y) in enumerate(around):
        parts.append(head.rz(n_ * 2.1).at(x + dx, y, 2.631))
    flower = [rivet(0.0062, GOLD, 6).at(0.0088 * math.cos(q), 0.0088 * math.sin(q), 0) for q in np.arange(4) * math.pi / 2]
    flower = join(flower + [rivet(0.0052, GOLD, 6).at(0, 0, 0.003)]) if hero else None
    run = [(dx, y) for dx in np.arange(-7, 8) * 0.1025 * w / 1.64 for y in (low - m, high + m) if hero] + [(sx * (a + m), low + q) for sx in (-1, 1) for q in np.arange(1, 8) * 0.125] if hero else []
    for dx, y in run:
        if min(math.hypot(dx - p, y - q) for p, q in around) > 0.035:
            parts.append(flower.at(x + dx, y, 2.632))
    return join(parts)


def frost(x, w, seed, close=False):
    """Snow blown into the lower corners, outside the opening, and thin along the sill."""
    parts = []
    a = w / 2
    n, m = 26, 5
    u = np.linspace(-a - 0.10, a + 0.10, n)
    away = np.abs(u - x * 0) - a
    corner = np.exp(-np.maximum(-away, 0) * 7.0)
    high = 0.020 + 0.050 * corner * (0.8 + 0.4 * noise(np.stack([u * 6, 0 * u], 1), seed))
    high = np.minimum(high, np.where(away < 0.012, 0.094, 0.2))
    high *= np.clip((1 - (np.abs(u) / (a + 0.10)) ** 14), 0, 1) ** 0.5
    t = np.linspace(0, 1, m)
    p = np.zeros((n, m, 3))
    p[..., 0] = u[:, None] + x
    p[..., 1] = 0.878 + high[:, None] * np.cos(t * math.pi / 2) ** 0.6
    p[..., 2] = 2.700 + 0.078 * np.sin(t * math.pi / 2)[None] * (0.82 + 0.18 * noise(np.stack([u * 9, 0 * u + 4], 1), seed))[:, None]
    parts.append(grid(p, SNOW, 80, flip=True))
    back = p[:, :2].copy()
    back[:, 0, 2] = 2.62
    back[:, 1] = p[:, 0]
    parts.append(grid(back, SNOW, 80, flip=True))
    # Ferns of frost climbing the frame.
    rng = np.random.default_rng(int(seed * 7) + 3)
    for sx in (-1, 1) if close else ():
        for k in range(5):
            y0, long = 0.90 + 0.03 * k, 0.10 + 0.10 * rng.random()
            x0 = x + sx * (a + 0.036 + 0.020 * rng.random())
            lean = sx * 0.10 * (rng.random() - 0.5)
            stem = np.array([(x0 + lean * long * t_, y0 + long * t_, 2.633 + 0.004) for t_ in np.linspace(0, 1, 5)])
            parts.append(tube(stem, np.linspace(0.0045, 0.001, 5), ICE, 3, False))
            for i in range(1, 5):
                for s in (-1, 1):
                    c = stem[i] - [0, long * 0.12, 0]
                    e = c + np.array([s * 0.027 * (1 - i / 7), 0.021, 0.002])
                    parts.append(tube([c, e], [0.0032, 0.0007], paint("e8f1fb", 0.3), 3, False))
    return join(parts)


def hood(x, w, glow, fine=True):
    """The pointed head over a window: tracery, the coloured light behind it, the moulding and its leaves."""
    k = w / 1.64
    foot, top = 2.105, 2.80
    half = ogee(0.90 * k, foot, top)
    line = whole(half) + [x, 0]
    inner = whole(ogee(0.895 * k, foot - 0.012, top - 0.02)) + [x, 0]
    n = 7
    lights = [foils(x, 2.375, 0.178, 4, n), foils(x - 0.425 * k, 2.225, 0.118 * (0.5 + 0.5 * k), 3, n), foils(x + 0.425 * k, 2.225, 0.118 * (0.5 + 0.5 * k), 3, n)]
    for s in (-1, 1):
        lights.append(ring(x + s * 0.665 * k, 2.178, 0.046, 12))
        # Two mouchettes leaning on the great light.
        tear = smooth([(0.235, 2.395), (0.30, 2.375), (0.355, 2.395), (0.33, 2.435), (0.255, 2.475), (0.205, 2.515), (0.215, 2.45)], 4, True)
        lights.append((tear - [0, 0]) * [s * (0.35 + 0.65 * k), 1] + [x, 0])
    lights.append(np.array([(x - 0.034, 2.600), (x, 2.572), (x + 0.034, 2.600), (x + 0.012, 2.655), (x, 2.705), (x - 0.012, 2.655)]))
    parts = [plate([inner] + lights, 2.662, 2.60, IRON, 0.010, 0.32)]
    # A gilt line lies in every cusp.
    if fine:
        thin = np.array([(0.004, 2.660), (0.004, 2.672), (0.013, 2.675), (0.019, 2.670), (0.019, 2.660)])
        parts += [sweep(q if area(q) < 0 else q[::-1], thin, GOLD, True, 40) for q in lights[:3]]
    # Quarries of old glass, no two alike.
    nx, ny = 18, 8
    rng = np.random.default_rng(int(abs(x) * 100) + 5)
    xs, ys = np.linspace(x - 0.80 * k, x + 0.80 * k, nx + 1), np.linspace(2.115, 2.74, ny + 1)
    quads, tints, light = [], [], []
    for i in range(nx):
        for j in range(ny):
            if (ys[j] > 2.55 and abs(xs[i] - x) > 0.25) or (ys[j] > 2.44 and abs(xs[i] - x) > 0.5 * k):
                continue
            quads.append([(xs[i], ys[j], 2.60), (xs[i + 1], ys[j], 2.60), (xs[i + 1], ys[j + 1], 2.60), (xs[i], ys[j + 1], 2.60)])
            r = rng.random()
            base = lin("ffa23c") if r < 0.72 else lin("ffb95c") if r < 0.9 else lin("f48c2c")
            away = math.hypot((xs[i] - x) / k, (ys[j] - 2.33) * 1.5)
            tints.append(base * (0.85 + 0.3 * rng.random()))
            light.append(glow * (1.18 - 0.75 * away) * (0.9 + 0.2 * rng.random()))
    glass = make(np.array(quads).reshape(-1, 3), np.arange(len(quads) * 4).reshape(-1, 4), AMBER)
    twice = np.concatenate([np.arange(len(quads))] * 2)
    glass.col[:] = np.array(tints)[twice][:, None]
    glass.fin[..., 1] = np.array(light)[twice][:, None]
    parts.append(glass)
    # A red heart to the great light, held in a lead.
    parts.append(panel(ring(x, 2.375, 0.050, 14), 2.606, paint("e02a14", 0.0, glow)))
    parts.append(sweep(ring(x, 2.375, 0.050, 14)[::-1], bead(0.007, 4) + [0, 2.606], IRON, True, 60))
    for q in np.arange(4) * math.pi / 2 + math.pi / 4:
        parts.append(tube([(x + 0.052 * math.cos(q), 2.375 + 0.052 * math.sin(q), 2.606), (x + 0.15 * math.cos(q), 2.375 + 0.15 * math.sin(q), 2.606)], 0.005, IRON, 4, False))
    # The hood itself: a hollow, a roll, and a fall to the wall.
    t = np.linspace(0, 1, 7 if fine else 4)
    outer = line[::-1]
    parts.append(sweep(outer, np.vstack([[(-0.042, 2.65)], np.stack([-0.040 + 0.040 * t, 2.672 + 0.050 * t**2], 1), [(0.004, 2.722)]]), IRON, False, 45))
    parts.append(sweep(outer, bead(0.0125, 7 if fine else 4) + [0.014, 2.722], GOLD, False, 70))
    parts.append(sweep(outer, [(0.027, 2.722), (0.036, 2.714), (0.040, 2.69), (0.040, 2.62)], IRON, False, 30))
    # Leaves up the back of it, and the flower at the point.
    along = np.cumsum(np.r_[0, np.linalg.norm(np.diff(half, axis=0), axis=1)])
    for s in np.linspace(0.13, 0.86, 7 if fine else 0):
        at = np.array([np.interp(s * along[-1], along, half[:, i]) for i in (0, 1)])
        ahead = np.array([np.interp(s * along[-1] + 0.01, along, half[:, i]) for i in (0, 1)]) - at
        turn = math.atan2(ahead[1], ahead[0]) - math.pi / 2
        leaf = crocket(0.052, GOLD).at(0.034, 0, 0).rz(turn).at(at[0], at[1], 2.708)
        parts += [leaf.at(x), leaf.scale(-1).at(x)]
    parts.append(fleuron(0.088, GOLD).scale(1, 1, 0.62).at(x, top - 0.02, 2.744))
    for s in (-1, 1):
        # The hood dies into a carved stop on each side.
        parts.append(lathe([(0, -0.075), (0.012, -0.06), (0.022, -0.045), (0.016, -0.034), (0.034, -0.012), (0.040, 0.004), (0.028, 0.014)], GOLD, 8, 50).at(x + s * 0.90 * k, foot, 2.700))
    return join(parts)


def area(q):
    q = np.asarray(q)
    r = np.roll(q, -1, 0)
    return float((q[:, 0] * r[:, 1] - q[:, 1] * r[:, 0]).sum() / 2)


def spandrel(x0, x1, x, w, fine=True):
    """The wall round the head of a window, oxblood, with a sunk roundel on each hand."""
    k = w / 1.64
    hole = whole(ogee(0.88 * k, 2.10, 2.785)) + [x, 0]
    holes = [hole]
    parts = []
    for s in (-1, 1):
        c = (x + s * 0.665 * k, 2.655)
        holes.append(ring(*c, 0.088, 16))
        parts.append(panel(ring(*c, 0.094, 12), 2.618, DEEP))
        if fine:
            parts.append(sweep(ring(*c, 0.089, 16)[::-1], bead(0.008, 4) + [0, 2.642], GOLD, True, 60))
            parts.append(plate([ring(*c, 0.086, 12), foils(*c, 0.074, 3, 5)], 2.634, 2.612, OLD, 0.005))
            parts.append(rivet(0.014, GOLD, 8).at(c[0], c[1], 2.618))
    parts.append(plate([[(x0, 2.06), (x1, 2.06), (x1, 2.90), (x0, 2.90)]] + holes, 2.640, 2.56, OXBLOOD, 0.004, 0.26))
    return join(parts)


def dado(x0, x1, lights, fine=True):
    """The blind arcade under the sill."""
    step = (x1 - x0) / lights
    w = step - 0.088
    parts, holes = [], []
    for i in range(lights):
        c = x0 + step * (i + 0.5)
        q = lancet(c, w, -0.265, 0.30, 5)
        holes.append(q)
        if fine:
            parts.append(sweep(q[::-1], [(-0.010, 2.622), (-0.008, 2.648), (0.006, 2.655), (0.015, 2.640)], GOLD, True, 45))
            # A smaller cusped light inside, and a boss in it.
            inside = lancet(0, w * 0.62, -0.225, 0.27, 4)
            parts.append(sweep((inside + [c, 0])[::-1], bead(0.005, 3) + [0, 2.606], OLD, True, 60))
            parts.append(plate([foils(c, 0.335, w * 0.21, 3, 5)], 2.619, 2.60, GOLD, 0.004))
    a, b = max(x0 - 0.075, -HALF), min(x1 + 0.075, HALF)
    parts.append(plate([[(a, -0.40), (b, -0.40), (b, 0.83), (a, 0.83)]] + holes, 2.645, 2.59, OXBLOOD, 0.007, 0.26))
    back = grid(np.stack(np.meshgrid(np.linspace(x0, x1, 2 * lights + 1), np.linspace(-0.40, 0.83, 9), [2.606], indexing="ij"), -1)[:, :, 0], DEEP)
    parts.append(back)
    if fine:
        # Small trefoils between the heads.
        for i in range(1, lights):
            parts.append(plate([foils(x0 + step * i, 0.545, 0.036, 3, 4)], 2.652, 2.64, GOLD, 0.003))
        for i in range(int(round((x1 - x0) / 0.205)) + 1):
            for y in (-0.325, 0.665):
                parts.append(rivet(0.0105, OLD, 6).at(x0 + (x1 - x0) * i / round((x1 - x0) / 0.205), y, 2.645))
    return join(parts)


def buttress(fine=True):
    """Between the windows: a stepped foot, a cluster of slim shafts, a corbel, and a pinnacle through the eaves. x = 0."""
    parts = [box(0.150, 0.92, 0.12, 0, 0.04, 2.695, IRON, 0.012), box(0.18, 0.10, 0.14, 0, -0.37, 2.70, IRON, 0.014), box(0.17, 0.035, 0.135, 0, 0.505, 2.70, GOLD, 0.008)]
    if fine:
        q = lancet(0, 0.072, -0.26, 0.33, 6)
        parts.append(panel(q, 2.7565, DEEP))
        parts.append(sweep(q[::-1], bead(0.0055, 4) + [0, 2.755], GOLD, True, 60))
        parts.append(rivet(0.011, GOLD, 8).at(0, 0.44, 2.755))
    # Weathering, then the shafts.
    slope = np.array([[(-0.075, 0.52, 2.625), (-0.075, 0.52, 2.755), (-0.055, 0.80, 2.70), (-0.055, 0.80, 2.625)], [(0.075, 0.52, 2.625), (0.075, 0.52, 2.755), (0.055, 0.80, 2.70), (0.055, 0.80, 2.625)]])
    parts.append(make(slope.reshape(-1, 3), [[0, 1, 2, 3], [7, 6, 5, 4], [1, 5, 6, 2], [2, 6, 7, 3], [0, 4, 5, 1]], IRON, 20))
    n = 12 if fine else 6
    main = [(0.052, 0.86), (0.052, 0.90), (0.040, 0.915), (0.044, 0.93), (0.030, 0.955), (0.030, 1.42), (0.041, 1.435), (0.041, 1.465), (0.030, 1.48), (0.030, 1.93), (0.038, 1.945), (0.032, 1.96), (0.050, 2.03), (0.058, 2.045), (0.058, 2.075)]
    parts.append(lathe(main, IRON, n, 38).at(0, 0, 2.70))
    for s in (-1, 1):
        parts.append(lathe([(0.030, 0.86), (0.030, 0.90), (0.016, 0.92), (0.016, 1.95), (0.028, 2.03), (0.028, 2.07)], IRON, 8 if fine else 5, 38).at(s * 0.046, 0, 2.668))
    for y, r in ((1.45, 0.045), (1.945, 0.041), (0.915, 0.047)):
        parts.append(lathe([(r - 0.008, y - 0.012), (r, y - 0.006), (r, y + 0.006), (r - 0.008, y + 0.012)], GOLD, n, 60).at(0, 0, 2.70))
    if fine:
        parts += [crocket(0.030, GOLD).at(0.030, 1.975, 0).ry(a).at(0, 0, 2.70) for a in np.linspace(math.pi * 1.0, math.pi * 2, 5)]
    parts.append(box(0.135, 0.035, 0.13, 0, 2.09, 2.695, IRON, 0.008))
    parts.append(box(0.092, 0.76, 0.09, 0, 2.48, 2.685, IRON, 0.010))
    parts.append(box(0.115, 0.022, 0.115, 0, 2.50, 2.685, GOLD, 0.006))
    if fine:
        for y0, y1 in ((2.14, 2.38), (2.54, 2.74)):
            q = lancet(0, 0.044, y0, y1, 5)
            parts.append(panel(q, 2.7315, DEEP))
            parts.append(sweep(q[::-1], bead(0.0035, 4) + [0, 2.730], GOLD, True, 60))
    parts.append(pinnacle(0.098, 0.66, IRON, GOLD, fine).at(0, 2.90, 2.735))
    return join(parts)


def cornice(fine=True):
    """The string courses and the eaves, the whole length."""
    n = 20 if fine else 8
    line = np.stack([np.linspace(-HALF, HALF, n), np.zeros(n)], 1)

    def run(y, profile, of, angle=35):
        """Profile given as how far down, and how far out."""
        up = [(-a, b) for a, b in profile]
        return sweep(line + [0, y], up if up[0][0] < up[-1][0] else up[::-1], of, False, angle)

    t = np.linspace(0, math.pi / 2, 6 if fine else 3)
    parts = [
        # Sill.
        run(0, [(-0.868, 2.60), (-0.868, 2.752), (-0.860, 2.764), (-0.842, 2.764), (-0.834, 2.752)] + [(-0.834 + 0.044 * math.sin(a), 2.752 - 0.09 * (1 - math.cos(a))) for a in t] + [(-0.788, 2.60)], IRON),
        run(0.852, [(-0.008, 2.762), (-0.005, 2.7695), (0.005, 2.7695), (0.008, 2.762)], GOLD, 60),
        # Foot.
        run(0, [(0.392, 2.60), (0.392, 2.665), (0.400, 2.678), (0.412, 2.690), (0.470, 2.690), (0.480, 2.680), (0.480, 2.50)], IRON),
        run(-0.392, [(-0.010, 2.655), (-0.008, 2.670), (0.004, 2.676), (0.010, 2.668)], GOLD, 60),
        run(0.745, [(-0.008, 2.642), (-0.006, 2.652), (0.006, 2.652), (0.008, 2.642)], GOLD, 60),
        # Eaves: hollow, gilt bead, gutter.
        run(0, [(-2.985, 2.60), (-2.985, 2.788), (-2.978, 2.796), (-2.950, 2.796), (-2.940, 2.788)] + [(-2.938 + 0.062 * math.sin(a), 2.780 - 0.12 * (1 - math.cos(a))) for a in t] + [(-2.872, 2.60)], IRON),
        run(2.926, [(-0.007, 2.774), (-0.005, 2.782), (0.005, 2.782), (0.007, 2.774)], GOLD, 60),
    ]
    if fine:
        drop = lathe([(0, -0.066), (0.018, -0.030), (0.027, -0.026), (0.027, 0.004)], IRON, 4, 20, math.pi / 4)
        for i in range(-66, 67):
            x = i * 0.1025
            if min(abs(x - p) for p in PIERS) > 0.06 and min(abs(abs(x) - c) for c in (0, 2.05, 4.10, 5.985)) > 0.05:
                parts.append(drop.at(x, 2.868, 2.672))
        for i in range(-33, 34):
            parts.append(rivet(0.011, OLD, 6).at(i * 0.205, -0.440, 2.690))
    return join(parts)


def handrail(x0, x1):
    parts = [tube([(x0, 0.715, 2.752), (x1, 0.715, 2.752)], 0.0135, GOLD, 10)]
    for x in np.linspace(x0 + 0.03, x1 - 0.03, 4 if x1 - x0 > 1.5 else 3):
        parts.append(tube([(x, 0.690, 2.64), (x, 0.690, 2.72), (x, 0.702, 2.744), (x, 0.715, 2.752)], [0.013, 0.009, 0.009, 0.010], OLD, 6))
        parts.append(ball(0.020, GOLD, 10, 6).at(x, 0.715, 2.752))
        parts.append(lathe([(0.024, 0), (0.022, 0.006), (0.012, 0.010)], OLD, 10).rx(math.pi / 2).at(x, 0.690, 2.645))
    return join(parts)


def door(side):
    """What makes the end bay a door: its seam, hinges, handle, grab rail and step."""
    parts = []
    a, b = 5.225 * side, 6.70 * side
    x0, x1 = min(a, b), max(a, b)
    for x in (x0, x1):
        parts.append(box(0.014, 1.20, 0.012, x, 0.215, 2.650, DARK, 0.003))
    lock, hinge = (x1, x0) if side < 0 else (x0, x1)
    s = 1 if lock == x0 else -1
    for y in (-0.18, 0.60):
        parts.append(tube([(hinge, y - 0.045, 2.662), (hinge, y + 0.045, 2.662)], 0.013, GOLD, 8))
        strap = plate([smooth([(0, -0.016), (0.17, -0.010), (0.20, -0.028), (0.235, 0), (0.20, 0.028), (0.17, 0.010), (0, 0.016)], 3, True)], 2.660, 2.64, OLD, 0.004)
        parts.append((strap if hinge == x0 else strap.scale(-1)).at(hinge, y, 0))
    x = lock + s * 0.045
    y = 0.60
    parts.append(plate([smooth([(0, -0.085), (0.026, -0.055), (0.022, 0), (0.026, 0.055), (0, 0.085), (-0.026, 0.055), (-0.022, 0), (-0.026, -0.055)], 4, True)], 2.664, 2.64, GOLD, 0.005).at(x, y, 0))
    parts.append(tube([(x, y + 0.012, 2.66), (x, y + 0.012, 2.71)], 0.011, GOLD, 8))
    grip = smooth([(0, 0, 0), (0.05, 0.004, 0.012), (0.10, -0.008, 0.006), (0.128, 0.006, 0)], 4)
    parts.append(tube(grip * [s, 1, 1] + [x, y + 0.012, 2.715], np.interp(np.linspace(0, 1, len(grip)), [0, 0.3, 1], [0.010, 0.013, 0.008]), GOLD, 8))
    parts.append(ball(0.016, GOLD, 10, 6).at(x, y + 0.012, 2.716))
    # The grab rail, upright on the corner.
    gx = 6.755 * side
    parts.append(tube(smooth([(gx, 0.98, 2.64), (gx, 1.0, 2.735), (gx, 1.08, 2.752), (gx, 1.45, 2.752), (gx, 1.82, 2.752), (gx, 1.90, 2.735), (gx, 1.92, 2.64)], 4), 0.013, GOLD, 8))
    for y in (0.98, 1.92):
        parts.append(lathe([(0.026, 0), (0.024, 0.008), (0.014, 0.012)], OLD, 10).rx(math.pi / 2).at(gx, y, 2.625))
    # Step.
    parts.append(box(1.1, 0.035, 0.26, 5.96 * side, -0.78, 2.56, IRON, 0.010))
    parts.append(box(1.1, 0.012, 0.02, 5.96 * side, -0.758, 2.68, GOLD, 0.004))
    for dx in (-0.45, 0.45):
        parts.append(tube([(5.96 * side + dx, -0.47, 2.45), (5.96 * side + dx, -0.70, 2.50), (5.96 * side + dx, -0.77, 2.62)], 0.014, IRON, 6))
    parts.append(snowcap(1.0, 0.19, 0.035, 3 + side).at(5.96 * side, -0.762, 2.55))
    return join(parts)


def number(x):
    """An oval plate with nothing on it: this train does not say which it is."""
    t = np.arange(36) / 36 * 2 * math.pi
    o = lambda a, b: np.stack([a * np.cos(t), b * np.sin(t)], 1)
    parts = [plate([o(0.128, 0.078)], 2.678, 2.645, GOLD, 0.006), panel(o(0.104, 0.056), 2.680, DEEP)]
    parts.append(sweep(o(0.106, 0.058)[::-1], bead(0.006) + [0, 2.678], GOLD, True, 60))
    parts += [screw(0.008, OLD).at(s * 0.116, 0, 2.678) for s in (-1, 1)]
    return join(parts).at(x, 0.10, 0)


def curtain(x0, x1, z, folds, dim, tied=0, seed=0.0, nx=0, low=None, high=None):
    """Cloth in folds, with the lamp behind it. tied: -1 gathered to the left, 1 to the right."""
    low, high = low or SILL - 0.02, high or HEAD + 0.02
    nx, ny = nx or folds * 5 + 1, 14 if tied else 6
    u, v = np.meshgrid(np.linspace(0, 1, nx), np.linspace(0, 1, ny), indexing="ij")
    y = high + (low - high) * v
    wide = np.ones_like(v)
    if tied:
        wide = 1 - 0.52 * np.exp(-(((v - 0.66) / 0.20) ** 2)) - 0.10 * v
    x = x0 + (x1 - x0) * (u * wide if tied <= 0 else 1 - (1 - u) * wide)
    fold = np.sin(u * folds * 2 * math.pi + 0.8 * np.sin(v * 2.2 + seed) + seed)
    p = np.stack([x, y, z + 0.017 * fold * (0.55 + 0.45 * v)], -1)
    cloth = grid(p, CLOTH, 80, flip=False)
    if cloth.nor[..., 2].mean() < 0:
        cloth = Soup(cloth.pos[:, ::-1], -cloth.nor[:, ::-1], cloth.col, cloth.fin)
    # Thin where it bows out, so the lamp comes through; heavy in the folds.
    out = (cloth.pos[..., 2] - z) / 0.017
    mid = np.exp(-(((cloth.pos[..., 0] - (x0 + x1) / 2) / max(x1 - x0, 0.6)) ** 2) * 3.0 - ((cloth.pos[..., 1] - 1.62) / 0.55) ** 2)
    cloth.fin[..., 1] = dim * (0.55 + 0.45 * np.clip(out, -1, 1)) * (0.45 + 0.9 * mid)
    cloth.col = lin("a81c22") * (0.8 + 0.2 * mid[..., None]) + lin("ff6a30") * 0.10 * mid[..., None]
    return cloth


def lit(soup, lamp, albedo, base=0.10, power=0.75, warm="ffb158"):
    """Something in a room, lit by its lamp and by nothing else: the light is painted on."""
    to = np.asarray(lamp) - soup.pos
    d = np.linalg.norm(to, axis=2)
    wrap = np.clip((soup.nor * to).sum(2) / d * 0.65 + 0.35, 0, 1)
    much = base + power * wrap / (0.35 + (d * 1.9) ** 2)
    soup.col = np.broadcast_to(lin(albedo) * lin(warm) ** 0.55, soup.pos.shape).copy()
    soup.fin = np.stack([np.zeros_like(much), np.minimum(much, 1.7)], -1)
    return soup


def figure(kind):
    """Somebody still up, as a dark shape about a hand deep. Sits on y = 0 with the middle at x = 0."""
    dark = paint("3c180b", 0.0, 0.16)
    s = lambda pts, deep=0.10, n=5: plate([smooth(pts, n, True)], deep, 0.0, dark, 0.009)
    if kind == "lady":
        # In profile, looking to the right: bodice, collar, chin, brow, hair in a knot.
        parts = [s([(-0.24, 0.0), (0.20, 0.0), (0.185, 0.10), (0.135, 0.185), (0.075, 0.235), (0.035, 0.265), (0.030, 0.315), (0.050, 0.340), (0.085, 0.342), (0.094, 0.362), (0.092, 0.385), (0.108, 0.402), (0.092, 0.430), (0.090, 0.470), (0.060, 0.520), (0.0, 0.535), (-0.060, 0.515), (-0.115, 0.500), (-0.135, 0.455), (-0.110, 0.415), (-0.070, 0.390), (-0.045, 0.340), (-0.052, 0.285), (-0.110, 0.245), (-0.180, 0.205), (-0.225, 0.12)])]
        # A wide hat worn low, with a plume.
        parts.append(s([(-0.235, 0.520), (-0.10, 0.497), (0.06, 0.482), (0.20, 0.440), (0.215, 0.450), (0.10, 0.510), (-0.08, 0.530), (-0.22, 0.538)], 0.14))
        parts.append(s([(-0.105, 0.515), (0.075, 0.490), (0.080, 0.560), (0.030, 0.600), (-0.050, 0.605), (-0.105, 0.575)], 0.12))
        parts.append(s([(0.02, 0.565), (-0.06, 0.640), (-0.15, 0.640), (-0.225, 0.590), (-0.250, 0.535), (-0.205, 0.565), (-0.14, 0.595), (-0.06, 0.575)], 0.06))
        return join(parts)
    if kind == "gentleman":
        # Head bent over a book, looking to the left.
        parts = [s([(-0.20, 0.0), (0.27, 0.0), (0.27, 0.12), (0.225, 0.215), (0.130, 0.265), (0.070, 0.292), (0.045, 0.335), (0.064, 0.385), (0.082, 0.455), (0.052, 0.520), (-0.020, 0.548), (-0.080, 0.528), (-0.117, 0.490), (-0.119, 0.452), (-0.122, 0.425), (-0.142, 0.398), (-0.128, 0.385), (-0.133, 0.355), (-0.120, 0.320), (-0.085, 0.312), (-0.060, 0.315), (-0.048, 0.280), (-0.100, 0.225), (-0.165, 0.13)])]
        parts.append(s([(-0.14, 0.02), (-0.10, 0.0), (0.02, 0.09), (-0.02, 0.14), (-0.20, 0.11), (-0.285, 0.155), (-0.305, 0.125), (-0.22, 0.05)], 0.16))
        parts.append(plate([[(-0.40, 0.125), (-0.385, 0.110), (-0.215, 0.125), (-0.205, 0.290), (-0.222, 0.300), (-0.385, 0.262)]], 0.19, 0.12, dark, 0.006))
        return join(parts)
    # An empty wing chair.
    return join([s([(-0.24, 0.0), (0.24, 0.0), (0.25, 0.16), (0.205, 0.24), (0.215, 0.42), (0.180, 0.52), (0.09, 0.555), (0.0, 0.590), (-0.09, 0.555), (-0.180, 0.52), (-0.215, 0.42), (-0.205, 0.24), (-0.25, 0.16)], 0.12)])


def lamp_stand(shade="ffd08a"):
    """A table lamp with a pleated shade. Stands on y = 0."""
    parts = [lathe([(0.055, 0), (0.05, 0.012), (0.018, 0.03), (0.024, 0.08), (0.012, 0.12), (0.010, 0.20)], paint("6a4418", 1.0, 0.25), 10)]
    parts.append(lathe([(0.125, 0.165), (0.105, 0.215), (0.068, 0.300), (0.060, 0.305)], paint(shade, 0.0, 1.7), 20, 60))
    parts.append(lathe([(0.127, 0.160), (0.129, 0.168), (0.124, 0.174)], paint("c04a18", 0.0, 0.8), 20))
    return join(parts)


def room(x, w, i):
    """A slice of compartment behind the glass, as deep as anyone will see into it."""
    a, back = w / 2 + 0.10, 1.72
    low, high = SILL - 0.10, HEAD + 0.12
    side = 1 if i % 2 else -1
    has_lamp = i in (-3, 0, 2)
    lamp = np.array([x + side * 0.42 * w / 1.64, low + 0.36 if has_lamp else 1.72, 2.08])
    parts = []

    def sheet(p00, p10, p11, p01, nu, nv, colour, **how):
        u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing="ij")
        p00, p10, p11, p01 = (np.array(q, float) for q in (p00, p10, p11, p01))
        u, v = u[..., None], v[..., None]
        s = grid(p00 * (1 - u) * (1 - v) + p10 * u * (1 - v) + p11 * u * v + p01 * (1 - u) * v, AMBER)
        parts.append(lit(s, lamp, colour, **how))

    l, r = x - a, x + a
    sheet((l, low, back), (r, low, back), (r, high, back), (l, high, back), 15, 9, "ffb45e", base=0.34, power=0.80)
    sheet((l, low, 2.5), (l, low, back), (l, high, back), (l, high, 2.5), 5, 7, "e8a060", base=0.28, power=0.55)
    sheet((r, low, back), (r, low, 2.5), (r, high, 2.5), (r, high, back), 5, 7, "e8a060", base=0.28, power=0.55)
    sheet((l, high, back), (r, high, back), (r, high, 2.5), (l, high, 2.5), 13, 5, "d8a068", base=0.22, power=0.5)
    sheet((l, low, 2.5), (r, low, 2.5), (r, low, back), (l, low, back), 9, 5, "5a2a12", base=0.2, power=0.4)
    # Panelling on the back wall: rails, stiles, and a picture light's worth of gilt.
    wood = lambda s: parts.append(lit(s, lamp, "8a4a20", base=0.22, power=0.42))
    for y, h in ((1.28, 0.035), (1.94, 0.045), (1.10, 0.02)):
        wood(box(2 * a, h, 0.03, x, y, back + 0.015, AMBER, 0.006))
    for dx in np.linspace(-a, a, 5):
        wood(box(0.035, 1.28 - low, 0.024, x + dx, (low + 1.28) / 2, back + 0.012, AMBER, 0.006))
    if has_lamp:
        parts.append(lamp_stand().at(lamp[0], low + 0.06, lamp[2]))
        wood(box(0.40, 0.03, 0.30, lamp[0], low + 0.05, lamp[2], AMBER, 0.006))
    else:
        # A bracket on the wall, with a small bright globe.
        parts.append(ball(0.052, paint("ffe0a8", 0, 1.9), 14, 9).at(x + side * 0.42 * w / 1.64, 1.72, back + 0.13))
        parts.append(lathe([(0.02, 0), (0.05, 0.02), (0.056, 0.05)], paint("8a5a20", 1.0, 0.3), 10).at(x + side * 0.42 * w / 1.64, 1.64, back + 0.13))
    if i in (-3, -1, 3):
        # A picture in an oval frame, too dark to make out.
        o = np.stack([0.15 * np.cos(np.linspace(0, 2 * math.pi, 21)[:-1]), 0.20 * np.sin(np.linspace(0, 2 * math.pi, 21)[:-1])], 1)
        spot = (x - side * 0.22, 1.62, back)
        parts.append(lit(panel(o, 0.02, AMBER).at(*spot), lamp, "4a2412", base=0.2, power=0.4))
        parts.append(lit(sweep(o[::-1], bead(0.022, 5) + [0.008, 0.02], AMBER, True, 60).at(*spot), lamp, "d8a040", base=0.35, power=0.9))
    who = {-2: ("lady", 0.16), 1: ("gentleman", 0.18), 2: ("chair", 0.22)}.get(i)
    if who:
        parts.append(figure(who[0]).scale(1.18, 1.18, 1).at(x + who[1], SILL - 0.04, 2.18))
    # Curtains held back, and a scalloped pelmet across.
    wide = 0.30 * w / 1.64
    parts.append(curtain(x - w / 2 - 0.05, x - w / 2 + wide, 2.44, 3, 0.62, -1, i))
    parts.append(curtain(x + w / 2 - wide, x + w / 2 + 0.05, 2.44, 3, 0.62, 1, i + 2.0))
    n = 49
    u = np.linspace(-1, 1, n)
    drop = 0.10 + 0.055 * np.abs(np.sin(u * 2.5 * math.pi))
    p = np.zeros((n, 5, 3))
    for j in range(5):
        p[:, j] = np.stack([x + u * (w / 2 + 0.03), HEAD + 0.03 - (drop + 0.03) * j / 4, 2.475 + 0.012 * np.cos(u * 22 * math.pi) * j / 4], 1)
    pelmet = grid(p, CLOTH, 80, flip=True)
    pelmet.col[:] = lin("a01a20")
    pelmet.fin[..., 1] = 0.34 + 6.0 * (pelmet.pos[..., 2] - 2.475)
    parts.append(pelmet)
    parts.append(tube(p[:, -1], 0.006, paint("d89a40", 1.0, 0.5), 3, False))
    # The bars of the window.
    parts.append(box(w, 0.022, 0.022, x, 1.735, 2.535, OLD, 0.005))
    for dx in (-w / 6, w / 6):
        parts.append(box(0.016, 0.245, 0.018, x + dx, 1.857, 2.535, OLD, 0.004))
    return join(parts)


def behind(ours):
    """The side nobody sees: the wall and its openings, and no more."""
    parts, x = [], np.linspace(-HALF, HALF, 15)
    for y0, y1 in ((-0.45, SILL), (HEAD, 2.95)):
        parts.append(grid(np.stack(np.meshgrid(x, [y0, y1], [SKIN], indexing="ij"), -1)[:, :, 0], OXBLOOD))
    at = [(math.copysign(5.985, i), 1.24) if abs(i) == 3 else (i * BAY, 1.64) for i in range(-3, 4)]
    edges = [-HALF] + [c + s * w / 2 for c, w in at for s in (-1, 1)] + [HALF]
    for a, b in zip(edges[::2], edges[1::2]):
        parts.append(box(b - a, HEAD - SILL, 0.12, (a + b) / 2, (SILL + HEAD) / 2, SKIN - 0.06, OXBLOOD, 0.004))
    parts.append(box(2 * HALF, 0.12, 0.17, 0, 2.93, 2.70, IRON, 0.02))
    parts.append(box(2 * HALF, 0.08, 0.10, 0, 0.83, 2.67, IRON, 0.02))
    for i, (c, w) in enumerate(at):
        if not (ours and abs(i - 3) < 2):
            parts.append(grid(np.stack(np.meshgrid([c - w / 2, c + w / 2], [SILL, HEAD], [2.51], indexing="ij"), -1)[:, :, 0], paint("9a2418", 0, 0.4) if ours else paint("ffb765", 0, 1.0)))
    return join(parts)


def flank(ours, fine):
    """The side towards the camera; the other is its plainer reflection."""
    parts = []
    post = buttress(fine)
    for x in PIERS:
        parts.append(post.at(x))
    corner = [6.79, -6.79]
    for x in corner:
        parts.append(post.scale(0.8, 1, 1).at(x))
    for i in range(-3, 4):
        end = abs(i) == 3
        # The last window on each hand is drawn in, for the body stops before a full one would.
        x, w = (math.copysign(5.985, i), 1.24) if end else (i * BAY, 1.64)
        x0, x1 = (i * BAY - BAY / 2, i * BAY + BAY / 2) if not end else (5.125, HALF) if i > 0 else (-HALF, -5.125)
        hero = fine and ours and abs(i) < 2
        parts.append(frame(x, w, hero))
        for a, b in ((x0, x - w / 2 - 0.10), (x + w / 2 + 0.10, x1)):
            parts.append(grid(np.stack(np.meshgrid(np.linspace(a, b, 3), np.linspace(0.83, 2.10, 10), [SKIN], indexing="ij"), -1)[:, :, 0], OXBLOOD))
        parts.append(spandrel(x0, x1, x, w, fine))
        parts.append(hood(x, w, 0.85 if ours else 1.15, fine))
        parts.append(dado(x0 + (0.075 if not end or i > 0 else 0.11), x1 - (0.075 if not end or i < 0 else 0.11), 4 if end else 5, fine))
        if fine:
            parts.append(frost(x, w, i + 4.0, hero))
            if not end:
                parts.append(handrail(x0 + 0.07, x1 - 0.07))
        if ours:
            if abs(i) > 1:
                parts.append(curtain(x - w / 2 - 0.02, x + w / 2 + 0.02, 2.535, 9, 0.62, 0, i))
        elif fine:
            parts.append(room(x, w, i))
        else:
            parts.append(grid(np.stack(np.meshgrid(np.linspace(x - w / 2, x + w / 2, 3), np.linspace(SILL, HEAD, 3), [2.51], indexing="ij"), -1)[:, :, 0], paint("ffb765", 0, 1.0)))
    parts.append(cornice(fine))
    if fine:
        parts += [door(1), door(-1), number(-4.10 + 0.0).at(0, -0.02, 0.008)]
        # Ice under the gutter.
        rng = np.random.default_rng(11)
        for _ in range(70):
            x = rng.uniform(-6.7, 6.7)
            if min(abs(x - p) for p in PIERS) < 0.08 or noise(np.array([x * 0.9, 2.0]), 3) < -0.1:
                continue
            n = rng.uniform(0.04, 0.16)
            parts.append(lathe([(0, -n), (0.004, -n * 0.7), (0.009, 0)], ICE, 5, 80).at(x, 2.945, 2.785))
    return join(parts)


# ---------------------------------------------------------------- roof
def arch(t):
    """The line of the roof, t from 0 on the far eaves to 1 on the near: across, up, and which way is out."""
    a = math.pi * (1 - np.asarray(t, float))
    c, s = np.cos(a), np.sin(a)
    p = 2 / 2.25
    z = REACH * np.sign(c) * np.abs(c) ** p
    y = EAVES + (CROWN - EAVES) * np.maximum(s, 0) ** p
    return z, y


def outward(t, e=1e-3):
    z0, y0 = arch(np.clip(t - e, 0, 1))
    z1, y1 = arch(np.clip(t + e, 0, 1))
    dz, dy = z1 - z0, y1 - y0
    n = np.hypot(dz, dy) + 1e-12
    return -dy / n, dz / n


def roof():
    t = np.r_[0, np.linspace(0.2, 1, 21)]
    z, y = arch(t)
    nz, ny = outward(t)
    xs = np.linspace(-HALF - 0.01, HALF + 0.01, 42)
    p = np.zeros((len(xs), len(t), 3))
    p[..., 0], p[..., 1], p[..., 2] = xs[:, None], y, z
    parts = [grid(p, IRON, 60, flip=True)]
    # Standing seams, one to every quarter of a bay.
    for i in range(-13, 14):
        x = i * 0.5125
        q = np.zeros((4, len(t), 3))
        for k, (dx, up) in enumerate(((-0.017, -0.004), (-0.010, 0.034), (0.010, 0.034), (0.017, -0.004))):
            q[k] = np.stack([np.full(len(t), x + dx), y - 0 + (ny * -1 if ny[len(t) // 2] < 0 else ny) * up, z + (nz * -1 if ny[len(t) // 2] < 0 else nz) * up], 1)
        parts.append(grid(q, IRON, 50, flip=True))
    return join(parts)


def drifts():
    """Snow, clipped to a crisp edge where it runs out."""
    nx, nt = 176, 48
    x, t = np.meshgrid(np.linspace(-HALF - 0.02, HALF + 0.02, nx), np.linspace(0.20, 0.996, nt), indexing="ij")
    z, y = arch(t)
    nz, ny = outward(t)
    s = np.sign(ny)
    nz, ny = nz * s, ny * s
    q = np.stack([x, t * 7.0], -1)
    lumps = 0.62 * noise(q * [0.55, 0.9], 1) + 0.36 * noise(q * [1.5, 2.2], 2) + 0.16 * noise(q * [4.5, 6.0], 3)
    # Lies deep on the crown, holds against the seams, slides from the steep part in tongues, gathers at the gutter.
    seam = np.abs((x / 0.5125 + 0.5) % 1 - 0.5) * 2
    low = np.exp(-(np.minimum(t, 1 - t) / 0.030) ** 2)
    f = (ny - 0.64) * 2.5 + lumps * 0.95 + 0.14 * (1 - seam) + low * (0.55 + 0.5 * noise(q * [0.8, 0.1], 5))
    edge = np.clip(np.minimum(HALF + 0.02 - np.abs(x), 1) / 0.10, 0, 1)
    f = np.minimum(f, edge * 1.4 - 0.12)
    deep = 0.110 * np.sqrt(np.clip(f / 0.55, 0, 1)) * (0.80 + 0.35 * noise(q * [1.1, 1.6], 7)) + 0.004
    deep = np.where(f > 0, deep, 0)
    base = np.stack([x, y, z], -1)
    out = np.stack([0 * x, ny, nz], -1)
    idx = np.arange(nx * nt).reshape(nx, nt)
    a, b, c, d = idx[:-1, :-1].ravel(), idx[1:, :-1].ravel(), idx[1:, 1:].ravel(), idx[:-1, 1:].ravel()
    tri = np.concatenate([np.stack([a, c, b], 1), np.stack([a, d, c], 1)])
    f, deep, base, out = f.ravel(), deep.ravel(), base.reshape(-1, 3), out.reshape(-1, 3)
    top = base + out * deep[:, None]
    verts = [top]
    known, extra = {}, []
    faces = []

    def cut(i, j):
        """Where the edge of the snow crosses from a corner with it to one without."""
        key = (min(i, j), max(i, j))
        if key not in known:
            k = f[i] / (f[i] - f[j])
            known[key] = len(top) + len(extra)
            extra.append(base[i] + (base[j] - base[i]) * k - out[i] * 0.004)
        return known[key]

    on = f[tri] > 0
    much = on.sum(1)
    faces += tri[much == 3].tolist()
    for q_, o in zip(tri[(much == 1) | (much == 2)], on[(much == 1) | (much == 2)]):
        if o.sum() == 1:
            k = int(np.argmax(o))
            i, j, l = q_[k], q_[(k + 1) % 3], q_[(k + 2) % 3]
            faces.append([i, cut(i, j), cut(i, l)])
        else:
            k = int(np.argmin(o))
            l, i, j = q_[k], q_[(k + 1) % 3], q_[(k + 2) % 3]
            faces += [[i, j, cut(j, l)], [i, cut(j, l), cut(i, l)]]
    return make(np.vstack([top, extra]), np.array(faces), SNOW, 75)


VENTS = [-5.125, -1.6, 1.6, 5.125]


def cresting():
    """Wrought work along the ridge: a rail, a run of pointed scrolls, a spear at each division."""
    parts = []
    step = 0.41
    bar = lambda path, r, of=IRON, n=4: tube(np.column_stack([np.asarray(path), np.zeros(len(path))]) if np.asarray(path).shape[1] == 2 else path, r, of, n, False)
    unit = []
    half = np.vstack([bezier((0.195, 0.03), (0.200, 0.15), (0.090, 0.165), (0.0, 0.285), n=7)])
    unit.append(bar(half, 0.0085))
    unit.append(bar(half * [-1, 1], 0.0085))
    curl = scroll(1.15, 0.072, 0.012, 13)
    for s in (-1, 1):
        unit.append(tube(curl * [-1, 1, 1] * [s, 1, 1] + [s * -0.012, 0.075, 0], np.linspace(0.0085, 0.006, 13), IRON, 4, False))
    unit.append(ball(0.016, GOLD, 6, 4).at(0, 0.115, 0))
    unit.append(lathe([(0.008, 0.27), (0.019, 0.308), (0.008, 0.318), (0.022, 0.345), (0.0, 0.405)], GOLD, 5, 75))
    unit = join(unit)
    post = join([box(0.026, 0.33, 0.026, 0, 0.165, 0, IRON, 0.005), lathe(np.array([(0.10, 0), (0.09, 0.5), (0.22, 0.62), (0.09, 0.76), (0.30, 1.25), (0.08, 1.7), (0, 2.1)]) * 0.075, GOLD, 6, 65).at(0, 0.33, 0)])
    n = int(2 * HALF / step)
    for i in range(n):
        x = (i - (n - 1) / 2) * step
        if min(abs(x - v) for v in VENTS) > 0.40:
            parts.append(unit.at(x))
        if i and min(abs(x - step / 2 - v) for v in VENTS) > 0.32:
            parts.append(post.at(x - step / 2))
    for y, r in ((0.035, 0.011), (0.0, 0.010)):
        for a, b in zip([-HALF] + VENTS, VENTS + [HALF]):
            a, b = a + (0.22 if a > -HALF else 0.0), b - (0.22 if b < HALF else 0.0)
            parts.append(tube([(a, y, 0), (b, y, 0)], r, IRON, 6))
    for s in (-1, 1):
        parts.append(post.scale(1.15, 1.1, 1.15).at(s * (HALF - 0.03)))
    return join(parts).at(0, 3.86, 0)


def ventilator():
    """A small lantern on the ridge, its louvres faintly lit."""
    p = math.pi / 8
    parts = [
        lathe([(0.26, -0.10), (0.26, 0.05), (0.22, 0.07), (0.19, 0.10), (0.17, 0.115)], IRON, 8, 30, p),
        lathe([(0.112, 0.11), (0.112, 0.36)], paint("c4521a", 0.0, 0.55), 8, 20, p),
        lathe([(0.17, 0.35), (0.215, 0.36), (0.222, 0.38), (0.19, 0.395), (0.165, 0.43), (0.115, 0.475), (0.060, 0.505), (0.034, 0.545), (0.026, 0.58)], IRON, 8, 30, p),
        lathe([(0.216, 0.366), (0.226, 0.372), (0.226, 0.380), (0.216, 0.386)], GOLD, 8, 30, p),
        fleuron(0.040, GOLD, 6).at(0, 0.56, 0),
    ]
    blade = plate([[(-0.062, 0.10), (0.062, 0.10), (0.062, 0.37), (-0.062, 0.37)], lancet(0, 0.074, 0.135, 0.275, 4)], 0.012, -0.004, IRON, 0.004)
    for k in range(8):
        a = k * math.pi / 4
        parts.append(blade.at(0, 0, 0.148).ry(a))
        parts.append(tube([(0.166, 0.09, 0), (0.166, 0.37, 0)], 0.013, IRON, 5).ry(a + p))
        parts.append(crocket(0.035, GOLD).at(0.205, 0.385, 0).ry(a + p))
    parts.append(snowcap(0.25, 0.25, 0.035, 2, 9, 7).at(0, 0.440, 0).scale(1, 1, 1))
    return join(parts).at(0, 3.80, 0)


# ---------------------------------------------------------------- the ends
def end(ours, detail=True):
    """The end wall, seen from outside it with z to its left; turned into place by the caller. Local x runs across the train."""
    t = np.linspace(0.0, 1.0, 31)
    z, y = arch(t)
    top = np.stack([z * 0.985, y - 0.02], 1)[::-1]
    edge = np.vstack([[(-SKIN + 0.0, -0.45), (SKIN, -0.45), (SKIN, 2.93)], top[1:-1], [(-SKIN, 2.93)]])
    holes, parts = [], []
    glow = 0.45 if ours else 1.05
    if not detail:
        # The tail end is only ever seen through the gap between two coaches.
        parts.append(plate([edge], 0.0, -0.08, OXBLOOD, 0.008, 0.9))
    for s in (-1, 1) if detail else ():
        for c in (1.24, 1.92):
            holes.append(lancet(s * c, 0.46, 0.98, 1.92, 7))
        holes.append(foils(s * 1.58, 2.60, 0.17, 4, 6))
    rose = (0.0, 3.17)
    if detail:
        holes.append(foils(*rose, 0.33, 6, 6))
    for s in (-1, 1) if detail else ():
        holes.append(foils(s * 0.70, 3.10, 0.19, 3, 6))
        holes.append(foils(s * 1.22, 3.06, 0.13, 3, 5))
    for q in holes:
        parts.append(sweep(q[::-1] if area(q) > 0 else q, [(-0.006, 0.0), (-0.004, 0.018), (0.008, 0.026), (0.022, 0.018), (0.026, 0.0)], GOLD, True, 45))
    if detail:
        parts.append(plate([edge] + holes, 0.0, -0.08, OXBLOOD, 0.008, 0.40))
    pane = grid(np.stack(np.meshgrid(np.linspace(-2.3, 2.3, 18), np.linspace(0.9, 3.55, 11), [-0.055], indexing="ij"), -1)[:, :, 0], paint("ffb04e", 0, glow))
    away = np.abs(np.abs(pane.pos[..., 0]) - 1.5)
    pane.fin[..., 1] = glow * (1.1 - 0.35 * away) * np.where(pane.pos[..., 1] > 2.75, 0.75, 1)
    keep = np.hypot(pane.pos[..., 0] / REACH, np.maximum(pane.pos[..., 1] - 2.7, 0) / 0.95).max(1) < 0.96
    if detail:
        parts.append(pane.keep(keep))
    # Bars across the lancets.
    for s in (-1, 1) if detail else ():
        for c in (1.24, 1.92):
            parts.append(box(0.016, 1.4, 0.016, s * c, 1.62, -0.035, IRON, 0.004))
            for yy in (1.28, 1.60, 1.92):
                parts.append(box(0.46, 0.014, 0.014, s * c, yy, -0.035, IRON, 0.004))
            q = lancet(s * c, 0.46, -0.20, 0.42, 8)
            parts.append(sweep(q[::-1], [(-0.02, 0.0), (-0.012, 0.016), (0.0, 0.020), (0.010, 0.010), (0.012, 0.0)], GOLD, True, 45))
            parts.append(panel(q, 0.003, DEEP))
        for c in (0.90, 1.58, 2.26):
            parts.append(tube([(s * c, -0.42, 0.012), (s * c, 2.30 if c != 1.58 else 2.36, 0.012)], 0.028, IRON, 8))
            for yy in (-0.35, 0.84, 1.9):
                parts.append(ball(0.040, GOLD, 10, 6).at(s * c, yy, 0.014))
    for yy in (0.80, 2.88):
        parts.append(box(2 * SKIN - 0.04, 0.06, 0.07, 0, yy, 0.02, IRON, 0.012))
        parts.append(box(2 * SKIN - 0.04, 0.014, 0.012, 0, yy, 0.058, GOLD, 0.004))
    # The barge moulding under the snow.
    parts.append(sweep(top[2:-2][::-1], [(-0.075, 0.0), (-0.070, 0.035), (-0.045, 0.050), (-0.035, 0.045), (-0.01, 0.055), (0.028, 0.055), (0.045, 0.045), (0.045, -0.06)], IRON, False, 40))
    parts.append(sweep(top[2:-2][::-1], bead(0.011) + [-0.055, 0.046], GOLD, False, 60))
    # Bellows, with a pointed head like everything else.
    n = 9
    base = lancet(0, 1.34, -0.36, 1.52, 9, 0.86)
    rows = []
    for k in range(n):
        g = 0.045 * (1 if k % 2 else -1)
        nrm = np.zeros_like(base)
        d = np.roll(base, -1, 0) - np.roll(base, 1, 0)
        nrm[:, 0], nrm[:, 1] = d[:, 1], -d[:, 0]
        nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
        q = base + nrm * g
        rows.append(np.column_stack([q, np.full(len(q), 0.0 + 0.335 * k / (n - 1))]))
    parts.append(grid(np.array(rows), paint("262a35", 0.2), 20, loop_v=True, flip=True))
    parts.append(plate([base * [1.10, 1.03] + [0, 0.02], base * [0.86, 0.95] + [0, 0.05]], 0.350, 0.300, IRON, 0.010))
    parts.append(plate([base * [0.88, 0.96] + [0, 0.045]], 0.300, 0.28, paint("0b0d14", 0.1), 0.001))
    # Buffers, hook and the pipes between coaches.
    for s in (-1, 1):
        b = lathe([(0.135, 0.0), (0.135, 0.02), (0.085, 0.035), (0.075, 0.18), (0.085, 0.19), (0.085, 0.205), (0.045, 0.21), (0.045, 0.275), (0.12, 0.285), (0.205, 0.300), (0.215, 0.315), (0.205, 0.330), (0.12, 0.343), (0.0, 0.347)], STEEL, 24, 35).rx(math.pi / 2)
        parts.append(b.at(s * 0.98, -0.62, 0))
        parts.append(tube(smooth([(s * 0.45, -0.50, 0.0), (s * 0.45, -0.52, 0.14), (s * 0.44, -0.72, 0.22), (s * 0.40, -0.92, 0.26), (s * 0.36, -0.95, 0.33)], 5), 0.030, DARK, 8))
    parts.append(box(5.0, 0.36, 0.10, 0, -0.63, -0.03, IRON, 0.015))
    parts.append(box(4.96, 0.02, 0.012, 0, -0.475, 0.024, GOLD, 0.004))
    parts.append(tube(smooth([(0, -0.62, 0.0), (0, -0.62, 0.16), (0, -0.70, 0.24), (0, -0.78, 0.20), (0, -0.76, 0.13)], 5), 0.032, STEEL, 8))
    for i in range(-12, 13) if detail else ():
        parts.append(rivet(0.014, STEEL, 6).at(i * 0.2, -0.74, 0.02))
    for s in (-1, 1) if detail else ():
        for i in range(16):
            parts.append(rivet(0.012, OLD, 6).at(s * 2.52, -0.30 + i * 0.2, 0.0))
    return join(parts)


LANTERN = (7.0, 2.60, 2.665)


def corner_lantern():
    """Hung from the corner of the eaves on a scroll, away from the end of the body. For the corner at +x, +z."""
    x, y, z = LANTERN
    parts = [lantern(0.085, RUBY, IRON, GOLD).at(x, y + 0.13, z)]
    arm = smooth([(6.80, 2.52, z), (6.84, 2.66, z), (6.90, 2.79, z), (6.98, 2.83, z), (7.045, 2.80, z), (7.055, 2.745, z), (7.015, 2.725, z), (6.995, 2.750, z)], 5)
    parts.append(tube(arm, np.linspace(0.014, 0.008, len(arm)), GOLD, 7))
    parts.append(tube(smooth([(6.81, 2.80, z), (6.86, 2.755, z), (6.885, 2.69, z), (6.860, 2.655, z), (6.835, 2.68, z)], 5), 0.008, GOLD, 6))
    parts.append(tube([(x, 2.83, z), (x, 2.725, z)], 0.006, IRON, 6))
    parts.append(ball(0.018, GOLD, 8, 6).at(6.98, 2.848, z))
    parts.append(box(0.03, 0.36, 0.06, 6.80 + 0.01, 2.66, z, IRON, 0.008))
    return join(parts)


# ---------------------------------------------------------------- below the floor
def wheel():
    """Middle at the origin, face along z."""
    r = 0.46
    parts = [lathe([(r - 0.075, -0.055), (r + 0.030, -0.060), (r + 0.030, -0.032), (r, -0.026), (r, 0.055), (r - 0.012, 0.064), (r - 0.060, 0.064), (r - 0.075, 0.050), (r - 0.075, -0.055)], STEEL, 32, 30).rx(math.pi / 2)]
    parts.append(lathe([(r - 0.105, -0.03), (r - 0.074, -0.04), (r - 0.074, 0.045), (r - 0.105, 0.035), (r - 0.105, -0.03)], DEEP, 32, 30).rx(math.pi / 2))
    parts.append(lathe([(0.105, -0.05), (0.105, 0.055), (0.085, 0.075), (0.055, 0.080), (0.050, 0.110), (0, 0.115)], IRON, 18, 30).rx(math.pi / 2))
    for k in range(10):
        parts.append(tube([(0.09, 0, 0.01), (0.22, 0, 0.005), (0.372, 0, 0.0)], [0.030, 0.021, 0.026], DEEP, 6, False).rz(k * math.pi / 5))
    return join(parts)


def bogie(fine=True):
    """Middle at x = 0, on the near side."""
    parts = []
    y, z, reach = -0.92, 1.72, 1.02
    turn = wheel()
    f = z + 0.30
    for s in (-1, 1):
        parts.append(turn.rz(0.3 + s).at(s * reach, y, z))
        # Axle box in its horns, and the leaves over it.
        parts.append(box(0.24, 0.26, 0.16, s * reach, y, f + 0.03, IRON, 0.02))
        parts.append(lathe([(0.085, 0), (0.080, 0.02), (0.05, 0.035), (0, 0.040)], GOLD, 14).rx(math.pi / 2).at(s * reach, y, f + 0.11))
        for k in (-1, 1):
            parts.append(box(0.05, 0.42, 0.10, s * reach + k * 0.155, y + 0.03, f, IRON, 0.01))
            parts += [rivet(0.014, STEEL, 6).at(s * reach + k * 0.155, y + d, f + 0.05) for d in (-0.12, 0.0, 0.12)]
        for j in range(5):
            long = 0.62 - 0.10 * j
            u = np.linspace(-1, 1, 7)
            sag = 0.055 * (1 - (u * long / 0.62) ** 2)
            path = np.stack([s * reach + u * long / 1.0 * 0.72, y + 0.26 - sag * -1 + 0.0 - 0.0 + 0.020 * j - 0.055, np.full(7, f + 0.075)], 1)
            parts.append(sweep(path[:, :2][::-1], [(-0.008, f + 0.02), (-0.008, f + 0.112), (0.008, f + 0.112), (0.008, f + 0.02)], STEEL if j % 2 else IRON, False, 30))
        parts.append(box(0.07, 0.17, 0.13, s * reach, y + 0.285, f + 0.07, IRON, 0.01))
        parts.append(tube([(s * (reach + 0.60), y + 0.42, f + 0.06), (s * (reach + 0.445), y + 0.24, f + 0.06)], 0.014, STEEL, 6))
        parts.append(tube([(s * (reach - 0.60), y + 0.42, f + 0.06), (s * (reach - 0.445), y + 0.24, f + 0.06)], 0.014, STEEL, 6))
        # Brake block on its hanger.
        a = np.linspace(-0.5, 0.5, 8)
        block = np.stack([-0.475 * np.cos(a), 0.475 * np.sin(a)], 1)
        block = block if s > 0 else (block * [-1, 1])[::-1]
        parts.append(sweep(block, [(0, z - 0.05), (0, z + 0.07), (0.055, z + 0.07), (0.055, z - 0.05)], IRON, False, 30).at(s * reach, y, 0) if s > 0 else sweep(block, [(0, z - 0.05), (0, z + 0.07), (0.055, z + 0.07), (0.055, z - 0.05)], IRON, False, 30).at(s * reach, y, 0))
        parts.append(tube([(s * (reach - 0.54), y + 0.36, z + 0.02), (s * (reach - 0.52), y - 0.02, z + 0.02)], 0.018, STEEL, 6))
    # Side frame: a shaped plate, pierced.
    top, low = y + 0.40, y + 0.12
    shape = [(-1.45, top), (-1.45, top - 0.10), (-1.22, low), (-0.72, low), (-0.46, low - 0.14), (0.46, low - 0.14), (0.72, low), (1.22, low), (1.45, top - 0.10), (1.45, top)]
    parts.append(plate([shape, lancet(0, 0.2, low - 0.07, low + 0.04, 6), foils(-0.36, low + 0.07, 0.085, 4, 5), foils(0.36, low + 0.07, 0.085, 4, 5)], f, f - 0.05, IRON, 0.010))
    parts.append(tube([(-0.5, y - 0.03, f - 0.12), (0.5, y - 0.03, f - 0.12)], 0.02, STEEL, 6))
    parts.append(tube([(-reach, y - 0.17, f + 0.03), (reach, y - 0.17, f + 0.03)], 0.016, STEEL, 6))
    return join(parts)


def under(fine=True):
    parts = []
    # Sole bar: a channel, with bolts.
    parts.append(box(13.6, 0.07, 0.14, 0, -0.51, 2.48, IRON, 0.012))
    parts.append(box(13.6, 0.30, 0.04, 0, -0.66, 2.43, IRON, 0.010))
    parts.append(box(13.6, 0.05, 0.14, 0, -0.825, 2.48, IRON, 0.012))
    for i in range(-33, 34):
        parts.append(rivet(0.016, STEEL, 6).at(i * 0.2, -0.60, 2.45))
        parts.append(rivet(0.016, STEEL, 6).at(i * 0.2, -0.74, 2.45))
    for i in range(-6, 7):
        parts.append(box(0.05, 0.28, 0.12, i * 1.025, -0.665, 2.475, IRON, 0.01))
    # Truss rods, with queen posts and turnbuckles.
    for z in (2.33, 2.20):
        parts.append(tube([(-3.25, -0.80, z), (-1.75, -1.17, z), (1.75, -1.17, z), (3.25, -0.80, z)], 0.022, STEEL, 8))
    for s in (-1, 1):
        parts.append(tube([(s * 1.75, -0.84, 2.265), (s * 1.75, -1.17, 2.265)], [0.055, 0.032], IRON, 8))
        parts.append(box(0.10, 0.06, 0.24, s * 1.75, -1.175, 2.265, IRON, 0.012))
        parts.append(tube([(s * 0.34, -1.17, 2.33), (s * 0.16, -1.17, 2.33)], 0.042, GOLD, 6))
    # Battery boxes, slung, with strapped lids and pointed louvres.
    for x in (-0.95, 0.95):
        parts.append(box(1.15, 0.30, 0.55, x, -0.99, 1.95, IRON, 0.018))
        parts.append(box(1.19, 0.035, 0.58, x, -0.855, 1.95, IRON, 0.010))
        for d in (-0.40, 0.40):
            parts.append(box(0.045, 0.32, 0.02, x + d, -0.99, 2.235, OLD, 0.006))
        for d in np.linspace(-0.27, 0.27, 6):
            parts.append(plate([lancet(x + d, 0.055, -1.09, -0.96, 4)], 2.232, 2.22, DARK, 0.002))
    # A reservoir and its pipe.
    parts.append(lathe([(0, -0.55), (0.10, -0.53), (0.15, -0.47), (0.15, 0.47), (0.10, 0.53), (0, 0.55)], IRON, 20, 40).rz(math.pi / 2).at(2.75, -1.02, 1.80))
    for d in (-0.3, 0.3):
        parts.append(lathe([(0.158, -0.02), (0.158, 0.02)], OLD, 20).rz(math.pi / 2).at(2.75 + d, -1.02, 1.80))
    parts.append(tube([(-6.6, -0.90, 2.36), (6.6, -0.90, 2.36)], 0.020, STEEL, 6))
    gear = bogie(fine)
    parts += [gear.at(-4.75), gear.at(4.75)]
    return join(parts)


# ---------------------------------------------------------------- put together
def build(ours):
    near, far = flank(ours, True), behind(ours)
    low = under()
    parts = [near, far.scale(1, 1, -1), roof(), drifts(), cresting(), low]
    vent = ventilator()
    parts += [vent.at(x) for x in VENTS]
    wall = end(ours)
    parts.append(wall.ry(math.pi / 2).at(HALF, 0, 0))
    parts.append(end(ours, False).ry(-math.pi / 2).at(-HALF, 0, 0))
    lamp = corner_lantern()
    parts += [lamp, lamp.scale(-1), lamp.scale(1, 1, -1)]
    # The floor, and the far wheels, which show under it at a distance.
    parts.append(box(13.6, 0.10, 4.95, 0, -0.52, 0, DARK, 0.01))
    turn = wheel().ry(math.pi)
    parts += [turn.at(s * 4.75 + d, -0.92, -1.72) for s in (-1, 1) for d in (-1.02, 1.02)]
    for s in (-1, 1):
        for d in (-1.02, 1.02):
            parts.append(tube([(s * 4.75 + d, -0.92, -1.7), (s * 4.75 + d, -0.92, 1.7)], 0.07, IRON, 10))
    soup = join(parts)
    return weather(soup)


def weather(soup):
    """Uneven paint, grime low down, and a dusting of snow on whatever faces the sky."""
    p = soup.pos
    dull = (soup.fin[..., 1] < 0.05) & (soup.col.min(-1) < 0.4)
    lump = noise(p * [1.3, 2.4, 1.3], 4) * 0.6 + noise(p * [6, 9, 6], 5) * 0.4
    streak = noise(p * [9.0, 0.7, 3.0], 6)
    tone = 1 + 0.16 * lump + 0.09 * streak
    tone *= 0.72 + 0.28 * np.clip((p[..., 1] + 1.3) / 1.6, 0, 1)
    soup.col = np.where(dull[..., None], soup.col * tone[..., None], soup.col)
    up = np.clip((soup.nor[..., 1] - 0.60) / 0.3, 0, 1)
    dust = np.clip(up * (0.62 + 0.55 * noise(p * [5, 5, 14], 8)), 0, 0.92) * dull
    dust *= (np.abs(p[..., 2]) > 2.63) | (p[..., 1] > 3.0) | (np.abs(p[..., 0]) > HALF)
    soup.col = soup.col * (1 - dust[..., None]) + SNOW[0] * dust[..., None]
    soup.fin[..., 0] *= 1 - dust
    return soup


def shade(soup, samples=48, reach=0.6):
    """How much of the sky each corner sees, baked on the finished thing."""
    n = len(soup)
    mesh = bpy.data.meshes.new("shade")
    mesh.vertices.add(n * 3)
    mesh.vertices.foreach_set("co", soup.pos.astype("f4").ravel())
    mesh.loops.add(n * 3)
    mesh.loops.foreach_set("vertex_index", np.arange(n * 3))
    mesh.polygons.add(n)
    mesh.polygons.foreach_set("loop_start", np.arange(n) * 3)
    mesh.update()
    mesh.normals_split_custom_set(soup.nor.reshape(-1, 3).astype("f4").tolist())
    thing = bpy.data.objects.new("shade", mesh)
    scene = bpy.context.scene
    scene.collection.objects.link(thing)
    layer = mesh.color_attributes.new("ao", "FLOAT_COLOR", "CORNER")
    mesh.color_attributes.active_color = layer
    material = bpy.data.materials.new("shade")
    material.use_nodes = True
    nodes, links = material.node_tree.nodes, material.node_tree.links
    nodes.clear()
    ao, light, out = nodes.new("ShaderNodeAmbientOcclusion"), nodes.new("ShaderNodeEmission"), nodes.new("ShaderNodeOutputMaterial")
    ao.samples, ao.inputs["Distance"].default_value = 16, reach
    links.new(ao.outputs["AO"], light.inputs["Color"])
    links.new(light.outputs[0], out.inputs["Surface"])
    mesh.materials.append(material)
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = samples
    bpy.ops.object.select_all(action="DESELECT")
    thing.select_set(True)
    bpy.context.view_layer.objects.active = thing
    bpy.ops.object.bake(type="EMIT", target="VERTEX_COLORS")
    got = np.empty(n * 12, "f4")
    mesh.color_attributes["ao"].data.foreach_get("color", got)
    bpy.data.objects.remove(thing)
    bpy.data.meshes.remove(mesh)
    return got.reshape(n, 3, 4)[..., 0]


def fanned(tri, count, near=20):
    """The triangles in an order that goes round one corner after another, which packs to a third of the size."""
    tri = np.asarray(tri)
    order = np.argsort(tri.ravel(), kind="stable")
    start = np.searchsorted(tri.ravel()[order], np.arange(count + 1)).tolist()
    around, corners = (order // 3).tolist(), tri.tolist()
    live = np.bincount(tri.ravel(), minlength=count).tolist()
    seen, done, out, trail = [0] * count, [False] * len(corners), [], []
    clock, scan, at = near + 1, 0, 0
    while at >= 0:
        ring_ = []
        for t in around[start[at] : start[at + 1]]:
            if not done[t]:
                done[t] = True
                out.append(t)
                for c in corners[t]:
                    trail.append(c)
                    ring_.append(c)
                    live[c] -= 1
                    if clock - seen[c] > near:
                        seen[c] = clock
                        clock += 1
        at, best = -1, -1
        for c in ring_:
            if live[c] > 0:
                age = clock - seen[c]
                rank = age if age + 2 * live[c] <= near else 0
                if rank > best:
                    best, at = rank, c
        while at < 0 and trail:
            c = trail.pop()
            if live[c] > 0:
                at = c
        while at < 0 and scan < count:
            if live[scan] > 0:
                at = scan
            scan += 1
    return tri[out]


def write(nodes, path):
    out = Glb()
    out.json["materials"] = [{"name": "train", "doubleSided": True, "pbrMetallicRoughness": {"metallicFactor": 0.0, "roughnessFactor": 0.6}}]
    for name, soup in nodes:
        ao = shade(soup)
        glow = soup.fin[..., 1]
        ao = np.where(glow > 0.05, 1 - (1 - ao) * 0.5, ao)
        pos = np.round(soup.pos.reshape(-1, 3) * 2048) / 2048
        nor = np.round(soup.nor.reshape(-1, 3) * 127)
        col = np.round(np.clip(soup.col.reshape(-1, 3), 0, 1) * 512) / 512
        fin = np.round(soup.fin.reshape(-1, 2) * 64) / 64
        first, index = weld([pos, nor / 127, col, fin])
        shadow = np.bincount(index, ao.ravel()) / np.bincount(index)
        shadow = np.round(np.clip(shadow, 0, 1) * 255) / 255
        tri = index.reshape(-1, 3)
        flat = (tri[:, 0] == tri[:, 1]) | (tri[:, 1] == tri[:, 2]) | (tri[:, 0] == tri[:, 2])
        tri = fanned(tri[~flat], len(first))
        # Number the corners in the order they are first used, which packs smaller.
        _, when = np.unique(tri.ravel(), return_index=True)
        order = tri.ravel()[np.sort(when)]
        new = np.empty(len(first), "u4")
        new[order] = np.arange(len(order))
        tri, rows = new[tri], first[order]
        rgba = np.column_stack([np.minimum(np.round(col[rows] * 512) * 128, 65535), np.round(shadow[order] * 255) * 256]).astype("u2")
        attributes = {
            "POSITION": out.add(pos[rows].astype("f4"), 34962, bounds=True),
            "NORMAL": out.add(np.column_stack([nor[rows], np.zeros(len(rows))]).astype("i1"), 34962, normalised=True, width=3),
            "COLOR_0": out.add(rgba, 34962, normalised=True),
            "TEXCOORD_0": out.add(fin[rows].astype("f4"), 34962),
        }
        out.json["meshes"].append({"name": name, "primitives": [{"attributes": attributes, "indices": out.add(tri.ravel().astype("u4"), 34963), "material": 0}]})
        out.json["scenes"][0]["nodes"].append(out.node(name=name, mesh=len(out.json["meshes"]) - 1))
        print(f"{name}: {len(tri)} triangles, {len(rows)} corners, x {pos[:, 0].min():.2f} {pos[:, 0].max():.2f}, y {pos[:, 1].min():.2f} {pos[:, 1].max():.2f}, z {pos[:, 2].min():.3f} {pos[:, 2].max():.3f}")
    print(out.save(path) // 1024, "KB before packing")


def clear(soup):
    """The game's room and its three windows must be left empty."""
    lo, hi = soup.pos.min(1), soup.pos.max(1)
    e = 1e-3
    k = np.array([(i, j, 12 - i - j) for i in range(13) for j in range(13 - i)]) / 12
    near = soup.keep((np.abs(lo[:, 0] + hi[:, 0]) < 13.2) & (lo[:, 1] < 3.0) & (hi[:, 1] > -0.4))
    spots = np.abs(np.einsum("ka,nab->nkb", k, near.pos) - [0, 1.3, 0]) < [6.6 - e, 1.7 - e, 2.5 - e]
    room_ = spots.all(-1).any(-1)
    print("standing in the room:", int(room_.sum()))
    for i in (-1, 0, 1):
        x = i * BAY
        inside = (lo[:, 0] < x + 0.82 - e) & (hi[:, 0] > x - 0.82 + e) & (lo[:, 1] < HEAD - e) & (hi[:, 1] > SILL + e)
        print("standing in window", i, ":", int(inside.sum()))


if __name__ == "__main__":
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ours, other = build(True), build(False)
    clear(ours)
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    write([("coach", other), ("ours", ours)], OUT)
