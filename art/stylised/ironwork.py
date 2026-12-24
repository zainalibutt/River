"""A small foundry: bevelled plates, mouldings, turned work, pipes, crockets and snow as plain arrays.

Everything is in the game's own space (x along the train, y up, z to the camera's side). A shape
is first a `Raw` (points and triangles), then a `Soup` of loose corners that carry their finish.
"""

from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np
from mathutils import Vector
from mathutils.geometry import delaunay_2d_cdt

from glb import KIND, Glb, weld

KIND[np.dtype("i2")] = 5122

TAU = 2 * math.pi


# ---------------------------------------------------------------- frames
def frame(o, u, v, s=1.0):
    """u to the right, v up, w = u x v out of the page."""
    u, v = np.array(u, float), np.array(v, float)
    u /= np.linalg.norm(u)
    v = v - u * (u @ v)
    v /= np.linalg.norm(v)
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = u * s, v * s, np.cross(u, v) * s, o
    return m


def side(x=0, y=0, z=0, s=1.0):
    return frame((x, y, z), (1, 0, 0), (0, 1, 0), s)


def front(x=0, y=0, z=0, s=1.0):
    return frame((x, y, z), (0, 0, -1), (0, 1, 0), s)


def upright(x=0, y=0, z=0, s=1.0, turn=0.0):
    """w is up."""
    c, d = math.cos(turn), math.sin(turn)
    return frame((x, y, z), (d, 0, c), (c, 0, -d), s)


def along(x=0, y=0, z=0, s=1.0):
    """w is towards the nose."""
    return frame((x, y, z), (0, 1, 0), (0, 0, 1), s)


def spin(a):
    m = np.eye(4)
    m[0, 0] = m[1, 1] = math.cos(a)
    m[0, 1], m[1, 0] = -math.sin(a), math.sin(a)
    return m


def move(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = x, y, z
    return m


def scale(x, y=None, z=None):
    return np.diag([x, x if y is None else y, x if z is None else z, 1.0])


MIRROR = np.diag([1.0, 1.0, -1.0, 1.0])


# ---------------------------------------------------------------- shapes
class Raw:
    def __init__(self, p, t):
        self.p, self.t = np.asarray(p, float).reshape(-1, 3), np.asarray(t, int).reshape(-1, 3)

    def warp(self, fn):
        return Raw(fn(self.p), self.t)

    def __add__(self, other):
        return Raw(np.concatenate([self.p, other.p]), np.concatenate([self.t, other.t + len(self.p)]))


class Soup:
    """Loose corners: place, normal, and finish (r, g, b, gloss, glow)."""

    def __init__(self, p=None, n=None, f=None):
        self.p = np.zeros((0, 3)) if p is None else p
        self.n = np.zeros((0, 3)) if n is None else n
        self.f = np.zeros((0, 5)) if f is None else f

    def at(self, mats):
        mats = np.asarray(mats, float).reshape(-1, 4, 4)
        k, m = len(mats), len(self.p)
        turn = mats[:, :3, :3]
        p = np.einsum("kij,mj->kmi", turn, self.p) + mats[:, None, :3, 3]
        n = np.einsum("kji,mj->kmi", np.linalg.inv(turn), self.n)
        n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
        for i in np.flatnonzero(np.linalg.det(turn) < 0):    # a mirrored casting is still the right way out
            p[i] = p[i].reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3)
            n[i] = n[i].reshape(-1, 3, 3)[:, ::-1].reshape(-1, 3)
        f = np.tile(self.f, (k, 1))
        if (np.linalg.det(turn) < 0).any():
            f = f.reshape(k, m, 5)
            for i in np.flatnonzero(np.linalg.det(turn) < 0):
                f[i] = f[i].reshape(-1, 3, 5)[:, ::-1].reshape(-1, 5)
            f = f.reshape(-1, 5)
        return Soup(p.reshape(-1, 3), n.reshape(-1, 3), f)


def finish(raw: Raw, mat, angle=50.0) -> Soup:
    """Corner normals: neighbours within `angle` share, by area, so flats stay flat and bevels roll."""
    p, t = raw.p, raw.t
    key = np.round(p, 5) + 0.0
    _, same = np.unique(key, axis=0, return_inverse=True)
    v = same.ravel()[t]
    flat = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    area = np.linalg.norm(flat, axis=1)
    keep = (area > 1e-9) & (v[:, 0] != v[:, 1]) & (v[:, 1] != v[:, 2]) & (v[:, 0] != v[:, 2])
    t, v, flat, area = t[keep], v[keep], flat[keep], area[keep]
    unit = flat / area[:, None]
    face = np.repeat(np.arange(len(t)), 3)
    vert = v.ravel()
    order = np.argsort(vert, kind="stable")
    counts = np.bincount(vert, minlength=same.max() + 1)
    start = np.concatenate([[0], np.cumsum(counts)[:-1]])
    k = counts[vert]
    a = np.repeat(np.arange(len(vert)), k)
    step = np.arange(k.sum()) - np.repeat(np.cumsum(k) - k, k)
    b = order[start[vert[a]] + step]
    near = np.einsum("ij,ij->i", unit[face[a]], unit[face[b]]) > math.cos(math.radians(angle))
    a, b = a[near], b[near]
    n = np.stack([np.bincount(a, flat[face[b], i], len(vert)) for i in range(3)], 1)
    n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
    q = p[t.ravel()]
    f = np.asarray(mat(q) if callable(mat) else np.tile(mat, (len(q), 1)), float)
    return Soup(q, n, f)


class Kit:
    def __init__(self):
        self.parts: list[Soup] = []

    def add(self, thing, mat=None, to=None, both=False, angle=50.0):
        soup = thing if isinstance(thing, Soup) else thing.soup() if isinstance(thing, Kit) else finish(thing, mat, angle)
        if to is not None:
            soup = soup.at(to)
        self.parts.append(soup)
        if both:
            self.parts.append(soup.at(MIRROR))
        return self

    def soup(self) -> Soup:
        return Soup(*(np.concatenate([getattr(s, k) for s in self.parts]) for k in "pnf"))


# ---------------------------------------------------------------- flat outlines
def arc(cx, cy, r, a0, a1, n):
    a = np.linspace(a0, a1, n)
    return np.stack([cx + r * np.cos(a), cy + r * np.sin(a)], 1)


def ring(r, n=48, cx=0.0, cy=0.0):
    return arc(cx, cy, r, 0, TAU, n + 1)[:-1]


def pointed(a, rise, n=8, x=0.0, y=0.0):
    """The two arcs of a pointed arch, right springing to left."""
    c = (rise * rise - a * a) / (2 * a)
    top = math.atan2(rise, c)
    right = arc(-c, 0, a + c, 0, top, n)
    left = right[::-1][1:] * (-1, 1)
    return np.concatenate([right, left]) + (x, y)


def lancet(x, y, a, high, rise, n=7):
    return np.concatenate([[(x + a, y)], pointed(a, rise, n, x, y + high), [(x - a, y)]])


def foil(n, d, r, seg=6, x=0.0, y=0.0, turn=math.pi / 2):
    """n round lobes that meet in cusps."""
    half = math.pi / n
    t = d * math.cos(half) + math.sqrt(max(r * r - (d * math.sin(half)) ** 2, 0))
    lobe = math.atan2(t * math.sin(half), t * math.cos(half) - d)
    out = []
    for k in range(n):
        a = turn + k * TAU / n
        out.append(arc(d * math.cos(a), d * math.sin(a), r, a - lobe, a + lobe, seg + 1)[:-1])
    return np.concatenate(out) + (x, y)


def rect(x0, y0, x1, y1):
    return np.array([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], float)


def soften(p, times=2, closed=True):
    p = np.asarray(p, float)
    for _ in range(times):
        q = np.roll(p, -1, 0) if closed else p[1:]
        b = p if closed else p[:-1]
        cut = np.stack([b * 0.75 + q * 0.25, b * 0.25 + q * 0.75], 1).reshape(-1, p.shape[1])
        p = cut if closed else np.concatenate([p[:1], cut, p[-1:]])
    return p


def dense(p, step=0.07, closed=True):
    """The same line with points no further apart than `step`, so that it can be bent."""
    p = np.asarray(p, float)
    ends = np.roll(p, -1, 0) if closed else p[1:]
    out = [a + (b - a) * np.linspace(0, 1, max(int(math.ceil(np.linalg.norm(b - a) / step)), 1), endpoint=False)[:, None] for a, b in zip(p, ends)]
    return np.concatenate(out + ([] if closed else [p[-1:]]))


def turned(p, a):
    p = np.asarray(p, float)
    c, s = math.cos(a), math.sin(a)
    return np.stack([p[:, 0] * c - p[:, 1] * s, p[:, 0] * s + p[:, 1] * c], 1)


def curve(points, n=6):
    """A smooth line through the points."""
    p = np.asarray(points, float)
    q = np.concatenate([[2 * p[0] - p[1]], p, [2 * p[-1] - p[-2]]])
    t = np.linspace(0, 1, n, endpoint=False)[:, None]
    out = [0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3)
           for a, b, c, d in zip(q, q[1:], q[2:], q[3:])]
    return np.concatenate(out + [p[-1:]])


def fleur(s=1.0):
    half = [(0.05, 0), (0.05, 0.1), (0.15, 0.12), (0.15, 0.2), (0.07, 0.22), (0.08, 0.33), (0.2, 0.28), (0.33, 0.32), (0.36, 0.48), (0.26, 0.6),
            (0.24, 0.5), (0.18, 0.46), (0.08, 0.5), (0.14, 0.64), (0.1, 0.8)]
    body = half + [(0, 1.04)] + [(-x, y) for x, y in half[::-1]]
    return soften(np.array(body), 1) * s


# ---------------------------------------------------------------- solids
def inside(q, polygons):
    """Even-odd: which points lie in the metal."""
    odd = np.zeros(len(q), bool)
    for poly in polygons:
        a, b = poly, np.roll(poly, -1, 0)
        for i in range(0, len(q), 20000):
            x, y = q[i:i + 20000, 0, None], q[i:i + 20000, 1, None]
            cross = (a[:, 1] > y) != (b[:, 1] > y)
            with np.errstate(divide="ignore", invalid="ignore"):
                at = a[:, 0] + (y - a[:, 1]) * (b[:, 0] - a[:, 0]) / (b[:, 1] - a[:, 1])
            odd[i:i + 20000] ^= (cross & (x < at)).sum(1) % 2 == 1
    return odd


def inset(p, by):
    """Move a closed line to its left, mitred."""
    d = np.roll(p, -1, 0) - p
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-12)
    n = np.stack([-d[:, 1], d[:, 0]], 1)
    m = n + np.roll(n, 1, 0)
    m /= np.maximum(np.linalg.norm(m, axis=1, keepdims=True), 1e-9)
    return p + m * (by / np.maximum(np.einsum("ij,ij->i", m, n), 0.5))[:, None]


def plate(outline, holes=(), depth=0.04, bevel=0.008, back=False) -> Raw:
    """A cut plate with its front edges chamfered (and the back ones, if it is seen from both sides), its back at w = 0."""
    loops = []
    for i, q in enumerate([outline, *holes]):
        q = np.asarray(q, float)
        q = q[np.linalg.norm(q - np.roll(q, 1, 0), axis=1) > 1e-5]
        area = np.sum(q[:, 0] * np.roll(q[:, 1], -1) - q[:, 1] * np.roll(q[:, 0], -1))
        loops.append(q if (area > 0) == (i == 0) else q[::-1])      # metal always on the left
    inner = [inset(q, bevel) for q in loops]
    points = np.concatenate(inner)
    edges, at = [], 0
    for q in inner:
        k = np.arange(len(q))
        edges += np.stack([at + k, at + (k + 1) % len(q)], 1).tolist()
        at += len(q)
    low, high = points.min(0), points.max(0)
    if (high - low).min() > 0.3:        # a broad plate gets points of its own, for the shade to lie on
        near = max((high - low).max() / 24, 0.11)
        gx, gy = np.meshgrid(np.arange(low[0], high[0], near), np.arange(low[1], high[1], near))
        gx[1::2] += near / 2
        q = np.stack([gx.ravel(), gy.ravel()], 1) + 0.0137
        q = q[inside(q, inner)]
        q = q[[np.min(np.sum((points - k) ** 2, 1)) > (near * 0.35) ** 2 for k in q]] if len(q) else q
        points = np.concatenate([points, q])
    flat, _, tris, *_ = delaunay_2d_cdt([Vector(q) for q in points.tolist()], edges, [], 0, 1e-6)
    flat = np.array([tuple(q) for q in flat])
    tris = np.array(tris)
    tris = tris[inside(flat[tris].mean(1), inner)]
    a, b, c = (flat[tris[:, i]] for i in range(3))
    wrong = (b - a)[:, 0] * (c - a)[:, 1] - (b - a)[:, 1] * (c - a)[:, 0] < 0
    tris[wrong] = tris[wrong][:, ::-1]
    lift = lambda q, w: np.concatenate([q, np.full((len(q), 1), w)], 1)
    raw = Raw(lift(flat, depth), tris)
    for q, r in zip(loops, inner):
        rows = [lift(q, 0), lift(q, depth - bevel), lift(r, depth)]
        if back:
            rows = [lift(r, 0), lift(q, bevel), *rows[1:]]
        raw = raw + grid(np.stack(rows, 1), closed_u=True)
    if back:
        raw = raw + Raw(lift(flat, 0), tris[:, ::-1])
    return raw


def grid(p, closed_u=False, closed_v=False) -> Raw:
    """p[u][v]: faces look along dv x du... see `strip`."""
    nu, nv = p.shape[:2]
    iu, iv = np.meshgrid(np.arange(nu if closed_u else nu - 1), np.arange(nv if closed_v else nv - 1), indexing="ij")
    a = iu * nv + iv
    b = ((iu + 1) % nu) * nv + iv
    c = ((iu + 1) % nu) * nv + (iv + 1) % nv
    d = iu * nv + (iv + 1) % nv
    return Raw(p.reshape(-1, 3), np.stack([a, b, c, a, c, d], -1).reshape(-1, 3))


def turn(profile, n=32, a0=0.0, a1=TAU) -> Raw:
    """Lathe work about w: (radius, height) read from the bottom outside upwards."""
    prof = np.asarray(profile, float)
    whole = abs(a1 - a0 - TAU) < 1e-6
    a = np.linspace(a0, a1, n + (0 if whole else 1), endpoint=not whole)
    p = np.stack([np.outer(np.cos(a), prof[:, 0]), np.outer(np.sin(a), prof[:, 0]), np.tile(prof[:, 1], (len(a), 1))], -1)
    return grid(p, closed_u=whole)


ROLL = np.array([(0.5, 0), (0.5, 0.5), (0.24, 1), (-0.24, 1), (-0.5, 0.5), (-0.5, 0)])
STEP = np.array([(0.5, 0), (0.5, 0.45), (0.4, 0.55), (0.3, 0.55), (0.26, 0.62), (0.2, 0.92), (0.08, 1), (-0.08, 1), (-0.2, 0.92), (-0.26, 0.62), (-0.3, 0.55), (-0.4, 0.55),
                 (-0.5, 0.45), (-0.5, 0)])


def stroke(path, wide, high, closed=False, profile=ROLL, base=0.0) -> Raw:
    """A moulding run along a flat path, mitred at the corners."""
    path = np.asarray(path, float)
    if closed:
        before, after = path - np.roll(path, 1, 0), np.roll(path, -1, 0) - path
    else:
        d = np.diff(path, axis=0)
        before, after = np.concatenate([d[:1], d]), np.concatenate([d, d[-1:]])
    before /= np.maximum(np.linalg.norm(before, axis=1, keepdims=True), 1e-9)
    after /= np.maximum(np.linalg.norm(after, axis=1, keepdims=True), 1e-9)
    mid = before + after
    mid /= np.maximum(np.linalg.norm(mid, axis=1, keepdims=True), 1e-9)
    grow = 1 / np.maximum(np.einsum("ij,ij->i", mid, after), 0.45)
    right = np.stack([mid[:, 1], -mid[:, 0]], 1) * grow[:, None]
    p = np.zeros((len(path), len(profile), 3))
    p[..., :2] = path[:, None] + right[:, None] * (profile[:, 0] * wide)[None, :, None]
    p[..., 2] = base + profile[:, 1] * high
    raw = grid(p, closed_u=closed)
    if not closed:      # stop the ends
        k = len(profile)
        fan = np.array([(0, i, i + 1) for i in range(1, k - 1)])
        raw.t = np.concatenate([raw.t, fan, (len(path) - 1) * k + fan[:, ::-1]])
    return raw


def pipe(path, r, n=8, closed=False, caps=True) -> Raw:
    p = np.asarray(path, float)
    r = np.broadcast_to(np.asarray(r, float), len(p))
    d = np.roll(p, -1, 0) - np.roll(p, 1, 0) if closed else np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    u = np.cross(d[0], (0, 1, 0) if abs(d[0][1]) < 0.9 else (1, 0, 0))
    us = []
    for k in d:
        u = u - k * (u @ k)
        u /= np.linalg.norm(u)
        us.append(u)
    us = np.array(us)
    w = np.cross(d, us)
    a = np.arange(n) / n * TAU
    q = p[:, None] + r[:, None, None] * (us[:, None] * np.cos(a)[None, :, None] + w[:, None] * np.sin(a)[None, :, None])
    raw = grid(q, closed_u=closed, closed_v=True)
    raw.t = raw.t[:, ::-1]
    if caps and not closed:
        fan = np.array([(0, i, i + 1) for i in range(1, n - 1)])
        raw.t = np.concatenate([raw.t, fan[:, ::-1], (len(p) - 1) * n + fan])
    return raw


def box(x0, y0, z0, x1, y1, z1, b=0.012) -> Raw:
    """A block with chamfered edges and corners."""
    c, h = np.array([x0 + x1, y0 + y1, z0 + z1]) / 2, np.abs([x1 - x0, y1 - y0, z1 - z0]) / 2
    b = min(b, h.min() * 0.9)
    s = np.array([(i, j, k) for i in (-1, 1) for j in (-1, 1) for k in (-1, 1)])
    p = np.concatenate([s * (h - b * (1 - np.eye(3)[a])) for a in range(3)])     # 8 corners pulled in, a face at a time
    index = {tuple(v): i for i, v in enumerate(s)}
    faces = []
    for a in range(3):
        o1, o2 = [i for i in range(3) if i != a]
        for sign in (-1, 1):
            quad = []
            for m, n in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
                v = [0, 0, 0]
                v[a], v[o1], v[o2] = sign, m, n
                quad.append(a * 8 + index[tuple(v)])
            faces.append(quad)
            for other in (o for o in (o1, o2) if o > a):
                last = 3 - a - other
                for sgn in (-1, 1):
                    v = lambda l: tuple(sign if i == a else sgn if i == other else l for i in range(3))
                    faces.append([a * 8 + index[v(-1)], a * 8 + index[v(1)], other * 8 + index[v(1)], other * 8 + index[v(-1)]])
    t = [f[i] for f in faces for i in (0, 1, 2, 0, 2, 3)] + [k * 8 + i for i in range(8) for k in range(3)]
    t = np.array(t).reshape(-1, 3)
    n = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]])
    out = np.einsum("ij,ij->i", n, p[t].mean(1)) < 0
    t[out] = t[out][:, ::-1]
    return Raw(p + c, t)


def ball(r, n=12, m=6, squash=1.0) -> Raw:
    a = np.linspace(-math.pi / 2, math.pi / 2, m + 1)
    return turn(np.stack([np.maximum(np.cos(a) * r, 0), np.sin(a) * r * squash], 1), n)


def rivet(r=0.022, n=7) -> Raw:
    return turn([(r, 0), (r * 0.82, r * 0.5), (0, r * 0.78)], n)


def hexnut(r=0.035, h=0.03) -> Raw:
    return turn([(r, 0), (r, h * 0.75), (r * 0.85, h), (0, h)], 6)


def crocket() -> Raw:
    """A curled bud, a unit tall, growing along v and leaning out along u."""
    p = curve([(-0.1, 0.0, 0), (0.35, 0.2, 0), (0.72, 0.5, 0), (0.82, 0.92, 0), (0.55, 1.05, 0), (0.42, 0.85, 0)], 2)
    r = np.interp(np.linspace(0, 5, len(p)), range(6), (0.2, 0.17, 0.17, 0.24, 0.2, 0.07))
    return pipe(p, r, 6)


# ---------------------------------------------------------------- snow
def noise(shape, cells, seed):
    rng = np.random.default_rng(seed)
    out = np.zeros(shape)
    for k, share in ((1, 0.6), (2.3, 0.28), (5, 0.12)):
        gu, gv = max(int(cells[0] * k), 1) + 2, max(int(cells[1] * k), 1) + 2
        g = rng.random((gu, gv))
        u, v = np.linspace(0, gu - 1.001, shape[0]), np.linspace(0, gv - 1.001, shape[1])
        iu, iv = u.astype(int), v.astype(int)
        fu, fv = ((x - i) ** 2 * (3 - 2 * (x - i)) for x, i in ((u, iu), (v, iv)))
        fu, fv = fu[:, None], fv[None]
        out += share * ((g[iu][:, iv] * (1 - fu) + g[iu + 1][:, iv] * fu) * (1 - fv) + (g[iu][:, iv + 1] * (1 - fu) + g[iu + 1][:, iv + 1] * fu) * fv)
    return out


def drift(p0, p1, across, wide, high, seed=0, cell=0.35) -> Raw:
    """A ragged ridge of lying snow from p0 to p1."""
    p0, p1, across = (np.asarray(x, float) for x in (p0, p1, across))
    long = np.linalg.norm(p1 - p0)
    nu = max(int(long / 0.07), 4) + 1
    u = np.linspace(0, 1, nu)
    lump = noise((nu, 2), (long / cell, 1), seed)
    end = np.clip(np.minimum(u, 1 - u) * long / 0.12, 0, 1) ** 0.5
    w = wide * (0.35 + 0.9 * lump[:, 0]) * end
    h = high * np.clip(0.2 + 1.3 * lump[:, 1], 0.1, 2) * end
    a = np.linspace(0, math.pi, 7)
    up = np.cross(p1 - p0, across)
    up *= (1 if up[1] >= 0 else -1) / np.linalg.norm(up)
    p = (p0 + u[:, None] * (p1 - p0))[:, None] + across * (np.cos(a) * w[:, None] / 2)[..., None] + up * (np.sin(a) * h[:, None] - 0.004)[..., None]
    raw = grid(p)
    n = np.cross(raw.p[raw.t[:, 1]] - raw.p[raw.t[:, 0]], raw.p[raw.t[:, 2]] - raw.p[raw.t[:, 0]])
    if (n @ up).sum() < 0:
        raw.t = raw.t[:, ::-1]
    return raw


def blanket(surface, nu, nv, thick, seed, cut=0.45, cells=(6, 4), lean=0.0) -> Raw:
    """Snow over a surface(u, v) -> (points, normals); bare where the noise falls under `cut`. `lean` favours v = 0."""
    u, v = np.meshgrid(np.linspace(0, 1, nu), np.linspace(0, 1, nv), indexing="ij")
    p, n = surface(u, v)
    edge = np.minimum(np.minimum(u, 1 - u) * nu, np.minimum(v, 1 - v) * nv) / 1.5
    h = np.clip((noise((nu, nv), cells, seed) + lean * (0.5 - v) - cut) * 7, -0.35, 1) * np.clip(edge, 0, 1)
    lumps = 0.75 + 0.5 * noise((nu, nv), (cells[0] * 2, cells[1] * 2), seed + 1)
    raw = grid(p + n * (thick * h * lumps)[..., None])
    raw.t = raw.t[(h.ravel()[raw.t] > 0).any(1)]
    q = raw.p[raw.t]
    m = np.cross(q[:, 1] - q[:, 0], q[:, 2] - q[:, 0])
    if (m[:, 1]).sum() < 0:
        raw.t = raw.t[:, ::-1]
    return raw


# ---------------------------------------------------------------- shading and writing
def shade(p, n, index, samples=32, reach=0.6, ground=-1.4, hands=8):
    """How much open air each vertex sees: rays over its hemisphere, shared out among a few processes."""
    if ground is not None:      # the snow under the train
        k = len(p)
        floor = np.array([(-60, ground, -60), (60, ground, -60), (60, ground, 60), (-60, ground, 60)])
        solid, faces = np.concatenate([p, floor]), np.concatenate([index, k + np.array([0, 2, 1, 0, 3, 2])])
    else:
        solid, faces = p, index
    with tempfile.TemporaryDirectory() as folder:
        np.savez(os.path.join(folder, "in.npz"), p=p, n=n, solid=solid, faces=faces, samples=samples, reach=reach)
        jobs = [subprocess.Popen([bpy.app.binary_path, "-b", "--factory-startup", "--python-exit-code", "1", "-P", os.path.abspath(__file__), "--", folder, str(i), str(hands)],
                                 stdout=subprocess.DEVNULL) for i in range(hands)]
        if any([job.wait() for job in jobs]):
            raise RuntimeError("the shading failed")
        out = np.empty(len(p))
        for i in range(hands):
            out[i::hands] = np.load(os.path.join(folder, f"{i}.npy"))
    return out


def unbury(air, index, least=0.07, rounds=4):
    """A corner that ends inside another casting sees nothing: it borrows from its neighbours, or its whole face would go dark."""
    air, lost = air.copy(), air < least
    t = index.reshape(-1, 3)
    a = np.concatenate([t[:, 0], t[:, 1], t[:, 2], t[:, 1], t[:, 2], t[:, 0]])
    b = np.concatenate([t[:, 1], t[:, 2], t[:, 0], t[:, 0], t[:, 1], t[:, 2]])
    for _ in range(rounds):
        use = lost[a] & ~lost[b]
        total, count = np.bincount(a[use], air[b[use]], len(air)), np.bincount(a[use], minlength=len(air))
        got = count > 0
        air[got] = np.maximum(air[got], 0.8 * total[got] / count[got])
        lost &= ~got
    return air


def shade_share(folder, i, hands):
    from mathutils.bvhtree import BVHTree
    a = np.load(os.path.join(folder, "in.npz"))
    tree = BVHTree.FromPolygons(a["solid"].tolist(), a["faces"].reshape(-1, 3).tolist(), all_triangles=True)
    p, n, samples, reach = a["p"][i::hands], a["n"][i::hands], int(a["samples"]), float(a["reach"])
    k = np.arange(samples) + 0.5
    r, t = np.sqrt(k / samples), k * math.pi * (3 - math.sqrt(5))
    rays = np.stack([r * np.cos(t), r * np.sin(t), np.sqrt(1 - r * r)], 1)
    help_ = np.where(np.abs(n[:, 1:2]) < 0.9, (0.0, 1.0, 0.0), (1.0, 0.0, 0.0))
    u = np.cross(help_, n)
    u /= np.linalg.norm(u, axis=1, keepdims=True)
    v = np.cross(n, u)
    shut = np.zeros(len(p))
    start = [Vector(q) for q in (p + n * 0.003).tolist()]
    cast = tree.ray_cast
    for d in rays:
        way = (u * d[0] + v * d[1] + n * d[2]).tolist()
        shut += [0.0 if (h := cast(q, w, reach)[3]) is None else 1 - (h / reach) ** 1.5 for q, w in zip(start, way)]
    np.save(os.path.join(folder, f"{i}.npy"), 1 - shut / samples)


def refine(s: Soup, long=0.3, least=0.006) -> Soup:
    """Broad flats are cut smaller, so that the shade can fall across them and not only at their corners."""
    p, n, f = (x.reshape(-1, 3, x.shape[1]) for x in (s.p, s.n, s.f))
    done, whose = [], np.arange(len(p))
    for _ in range(14):
        side_ = np.linalg.norm(np.roll(p, -1, 1) - p, axis=2)
        area = np.linalg.norm(np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]), axis=1) / 2
        big = (side_.max(1) > long) & (area > least)
        done.append((p[~big], n[~big], f[~big], whose[~big]))
        if not big.any():
            break
        turn_ = (side_[big].argmax(1)[:, None] + np.arange(3)) % 3      # the longest edge first
        out = []
        for x in (p[big], n[big], f[big]):
            x = np.take_along_axis(x, turn_[..., None], 1)
            m = (x[:, 0] + x[:, 1]) / 2
            out.append(np.concatenate([np.stack([x[:, 0], m, x[:, 2]], 1), np.stack([m, x[:, 1], x[:, 2]], 1)]))
        p, n, f = out
        whose = np.tile(whose[big], 2)
        n = n / np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-9)
    else:
        done.append((p, n, f, whose))
    order = np.argsort(np.concatenate([d[3] for d in done]), kind="stable")     # neighbours stay together: it packs smaller
    return Soup(*(np.concatenate([d[i] for d in done])[order].reshape(-1, done[0][i].shape[2]) for i in range(3)))


def write(nodes: dict[str, Soup], path: str, samples=48, ground=("engine",)) -> int:
    glb = Glb()
    glb.json["materials"] = [{"name": "iron", "pbrMetallicRoughness": {"metallicFactor": 0.4, "roughnessFactor": 0.5}}]
    total = 0
    for name, s in nodes.items():
        s = refine(s)
        p = np.round(s.p * 2048) / 2048
        n = np.round(s.n * 255) / 255
        first, index = weld([p, n * 0.05, s.f])
        order = np.full(len(first), -1, "i8")       # number vertices as they are met: it packs far smaller
        seen, at = np.unique(index, return_index=True)
        order[seen[np.argsort(at)]] = np.arange(len(seen))
        keep = np.empty(len(first), "i8")
        keep[order] = first
        index = order[index].astype("u4")
        t = index.reshape(-1, 3)
        index = t[(t[:, 0] != t[:, 1]) & (t[:, 1] != t[:, 2]) & (t[:, 0] != t[:, 2])].ravel()
        p, n, f = p[keep], n[keep], s.f[keep]
        air = shade(p, n, index, samples, ground=-1.4 if name in ground else None) if samples else np.ones(len(p))
        if samples:     # small pieces wholly buried in others are never seen
            t = index.reshape(-1, 3)
            small = np.linalg.norm(p[t] - p[np.roll(t, -1, 1)], axis=2).max(1) < 0.12
            index = t[~(small & (air[t] < 0.03).all(1))].ravel()
            used = np.unique(index)
            back = np.zeros(len(p), "i8")
            back[used] = np.arange(len(used))
            p, n, f, air, index = p[used], n[used], f[used], air[used], back[index].astype("u4")
            air = unbury(air, index)
        n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
        colour = np.concatenate([np.clip(f[:, :3], 0, 1), np.round(air * 85)[:, None] / 85], 1)
        glb.json["meshes"].append({"name": name, "primitives": [{"material": 0, "indices": glb.add(index, 34963), "attributes": {
            "POSITION": glb.add(p.astype("f4"), 34962, True),
            "NORMAL": glb.add(np.pad(np.round(n * 255) * 128, ((0, 0), (0, 1))).astype("i2"), 34962, normalised=True, width=3),
            "COLOR_0": glb.add(np.round(colour * 65535).astype("u2"), 34962, normalised=True),
            "TEXCOORD_0": glb.add(f[:, 3:].astype("f4"), 34962)}}]})
        glb.json["scenes"][0]["nodes"].append(glb.node(name=name, mesh=len(glb.json["meshes"]) - 1))
        print(f"{name}: {len(index) // 3} triangles, {len(p)} vertices, from {p.min(0).round(2)} to {p.max(0).round(2)}, air {air.mean():.2f}")
        total += len(index) // 3
    size = glb.save(path)
    print(f"all: {total} triangles, {size / 1e6:.1f} MB unpacked")
    return total


if __name__ == "__main__":
    share = sys.argv[sys.argv.index("--") + 1:]
    shade_share(share[0], int(share[1]), int(share[2]))
