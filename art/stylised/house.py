"""The two players of the house: a cat woman in black, and a king of beaten gold.

They are people like everybody else, on the same bones and with the same faces and hands, but nothing in
the wardrobe is cut for them. What is hung about a shoulder is part of a ball about the joint, so an arm
turns inside it and never through it; and a line of thread or of gold edging is a ribbon laid along the
cloth, which needs no grid fine enough to find it.
"""

from __future__ import annotations

from dataclasses import dataclass, replace
from typing import Callable

import numpy as np

import head as face
from field import Field, Solid, both, box, capsule, cut, ellipsoid, grow, mirrored, moved, plane, prism, rotation, surface, union
from look import Look, lin, v
from person import HIGH, LOW, Part, arm, blend, distance_to, legs, person as dressed, trunk

HOUSE = {
    # Porcelain over something that is thinking: a cat's face with the lids half down.
    "nyx": Look("nyx", head=1.12, shoulder=0.88, girth=0.83, neck=0.78, tall=1.03, lean=2, wide=0.95, long=0.99, jaw=0.76, chin=0.72, chin_out=1,
                cheekbone=1.45, cheek=0.92, ridge=0.55, ear=0.5, nose=0.55, nose_long=-3, nose_wide=0.70, nose_tip=0.74, eye=1.10, open_up=0.60,
                open_down=0.42, eye_tilt=11, lid=0.50, lash=1.2, wing=1.4, brow=0.60, brow_arch=0.45, brow_tilt=3.5, brow_high=2, mouth=0.82,
                mouth_turn=0.22, lips=0.72, upper=0.95, blush=0.0, hair="", outfit="nyx",
                colours=dict(skin="9d99ae", lips="6c6182", brows="857f98", hair="0d0c13", metal="b497f2", shade="3a3049", shadow="0.50", lash="0b0810", eye="9b7ae0", tongue="6d3a52",
                             jacket="0d0c13", plate="15131d", trousers="0b0a10", shoes="09090c", glove="0d0c13", accent="b497f2", lapel="0d0c13", thread="b497f2", seam="231f30",
                             inner="33215c", nose="2b1f3a", gem="7a4be0", teeth="e9e2ea")),
    # Everything he ever touched, and then himself.
    "midas": Look("midas", head=1.13, shoulder=1.10, girth=1.0, neck=1.04, tall=1.02, wide=1.0, long=1.06, jaw=1.16, chin=1.18, chin_out=3, cleft=0.4,
                  cheekbone=1.45, cheek=0.82, ridge=1.25, ear=0.95, nose=1.20, nose_long=2.0, nose_wide=0.95, nose_tip=0.90, eye=0.98, open_up=0.62,
                  open_down=0.46, eye_tilt=3, lid=0.36, lash=0.8, brow=1.25, brow_arch=1.0, brow_tilt=2.0, mouth=1.0, mouth_turn=-0.02, lips=0.95,
                  folds=0.8, blush=0.0, hair="", outfit="midas",
                  colours=dict(skin="e3ac45", lips="cf8d35", brows="b97a22", hair="d29a38", shade="4a2606", shadow="0.62", lash="2a1605", eye="b5541c",
                               teeth="f0d9a0", tongue="6a2a20", jacket="4c0420", trousers="1c080c", shoes="14090a", glove="e3ac45", accent="e8b44c", lapel="4c0420", metal="e8b44c", gold="e8b44c",
                               velvet="4c0420", ruby="c0122c", emerald="0f8a56", cuff="2a0312", lid="beaten")),
}


@dataclass
class Made(Part):
    """A part whose mesh is made here and not found in a field."""

    mesh: Callable | None = None


def person(look: Look):
    if look.outfit not in ("nyx", "midas"):
        return dressed(look)
    info, parts = dressed(replace(look, outfit="uniform"))
    parts = [p for p in parts if p.name not in ("jacket", "trim", "cuffs", "buttons") and not p.name.startswith("epaulette")]
    return info, (nyx if look.outfit == "nyx" else midas)(look, info, {p.name: p for p in parts}, parts)


# --------------------------------------------------------------------------- laying things on

def slope(f: Field, p: np.ndarray, e=0.0008) -> np.ndarray:
    """Which way is out of a solid, at points on it."""
    out = np.stack([f(p + v(*(e * (i == k) for i in range(3)))) - f(p - v(*(e * (i == k) for i in range(3)))) for k in range(3)], -1)
    return out / np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)


def laid(f: Field, points) -> tuple[np.ndarray, np.ndarray]:
    """A path let down onto a surface, and which way is up from it there."""
    p = np.asarray(points, float)
    for _ in range(14):
        p = p - slope(f, p) * f(p)[:, None] * 0.8
    return p, slope(f, p)


def seen(f: Field, across, up, side=-1) -> np.ndarray:
    """Where a pattern drawn on a sheet in front of a surface (or behind it) falls on it."""
    ys = np.linspace(0.34 * side, 0.0, 700)
    out = []
    for x, z in zip(across, up):
        inside = f(np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], -1)) < 0
        out.append((x, ys[np.argmax(inside)] if inside.any() else 0.0, z))
    return np.array(out)


def bend(points, n=24) -> np.ndarray:
    """A smooth line through a few places."""
    p = np.asarray(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for t in np.linspace(0, len(p) - 3 - 1e-9, n):
        i, u = int(t), t - int(t)
        a, b, c, d = p[i : i + 4]
        out.append(0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u**3))
    return np.array(out)


def ribbon(paths, wide: float, high: float, sink=0.0030, taper=True, closed=False):
    """Low half-round lines along paths of (points, normals): two strips each, their edges in the cloth."""
    points, faces = [], []
    for p, up in paths:
        ahead = (np.roll(p, -1, 0) - np.roll(p, 1, 0)) if closed else np.gradient(p, axis=0)
        ahead /= np.maximum(np.linalg.norm(ahead, axis=1, keepdims=True), 1e-9)
        side = np.cross(up, ahead)
        side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9)
        t = np.linspace(0, 1, len(p))
        w = np.ones(len(p)) if closed or not taper else np.clip(np.minimum(t, 1 - t) / 0.10, 0.12, 1) ** 0.6
        w = w[:, None]
        base, n = len(points) * 1, len(p)
        first = sum(len(a) for a in points)
        points.append(np.stack([p - side * wide * w - up * sink, p + up * high * (0.4 + 0.6 * w), p + side * wide * w - up * sink], 1).reshape(-1, 3))
        for i in range(n if closed else n - 1):
            a, b = first + 3 * i, first + 3 * ((i + 1) % n)
            faces += [(a, b, b + 1, a + 1), (a + 1, b + 1, b + 2, a + 2)]
    return facing(np.vstack(points), np.array(faces), np.vstack([np.repeat(up, 3, 0) for _, up in paths]))


def facing(points, faces, up):
    """Turns every face to the side it is seen from."""
    a, b, c = (points[faces[:, i]] for i in range(3))
    wrong = np.einsum("ij,ij->i", np.cross(b - a, c - a), up[faces[:, 0]]) < 0
    faces[wrong] = faces[wrong][:, ::-1]
    return points, faces


def stones(places, size: float, cuts=6):
    """Cut stones, each a flat table with two rows of facets under it: (where, which way it faces, how large)."""
    points, faces = [], []
    for at, up, k in places:
        across = np.cross(up, v(0, 0, 1) if abs(up[2]) < 0.9 else v(1, 0, 0))
        across /= np.linalg.norm(across)
        other = np.cross(up, across)
        first = len(points)
        for r, h, turn in ((1.0, -0.25, 0), (1.0, 0.20, 0), (0.62, 0.62, 0.5)):
            for i in range(cuts):
                a = 2 * np.pi * (i + turn) / cuts
                points.append(at + size * k * (r * (across * np.cos(a) + other * np.sin(a)) + up * h))
        for row in range(2):
            for i in range(cuts):
                a, b = first + row * cuts + i, first + row * cuts + (i + 1) % cuts
                faces.append((a, b, b + cuts, a + cuts))
        points.append(at + size * k * 0.62 * up)
        faces += [(first + 2 * cuts + i, first + 2 * cuts + (i + 1) % cuts, len(points) - 1, len(points) - 1) for i in range(cuts)]
    return np.array(points), [f if f[2] != f[3] else f[:3] for f in faces]


def bared(part: Part, over: Field, faces: int) -> None:
    """Leaves out of a head whatever is well under what is worn on it."""
    f, low, high, step = part.field, part.low, part.high, part.step
    part.mesh, part.faces = shown(f, low, high, step, lambda p: over(p) < -0.0035), faces


class Loose(list):
    """Faces of three and four together, which is all a mesh asks of them."""

    def tolist(self):
        return [tuple(int(i) for i in f) for f in self]


def shown(f: Field, low, high, step, hidden: Callable):
    """The surface of a solid without what is out of sight."""

    def make():
        points, quads = surface(f, low, high, step)
        keep = quads[~hidden(points[quads].mean(1))]
        used, at = np.unique(keep, return_inverse=True)
        return points[used], at.reshape(keep.shape)

    return make


def share(*bones: tuple[str, float]) -> list[Solid]:
    """Bones that carry a thing between them in fixed shares, wherever on it a point is. For a softness of one."""
    return [Solid(bone, lambda p, far=-np.log(k): np.full(p.shape[:-1], far)) for bone, k in bones]


def lame(at, side: int, r: float, flare: float, start: float, stop: float, point: float, half: float, thick: float, crest=0.0, swept=0.0, flute=0.0, rows=4, cols=10):
    """One plate of a shoulder: a leaf cut from a ball about the joint, standing out at its lower edge over the next.

    Gives the mesh, and the line along its lower edge for whatever is to run there."""

    def leaf(u, y, lift):
        off = np.where(y > swept, (y - swept) / (half - swept), (swept - y) / (half + swept))
        low, end = start + (0.55 * (stop - start)) * off**2.6, stop + point * (1 - off) - 0.12 * (stop - start) * off**4
        angle = np.radians(low + (end - low) * u)
        ball = r + flare * u**1.6 + crest * (1 - off) + flute * np.cos(y / half * np.pi * 3.5) * (0.3 + 0.7 * u) + lift
        ring = np.sqrt(np.maximum(ball**2 - y**2, 1e-9))
        return at + np.stack([side * np.sin(angle) * ring, y, np.cos(angle) * ring], -1)

    y = np.linspace(-half, half, cols + 1) * 0.99
    if swept or crest:                   # a row of corners on the crease itself
        y[np.argmin(np.abs(y - swept))] = swept
    u = np.linspace(0, 1, rows + 1)
    points, faces = [], []

    def sheet(grid, out):
        first, (n, m) = sum(len(p) for p in points), grid.shape[:2]
        points.append(grid.reshape(-1, 3))
        web = np.array([(first + i * m + k, first + i * m + k + 1, first + (i + 1) * m + k + 1, first + (i + 1) * m + k) for i in range(n - 1) for k in range(m - 1)])
        flat = np.vstack(points)
        a, b, c = (flat[web[:, i]] for i in range(3))
        away = np.einsum("ij,ij->i", np.cross(b - a, c - a), out((a + c) / 2)) < 0
        web[away] = web[away][:, ::-1]
        faces.append(web)

    top = np.stack([leaf(k, y, thick / 2) for k in u])
    under = np.stack([leaf(k, y, -thick / 2) for k in u])
    middle = top[rows // 2, cols // 2]
    sheet(top, lambda p: p - at)
    sheet(under[::2] if rows % 2 == 0 else under, lambda p: at - p)
    for edge, inner in ((top[-1], under[-1]), (top[0], under[0]), (top[:, 0], under[:, 0]), (top[:, -1], under[:, -1])):
        sheet(np.stack([edge, inner]), lambda p: p - middle)
    line = leaf(0.955, y, thick / 2)
    return (np.vstack(points), np.vstack(faces)), (line, (line - at) / np.linalg.norm(line - at, axis=1, keepdims=True))


class Fitting:
    """The body being dressed, and what a tailor keeps asking about it."""

    def __init__(self, look: Look, info):
        j = info["joints"]
        self.look, self.j, self.scale, self.origin = look, j, info["head_scale"], info["head_origin"]
        self.body, self.arms = trunk(look, j), arm(look, j, "l") + arm(look, j, "r")
        self.whole = self.body + self.arms
        self.neck = Solid("neck", capsule(tuple(j["neck"] + v(0, 0.018, -0.07)), tuple(j["head"] + v(0, 0.004, 0.02)), 0.057 * look.neck, 0.052 * look.neck))
        self.torso = blend(self.body, 0.055)
        self.clad = union(self.torso, *[s.field for s in self.arms], k=0.035)
        self.nz, self.cz, self.ny = j["neck"][2], j["chest"][2], j["neck"][1]
        self.head = Solid("head", self.on(face.skull(look)))

    def on(self, f: Field) -> Field:
        return moved(f, tuple(self.origin), self.scale)

    def out(self, p, up):
        """Points of the head's own space, in the room."""
        return self.origin + self.scale * p, up

    def coat(self, lift: float, end: float, hole: float) -> Field:
        """The whole of a close coat, its sleeves cut off square this far from the wrist to the elbow."""
        j = self.j
        ends = []
        for s in "lr":
            h, e = j[f"hand.{s}"], j[f"forearm.{s}"]
            ends.append((h, plane(tuple(h + (e - h) * end), tuple(h - e))))
        throat = ellipsoid(tuple(j["neck"] + v(0, -0.006, 0.035)), (hole, hole * 0.95, 0.055))
        f = cut(grow(self.clad, lift), lambda p: p[..., 2] - 0.50, throat, k=0.004)

        def g(p):
            out = f(p)
            for at, stop in ends:
                out = np.where(distance_to(p, at) < 0.24, np.maximum(out, stop(p)), out)
            return out

        return g

    def round_neck(self, lift: float, high: float, half: float, tilt=0.30) -> Field:
        return both(grow(self.neck.field, lift), lambda p: np.abs(p[..., 2] - (self.nz + high) - tilt * (p[..., 1] - self.ny)) - half, k=0.003)

    def neck_ring(self, lift: float, high: float, tilt=0.30, n=40):
        """A line round the neck."""
        a = np.linspace(0, 2 * np.pi, n, endpoint=False)
        f = grow(self.neck.field, lift)
        p = np.stack([0.06 * np.sin(a), self.ny - 0.06 * np.cos(a), np.full(n, self.nz + high)], -1)
        for _ in range(10):
            up = slope(f, p)
            up[:, 2] = 0
            p = p - up * f(p)[:, None] * 0.8
            p[:, 2] = self.nz + high + tilt * (p[:, 1] - self.ny)
        return p, slope(f, p)

    def wrist_ring(self, s: str, t: float, lift: float, n=22):
        """A line round a sleeve, this far from the wrist to the elbow."""
        h, e = self.j[f"hand.{s}"], self.j[f"forearm.{s}"]
        along = (e - h) / np.linalg.norm(e - h)
        one = np.cross(along, v(0, 0, 1))
        one /= np.linalg.norm(one)
        two, a, at, f = np.cross(along, one), np.linspace(0, 2 * np.pi, n, endpoint=False), h + (e - h) * t, grow(self.clad, lift)
        out = np.cos(a)[:, None] * one + np.sin(a)[:, None] * two
        r = np.full(n, 0.03)
        for _ in range(14):
            r = r - f(at + out * r[:, None]) * 0.8
        return at + out * r[:, None], out

    def down_sleeve(self, s: str, lift: float, turn: float, start=0.10, stop=0.94, n=30):
        """A line down the outside of an arm, from shoulder to wrist."""
        a, e, h = (self.j[f"{k}.{s}"] for k in ("upperarm", "forearm", "hand"))
        x = 1 if s == "l" else -1
        way = bend([a, a + (e - a) * 0.5, e + (h - a) * 0.02, e + (h - e) * 0.5, h], n)
        t = np.linspace(start, stop, n)
        way = np.stack([np.interp(t, np.linspace(0, 1, n), way[:, k]) for k in range(3)], -1)
        ahead = np.gradient(way, axis=0)
        out = np.tile(v(x * np.cos(np.radians(turn)), 0.10, np.sin(np.radians(turn))), (n, 1))
        out -= ahead * (np.einsum("ij,ij->i", out, ahead) / np.einsum("ij,ij->i", ahead, ahead))[:, None]
        out /= np.linalg.norm(out, axis=1, keepdims=True)
        f, r = grow(self.clad, lift), np.full(n, 0.05)
        for _ in range(16):
            r = r - f(way + out * r[:, None]) * 0.8
        p = way + out * r[:, None]
        return p, slope(f, p)


# --------------------------------------------------------------------------- Nyx

# The edge of the hood round her face, half of it: drawn up at the outer corners toward the ears, narrow at the chin.
OPEN = [(0.0, 0.0500), (0.016, 0.0520), (0.034, 0.0590), (0.052, 0.0690), (0.0610, 0.0560), (0.0635, 0.0280), (0.0625, 0.0), (0.0570, -0.0300),
        (0.0455, -0.0600), (0.0310, -0.0840), (0.0140, -0.1000), (0.0, -0.1040)]
# And of an ear.
EAR = [(0.0190, 0.0900), (0.0230, 0.1230), (0.0330, 0.1600), (0.0560, 0.2120), (0.0690, 0.1720), (0.0765, 0.1250), (0.0790, 0.0560)]


def hood_edge(n=26) -> np.ndarray:
    return bend([(x, 0, z) for x, z in OPEN], n)[:, [0, 2]]


def nyx(look: Look, info, by, parts) -> list[Part]:
    g, j, hs = Fitting(look, info), info["joints"], info["head_scale"]
    low, high = by["head"].low, by["head"].high
    black, thread = lin(look.colours["jacket"]), dict(finish="thread", softness=0.02)

    # ---- the head: a porcelain face in a hood, and the neck under it the hood's own black
    half = hood_edge()
    window = prism([tuple(p) for p in half] + [(-x, z) for x, z in half[::-1][1:-1]])
    pale = by["head"].paint

    def masked(p):
        out = pale(p)
        dark = (window(p) > 0.0035) | (p[..., 1] > -0.022)
        out[dark] = black
        return out

    by["head"].paint, by["head"].finish = masked, "mask"
    for s in "lr":
        by[f"hand.{s}"].finish = "sleek"
    for name, faces in (("trousers", 560), ("shoes", 260)):
        by[name].finish, by[name].faces = "sleek", faces
    skull = face.skull(look)
    # Close to the face where it ends, and a little fuller over the skull.
    shell = union(lambda p: skull(p) - 0.0036 - 0.0040 * face.smooth((window(p) - 0.001) / 0.022), mirrored(ellipsoid((0.070, 0.016, -0.004), (0.0150, 0.0300, 0.0380))), k=0.012)
    neckline = capsule(tuple((g.j["neck"] + v(0, 0.018, -0.07) - g.origin) / hs), tuple((g.j["head"] + v(0, 0.004, 0.02) - g.origin) / hs), (0.057 * look.neck + 0.004) / hs,
                       (0.052 * look.neck + 0.004) / hs)
    whole = cut(union(shell, neckline, k=0.018), face.above(-0.150, 0.30))
    hood = cut(whole, both(window, lambda p: p[..., 1] + 0.012), k=0.0016)

    def add(name, colour, mesh, solids, faces=6000, **more):
        parts.append(Made(name, colour, None, None, None, None, solids, faces, mesh=mesh, **more))

    def under(p):
        return skull((p - g.origin) / hs) < -0.0015

    bared(by["head"], g.on(hood), 4900)
    # Named for what moves with the jaw, as a beard does: so does a hood drawn close under the chin.
    add("beard", "jacket", shown(g.on(hood), low, high, 0.0017 * hs, under), [g.head], 2000, finish="sleek")
    ring = np.vstack([half, half[::-1][1:-1] * v(-1, 1)[None]]) * 1.022
    edge = seen(whole, ring[:, 0], ring[:, 1])
    add("brows", "thread", lambda: ribbon([g.out(edge, slope(whole, edge))], 0.0016, 0.0024, 0.0024, closed=True), [g.head], **thread)
    # A cat's nose.
    tip = face.nose_tip(look)
    leather = both(grow(skull, 0.0007), lambda p: -(skull(p) + 0.0016), lambda p: p[..., 1] + 0.080,
                   prism([(-0.0060, tip[2] + 0.0022), (0.0, tip[2] + 0.0034), (0.0060, tip[2] + 0.0022), (0.0014, tip[2] - 0.0070), (-0.0014, tip[2] - 0.0070)]), k=0.0004)
    # The line drawn on from the outer corner of each eye.
    marks = []
    for x in (1, -1):
        line = bend([(a * x, 0, b) for a, b in ((0.0520, 0.0045), (0.0572, 0.0120), (0.0600, 0.0230))], 9)
        p = seen(skull, line[:, 0], line[:, 2])
        marks.append(g.out(p, slope(skull, p)))
    add("freckles", "nose", lambda: ribbon(marks, 0.0011, 0.0006, 0.0010), [g.head], finish="mask")
    middle = g.origin + hs * v(0, -0.095, tip[2] - 0.007)
    parts.append(Part("freckles", "nose", g.on(leather), tuple(middle - 0.030), tuple(middle + 0.030), 0.0008 * hs, [g.head], 260, finish="mask"))

    # ---- ears, cupped forward
    tall = bend([(x, 0, z) for x, z in EAR], 24)[:, [0, 2]]

    def inset(k):
        mid = v(0.052, 0.120)
        return prism([tuple(mid + (p - mid) * k) for p in tall], mirror=True)

    def cup(p):
        z = p[..., 2]
        up = np.clip((z - 0.075) / 0.137, 0, 1)
        middle_, wide = 0.0490 + 0.0070 * up, 0.0300 * (1 - up) + 0.004
        x = (np.abs(p[..., 0]) - middle_) / wide
        return 0.022 + 0.010 * up - 0.013 * np.clip(x, -1.4, 1.4) ** 2 * (1 - 0.6 * up), 0.0075 * (1 - up) + 0.0024

    def sheet(p):
        y, thick = cup(p)
        return np.abs(p[..., 1] - y) - thick

    def lining(p):
        y, thick = cup(p)
        return np.abs(p[..., 1] - y + thick) - 0.0010

    ears = both(inset(1.0), sheet, k=0.0030)
    top = tuple(g.origin + hs * v(0.12, 0.09, 0.235))
    foot = tuple(g.origin + hs * v(-0.12, -0.05, 0.040))
    add("ears", "jacket", shown(g.on(ears), foot, top, 0.0020 * hs, lambda p: whole((p - g.origin) / hs) < -0.002), [g.head], 760, finish="sleek")
    add("lining", "inner", shown(g.on(both(inset(0.74), lining, k=0.0006)), foot, top, 0.0016 * hs, lambda p: whole((p - g.origin) / hs) < -0.002), [g.head], 260, finish="sleek")
    rims = []
    for side in (1, -1):
        mid = v(0.052, 0.120)
        flat = mid + (tall - mid) * 0.80
        p = np.stack([flat[:, 0], np.zeros(len(flat)), flat[:, 1]], -1)
        y, thick = cup(p)
        p[:, 1] = y - thick
        keep = whole(p) > -0.001
        p = p[keep] * v(side, 1, 1)
        rims.append(g.out(p, np.tile(v(0, -1, 0), (len(p), 1))))
    round_ = np.radians(np.linspace(2, 196, 30))
    spine = laid(whole, v(0, 0.016, 0.046) + np.stack([0 * round_, -np.cos(round_) * 0.12, np.sin(round_) * 0.12], -1))
    spine = tuple(k[window(spine[0]) > 0.0030] for k in spine)
    add("wires", "thread", lambda: ribbon(rims + [g.out(*spine)], 0.0013, 0.0012, 0.0014), [g.head], **thread)

    # ---- the suit
    f = union(g.coat(0.0060, 0.0, 0.050), g.round_neck(0.0085, 0.018, 0.028), k=0.008)
    parts.append(Part("jacket", "jacket", f, LOW, HIGH, 0.0055, g.whole + [g.neck], 2700, 0.02, "sleek"))
    cloth = grow(g.clad, 0.0060)
    nz, cz = g.nz, g.cz

    def front(points, n=26, side=-1):
        line = bend([(x, 0, z) for x, z in points], n)
        both_ways = []
        for k in (1, -1):
            p = seen(cloth, line[:, 0] * k, line[:, 2], side)
            both_ways.append((p, slope(cloth, p)))
        return both_ways

    heart = seen(cloth, [0], [cz + 0.070])[0]
    # Strings from one stone at the breastbone: up to the collar, out under the plates, down to the waist.
    strings = (front([(0.007, cz + 0.082), (0.018, nz - 0.050), (0.036, nz - 0.018)], 14) + front([(0.011, cz + 0.076), (0.050, cz + 0.100), (0.092, cz + 0.118)], 14)
               + front([(0.009, cz + 0.060), (0.044, cz + 0.020), (0.052, cz - 0.060), (0.036, cz - 0.170), (0.040, cz - 0.260)], 20)
               + front([(0.004, cz + 0.055), (0.013, cz - 0.010), (0.011, cz - 0.090), (0.0, cz - 0.200)], 14))
    behind = (front([(0.020, nz - 0.030), (0.060, cz + 0.060), (0.046, cz - 0.070), (0.012, cz - 0.200), (0.018, cz - 0.280)], 20, 1)
              + front([(0.0, nz - 0.020), (0.012, cz + 0.050), (0.0, cz - 0.050)], 18, 1))
    sleeves = [g.down_sleeve(s, 0.0060, 38, 0.24, 0.93, 22) for s in "lr"]
    add("strings", "thread", lambda: ribbon(strings + behind + sleeves, 0.0026, 0.0016), g.whole + [g.neck], **thread)
    seams = (front([(0.026, cz + 0.050), (0.074, cz + 0.030), (0.092, cz - 0.040), (0.074, cz - 0.150), (0.080, cz - 0.260)], 16) + front([(0.085, cz + 0.085), (0.110, cz + 0.020), (0.112, cz - 0.080)], 10)
             + front([(0.050, nz - 0.050), (0.092, cz + 0.050), (0.080, cz - 0.080), (0.060, cz - 0.260)], 16, 1) + [g.down_sleeve(s, 0.0060, -28, 0.22, 0.97, 20) for s in "lr"])
    add("seams", "seam", lambda: ribbon(seams, 0.0022, 0.0009), g.whole + [g.neck], finish="plate", softness=0.02)
    add("bands", "thread", lambda: ribbon([g.wrist_ring(s, t, 0.0060) for s in "lr" for t in (0.055, 0.085)] + [g.neck_ring(0.0088, 0.0445)], 0.0014, 0.0014, closed=True),
        g.arms + [g.neck], **thread)
    add("stone", "gem", lambda: loose(stones([(heart, slope(cloth, heart[None])[0], 1.0)], 0.0105, 6)), [g.body[0]], finish="gem")

    # ---- three plates to a shoulder, folded like a wing
    for s, side in (("l", 1), ("r", -1)):
        at = j[f"upperarm.{s}"] + v(0, 0, 0.004)
        for k, (r, flare, start, stop, point, half_, own) in enumerate((
                (0.0840, 0.0210, -44, 26, 22, 0.080, 0.0), (0.0770, 0.0190, 4, 62, 20, 0.076, 0.45), (0.0710, 0.0160, 44, 98, 18, 0.069, 0.90))):
            carried = share((f"clavicle.{s}", max(1 - own, 1e-6)), (f"upperarm.{s}", max(own, 1e-6)))
            plate, line = lame(at, side, r, flare, start, stop, point, half_, 0.0050, crest=0.0085, swept=0.018, rows=2, cols=6)
            add(f"plate{k}{s}", "plate", lambda m=plate: m, carried, 20000, finish="plate", softness=1.0)
            add(f"rim{k}{s}", "thread", lambda a=line: ribbon([a], 0.0021, 0.0013, 0.0014), carried, finish="thread", softness=1.0)
    return parts


def loose(made):
    return made[0], Loose(made[1])


# --------------------------------------------------------------------------- Midas

def midas(look: Look, info, by, parts) -> list[Part]:
    g, j, hs = Fitting(look, info), info["joints"], info["head_scale"]
    low, high = by["head"].low, by["head"].high
    nz, cz, ny = g.nz, g.cz, g.ny

    def add(name, colour, mesh, solids, faces=6000, **more):
        parts.append(Made(name, colour, None, None, None, None, solids, faces, mesh=mesh, **more))

    # ---- himself
    for name in ("head", "lipUpper", "lipLower", "brows", "hand.l", "hand.r"):
        by[name].finish = "beaten"
    skull, scalp = face.skull(look), face.bare(look)

    # ---- hair as a goldsmith would do it: combed in grooves from under the crown, and turned up at the ends
    def combed(p):
        z, a = p[..., 2], np.arctan2(p[..., 0], p[..., 1] - 0.012)     # nought at the nape
        round_ = np.abs(a) / np.pi
        wave = np.abs(np.cos(a * 11 + 0.9 * np.sin(z * 62 + 1.0)))
        # It stands off a little lower down, and is turned up at the ends.
        body = 0.0085 + 0.0060 * face.smooth((0.035 - z) / 0.08) + 0.0075 * face.smooth((-0.045 - z) / 0.030) * (round_ < 0.5)
        end = -0.082 + 0.012 * wave + 0.085 * face.smooth((round_ - 0.34) / 0.30)
        return np.maximum((scalp(p) - body - 0.0038 * wave) * 0.8, end - z)

    clear = union(ellipsoid((0, -0.110, -0.020), (0.0640, 0.078, 0.095)), mirrored(ellipsoid((0.086, -0.002, -0.012), (0.030, 0.020, 0.030))), k=0.006)
    hair = cut(combed, clear, lambda p: 0.075 - p[..., 2], k=0.004)
    bared(by["head"], union(g.on(hair), lambda p: gorget(p) + 0.002), 5500)
    add("hair", "hair", shown(g.on(hair), low, high, 0.0022 * hs, lambda p: skull((p - g.origin) / hs) < -0.002), [g.head], 1500, finish="beaten")

    # ---- the crown, set level and a little back
    tilt = 0.10

    def tall(p):
        return p[..., 2] + tilt * p[..., 1]

    def oval(p, z):
        out = 0.0905 + 0.10 * np.clip(z - 0.050, 0, 0.1)
        return np.hypot(p[..., 0] / 0.93, (p[..., 1] - 0.014) / 1.12) - out

    def crown(p):
        z = tall(p)
        a = np.arctan2(p[..., 0] / 0.93, -(p[..., 1] - 0.014) / 1.12)
        # Eight points, a tall and a short in turn, each drawn in at the waist and out to a leaf.
        k = a / (2 * np.pi) * 8
        off, tallest = np.abs(k - np.round(k)) * 2 * np.pi / 8 * 0.093, np.where(np.round(k) % 2 == 0, 0.142, 0.122)
        u = np.clip((z - 0.076) / (tallest - 0.076), 0, 1.2)
        leaf = 0.030 * (1 - u) ** 2.2 + 0.0125 * np.sin(np.clip(u, 0, 1) * np.pi) ** 1.0 * (u > 0) + 0.0012
        top = np.maximum(off - leaf, z - tallest)
        wall = np.abs(oval(p, z)) - 0.0026
        band = np.maximum(np.abs(oval(p, z)) - 0.0042, np.abs(z - 0.062) - 0.0150)
        rolls = [np.hypot(oval(p, z) - 0.002, z - at) - 0.0036 for at in (0.0475, 0.0770)]
        return np.min([np.maximum(np.maximum(top, wall), 0.070 - z), band, *rolls], axis=0)

    parts.append(Part("crown", "gold", g.on(crown), low, high, 0.0018 * hs, [g.head], 1500, finish="gold"))

    def on_crown(turn, z, out=0.0):
        way = v(np.sin(turn) * 0.93, -np.cos(turn) * 1.12, 0)
        r = 0.0905 + 0.10 * max(z - 0.050, 0) + out
        p = v(0, 0.014, 0) + way * r
        up = v(np.sin(turn) / 0.93, -np.cos(turn) / 1.12, 0)
        return p + v(0, 0, z - tilt * p[1]), up / np.linalg.norm(up)

    def set_in(turns, z, out, k=1.0):
        return [(*g.out(*on_crown(t, z, out)), k) for t in turns]

    eighth = np.arange(8) * np.pi / 4
    add("rubies", "ruby", lambda: loose(stones(set_in(eighth[::2], 0.062, 0.0050, 1.25) + set_in(eighth[1::2], 0.096, 0.0030, 0.62), 0.0076 * hs)), [g.head], finish="gem")
    add("emeralds", "emerald", lambda: loose(stones(set_in(eighth[1::2], 0.062, 0.0050, 1.0) + set_in(eighth[::2], 0.106, 0.0030, 0.74), 0.0076 * hs)), [g.head], finish="gem")
    beads = [ellipsoid(tuple(on_crown(t, 0.146 if i % 2 == 0 else 0.126)[0]), (0.0058,) * 3) for i, t in enumerate(eighth)]
    parts.append(Part("beads", "gold", g.on(union(*beads)), low, high, 0.0020 * hs, [g.head], 336, finish="gold"))
    cap = both(ellipsoid((0, 0.014, 0.062), (0.0820, 0.0985, 0.084)), lambda p: 0.066 - tall(p), k=0.004)
    puffs = [lambda p: cap(p) + 0.0035 * np.cos(np.arctan2(p[..., 0], p[..., 1] - 0.014) * 8) * np.clip((tall(p) - 0.07) / 0.03, 0, 1) * np.clip((0.140 - tall(p)) / 0.03, 0, 1)]
    parts.append(Part("velvet", "velvet", g.on(union(puffs[0], ellipsoid((0, 0.014, 0.146), (0.008, 0.008, 0.005)))), low, high, 0.0026 * hs, [g.head], 1100, finish="cloth"))

    # ---- the coat
    lift = 0.0105
    f = union(g.coat(lift, 0.10, 0.060), cut(g.round_neck(0.0150, 0.002, 0.022), grow(g.neck.field, 0.006), k=0.002), k=0.006)
    parts.append(Part("jacket", "jacket", f, LOW, HIGH, 0.006, g.whole + [g.neck], 3000, 0.02, "cloth"))
    cloth = grow(g.clad, lift)
    cuffs = []
    for s in "lr":
        h, e = j[f"hand.{s}"], j[f"forearm.{s}"]
        cuffs.append(capsule(tuple(h + (e - h) * 0.12), tuple(h + (e - h) * 0.30), 0.0475, 0.0540))
    ends = [plane(tuple(j[f"hand.{s}"] + (j[f"forearm.{s}"] - j[f"hand.{s}"]) * 0.10), tuple(j[f"hand.{s}"] - j[f"forearm.{s}"])) for s in "lr"]
    tops = [plane(tuple(j[f"hand.{s}"] + (j[f"forearm.{s}"] - j[f"hand.{s}"]) * 0.32), tuple(j[f"forearm.{s}"] - j[f"hand.{s}"])) for s in "lr"]
    turned = union(*[both(c, a, b, k=0.002) for c, a, b in zip(cuffs, ends, tops)])
    parts.append(Part("cuffs", "cuff", turned, LOW, HIGH, 0.0045, g.arms, 900, 0.02, "cloth"))

    def drawn(points, n, side=-1, ways=(1, -1)):
        line = bend([(x, 0, z) for x, z in points], n)
        out = []
        for k in ways:
            p = seen(cloth, line[:, 0] * k, line[:, 2], side)
            out.append((p, slope(cloth, p)))
        return out

    def scroll(x, z, size, turns=1.35, start=0.0, hand=1):
        a = np.linspace(0, turns * 2 * np.pi, 9)
        r = size * (1 - 0.80 * a / a[-1])
        return list(zip(x + hand * r * np.sin(a + start), z + r * np.cos(a + start)))

    edging = drawn([(0.020, nz - 0.060), (0.022, cz - 0.050), (0.020, cz - 0.160), (0.034, cz - 0.300)], 16)
    vine = []
    for i, z in enumerate(np.arange(cz - 0.010, cz - 0.200, -0.046)):
        vine += drawn(scroll(0.050, z, 0.017, hand=1 if i % 2 else -1, start=np.pi * (i % 2)), 17)
    back = drawn([(0.0, nz - 0.080), (0.0, cz - 0.060), (0.0, cz - 0.280)], 12, 1, (1,)) + drawn([(0.070, cz + 0.010), (0.078, cz - 0.080), (0.040, cz - 0.200), (0.046, cz - 0.290)], 15, 1)
    for i, z in enumerate(np.arange(cz - 0.040, cz - 0.200, -0.052)):
        back += drawn(scroll(0.026, z, 0.017, hand=1, start=np.pi), 17, 1)
    seams = [g.down_sleeve(s, lift, 34, 0.30, 0.74, 18) for s in "lr"]
    add("edging", "gold", lambda: ribbon(edging + back + seams, 0.0030, 0.0022), g.whole, finish="gold", softness=0.02)
    add("vine", "gold", lambda: ribbon(vine, 0.0019, 0.0018), g.whole, finish="gold", softness=0.02)

    def cuff_ring(s, t, r):
        h, e = j[f"hand.{s}"], j[f"forearm.{s}"]
        along = (e - h) / np.linalg.norm(e - h)
        one = np.cross(along, v(0, 0, 1))
        one /= np.linalg.norm(one)
        two, a = np.cross(along, one), np.linspace(0, 2 * np.pi, 24, endpoint=False)
        out = np.cos(a)[:, None] * one + np.sin(a)[:, None] * two
        return h + (e - h) * t + out * r, out

    add("rings", "gold", lambda: ribbon([cuff_ring(s, t, r) for s in "lr" for t, r in ((0.112, 0.0476), (0.300, 0.0545))], 0.0032, 0.0026, closed=True),
        g.arms + [g.neck], finish="gold", softness=0.02)
    buttons = [(p, up, 1.0) for z in (cz - 0.035, cz - 0.085, cz - 0.135) for p in [seen(cloth, [0.0], [z])[0]] for up in [slope(cloth, p[None])[0]]]
    add("buttons", "ruby", lambda: loose(stones(buttons, 0.0074)), [g.body[0], g.body[2]], finish="gem", softness=0.02)

    # ---- the collar: three tiers of sun, each lying over the next
    def rho(p):
        return np.sqrt(p[..., 0] ** 2 + ((p[..., 1] - ny - 0.010) * 1.08) ** 2 + ((p[..., 2] - nz) * 0.90) ** 2)

    def tiers(p):
        r = rho(p)
        a = np.arctan2(p[..., 0], -(p[..., 1] - ny))
        ray = 0.0022 * np.abs(np.sin(a * 14)) * np.clip((r - 0.114) / 0.02, 0, 1)
        rise = 0.0070 + 0.0100 * np.clip((r - 0.060) / 0.026, 0, 1)
        for inner, tall_ in ((0.090, 0.0100), (0.118, 0.0070)):
            rise = np.where(r > inner, tall_ + 0.0085 * np.clip((r - inner) / 0.028, 0, 1) ** 1.3, rise)
        end = 0.152 + 0.0050 * np.abs(np.cos(a * 14)) - 0.012 * np.clip(np.abs(np.sin(a)) - 0.8, 0, 1) / 0.2
        d = base(p) - rise - lift + ray
        return np.max([d, -(base(p) - lift + 0.002), r - end, cz - 0.06 - p[..., 2]], axis=0)

    base = g.torso

    def gorget(p):
        return np.maximum(tiers(p), 0.0665 - np.hypot(p[..., 0], p[..., 1] - ny - 0.012))

    shoulders = [g.body[0], *[s for s in g.body if s.bone.startswith("clavicle")]]
    parts.append(Part("gorget", "gold", gorget, (-0.20, -0.24, cz - 0.05), (0.20, 0.26, nz + 0.10), 0.0030, shoulders, 1700, 0.03, "gold"))
    around = [a for a in np.linspace(-1.15, 1.15, 7)] + [np.pi + a for a in np.linspace(-0.9, 0.9, 5)]
    laid_, tops_ = [], grow(base, lift + 0.0160)

    def ring(a, r, f):
        """Let down onto the shoulders from above, this far out from the neck."""
        p = np.stack([np.sin(a) * r, ny + 0.012 - np.cos(a) * r, np.full(len(a), nz + 0.09)], -1)
        for _ in range(60):
            p[:, 2] -= np.clip(f(p), -0.01, 0.01) * 0.7
        return p, slope(f, p)

    laid_ = list(zip(*ring(np.array(around), 0.098, tops_)))
    add("roll", "gold", lambda: ribbon([ring(np.linspace(0, 2 * np.pi, 36, endpoint=False), 0.0690, grow(base, lift + 0.0075))], 0.0052, 0.0060, 0.0040, closed=True), shoulders, finish="gold", softness=0.03)
    add("jewels", "ruby", lambda: loose(stones([(p, up, 1.0) for p, up in laid_[::2]], 0.0082)), shoulders, finish="gem", softness=0.03)
    add("greens", "emerald", lambda: loose(stones([(p, up, 0.85) for p, up in laid_[1::2]], 0.0082)), shoulders, finish="gem", softness=0.03)

    # ---- and the shoulders
    for s, side in (("l", 1), ("r", -1)):
        at = j[f"upperarm.{s}"] + v(0, 0, 0.002)
        for k, (r, flare, start, stop, point, half_, own, flute) in enumerate((
                (0.0970, 0.0150, -50, 46, 12, 0.088, 0.0, 0.0040), (0.0910, 0.0120, 34, 78, 10, 0.080, 0.45, 0.0), (0.0850, 0.0110, 66, 106, 9, 0.073, 0.90, 0.0))):
            carried = share((f"clavicle.{s}", max(1 - own, 1e-6)), (f"upperarm.{s}", max(own, 1e-6)))
            plate, line = lame(at, side, r, flare, start, stop, point, half_, 0.0060, flute=flute, rows=6 if k == 0 else 3, cols=22 if k == 0 else 12)
            add(f"plate{k}{s}", "gold", lambda m=plate: m, carried, finish="gold", softness=1.0)
            add(f"rim{k}{s}", "gold", lambda a=line: ribbon([a], 0.0042, 0.0036, 0.0020, taper=False), carried, finish="gold", softness=1.0)
    return parts
