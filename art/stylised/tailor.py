"""The suits that are bought: five cuts from one block, and what is wrong with the first is in the numbers.

Everybody else's jacket is found in a field and reduced, which leaves small planes lying in no order: it
reads as paper. These are laid out as a tailor lays them, in long planes that run down the body and along
the sleeve, with the front edge, the shoulder and the seam where a coat has them. What makes one dearer
than another is where its planes go; the cheapest is the same block, too large, and slept in.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

from field import Solid, both, capsule, cut as cut_away, grow, prism, union
from look import Look, v
from person import HIGH, LOW, Part, arm, blend, legs, trunk


class Faces(list):
    """Faces of three, four and more together, which is all a mesh asks of them."""

    def tolist(self):
        return [[int(i) for i in face] for face in self]


@dataclass
class Sewn(Part):
    """A part whose mesh is laid out here."""

    mesh: Callable | None = None


@dataclass(frozen=True)
class Cut:
    ease: float                          # cloth between it and the body
    pad: tuple[float, float]             # the shoulder: how far beyond the bone, and how far above it
    nip: float                           # taken in at the waist, as a part of its width
    collar: float                        # how far it stands off the shirt's own collar
    vee: tuple[float, float]             # the opening: half its width at the top, and its foot below the chest
    lapel: tuple                         # its outline, inner edge and outer, from the button up
    roll: tuple[float, float]            # how far the lapel lifts, at the button and at the chest
    cuff: float                          # where the sleeve ends, from the wrist to the elbow
    sleeve: float = 0.0                  # and how much wider it is than the coat
    rope: float = 0.0                    # the raised head of a sleeve set in by hand
    flare: float = 0.0
    chest: float = 0.0
    seam: float = 0.0                    # the groove down the back
    darts: float = 0.0
    slept: float = 0.0                   # how far it is creased
    belly: float = 0.0                   # how far a lapel's edge is curved
    kind: str = "notch"
    facing: str = "jacket"               # what the lapel is made of, and the collar
    collar_cloth: str = "jacket"
    finish: str = "cloth"
    double: bool = False
    neck: str = "long"
    sides: int = 10
    planes: int = 9


CUTS = {
    "luggage": Cut(ease=0.019, pad=(0.040, -0.014), nip=-0.10, collar=0.013, vee=(0.062, -0.040), lapel=(0.046, 0.030, 0.012), roll=(0.003, 0.003), cuff=-0.12, sleeve=0.009,
                   slept=0.0060, kind="notch", finish="tired", neck="askew", sides=12, planes=15),
    "commuter": Cut(ease=0.012, pad=(0.004, 0.0), nip=0.03, collar=0.007, vee=(0.066, -0.070), lapel=(0.070, 0.012, 0.010), roll=(0.003, 0.006), cuff=0.12,
                    seam=0.002, kind="notch", finish="cloth", sides=10, planes=11),
    "dining": Cut(ease=0.010, pad=(0.006, 0.004), nip=0.07, collar=0.004, vee=(0.070, -0.105), lapel=(0.078, 0.0, 0.0), roll=(0.004, 0.009), cuff=0.16,
                  seam=0.003, belly=0.012, kind="shawl", facing="lapel", collar_cloth="lapel", neck="bow", planes=9),
    "chairman": Cut(ease=0.010, pad=(0.022, 0.014), nip=0.08, collar=0.004, vee=(0.070, -0.055), lapel=(0.102, 0.0, 0.030), roll=(0.005, 0.009), cuff=0.17,
                    seam=0.003, darts=0.002, chest=0.006, kind="peak", finish="worsted", double=True, neck="pinned", planes=9),
    "lastword": Cut(ease=0.0080, pad=(0.006, 0.008), nip=0.13, collar=0.002, vee=(0.074, -0.122), lapel=(0.116, 0.0, 0.040), roll=(0.004, 0.013), cuff=0.20,
                    rope=0.0055, flare=0.012, chest=0.006, seam=0.004, belly=0.010, kind="peak", facing="lapel", collar_cloth="lapel", finish="fine", neck="bow", planes=8),
}


# --------------------------------------------------------------------------- finding the surface

def cast(f, start, way, far=0.45, steps=64):
    """Where rays from inside a solid leave it for the last time."""
    start, way = np.broadcast_arrays(np.asarray(start, float), np.asarray(way, float))
    t = np.linspace(0, far, steps)
    inside = f(start[..., None, :] + way[..., None, :] * t[:, None]) < 0
    last = np.where(inside.any(-1), steps - 1 - np.argmax(inside[..., ::-1], axis=-1), 0)
    lo, hi = t[last], t[np.minimum(last + 1, steps - 1)]
    for _ in range(12):
        mid = (lo + hi) / 2
        held = f(start + way * mid[..., None]) < 0
        lo, hi = np.where(held, mid, lo), np.where(held, hi, mid)
    return start + way * lo[..., None]


def slope(f, p, e=0.0015):
    out = np.stack([f(p + v(*(e * (i == k) for i in range(3)))) - f(p - v(*(e * (i == k) for i in range(3)))) for k in range(3)], -1)
    return out / np.maximum(np.linalg.norm(out, axis=-1, keepdims=True), 1e-9)


def settle(f, p, lift=0.0, times=8):
    """Moves points on to the surface along its own slope."""
    for _ in range(times):
        p = p - (f(p) - lift)[..., None] * slope(f, p) * 0.9
    return p


def net(grid, flip=False, wrap=False):
    """Quads over a grid of points, rows by columns."""
    rows, cols = grid.shape[:2]
    faces = []
    for r in range(rows - 1):
        for c in range(cols if wrap else cols - 1):
            d = (c + 1) % cols
            q = [r * cols + c, r * cols + d, (r + 1) * cols + d, (r + 1) * cols + c]
            faces.append(q[::-1] if flip else q)
    return grid.reshape(-1, 3), faces


def sewn(*pieces):
    points, faces, n = [], [], 0
    for p, f in pieces:
        points.append(p)
        faces += [[i + n for i in face] for face in f]
        n += len(p)
    return np.concatenate(points), Faces(faces)


def other(piece):
    """The same on the other side."""
    p, f = piece
    return p * v(-1, 1, 1), [face[::-1] for face in f]


def outward(piece, middle):
    """A net wound the right way round: the most of it looks away from the middle."""
    p, f = piece
    facing = sum(np.sign(np.cross(p[q[1]] - p[q[0]], p[q[2]] - p[q[0]]) @ (p[q].mean(0) - middle)) for q in f)
    return p, f if facing > 0 else [q[::-1] for q in f]


def slack(piece, seed):
    """Quads broken into threes, whichever way they fell."""
    p, f = piece
    luck = np.random.default_rng(seed)
    out = []
    for face in f:
        if len(face) == 4:
            a, b, c, d = face
            out += [[a, b, c], [a, c, d]] if luck.random() < 0.5 else [[a, b, d], [b, c, d]]
        else:
            out.append(face)
    return p, out


def disc(at, out, r, high, sides=8):
    side = np.cross(out, v(0, 0, 1))
    side /= np.linalg.norm(side)
    up = np.cross(side, out)
    a = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    ring = np.cos(a)[:, None] * side + np.sin(a)[:, None] * up
    points = np.concatenate([at + ring * r, at + ring * r * 0.86 + out * high])
    faces = [[k, (k + 1) % sides, sides + (k + 1) % sides, sides + k] for k in range(sides)] + [[sides + k for k in range(sides)]]
    return points, turned(points, faces, at - out * r)


def turned(points, faces, middle):
    """Every face looking away from a place inside."""
    out = []
    for f in faces:
        a, b, c = points[f[0]], points[f[1]], points[f[2]]
        out.append(f if np.cross(b - a, c - a) @ (points[f].mean(0) - middle) > 0 else f[::-1])
    return out


# --------------------------------------------------------------------------- the block

class Block:
    """A body to cut for, and the surface of one coat on it."""

    def __init__(self, look: Look, j, cut: Cut):
        self.look, self.j, self.cut = look, j, cut
        self.nz, self.cz, self.ny = j["neck"][2], j["chest"][2], j["neck"][1]
        body = trunk(look, j)
        self.body, self.arms = body, {s: arm(look, j, s) for s in "lr"}
        out, up = cut.pad
        pads = []
        for s, x in (("l", 1), ("r", -1)):
            tip = j[f"upperarm.{s}"] + v(x * (out - 0.030), 0.004, 0.026 + up)
            pads.append(capsule(tuple(j[f"clavicle.{s}"] * v(1.6, 1, 1) + v(0, 0.010, 0.020 + up * 0.3)), tuple(tip), 0.030, 0.030, (1, 1.25, 1)))
        bare = blend(body[:4], 0.055)
        slim = [capsule(tuple(j["neck"] + v(0, 0.018, -0.028)), tuple(j[f"upperarm.{s}"] + v(x * -0.020, 0.004, -0.002)), 0.040, 0.050) for s, x in (("l", 1), ("r", -1))]
        torso = union(bare, *slim, k=0.050)
        padded = union(torso, *pads, k=0.022)
        waist = j["spine"][2] + 0.005

        def coat(p):
            z = p[..., 2]
            taken = 1 - cut.nip * np.exp(-(((z - waist) / 0.075) ** 2))
            wide = 1 + cut.flare / 0.15 * np.clip((waist - 0.045 - z) / 0.08, 0, 1) + cut.chest / 0.15 * np.exp(-(((z - self.cz - 0.045) / 0.06) ** 2))
            q = p.copy()
            q[..., 0] = p[..., 0] / (taken * wide)
            q[..., 1] = 0.02 + (p[..., 1] - 0.02) / ((1 - (1 - taken) * 0.55) * wide)
            d = padded(q) - cut.ease
            if cut.slept:
                x, y = p[..., 0], p[..., 1]
                low = np.exp(-(((z - waist) / 0.08) ** 2)) + 0.45
                d = d - cut.slept * low * np.sin(38 * np.abs(x) + 21 * z + 2 * x) * np.sin(47 * z + 17 * y + 11 * x)
                # Too long under a dropped shoulder, it caves in beside the bone; and the hanger is still in the back.
                tip = np.abs(x) - (j["upperarm.l"][0] - 0.050)
                d = d + 0.006 * np.exp(-((tip / 0.022) ** 2)) * np.exp(-(((z - self.nz - 0.004) / 0.035) ** 2))
                d = d - 0.006 * np.exp(-(((z - self.nz + 0.052 - 0.10 * np.abs(x)) / 0.010) ** 2)) * (y > 0.04)
            return d

        self.torso, self.coat = padded, coat
        self.shirt = grow(torso, 0.001)
        self.neck = capsule(tuple(j["neck"] + v(0, 0.018, -0.07)), tuple(j["head"] + v(0, 0.004, 0.02)), 0.057 * look.neck, 0.052 * look.neck)
        # Where a shirt goes from the chest up on to the neck.
        self.throat = union(self.neck, torso, k=0.030)

    def back(self, z):
        return np.interp(z, [0.50, 0.70, 0.90, 1.0], [0.028, 0.026, 0.014, 0.012])

    def open(self, z):
        """Half the opening at a height."""
        top, foot = self.cut.vee
        foot += self.cz
        k = np.clip((z - foot) / (self.nz - 0.02 - foot), 0, None)
        bow = self.cut.belly * np.sin(np.pi * np.clip(k, 0, 1))
        return np.where(z <= foot, 0.0, np.minimum(top * 0.88 * k + bow, top))

    def rays(self, a, row, top):
        """Row 0 to 1 goes up the side, 1 to 2 over the shoulder to the neck."""
        flat = np.minimum(row, 1.0)
        z = 0.50 + (0.925 - 0.50) * flat
        high = np.clip(row - 1, 0, 1) * top
        start = np.stack([np.zeros_like(a), self.back(z), z], -1)
        way = np.stack([np.sin(a) * np.cos(high), -np.cos(a) * np.cos(high), np.sin(high)], -1)
        return start, way

    def crown(self, f, a, r):
        """How steeply each direction meets the neck."""
        tilt = np.radians(np.linspace(25, 88, 64))
        ways = np.stack([np.sin(a)[:, None] * np.cos(tilt), -np.cos(a)[:, None] * np.cos(tilt), np.broadcast_to(np.sin(tilt), (len(a), len(tilt)))], -1)
        at = cast(f, v(0, self.back(0.925), 0.925), ways)
        away = np.hypot(at[..., 0], at[..., 1] - self.ny - 0.006)
        near = away < r
        first = np.where(near.any(1), np.argmax(near, axis=1), len(tilt) - 1)
        return tilt[first]

    def shell(self, f, rows, planes, hole, opening=True, lap=0.0):
        """Half of a coat, from its front edge round to the middle of the back: rows by columns."""
        dense = np.linspace(0.0, 2.2, 260)
        over = self.crown(f, dense, hole)
        lines = []
        for row in rows:
            front = 0.0
            if opening:
                at = cast(f, *self.rays(dense, np.full_like(dense, row), over))
                past = at[:, 0] >= self.open(at[:, 2])
                front = dense[np.argmax(past)] if past.any() else dense[-1]
            # Even along the cloth and not in the angle, as a chest is wider than it is deep.
            t0 = np.arctan2(np.sin(front) / 0.155, np.cos(front) / 0.115)
            t = np.concatenate([np.linspace(t0, np.pi - 0.085, planes), [np.pi]])
            a = np.arctan2(0.155 * np.sin(t), 0.115 * np.cos(t))
            a[-1] = np.pi
            top = np.interp(a, dense, over)
            beyond = a > dense[-1]
            if beyond.any():
                top[beyond] = self.crown(f, a[beyond], hole)
            lines.append(cast(f, *self.rays(a, np.full_like(a, row), top)))
        return np.array(lines)


ROWS = (0.0, 0.12, 0.247, 0.36, 0.48, 0.62, 0.76, 0.90, 1.08, 1.30, 1.55, 1.78, 2.0)
LONG = (0.0, 0.247, 0.34, 0.48, 0.70, 0.94, 1.22, 1.52, 1.78, 2.0)
FINE = (0.0, 0.08, 0.16, 0.247, 0.32, 0.38, 0.44, 0.50, 0.56, 0.62, 0.69, 0.76, 0.83, 0.90, 0.97, 1.08, 1.2, 1.33, 1.46, 1.6, 1.74, 1.88, 2.0)


def rows_for(block: Block):
    """The foot of the opening has a row of its own."""
    rows = np.array(FINE if block.cut.slept else LONG if block.cut.planes < 11 else ROWS)
    foot = (block.cz + block.cut.vee[1] - 0.50) / 0.425
    near = np.argmin(np.abs(rows - foot))
    rows[near] = foot
    return rows


def body_of(block: Block):
    cut = block.cut
    grid = block.shell(block.coat, rows_for(block), cut.planes, 0.057 * block.look.neck + 0.0130 + cut.collar)
    out = slope(block.coat, grid)
    inwards = lambda c, by: grid[:, c] - out[:, c] * by
    if cut.seam:
        grid[:, -1] = inwards(-1, cut.seam * 1.6)
    if cut.darts:
        grid[:-5, -4] = inwards(-4, cut.darts * 1.6)[:-5]
    # The front edge is turned in, so that nobody sees through under a lapel.
    turn = grid[:, :1] - out[:, :1] * 0.010 + v(0.012, 0, 0)
    half = outward(net(np.concatenate([turn, grid], axis=1)), v(0, 0.02, 0.86))
    if cut.double:                       # the left side goes over the right, and its edge is seen all the way down
        z = np.linspace(0.505, block.cz + cut.vee[1] + 0.004, 6)
        edge = np.interp(z, [z[0], z[-1]], [-0.074, -0.070])
        edge[-1] = -0.002
        cols = [front_at(block.coat, edge * k + 0.020 * (1 - k), z, up) for k, up in ((1.0, -0.002), (0.985, 0.0042), (0.5, 0.0044), (0.0, 0.0030))]
        front = net(np.stack(cols, 1))
        return sewn(half, other(half), (front[0], turned(*front, v(0, 0.2, 0.7))))
    return sewn(slack(half, 3), slack(other(half), 11)) if cut.slept else sewn(half, other(half))


# --------------------------------------------------------------------------- sleeves

def tube(f, path, stops, sides, up, swell=None, hang=None):
    """A sleeve: planes along a bent axis, square to it, and shared at the bend. `hang` is where it is set in: a place, and which way it looks."""
    a, e, h = path
    l1, l2 = np.linalg.norm(e - a), np.linalg.norm(h - e)
    u1, u2 = (e - a) / l1, (h - e) / l2
    rings = []
    turn = (np.arange(sides) + 0.5) / sides * 2 * np.pi
    for s in stops:                      # 0 to 1 the upper arm, 1 to 2 the lower
        k = np.clip((s - 1) / 0.22 + 0.5, 0, 1)
        axis = u1 * (1 - k) + u2 * k
        at = a + u1 * l1 * s if s <= 1 else e + u2 * l2 * (s - 1)
        if hang is not None and s < 0.34:
            k = np.clip(s / 0.34, 0, 1)
            axis = hang[1] * (1 - k) + u1 * k
            at = at + (hang[0] - a) * (1 - k)
        axis = axis / np.linalg.norm(axis)
        north = up - axis * (up @ axis)
        north /= np.linalg.norm(north)
        east = np.cross(axis, north)
        ways = np.cos(turn)[:, None] * north + np.sin(turn)[:, None] * east
        ring = cast(f, at, ways, 0.20)
        if swell is not None:
            ring = ring + ways * swell(s, turn)[:, None]
        rings.append(ring)
    return np.array(rings)


def closed(points, faces, path):
    """The sleeve the right way out: away from its own axis."""
    a, e, h = path
    out = []
    for f in faces:
        m = points[f].mean(0)
        near = min((a + (e - a) * np.clip((m - a) @ (e - a) / ((e - a) @ (e - a)), 0, 1), e + (h - e) * np.clip((m - e) @ (h - e) / ((h - e) @ (h - e)), 0, 1)), key=lambda c: np.linalg.norm(m - c))
        n = np.cross(points[f[1]] - points[f[0]], points[f[2]] - points[f[0]])
        out.append(f if n @ (m - near) > 0 else f[::-1])
    return points, out


def sleeve(block: Block, side: str):
    cut, j = block.cut, block.j
    x = 1 if side == "l" else -1
    a, e, h = (j[f"{n}.{side}"] for n in ("upperarm", "forearm", "hand"))
    f0 = blend(block.arms[side], 0.030)

    def f(p):
        d = f0(p) - cut.ease - cut.sleeve + 0.002
        if cut.slept:
            low = np.exp(-((np.linalg.norm(p - e, axis=-1) / 0.09) ** 2)) * 1.3 + np.exp(-((np.linalg.norm(p - h, axis=-1) / 0.08) ** 2)) * 1.2 + 0.35
            d = d - cut.slept * low * np.sin(55 * p[..., 1] + 23 * p[..., 0] * x) * np.sin(43 * p[..., 2] + 31 * p[..., 0] * x + side.count("l"))
        return d

    # Set into the side of the coat, whose own surface its first ring lies just under.
    joined = union(f, block.coat, k=0.022)
    span = np.linalg.norm(e - a)

    def headed(p):
        t = ((p - a) @ (e - a)) / span**2
        away = np.linalg.norm(p - a - (e - a) * np.clip(t, 0, 1)[..., None], axis=-1)
        k = np.clip(1 - t / 0.30, 0, 1)
        return f(p) * (1 - k) + np.maximum(joined(p), away - 0.080) * k

    end = 2 - cut.cuff
    if cut.slept:
        stops = [0.0, 0.05, 0.14, 0.28, 0.42, 0.56, 0.70, 0.82, 0.92, 1.0, 1.08, 1.18, 1.30, 1.44, 1.58, 1.72, 1.84, 1.93, end + 0.02]
    else:
        stops = [0.0, *([0.05] if cut.rope else []), 0.13, 0.36, 0.66, 0.86, 1.0, 1.14, 1.34, *np.linspace(1.34, end, 3)[1:]]

    def rope(s, turn):
        if s == 0:
            return np.full(cut.sides, -0.006)
        return cut.rope * np.exp(-(((s - 0.05) / 0.06) ** 2)) * np.clip(np.cos(turn) * 1.6, 0, 1)

    path = (a, e, h)
    up = v(x * 0.35, 0.10, 1)
    hang = a + v(x * -0.014, 0.002, -0.006), np.array([x * 0.94, -0.10, -0.30])
    rings = tube(headed, path, stops, cut.sides, up, rope, hang)
    # The end is turned in on itself.
    last = rings[-1].mean(0)
    turned_in = last + (rings[-1] - last) * 0.84 - (h - e) / np.linalg.norm(h - e) * 0.004
    cap = rings[0].mean(0)
    grid = np.concatenate([rings, turned_in[None]])
    points, faces = net(grid, wrap=True)
    faces.append(list(range(cut.sides)))
    piece = closed(points, faces, path)
    return slack(piece, 5 + x) if cut.slept else piece


# --------------------------------------------------------------------------- collar and lapels

def front_at(f, x, z, lift):
    """On the front of the coat, seen from straight ahead."""
    start = np.stack([x, np.full_like(x, 0.02), z], -1)
    at = cast(f, start, v(0, -1, 0), 0.30)
    return settle(f, at + v(0, -0.002, 0), 0.0, 2) if False else at + v(0, -1, 0) * lift[..., None] if np.ndim(lift) else at + v(0, -1, 0) * lift


def gorge(block: Block):
    """Where a lapel ends and the collar begins: on the fold, in the crook between the two, and the lapel's own point."""
    cut, nz = block.cut, block.nz
    wide = cut.lapel[0]
    z = nz - 0.020
    x = float(block.open(np.array(z)))
    if cut.kind == "peak":
        return v(x, z), v(x + wide * 0.50, z - 0.002), v(x + wide * 0.86, z + cut.lapel[2])
    return v(x, z), v(x + wide * 0.52, z - 0.004), v(x + wide * 0.90, z - 0.014)


def lapel_of(block: Block, side: int):
    """One lapel: folded back at the opening, laid on the chest, and as thick as cloth is at its edge."""
    cut, nz = block.cut, block.nz
    foot = block.cz + cut.vee[1]
    wide = cut.lapel[0]
    if cut.kind == "shawl":              # one long curve, widest over the heart, and on round the neck
        k = np.linspace(0, 1, 9)
        z_in = foot + (nz + 0.012 - foot) * k
        x_in = np.maximum(block.open(z_in) - 0.001, 0.0)
        w = wide * np.sin(np.pi * np.clip(0.05 + k * 0.72, 0, 1)) ** 0.80
        x_out, z_out = x_in + w * 0.86, z_in - 0.004 + 0.018 * k
    else:
        inner, crook, tip = gorge(block)
        k = np.linspace(0, 1, 6)
        z_in = foot + (inner[1] - 0.012 - foot) * k
        x_in = np.maximum(block.open(z_in) - 0.001, 0.0)
        # A straight edge to the point, with a belly in it if it was drawn by hand.
        x_out = x_in[0] + (tip[0] - x_in[0]) * k + cut.belly * np.sin(np.pi * k)
        z_out = z_in[0] - 0.004 + (tip[1] - z_in[0] + 0.004) * k
        x_in, z_in = np.append(x_in, inner[0]), np.append(z_in, inner[1])
        x_out, z_out = np.append(x_out, crook[0]), np.append(z_out, crook[1])
        k = np.append(k, 1.0)
    x_out = np.maximum(x_out, x_in + 0.004)
    lift = cut.roll[0] + (cut.roll[1] - cut.roll[0]) * np.sin(np.clip(k * 1.1, 0, 1) * np.pi / 2)
    over = 0.0022 if (cut.double and side > 0) else 0.0
    cols = []
    for u, up in ((0.0, -0.45), (0.0, 0.75), (0.14, 1.0), (0.55, 0.80), (1.0, 0.50), (1.0, -0.4)):
        x, z = x_in + (x_out - x_in) * u, z_in + (z_out - z_in) * u
        cols.append(front_at(block.coat, x, z, lift * up + over + (0.0016 if up > 0 else 0)))
    points, faces = net(np.stack(cols, 1))
    if cut.kind != "shawl":              # and the edge along the top of it
        n = len(k) - 1
        faces.append([n * 6 + c for c in range(6)])
    piece = (points, turned(points, faces, v(0.03, 0.20, block.cz + 0.02)))
    return piece if side > 0 else other(piece)


def collar_of(block: Block):
    """A collar folded over: it stands on the shirt's, and its leaf lies on the shoulders and comes round to the lapel."""
    cut, nz, ny = block.cut, block.nz, block.ny
    r = 0.057 * block.look.neck + 0.0130 + cut.collar
    n = 15
    a = np.radians(np.linspace(52, 180, (n + 1) // 2))
    way = np.stack([np.sin(a), -np.cos(a), np.zeros(len(a))], -1)
    behind = (1 - np.cos(a)) / 2         # 0 in front, 1 behind
    middle = v(0, ny + 0.006, 0)
    fold = middle + way * r + np.stack([0 * a, 0 * a, nz + 0.008 + 0.42 * (-np.cos(a) * r) + (0.006 if cut.slept else 0.0)], -1)
    # On the shoulders it is the coat that says how high it stands, or it would be buried in it.
    ground = cast(block.coat, fold * v(1, 1, 0) + v(0, 0, 0.98), v(0, 0, 1), 0.25)[:, 2]
    fold[:, 2] = np.maximum(fold[:, 2], ground + 0.010)
    leaf = 0.036 + 0.012 * (1 - behind) - (0.006 if cut.slept else 0)
    steep = np.radians(46 + 30 * behind)
    guess = fold + way * (leaf * np.cos(steep) + 0.004)[:, None] - v(0, 0, 1) * (leaf * np.sin(steep))[:, None]
    edge = settle(block.coat, guess, 0.0052 + cut.collar * 0.25)
    if cut.kind == "shawl":
        x = float(block.open(np.array(nz + 0.012))) - 0.001
        ends = [((x, nz + 0.012), (x + cut.lapel[0] * 0.55, nz + 0.024))]
    else:
        inner, crook, tip = gorge(block)
        corner = crook + (v(0.020, 0.018) if cut.kind == "notch" else v(0.016, 0.024))
        ends = [(inner, crook), (inner + v(-0.001, 0.012), corner)]
        ends[0] = (inner + v(0, -0.005), crook + v(0.001, -0.006))
    lift = cut.roll[1] * 0.8 + 0.0036
    front = [[front_at(block.coat, np.array([p[0]]), np.array([p[1]]), lift)[0] for p in pair] for pair in ends]
    fold = np.concatenate([[f for f, _ in front], fold])
    edge = np.concatenate([[e for _, e in front], edge])
    way = np.concatenate([np.repeat(way[:1], len(front), 0), way])
    under = settle(block.coat, edge, -0.002, 3)
    crest = fold * 0.45 + edge * 0.55 + slope(block.coat, edge) * 0.0035
    grid = np.stack([fold - way * 0.004 - v(0, 0, 0.022), fold - way * 0.0015, fold + way * 0.0040 - v(0, 0, 0.0012), crest, edge, under], 1)
    points, faces = net(grid)
    # What looks at the neck is the first strip; the rest look away from inside the shoulders.
    inside = v(0, ny + 0.03, nz - 0.07)
    out = []
    for f in faces:
        m = np.cross(points[f[1]] - points[f[0]], points[f[2]] - points[f[0]])
        c = points[f].mean(0)
        away = v(c[0], c[1] - middle[1], 0) * -1 if min(q % 6 for q in f) == 0 else c - inside
        out.append(f if m @ away > 0 else f[::-1])
    return sewn((points, out), other((points, out)))


# --------------------------------------------------------------------------- linen

def linen(block: Block):
    """What shows of a shirt: its front, a yoke under the collar, and the cuffs."""
    cut, cz, nz = block.cut, block.cz, block.nz
    foot = cz + cut.vee[1] - 0.004
    z = np.linspace(foot, nz - 0.004, 7)
    wide = block.open(z) + 0.010 + 0.022 * np.clip((z - foot) / 0.05, 0, 1)
    u = np.array([-1, -0.62, -0.10, 0.10, 0.62, 1.0])
    x = wide[:, None] * u[None]
    front = front_at(block.shirt, x, np.broadcast_to(z[:, None], x.shape), 0.0)
    front[:2] += v(0, 0.006, 0) * np.array([1.0, 0.4])[:, None, None]
    front[:, 2:4] += v(0, -0.0016, 0)    # the placket
    panel = net(front)
    panel = (panel[0], turned(panel[0], panel[1], v(0, 0.2, cz)))
    yoke = block.shell(block.shirt, np.array([1.55, 1.72, 1.88, 2.0]), 8, 0.057 * block.look.neck + 0.004, opening=False)
    half = outward(net(yoke), v(0, 0.02, 0.86))
    cuffs = []
    for s in "lr":
        a, e, h = (block.j[f"{n}.{s}"] for n in ("upperarm", "forearm", "hand"))
        end = 2 - cut.cuff
        if cut.cuff < 0.05:
            continue
        rings = tube(grow(blend(block.arms[s], 0.030), 0.0022 + 0.0012), (a, e, h), [end - 0.12, end + 0.02, 1.965, 1.985], 12, v(0, 0, 1))
        rings[-1] = rings[-1].mean(0) + (rings[-2] - rings[-2].mean(0)) * 0.86
        points, faces = net(rings, wrap=True)
        cuffs.append(closed(points, faces, (a, e, h)))
    return sewn(panel, half, other(half), *cuffs)


def ribbon(points_2d, f, lift, thick=0.004):
    """A flat thing laid on the chest: its middle line raised, its edges on the cloth."""
    p = np.array(points_2d, float)
    left, right = p[:, 0], p[:, 1]
    z = p[:, 2]
    cols = [front_at(f, left, z, lift - thick), front_at(f, left + 0.0015, z, lift), front_at(f, (left + right) / 2, z, lift + 0.0022), front_at(f, right - 0.0015, z, lift), front_at(f, right, z, lift - thick)]
    points, faces = net(np.stack(cols, 1))
    return points, turned(points, faces, v(0, 0.2, z.mean()))


def points_of(block: Block):
    """The shirt's own collar: it stands on the neck, and its two points fold down over the chest."""
    nz, ny = block.nz, block.ny

    def tall(p):
        return np.abs(p[..., 2] - (nz + 0.002) - 0.42 * (p[..., 1] - ny)) - 0.027

    def front(p):
        return p[..., 1] - block.j["chest"][1]

    gap = both(prism([(-0.020, nz + 0.1), (0.020, nz + 0.1), (0.003, nz - 0.026), (-0.003, nz - 0.026)]), front)
    stand = cut_away(both(grow(block.neck, 0.0130), tall, k=0.003), grow(block.neck, 0.0050), gap, k=0.0015)
    low = 0.032 if block.cut.neck == "bow" else 0.056
    wing = prism([(0.003, nz - 0.018), (0.026, nz + 0.024), (0.066, nz + 0.020), (0.056, nz - 0.022), (0.030, nz - low)], 1, True)
    leaf = both(grow(block.throat, 0.0110), lambda p: -(block.throat(p) + 0.004), wing, front, k=0.0015)
    return union(stand, leaf)


def necktie(block: Block):
    """A long tie: a knot, and a blade that stands a little off the shirt."""
    cut, cz, nz = block.cut, block.cz, block.nz
    tilt = 0.10 if cut.neck == "askew" else 0.0
    top, knot = nz - 0.004 - (0.010 if tilt else 0), 0.0135 if tilt else 0.0115
    foot = min(cz + cut.vee[1] - 0.03, top - 0.10)
    rows = [(-0.0075, 0.0075, top - 0.020), (-0.0165 if not tilt else -0.018, 0.0165 if not tilt else 0.018, top - 0.052), (-0.025, 0.025, foot)]
    # As many rows as the chest has bends in it.
    down = np.linspace(rows[0][2], rows[-1][2], 7)
    rows = [(np.interp(-z, [-r[2] for r in rows], [r[0] for r in rows]), np.interp(-z, [-r[2] for r in rows], [r[1] for r in rows]), z) for z in down]
    rows = [(a + (top - z) * tilt, b + (top - z) * tilt, z) for a, b, z in rows]
    blade = ribbon(rows, block.throat, 0.0065)
    shape = [(-knot * 1.25, knot * 1.25, top + 0.006), (-knot, knot, top - 0.010), (-knot * 0.62, knot * 0.62, top - 0.026)]
    tied = ribbon(shape, block.throat, 0.0145, 0.014)
    return sewn(blade, tied)


def bow(block: Block):
    """Two wings and a knot, folded flat."""
    by = block.ny - 0.080 - 0.057 * (block.look.neck - 1)
    z, k = block.nz - 0.010, 1.12 if block.cut.neck == "bow" else 1.0
    wing = [((0.004, 0.0055), 0.006), ((0.020, 0.0125), 0.0105), ((0.043, 0.0185), 0.008)]
    rings = []
    for (x, high), deep in wing:
        rings.append([[x * k, by - deep, z], [x * k, by - deep * 0.45, z + high * k], [x * k, by + 0.006, z + high * 0.8 * k], [x * k, by + 0.006, z - high * 0.8 * k], [x * k, by - deep * 0.45, z - high * k]])
    points, faces = net(np.array(rings), wrap=True)
    faces.append([10, 11, 12, 13, 14])
    half = points, turned(points, faces, v(0.024 * k, by, z))
    c = v(0, by - 0.004, z)
    knot = np.array([c + v(sx * 0.0085, sy * 0.0085, sz * 0.0105) for sx in (-1, 1) for sy in (-1, 1) for sz in (-1, 1)])
    cube = [[0, 1, 3, 2], [4, 5, 7, 6], [0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5]]
    return sewn(half, other(half), (knot, turned(knot, cube, c)))


def cast_in(f, p):
    """Straight forward on to somebody's back."""
    y = np.linspace(p[1], 0.0, 240)
    line = np.stack([np.full_like(y, p[0]), y, np.full_like(y, p[2])], -1)
    return line[np.argmax(f(line) < 0)]


def label(block: Block):
    """The tag the railway tied to it, which nobody has taken off: it hangs from the collar, down the back."""
    slant = np.hypot(0.17, 1)
    down, across = v(0.17, 0, -1) / slant, v(1, 0, 0.17) / slant
    top = v(0.010, 0.30, block.nz + 0.004)

    def at(a, d, lift):
        return cast_in(block.coat, top + across * a + down * d) + v(0, lift, 0)

    shape = [(-0.007, 0.030), (0.007, 0.030), (0.017, 0.041), (0.017, 0.094), (-0.017, 0.094), (-0.017, 0.041)]
    n = len(shape)
    points = np.array([at(a, d, 0.0085) for a, d in shape] + [at(a, d, 0.0060) for a, d in shape])
    faces = [list(range(n)), list(range(n, 2 * n)), *[[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]]
    paper = points, turned(points, faces, points.mean(0))
    string = []
    for side in (-0.0045, 0.0045):
        a, b, w = at(side, -0.010, 0.0080), at(side * 0.2, 0.037, 0.0095), v(0.0011, 0, 0)
        q = np.array([a - w, a + w, b + w, b - w])
        string.append((q, turned(q, [[0, 1, 2, 3]], (a + b) / 2 - v(0, 0.01, 0))))
    return sewn(paper), sewn(*string)


def trousers(name: str, look: Look, j) -> list[Part]:
    """The legs of a suit: a crease down the front of a good pair, and too much cloth on the shoe of a bad one."""
    cut = CUTS[name]
    lower = legs(look, j)
    seat = trunk(look, j)[3]
    whole = [seat] + lower
    own = name in ("luggage", "commuter", "chairman")
    loose = 0.010 if cut.slept else 0.0
    rolled = {"luggage": 0.009, "commuter": 0.006, "dining": 0.003}.get(name, 0.0)
    breaks = {"luggage": [1.70, 1.76, 1.82, 1.88, 1.94, 2.0, 2.10], "commuter": [1.76, 1.82, 1.88, 2.08], "dining": [1.80, 1.86, 2.08]}.get(name, [2.08])

    def limb(side):
        path = tuple(j[f"{n}.{side}"] for n in ("thigh", "shin", "foot"))
        f0 = blend([s for s in whole if s.bone.endswith(side) or s is seat], 0.045)

        def f(p):
            away = cut.slept * np.sin(47 * p[..., 2] + 29 * p[..., 0]) * np.sin(41 * p[..., 1] + 19 * p[..., 0])
            return np.maximum(f0(p), np.abs(p[..., 0] - path[0][0]) - 0.13) - loose - away

        def swell(s, turn):
            wave = rolled * (1 + np.cos((s - 1.76) / 0.12 * 2 * np.pi)) if s > 1.70 else 0.0
            crease = np.zeros(8) if cut.slept else 0.006 * (np.arange(8) == 7)
            return wave + crease + (0.010 if s > 1.9 else 0.0)

        rings = tube(f, path, [0.10, 0.34, 0.64, 0.86, 1.0, 1.13, 1.34, *breaks], 8, v(0, -0.72, 0.69), swell)
        points, faces = net(rings, wrap=True)
        faces.append(list(range(8)))
        piece = closed(points, faces, path)
        return slack(piece, 7) if cut.slept else piece

    def lap():
        ring = np.linspace(0, 2 * np.pi, 16, endpoint=False)
        ways = np.stack([np.sin(ring), -np.cos(ring), np.zeros(16)], -1)
        f = grow(blend(whole, 0.045), loose - 0.010)
        rows = [cast(f, v(0, 0.03, z), ways + v(0, 0, tilt), 0.20) for z, tilt in ((0.60, 0.25), (0.56, 0.0), (0.53, -0.45))]
        points, faces = net(np.array(rows), wrap=True)
        faces += [list(range(16)), list(range(32, 48))]
        return points, turned(points, faces, v(0, 0.02, 0.555))

    def stripes():
        pieces = []
        for side, x in (("l", 1), ("r", -1)):
            f = blend([s for s in lower if s.bone.endswith(side)], 0.045)
            a, k, h = (j[f"{n}.{side}"] for n in ("thigh", "shin", "foot"))
            rows = []
            for s in (0.20, 0.5, 0.8, 1.0, 1.2, 1.6, 2.06):
                t = np.clip((s - 1) / 0.22 + 0.5, 0, 1)
                axis = (k - a) / np.linalg.norm(k - a) * (1 - t) + (h - k) / np.linalg.norm(h - k) * t
                at = a + (k - a) * s if s <= 1 else k + (h - k) * (s - 1)
                over = np.cross(axis, v(x, 0, 0))
                over /= np.linalg.norm(over)
                rows.append([cast(f, at, v(x, 0, 0) + over * w, 0.2) + v(x * up, 0, 0) for w, up in ((-0.13, -0.004), (-0.11, 0.0035), (0.11, 0.0035), (0.13, -0.004))])
            points, faces = net(np.array(rows))
            pieces.append((points, turned(points, faces, v(0, points[:, 1].mean(), points[:, 2].mean()))))
        return sewn(*pieces)

    def add(part, colour, mesh, finish):
        return Sewn(part, colour, None, None, None, None, whole, 10**6, 0.02, finish, mesh=mesh)

    pair = add("trousers", "jacket" if own else "trousers", lambda: sewn(lap(), limb("l"), limb("r")), cut.finish if own else "cloth")
    return [pair] if own else [pair, add("stripe", "lapel", stripes, "satin")]


def suit(name: str, look: Look, j) -> list[Part]:
    """Everything of one suit above the waist."""
    cut = CUTS[name]
    block = Block(look, j, cut)
    whole = block.body + block.arms["l"] + block.arms["r"]
    cz = block.cz
    parts = []

    def add(name, colour, mesh, finish):
        parts.append(Sewn(name, colour, None, None, None, None, whole, 10**6, 0.02, finish, mesh=mesh))

    add("jacket", "jacket", lambda: sewn(body_of(block), sleeve(block, "l"), sleeve(block, "r")), cut.finish)
    add("lapels", cut.facing, lambda: sewn(lapel_of(block, 1), lapel_of(block, -1)), "satin" if cut.facing == "lapel" else cut.finish)
    add("leaf", cut.collar_cloth, lambda: collar_of(block), "satin" if cut.collar_cloth == "lapel" else cut.finish)
    add("shirt", "shirt", lambda: linen(block), "cloth")
    neck = Solid("neck", block.neck)
    parts.append(Part("collar", "shirt", points_of(block), LOW, HIGH, 0.0030, [block.body[0], neck], 900, 0.02, "cloth"))
    if cut.neck == "bow":
        add("bow", "tie", lambda: bow(block), "satin")
    else:
        add("necktie", "accent", lambda: necktie(block), "satin")
    if cut.slept:
        add("label", "paper", lambda: label(block)[0], "cloth")
        add("string", "string", lambda: label(block)[1], "cloth")
    foot = cz + cut.vee[1]
    spots = [(x, z) for z in (foot - 0.012, foot - 0.070) for x in ((-0.052, 0.052) if cut.double else (0.004,))]

    def buttons():
        out = []
        for x, z in spots:
            at = front_at(block.coat, np.array([x]), np.array([z]), 0.0040 if cut.double else 0.0)[0]
            out.append(disc(at, slope(block.coat, at[None])[0], 0.0078, 0.0036))
        return sewn(*out)

    add("buttons", "metal", buttons, "metal")
    return parts
