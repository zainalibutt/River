"""Signed distance fields sampled on a grid, and the mesh that comes out of them.

A character here is a handful of solids blended together rather than a sculpt. That
buys three things a fitted garment cannot give: cloth and body are cut from the same
field, so they cannot cross; every proportion is a number; and each solid belongs to
a bone, so skin weights fall out of the blend instead of being painted.

Nothing in this file imports bpy, so the shapes can be tested without Blender.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

Vec = tuple[float, float, float]
Field = Callable[[np.ndarray], np.ndarray]


def length(v: np.ndarray) -> np.ndarray:
    return np.sqrt(np.einsum("...i,...i->...", v, v))


def rotation(rx: float = 0, ry: float = 0, rz: float = 0) -> np.ndarray:
    """Euler XYZ in degrees, as a matrix whose rows are the solid's own axes."""
    a, b, c = np.radians([rx, ry, rz])
    mx = np.array([[1, 0, 0], [0, np.cos(a), -np.sin(a)], [0, np.sin(a), np.cos(a)]])
    my = np.array([[np.cos(b), 0, np.sin(b)], [0, 1, 0], [-np.sin(b), 0, np.cos(b)]])
    mz = np.array([[np.cos(c), -np.sin(c), 0], [np.sin(c), np.cos(c), 0], [0, 0, 1]])
    return (mz @ my @ mx).T


def ellipsoid(centre: Vec, radii: Vec, rot: np.ndarray | None = None) -> Field:
    c, r = np.array(centre), np.array(radii)

    def f(p):
        q = p - c
        if rot is not None:
            q = q @ rot.T
        k0 = length(q / r)
        k1 = length(q / (r * r))
        return np.where(k1 < 1e-9, -r.min(), k0 * (k0 - 1.0) / np.maximum(k1, 1e-9))

    return f


def capsule(a: Vec, b: Vec, ra: float, rb: float | None = None, squash: Vec | None = None) -> Field:
    """A tapered limb. `squash` scales space about the axis start, for a flat limb."""
    pa, pb = np.array(a), np.array(b)
    rb = ra if rb is None else rb
    s = None if squash is None else np.array(squash)

    def f(p):
        q = p - pa
        ba = pb - pa
        if s is not None:
            q, ba = q / s, ba / s
        t = np.clip(np.einsum("...i,i->...", q, ba) / max(float(ba @ ba), 1e-12), 0, 1)
        d = length(q - t[..., None] * ba) - (ra + (rb - ra) * t)
        return d if s is None else d * s.min()

    return f


def box(centre: Vec, half: Vec, radius: float = 0.0, rot: np.ndarray | None = None) -> Field:
    c, h = np.array(centre), np.array(half) - radius

    def f(p):
        q = p - c
        if rot is not None:
            q = q @ rot.T
        q = np.abs(q) - h
        return length(np.maximum(q, 0)) + np.minimum(q.max(axis=-1), 0) - radius

    return f


def plane(point: Vec, normal: Vec) -> Field:
    """Inside is behind the plane."""
    c, n = np.array(point), np.array(normal, float)
    n /= np.linalg.norm(n)
    return lambda p: np.einsum("...i,i->...", p - c, n)


def prism(points: list[tuple[float, float]], axis: int = 1, mirror: bool = False) -> Field:
    """A polygon pushed through space along one axis: the pattern piece garments are cut with."""
    poly = np.array(points, float)
    keep = [i for i in range(3) if i != axis]

    def f(p):
        q = p[..., keep]
        if mirror:
            q = np.stack([np.abs(q[..., 0]), q[..., 1]], axis=-1)
        best = np.full(q.shape[:-1], np.inf)
        inside = np.zeros(q.shape[:-1], bool)
        for i in range(len(poly)):
            a, b = poly[i], poly[(i + 1) % len(poly)]
            e, w = b - a, q - a
            t = np.clip((w @ e) / max(float(e @ e), 1e-12), 0, 1)
            best = np.minimum(best, length(w - t[..., None] * e))
            crosses = (a[1] > q[..., 1]) != (b[1] > q[..., 1])
            dy = b[1] - a[1]
            x = a[0] + (q[..., 1] - a[1]) * e[0] / (dy if abs(dy) > 1e-12 else 1e-12)
            inside ^= crosses & (q[..., 0] < x)
        return np.where(inside, -best, best)

    return f


def smin(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    if k <= 0:
        return np.minimum(a, b)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * 0.25


def smax(a: np.ndarray, b: np.ndarray, k: float) -> np.ndarray:
    return -smin(-a, -b, k)


def union(*fields: Field, k: float = 0.0) -> Field:
    def f(p):
        out = fields[0](p)
        for g in fields[1:]:
            out = smin(out, g(p), k)
        return out

    return f


def both(*fields: Field, k: float = 0.0) -> Field:
    def f(p):
        out = fields[0](p)
        for g in fields[1:]:
            out = smax(out, g(p), k)
        return out

    return f


def cut(a: Field, *tools: Field, k: float = 0.0) -> Field:
    def f(p):
        out = a(p)
        for g in tools:
            out = smax(out, -g(p), k)
        return out

    return f


def grow(a: Field, amount: float) -> Field:
    return lambda p: a(p) - amount


def mirrored(a: Field) -> Field:
    """Both sides of a solid authored on +X."""

    def f(p):
        q = p.copy()
        q[..., 0] = np.abs(q[..., 0])
        return a(q)

    return f


def moved(a: Field, offset: Vec, scale: float = 1.0, rot: np.ndarray | None = None) -> Field:
    """Place a solid authored about the origin. Rows of `rot` are its axes in the world."""
    o = np.array(offset)

    def f(p):
        q = p - o
        if rot is not None:
            q = q @ rot.T
        return a(q / scale) * scale

    return f


@dataclass(frozen=True)
class Solid:
    """A field that moves with a bone."""

    bone: str
    field: Field


BLOCK = 8
# Squashed and blended solids only bound their distance, so the coarse pass looks wider
# than a true distance would need.
MARGIN = 1.9


def sample(field: Field, low: Vec, high: Vec, step: float) -> tuple[np.ndarray, np.ndarray]:
    """The field on a grid, evaluated in full only in the blocks the surface can pass through."""
    lo = np.array(low)
    blocks = np.maximum(np.ceil((np.array(high) - lo) / step / BLOCK).astype(int), 1)
    centres = np.stack(np.meshgrid(*[(np.arange(n) + 0.5) * BLOCK * step for n in blocks], indexing="ij"), -1) + lo
    coarse = field(centres.reshape(-1, 3))
    reach = MARGIN * BLOCK * step * np.sqrt(3) / 2
    out = np.repeat(np.repeat(np.repeat(coarse.reshape(blocks), BLOCK, 0), BLOCK, 1), BLOCK, 2).astype(np.float32)
    near = np.flatnonzero(np.abs(coarse) < reach)
    corner = np.stack(np.unravel_index(near, blocks), -1) * BLOCK
    cell = np.stack(np.meshgrid(*[np.arange(BLOCK)] * 3, indexing="ij"), -1).reshape(-1, 3)
    for start in range(0, len(near), 400):
        index = corner[start : start + 400, None, :] + cell
        out[index[..., 0], index[..., 1], index[..., 2]] = field(index * step + lo)
    return out, lo


def surface(field: Field, low: Vec, high: Vec, step: float) -> tuple[np.ndarray, np.ndarray]:
    """Vertices and quads where the field crosses zero."""
    import openvdb as vdb

    values, lo = sample(field, low, high, step)
    if not (values < 0).any():
        raise ValueError("the field is empty: nothing is inside it at this resolution")
    rim = [values[0], values[-1], values[:, 0], values[:, -1], values[:, :, 0], values[:, :, -1]]
    if min(float(r.min()) for r in rim) < 0:
        raise ValueError("the solid runs out of its sampling box")
    band = step * 4
    grid = vdb.FloatGrid(band)
    grid.copyFromArray(np.clip(values, -band, band))
    points, quads = grid.convertToQuads(isovalue=0.0)
    return points * step + lo, quads


def bone_weights(points: np.ndarray, solids: list[Solid], softness: float, limit: int = 4):
    """How much each bone owns each point: the nearer its solid, the larger its share."""
    names = sorted({s.bone for s in solids})
    distance = np.full((len(points), len(names)), np.inf)
    for s in solids:
        i = names.index(s.bone)
        distance[:, i] = np.minimum(distance[:, i], s.field(points))
    share = np.exp(-(distance - distance.min(axis=1, keepdims=True)) / softness)
    if share.shape[1] > limit:
        floor = np.sort(share, axis=1)[:, -limit][:, None]
        share = np.where(share < floor, 0, share)
    share[share < 0.01] = 0
    return names, share / share.sum(axis=1, keepdims=True)
