"""A head, as solids: skull, lids, lips, teeth, brows, hair, and the colour laid over them.

Authored about the centre of the skull at life size, facing -Y, then scaled and placed by
whoever asks. Two rules make the rest possible. The mouth is a real opening with a floor
and a roof, so a face can be opened by moving what is below the line of the lips. And the
skin is one surface that runs over the eyeball and stops at the edge of an almond, with the
lid that blinks hidden underneath, so an eye is set in the face and not stuck on it.
"""

from __future__ import annotations

import numpy as np

from field import Field, both, box, capsule, cut, ellipsoid, grow, mirrored, plane, prism, rotation, smax, union
from look import Look, lin, v

CRANIUM = ((0, 0.016, 0.046), (0.0735, 0.090, 0.080))
EYE = (0.0325, -0.0600, 0.002)
EYE_R = 0.0205


def eye_r(look: Look) -> float:
    return EYE_R * look.eye


def smooth(x):
    c = np.clip(x, 0, 1)
    return c * c * (3 - 2 * c)


# --------------------------------------------------------------------------- skull

def nose_tip(look: Look) -> np.ndarray:
    return v(0, -0.1015 - 0.0072 * look.nose, -0.0275 - look.nose_long / 1000)


def drawn(points) -> tuple[np.ndarray, np.ndarray]:
    """A line through (height, value) points with its corners rubbed off."""
    z, y = np.array(sorted(points)).T
    at = np.linspace(-0.150, 0.150, 601)
    line = np.interp(at, z, y)
    soft = np.exp(-(np.linspace(-0.012, 0.012, 49) / 0.0042) ** 2)
    padded = np.pad(line, 24, mode="edge")
    return at, np.convolve(padded, soft / soft.sum(), mode="valid")


def profile(look: Look):
    """The line of the face seen from the side, without the nose: how far forward it stands at each height."""
    fl, out, ridge = look.long, look.chin_out / 1000, look.ridge - 1
    return drawn([(0.102, -0.0420), (0.092, -0.0560), (0.081, -0.0680), (0.066, -0.0795), (0.050, -0.0855),
                  (0.028, -0.0888 - 0.0040 * ridge), (0.010, -0.0838), (-0.012, -0.0850), (-0.034 * fl, -0.0885),
                  (-0.046 * fl, -0.0905), (-0.0605 * fl, -0.0900), (-0.071 * fl, -0.0880), (-0.081 * fl, -0.0835 - 0.4 * out),
                  (-0.095 * fl, -0.0870 - out), (-0.106 * fl, -0.0840 - out), (-0.120 * fl, -0.0700 - out)])


def breadth(look: Look):
    """Half the width of the face at each height."""
    w, fl, jaw, chin = look.wide, look.long, 0.45 + 0.55 * look.jaw, 0.45 + 0.55 * look.chin
    return drawn([(0.102, 0.0360), (0.092, 0.0470), (0.081, 0.0560), (0.066, 0.0640 * w), (0.045, 0.0670 * w), (0.015, 0.0680 * w),
                  (-0.012, 0.0690 * w), (-0.032 * fl, 0.0665 * w), (-0.052 * fl, 0.0605 * w * (0.4 + 0.6 * jaw)),
                  (-0.072 * fl, 0.0530 * w * jaw), (-0.088 * fl, 0.0460 * w * (jaw + chin) / 2), (-0.104 * fl, 0.0385 * chin), (-0.120 * fl, 0.0320 * chin)])


def loft(line, wide) -> Field:
    """Ovals stacked up the face: each as wide and as far forward as the two lines say at that height."""

    def f(p):
        z = p[..., 2]
        front, half = -np.interp(z, *line), np.interp(z, *wide)
        x, y = p[..., 0], p[..., 1]
        deep = np.where(y < 0, front, 0.050)
        k0 = np.hypot(x / half, y / deep)
        k1 = np.hypot(x / half**2, y / deep**2)
        flat = np.where(k1 < 1e-9, -half, k0 * (k0 - 1) / np.maximum(k1, 1e-9))
        return np.maximum(flat * 0.92, np.abs(z + 0.014) - 0.114)

    return f


def swell(base: Field, *lumps) -> Field:
    """Raise or sink the surface softly, both sides alike: (centre, reach, height in millimetres)."""

    def f(p):
        d = base(p)
        q = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
        for centre, reach, height in lumps:
            if height:
                e = (q - np.array(centre)) / np.array(reach)
                d = d - height / 1000 * np.exp(-np.einsum("...i,...i->...", e, e))
        return d

    return f


def nose(look: Look, line) -> Field:
    """A wedge that grows out of the brow, a tip, two wings and the strip between them."""
    tip = nose_tip(look)
    foot = tip[2] - 0.0095
    root = 0.013
    skin = float(np.interp(foot, *line))

    def wedge(p):
        z = p[..., 2]
        t = np.clip((root - z) / (root - tip[2]), 0, 1.25)
        base = np.interp(z, *line) + 0.004
        # Straight down the bone, a touch of a dip above the tip, and whatever bump the family passed on.
        front = np.interp(0.010, *line) + 0.0005 + (tip[1] + 0.0030 - np.interp(0.010, *line)) * t**1.04
        front = front - 0.0026 * look.nose_bump * np.exp(-(((t - 0.42) / 0.20) ** 2))
        out = np.maximum(base - front, 0.0015)
        half = 0.0070 + 0.0042 * smooth(t) * look.nose_wide
        x, y = p[..., 0], p[..., 1] - base
        k0 = np.hypot(x / half, y / out)
        k1 = np.hypot(x / half**2, y / out**2)
        d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        # The underside runs up from the lip to the tip.
        under = foot + 0.0015 + 0.34 * (skin - p[..., 1]) - z
        return smax(np.maximum(d * 0.85, z - root - 0.004), under * 0.9, 0.006)

    n = look.nose_tip
    s = union(wedge, ellipsoid((0, tip[1] + 0.0085 * n, tip[2]), (0.0102 * n, 0.0098 * n, 0.0090 * n)), k=0.007)
    s = union(s, capsule((0, tip[1] + 0.0085, tip[2] - 0.0040), (0, skin + 0.002, foot + 0.0015), 0.0042, 0.0046), k=0.006)
    wing = 0.0112 * look.nose_wide
    s = union(s, mirrored(ellipsoid((wing, skin - 0.0035, tip[2] - 0.0025), (0.0052 + 0.0012 * look.nose_wide, 0.0092, 0.0068))), k=0.005)
    return cut(s, mirrored(ellipsoid((0.0058 * look.nose_wide, (tip[1] + skin) / 2 + 0.0010, foot + 0.0022), (0.0030, 0.0050, 0.0036))), k=0.0022)


def bare(look: Look) -> Field:
    """The egg of the head: cranium and face, with nothing on it yet. Hair grows from this."""
    face = loft(profile(look), breadth(look))
    # The underside of the jaw, rising from the chin to below the ear.
    chin = v(0, -0.074 - look.chin_out / 1000, -0.1110 * look.long)
    face = both(face, lambda p: ((chin[2] + 0.40 * (p[..., 1] - chin[1])) - p[..., 2]) * 0.93, k=0.020)
    return union(ellipsoid(*CRANIUM), face, k=0.018)


def skull(look: Look) -> Field:
    """The head with its mouth shut and its eyes covered: what everything else is laid on.

    Two lines are drawn, the face from the side and the face from the front, and the rest is
    low relief laid over the ovals between them. Nothing here is a ball stuck on a ball.
    """
    fl, r, line = look.long, eye_r(look), profile(look)
    s = bare(look)
    bone, apple = look.cheekbone - 1, look.cheek - 1
    s = swell(s,
              ((EYE[0] - 0.006, -0.0800, EYE[2] + 0.001), (0.0160, 0.026, 0.0140), -3.2),         # the socket
              ((0.0145, -0.0850, 0.0050), (0.0070, 0.020, 0.0110), -2.4),                           # and its inner corner
              ((0.0300, -0.0800, 0.0275), (0.0240, 0.030, 0.0080), 1.4 + 2.6 * (look.ridge - 0.6)),  # the brow
              ((0.0515, -0.0560, -0.0110), (0.0170, 0.030, 0.0190), 2.8),                           # full beside the eye
              ((0.0520, -0.0420, -0.0120), (0.0180, 0.026, 0.0120), 0.6 + 3.0 * bone),              # the cheekbone
              ((0.0360, -0.0720, -0.0270), (0.0200, 0.028, 0.0175), 2.0 + 7.0 * apple),             # the apple of the cheek
              ((0.0480, -0.0480, -0.0500 * fl), (0.0170, 0.030, 0.0180), -0.6 + 5.0 * min(apple, 0.1)),
              ((0.0, -0.0905, -0.0480 * fl), (0.0036, 0.020, 0.0060), -1.1),                        # the gutter above the lip
              ((0.0, -0.0850, -0.0800 * fl), (0.0160, 0.020, 0.0060), -0.8),                        # and the fold below it
              ((0.0, -0.0900, -0.0960 * fl), (0.0024, 0.020, 0.0070), -1.3 * look.cleft))
    # The ball of the eye under the skin.
    s = union(s, mirrored(ellipsoid(EYE, (r * 1.18, r * 1.15, r * 1.18))), k=0.020)
    s = union(s, nose(look, line), k=0.007)
    if look.folds:
        tip = nose_tip(look)
        s = cut(s, mirrored(capsule((0.0185 * look.nose_wide, -0.0925, tip[2] - 0.004), (0.0345 * look.mouth, -0.0835, -0.0560 * fl),
                                    0.0014 * look.folds, 0.0006)), k=0.009)

    e, lean = look.ear, rotation(-10, 0, -24)
    at = v(0.0735 * (0.45 + 0.55 * look.wide), 0.014, -0.004)
    ear = cut(ellipsoid(tuple(at), (0.0072, 0.0180 * e, 0.0280 * e), lean),
              ellipsoid(tuple(at + v(0.0066, -0.0030, 0.0020)), (0.0056, 0.0105 * e, 0.0175 * e), lean), k=0.004)
    return union(s, mirrored(ear), k=0.008)


def front_of(f: Field, x: float, z: float) -> float:
    """Where the face is, straight ahead from a point behind it."""
    ys = np.linspace(-0.16, 0.0, 641)
    d = f(np.stack([np.full_like(ys, x), ys, np.full_like(ys, z)], -1))
    return float(ys[np.argmax(d < 0)])


class Mouth:
    """Where the lips meet, in the plane of the face."""

    def __init__(self, look: Look):
        self.look = look
        self.half = 0.0262 * look.mouth
        self.z = -0.0605 * look.long
        self.front = front_of(skull(look), 0, self.z)

    def line(self, x):
        u = np.clip(np.abs(x) / self.half, 0, 1.4)
        # A shallow bow: down in the middle of the upper lip, then out to the corners.
        return self.z - 0.0010 * np.exp(-((u / 0.28) ** 2)) + (0.0014 + 0.0042 * self.look.mouth_turn) * u**2 - 0.0012 * u

    def upper(self, x):
        u = np.clip(np.abs(x) / self.half, 0, 1)
        bow = 1 - 0.20 * np.exp(-((u / 0.16) ** 2)) + 0.10 * np.exp(-(((u - 0.30) / 0.16) ** 2))
        return 0.0066 * self.look.lips * self.look.upper * bow * (1 - u**2.2) ** 0.8

    def lower(self, x):
        u = np.clip(np.abs(x) / self.half, 0, 1)
        return 0.0086 * self.look.lips * (1 - u**2.4) ** 0.8


def lips(look: Look, mouth: Mouth) -> tuple[Field, Field]:
    """Two pillows that meet in a crease. Upper and lower are separate so they can part."""
    base = skull(look)
    stand = 0.0040 * (0.55 + 0.45 * look.lips)

    def one(up: bool) -> Field:
        def f(p):
            x, z = p[..., 0], p[..., 2]
            tall = np.maximum((mouth.upper if up else mouth.lower)(x), 1e-5)
            a = (z - mouth.line(x)) * (1 if up else -1)
            u = np.clip(a / tall, 0, 1)
            # Fullest near the crease, thinning into the skin away from it.
            pillow = np.sqrt(np.maximum(0, 1 - (1 - np.clip(u / 0.36, 0, 1)) ** 2)) * np.sqrt(np.maximum(0, 1 - np.clip((u - 0.36) / 0.64, 0, 1) ** 2))
            ends = 1 - np.clip(np.abs(x) / mouth.half, 0, 1) ** 4
            d = base(p)
            height = d - stand * pillow * (0.35 + 0.65 * ends)
            return np.max([height, -(d + 0.0032), -a, a - tall, np.abs(x) - mouth.half, p[..., 1] + 0.045], axis=0)

        return f

    return one(True), one(False)


def cavity(mouth: Mouth) -> Field:
    return ellipsoid((0, mouth.front + 0.0270, mouth.z - 0.001), (mouth.half * 1.02, 0.0215, 0.0150))


def head(look: Look, mouth: Mouth) -> Field:
    """The skin, opened at the eyes and the mouth."""
    r = eye_r(look)
    c = v(*EYE)

    def almond(p):
        # Two arcs meeting at the corners, tilted about the eye.
        a = np.radians(look.eye_tilt)
        x, z = np.abs(p[..., 0]) - c[0], p[..., 2] - c[2]
        x, z = x * np.cos(a) + z * np.sin(a), -x * np.sin(a) + z * np.cos(a)
        half, up, down = 0.98 * r, look.open_up * r, look.open_down * r
        ru, rd = (half**2 + up**2) / (2 * up), (half**2 + down**2) / (2 * down)
        d = np.maximum(np.hypot(x, z - (up - ru)) - ru, np.hypot(x, z + (down - rd)) - rd)
        return np.maximum(d, p[..., 1] - c[1] + 0.2 * r)

    def slot(p):
        # Narrowing to nothing at the corners, or a smile pulls them into notches.
        thin = 0.0003 + 0.0014 * np.clip(1 - (np.abs(p[..., 0]) / (mouth.half * 0.90)) ** 3, 0, 1)
        return np.max([np.abs(p[..., 2] - mouth.line(p[..., 0])) - thin, np.abs(p[..., 0]) - mouth.half * 0.88,
                       p[..., 1] - mouth.front - 0.018], axis=0)

    s = cut(skull(look), mirrored(ellipsoid(EYE, (r * 1.085,) * 3)), k=0.0006)
    s = cut(s, almond, k=0.0016)
    return cut(s, slot, cavity(mouth))


def teeth(mouth: Mouth, up: bool) -> Field:
    """An arch, read as one clean band: separate teeth at this size only look like dirt."""
    at = mouth.front + 0.0345
    rx, ry = mouth.half * 0.96, 0.0275
    lo, hi = (mouth.z - 0.0016, mouth.z + 0.0085) if up else (mouth.z - 0.0105, mouth.z - 0.0026)

    def f(p):
        y = p[..., 1] - at
        ring = (np.hypot(p[..., 0] / rx, y / ry) - 1) * ry
        return np.max([np.abs(ring) - 0.0022, np.abs(p[..., 2] - (lo + hi) / 2) - (hi - lo) / 2, y - 0.004], axis=0)

    return f


def tongue(mouth: Mouth) -> Field:
    return ellipsoid((0, mouth.front + 0.0250, mouth.z - 0.0105), (mouth.half * 0.62, 0.0165, 0.0046))


def brows(look: Look) -> Field:
    """Thick where they start, a point where they end, standing off the bone."""
    base = skull(look)
    high = 0.0330 + look.brow_high / 1000

    def f(p):
        x = np.abs(p[..., 0])
        u = np.clip((x - 0.0105) / 0.0460, 0, 1)
        mid = high - look.brow_tilt / 1000 * (1 - u) ** 2 + 0.0062 * look.brow_arch * np.sin(np.pi * np.minimum(u * 0.80, 1)) - 0.0062 * u**3
        half = 0.0046 * look.brow * (1 - u**2.4) ** 0.8 * (0.80 + 0.20 * smooth(u / 0.2)) + 0.0004
        d = base(p)
        a = np.abs(p[..., 2] - mid) / half
        lift = 0.0042 * np.sqrt(np.maximum(0, 1 - np.clip(a, 0, 1) ** 2))
        return np.max([d - lift, -(d + 0.003), (a - 1) * half, 0.0105 - x, x - 0.0565, p[..., 1] + 0.02], axis=0)

    return f


# --------------------------------------------------------------------------- hair

def over_cranium(x: float, angle: float) -> np.ndarray:
    """A point over the cranium: x across, angle from the forehead (0) over the top (90) to the nape (180)."""
    c, r = v(*CRANIUM[0]), v(*CRANIUM[1])
    across = np.clip(x / r[0], -0.995, 0.995)
    ring, a = np.sqrt(1 - across**2), np.radians(angle)
    return c + v(x, -np.cos(a) * r[1] * ring, np.sin(a) * r[2] * ring)


def strand(points, r0: float, r1: float) -> Field:
    """A lock of hair: round at the root, tapering along a path."""
    pts = [np.asarray(p, float) for p in points]
    n = len(pts) - 1
    lo, hi = np.min(pts, 0) - r0 * 1.6, np.max(pts, 0) + r0 * 1.6

    def radius(i):
        return r0 + (r1 - r0) * (i / n) ** 1.6

    chain = union(*[capsule(tuple(pts[i]), tuple(pts[i + 1]), radius(i), radius(i + 1)) for i in range(n)], k=r0 * 0.5)
    far = box(tuple((lo + hi) / 2), tuple((hi - lo) / 2))

    def f(p):
        # Most of a head is nowhere near any one lock.
        d = far(p)
        out = d + r0 * 0.6
        near = d < 0.016
        if near.any():
            out[near] = chain(p[near])
        return out

    return f


def above(z: float, tilt: float = 0.2) -> Field:
    """Inside is below the line, so cutting with it keeps what is above."""
    return plane((0, 0, z), (0, tilt, 1))


def curve(a, b, c, n=7):
    """Points along a bend from a to c, pulled toward b."""
    a, b, c = (np.asarray(p, float) for p in (a, b, c))
    return [(1 - t) ** 2 * a + 2 * t * (1 - t) * b + t * t * c for t in np.linspace(0, 1, n)]


def hair(look: Look) -> Field | None:
    style = look.hair
    if style in ("", "bald"):
        return None
    w, scalp = look.wide, bare(look)

    def cap(t):
        return grow(scalp, t)

    def settle(p, lift):
        """The nearest place on this head to a point near it, and a lift off that."""
        c, r = v(*CRANIUM[0]), v(*CRANIUM[1])
        out = (p - c) / r**2
        out /= np.linalg.norm(out)
        for _ in range(8):
            p = p - out * float(scalp(p[None])[0]) * 0.9
        return p + out * lift

    def on_head(x, angle, lift):
        return settle(over_cranium(x, angle), lift)

    face = union(ellipsoid((0, -0.098, -0.010), (0.063 * w, 0.072, 0.092)), mirrored(ellipsoid((0.040 * w, -0.090, 0.042), (0.026, 0.058, 0.032))),
                 mirrored(box((0.054, -0.080, -0.040), (0.026, 0.046, 0.060), 0.015)),
                 mirrored(box((0.062, -0.040, -0.072), (0.034, 0.066, 0.060), 0.012)), k=0.012)
    # A sideburn is cut off square in front of the ear, not left to run out in a point.
    face = union(face, mirrored(box((0.080, -0.044, -0.062), (0.050, 0.046, 0.058), 0.004)))
    ears = mirrored(ellipsoid((0.084, 0.006, -0.014), (0.032, 0.027 * look.ear, 0.036 * look.ear)))
    if style == "crop":
        return cut(cap(0.0070), face, ears, above(-0.030), k=0.005)
    if style == "slick":            # combed straight back off a widow's peak, high at the front
        locks = []
        for i, x in enumerate(np.linspace(-0.058, 0.058, 9)):
            wave = 0.0025 * np.sin(i * 2.4)
            start = 34 + 16 * (abs(x) / 0.058) ** 1.2
            path = []
            for a in np.linspace(start, 196, 11):
                lift = 0.004 + wave + 0.0150 * np.exp(-(((a - start - 22) / 26) ** 2)) * (1 - (x / 0.085) ** 2)
                path.append(on_head(x * (1 - 0.18 * smooth((a - 120) / 70)), a, lift))
            locks.append(strand(path, 0.0105, 0.0070))
        return union(cut(cap(0.0055), face, ears, above(-0.046), k=0.005), *locks, k=0.0035)
    if style == "side":             # parted on the sitter's left, the weight of it thrown across the brow
        locks = []
        for i, t in enumerate(np.linspace(0, 1, 8)):
            root = on_head(0.036 - 0.006 * t, 52 + 92 * t, 0.006)
            over = on_head(-0.016, 46 + 96 * t, 0.034 - 0.012 * t)
            end = on_head(-0.066, 22 + 120 * t, 0.010 + 0.004 * np.sin(i * 2.1)) + v(-0.004, -0.004 * (1 - t), -0.006)
            locks.append(strand(curve(root, over, end), 0.0135, 0.0050))
        for x, dx in ((0.026, -0.018), (0.004, -0.030), (-0.020, -0.030)):     # the fringe
            locks.append(strand(curve(on_head(x, 58, 0.010), on_head(x + dx * 0.4, 34, 0.026), on_head(x + dx, 24, 0.008)), 0.0120, 0.0028))
        return union(cut(cap(0.0060), face, ears, above(-0.040), k=0.005), *locks, k=0.0035)
    if style == "curls":            # a mop, taller than it is wide, with a mind of its own
        rng = np.random.default_rng(11)
        blobs = []
        for _ in range(62):
            a, z = rng.uniform(0, 2 * np.pi), rng.uniform(-0.18, 1)
            ring, big = np.sqrt(max(0, 1 - z * z)), rng.uniform(0.019, 0.029)
            at = v(np.cos(a) * ring * 0.090, 0.020 + np.sin(a) * ring * 0.098, 0.052 + z * 0.108)
            blobs.append(ellipsoid(tuple(at), (big, big * rng.uniform(0.8, 1.1), big * rng.uniform(0.7, 1.0)), rotation(*rng.uniform(0, 180, 3))))
        mop = cut(union(cap(0.012), *blobs, k=0.006), mirrored(box((0.060, -0.066, -0.050), (0.032, 0.062, 0.062), 0.016)), box((0, -0.122, -0.034), (0.056, 0.066, 0.078), 0.02), ears, above(-0.040), k=0.006)
        loose = [strand(curve(on_head(x, 42, 0.022), on_head(x * 1.3, 18, 0.034), on_head(x * 1.15 + d, 6, 0.014)), 0.0105, 0.0040)
                 for x, d in ((-0.034, 0.012), (0.008, -0.014), (0.040, 0.004))]
        return union(mop, *loose, k=0.004)
    if style == "bob":              # a sheet either side of a parting, longer at the jaw than the nape
        locks = []
        for side in (1, -1):
            for i, y in enumerate(np.linspace(-0.050, 0.094, 8)):
                fore = 1 - i / 7
                root = v(0.016, y * 0.80 + 0.006, 0.124 - 7.6 * (y - 0.012) ** 2)
                out = v(side * (0.094 - 0.10 * abs(y - 0.02)), y - 0.004, 0.056)
                tip = v(side * (0.066 - 0.030 * smooth((y - 0.03) / 0.07)), y * 0.86 - 0.010 * fore, -0.060 - 0.028 * fore)
                knee = out - v(side * 0.008, 0, 0.040)
                path = curve(root, out + v(side * 0.012, 0, 0.050), knee, 5)[:-1] + curve(knee, out - v(side * 0.004, 0, 0.085), tip, 5)
                locks.append(strand(path, 0.0155, 0.0075))
        for t in (0.0, 0.5, 1.0):   # the fringe, swept from the parting over one eye
            locks.append(strand(curve(on_head(0.018, 62 + 12 * t, 0.010), on_head(-0.022, 44 + 14 * t, 0.030),
                                      v(-0.066, -0.058 + 0.012 * t, 0.026 - 0.012 * t)), 0.0135, 0.0050))
        back = cut(cap(0.012), ellipsoid((0, -0.100, -0.016), (0.062, 0.080, 0.100)), above(-0.060, 0.1), k=0.006)
        return union(back, *locks, k=0.0045)
    if style == "bun":              # everything pulled up to one knot, and a few hairs that will not be told
        knot = v(0.006, 0.030, 0.158)
        locks = []
        c, r = v(*CRANIUM[0]), v(*CRANIUM[1]) + 0.007
        for a in np.linspace(0, 2 * np.pi, 15)[:-1]:
            low, high = np.radians(24 if np.sin(a) < 0.2 else 4), np.radians(62)
            root = c + v(np.cos(a) * np.cos(low) * r[0], np.sin(a) * np.cos(low) * r[1], np.sin(low) * r[2])
            mid = c + v(np.cos(a) * np.cos(high) * (r[0] + 0.022), np.sin(a) * np.cos(high) * (r[1] + 0.022), np.sin(high) * (r[2] + 0.014))
            locks.append(strand(curve(settle(root, 0.006), mid, knot + v(np.cos(a) * 0.016, np.sin(a) * 0.016, -0.026)), 0.0135, 0.0080))
        coil = [knot + v(np.cos(t) * (0.026 - 0.0011 * i), np.sin(t) * (0.026 - 0.0011 * i), -0.012 + 0.0018 * i)
                for i, t in enumerate(np.linspace(0, 2 * np.pi * 1.9, 22))]
        wisps = [strand(curve(on_head(x, 34, 0.008), on_head(x * 1.3, 18, 0.016), on_head(x * 1.4, -6, 0.004)), 0.0050, 0.0016) for x in (-0.050, 0.048)]
        return union(cut(cap(0.0060), face, ears, above(-0.034), k=0.005), *locks, strand(coil, 0.0165, 0.0120), *wisps, k=0.0035)
    if style == "afro":             # a full round of it, cut to a shape and worn like a crown
        rng = np.random.default_rng(5)
        blobs = []
        for i in range(120):
            z = 1 - 1.42 * (i + 0.5) / 120
            a, ring, big = i * 2.39996, np.sqrt(max(0, 1 - z * z)), rng.uniform(0.018, 0.024)
            blobs.append(ellipsoid((np.cos(a) * ring * 0.112, 0.026 + np.sin(a) * ring * 0.112, 0.050 + z * 0.104), (big, big, big)))
        round_ = union(ellipsoid((0, 0.026, 0.050), (0.118, 0.118, 0.110)), *blobs, k=0.007)
        opening = union(ellipsoid((0, -0.120, -0.022), (0.072 * w, 0.090, 0.088)), box((0, -0.130, -0.080), (0.074, 0.110, 0.074), 0.02), k=0.012)
        return cut(round_, opening, mirrored(ellipsoid((0.086, -0.004, -0.024), (0.034, 0.030, 0.036))), above(-0.046), k=0.006)
    if style == "hightop":          # faded at the sides and squared off on top, by somebody who takes care over it
        top = both(box((0, 0.014, 0.094), (0.073 * w, 0.082, 0.048), 0.026), plane((0, 0, 0.136), (0, -0.12, 1)), k=0.008)
        return union(cut(cap(0.0048), face, ears, above(-0.030), k=0.005), cut(top, box((0, -0.122, 0.020), (0.09, 0.05, 0.036), 0.008), k=0.004), k=0.008)
    if style == "chignon":          # drawn back smooth and pinned low
        knot = v(0.0, 0.112, -0.012)
        locks = []
        for i, x in enumerate(np.linspace(-0.060, 0.060, 11)):
            start = 38 + 20 * (abs(x) / 0.060) ** 1.4
            path = [on_head(x * (1 - 0.72 * smooth((a - 100) / 90)), a, 0.0045 + 0.007 * np.exp(-(((a - start - 24) / 30) ** 2))) for a in np.linspace(start, 188, 10)]
            locks.append(strand(path + [knot + v(x * 0.2, -0.010, 0)], 0.0098, 0.0070))
        coil = [knot + v(np.cos(t) * (0.024 - 0.0009 * i), 0.004 + 0.0012 * i, np.sin(t) * (0.024 - 0.0009 * i)) for i, t in enumerate(np.linspace(0, 2 * np.pi * 1.8, 20))]
        return union(cut(cap(0.0056), face, ears, above(-0.040), k=0.005), *locks, strand(coil, 0.0165, 0.0125), k=0.0035)
    if style == "waves":            # set in waves off a side parting, down past the jaw
        locks = []
        for side in (1, -1):
            for i, y in enumerate(np.linspace(-0.046, 0.094, 8)):
                fore = 1 - i / 7
                root = v(0.022, y * 0.80 + 0.006, 0.126 - 7.6 * (y - 0.012) ** 2)
                path = [root]
                for k, z in enumerate(np.linspace(0.098, -0.098 - 0.012 * fore, 11)):
                    roll = np.sin(k * 1.35 + 0.5 * side) * 0.0085
                    out = 0.050 + 0.058 * np.sqrt(np.clip((0.128 - z) / 0.10, 0, 1)) + 0.010 * smooth((-z - 0.02) / 0.06)
                    out *= 1 - 0.55 * smooth((y - 0.045) / 0.06)
                    path.append(v(side * (out + roll), y * (1 + 0.10 * smooth(-z / 0.08)) - 0.004 + roll * 0.8 * fore, z))
                locks.append(strand(path, 0.0165, 0.0125))
        for t in (0.0, 0.5, 1.0):
            locks.append(strand(curve(on_head(0.022, 64 + 12 * t, 0.012), on_head(-0.026, 46 + 14 * t, 0.034), v(-0.076, -0.052 + 0.012 * t, 0.030 - 0.012 * t)), 0.0145, 0.0080))
        back = cut(cap(0.014), ellipsoid((0, -0.100, -0.016), (0.062, 0.080, 0.100)), above(-0.070, 0.1), k=0.006)
        return union(back, *locks, k=0.0045)
    if style == "blunt":            # a straight fall to the jaw and a fringe cut with a ruler
        bell = union(grow(scalp, 0.013), box((0, 0.024, -0.020), (0.090 * w, 0.078, 0.066), 0.034), k=0.030)
        window = both(box((0, -0.120, -0.062), (0.060 * w, 0.104, 0.092), 0.006), plane((0, 0, 0.026), (0, 0, 1)), k=0.002)
        fringe = [strand([on_head(x * 0.9, 74, 0.010), on_head(x, 46, 0.015), on_head(x, 24, 0.0135) * v(1, 1, 0) + v(0, 0, 0.030)], 0.0110, 0.0092) for x in np.linspace(-0.052, 0.052, 8)]
        sides = [strand([v(s * 0.078 * w, y, 0.050), v(s * 0.092 * w, y, 0.0), v(s * 0.090 * w, y - 0.004, -0.076)], 0.0105, 0.0100) for s in (1, -1) for y in np.linspace(-0.052, 0.080, 8)]
        return cut(union(cut(bell, window, k=0.002), *fringe, *sides, k=0.003), above(-0.080, 0.0), k=0.002)
    if style == "swept":            # an old man's hair and proud of having it: long, white, off the brow in one gust
        locks = []
        for i, x in enumerate(np.linspace(-0.062, 0.062, 10)):
            start = 46 + 10 * np.cos(x / 0.062 * 2.6)
            path = [on_head(x * (1 + 0.16 * smooth((a - 90) / 60)), a, 0.006 + 0.021 * np.exp(-(((a - start - 30) / 34) ** 2)) + 0.003 * np.sin(i * 2.1) + 0.008 * smooth((a - 150) / 50))
                    for a in np.linspace(start, 206, 12)]
            locks.append(strand(path, 0.0125, 0.0055))
        wings = [strand(curve(v(s * 0.078, -0.012, 0.030), v(s * 0.104, 0.030, 0.026), v(s * 0.088, 0.082, -0.006 - d)), 0.0125, 0.0040) for s in (1, -1) for d in (0, 0.026)]
        return union(cut(cap(0.0050), face, ears, above(-0.046), k=0.005), *locks, *wings, k=0.0035)
    if style == "fringe":           # what shows under a cap
        return cut(cap(0.0085), face, ears, plane((0, 0, 0.040), (0, 0.15, -1)), above(-0.042), k=0.004)
    raise ValueError(f"no such hair: {style}")


def beard(look: Look, mouth: Mouth) -> Field | None:
    if not look.beard:
        return None
    fl, base = look.long, skull(look)
    if look.beard == "moustache":   # waxed, and proud of it
        z = -0.0475 * fl
        y = front_of(base, 0.010, z)
        sides = [mirrored(strand(curve(v(0.002, y - 0.0005, z + 0.001 - d), v(0.030, y - 0.0045, z - 0.013 - d),
                                       v(0.0510 - 4 * d, y + 0.013, z + 0.010 - 2 * d), 8), 0.0085, 0.0020)) for d in (0, 0.0040)]
        return union(*sides, k=0.003)

    def lips_clear(p):
        x, z = p[..., 0], p[..., 2]
        return np.max([np.abs(x) - mouth.half * 1.02, z - mouth.line(x) - mouth.upper(x) - 0.0012,
                       mouth.line(x) - mouth.lower(x) - 0.0012 - z, p[..., 1] + 0.03], axis=0)

    mask = cut(box((0, -0.052, -0.092 * fl), (0.071 * look.wide, 0.074, 0.058), 0.020), lips_clear,
               mirrored(ellipsoid((0.040, -0.105, -0.026), (0.026, 0.05, 0.030))), box((0, -0.12, -0.020), (0.03, 0.05, 0.026), 0.01), k=0.005)
    if look.beard == "goatee":      # kept to the chin, and to a point
        tip = v(0, front_of(base, 0.0, -0.092 * fl) + 0.004, -0.092 * fl)
        chin = union(ellipsoid(tuple(tip), (0.021, 0.016, 0.021)), ellipsoid(tuple(tip + v(0, 0.004, -0.018)), (0.011, 0.011, 0.016)), k=0.010)
        z = -0.0475 * fl
        y = front_of(base, 0.008, z)
        upper = mirrored(strand(curve(v(0.002, y, z), v(0.022, y - 0.002, z - 0.004), v(0.033, y + 0.010, z - 0.018)), 0.0052, 0.0022))
        return union(cut(chin, lips_clear, k=0.003), upper, k=0.002)
    depth = {"short": 0.0050, "full": 0.0130}.get(look.beard, 0.0090)

    def full(p):
        # Longer toward the chin, so it has a shape of its own.
        return base(p) - depth - 0.0060 * smooth((-0.070 * fl - p[..., 2]) / 0.04) * smooth((-0.02 - p[..., 1]) / 0.05)

    return both(full, mask, k=0.005)


# --------------------------------------------------------------------------- what is worn

def disc(centre, radius, half) -> Field:
    c = np.array(centre)

    def f(p):
        q = p - c
        a = np.hypot(q[..., 0], q[..., 2]) - radius
        b = np.abs(q[..., 1]) - half
        return np.minimum(np.maximum(a, b), 0) + np.hypot(np.maximum(a, 0), np.maximum(b, 0))

    return f


def glasses(look: Look) -> tuple[Field | None, Field | None]:
    """Frame and lens."""
    if not look.glasses:
        return None, None
    y = -0.0975

    def slab(t):
        return lambda p: np.abs(p[..., 1] - y) - t

    if look.glasses == "monocle":   # held in by the brow, and by force of habit
        at = (0.0335, y + 0.002, 0.0010)
        rim = cut(disc(at, 0.0270, 0.0028), disc(at, 0.0236, 0.01), k=0.001)
        return union(rim, ellipsoid((0.0600, y + 0.003, -0.006), (0.0040, 0.0030, 0.0040)), k=0.001), disc(at, 0.0242, 0.0010)
    if look.glasses == "round":
        def ring(r, t):
            return mirrored(disc((0.0335, y, 0.0015), r, t))
        rim, lens = cut(ring(0.0298, 0.0026), ring(0.0256, 0.01), k=0.001), ring(0.0262, 0.0010)
    else:
        shape = prism([(0.0075, 0.016), (0.0640, 0.026), (0.0600, -0.008), (0.0480, -0.0215), (0.0220, -0.0225), (0.0095, -0.010)], 1, mirror=True)
        rim, lens = cut(both(grow(shape, 0.0036), slab(0.0030)), shape, k=0.001), both(grow(shape, 0.0004), slab(0.0010))
    bridge = capsule((-0.008, y - 0.001, 0.009), (0.008, y - 0.001, 0.009), 0.0024)
    arms = mirrored(capsule((0.0610, y + 0.002, 0.008), (0.0800 * (0.55 + 0.45 * look.wide), 0.012, 0.012) if "headscarf" not in look.extras else (0.0640, -0.070, 0.008), 0.0024))
    return union(rim, bridge, arms), lens


def hat(look: Look) -> dict[str, tuple[Field, str, str]]:
    """The pieces of a hat, each with the colour and the finish it takes."""
    if not look.hat:
        return {}
    if look.hat == "turban":        # wound, not worn: every turn crosses the last at the middle of the brow
        scalp = bare(look)
        base = union(grow(scalp, 0.016), ellipsoid((0, 0.024, 0.066), (0.095 * look.wide, 0.110, 0.062)), k=0.02)
        turns = []
        for s in (1, -1):
            for i in range(8):
                path = []
                for t in np.linspace(-1, 1, 17):
                    a = t * np.pi * 0.98
                    # Highest where it crosses in front, on alternate sides, and low behind the ears.
                    rise = 0.030 + 0.0118 * i + 0.024 * np.cos(a) * (1 - i / 9) - 0.030 * s * np.sin(a) * (1 - i / 9)
                    wide = 1.02 - 0.034 * i ** 1.45 / 2.2
                    path.append(v(np.sin(a) * 0.097 * look.wide * wide, 0.018 - np.cos(a) * 0.111 * wide, rise))
                turns.append(strand(path, 0.0100, 0.0100))
        wound = cut(union(base, *turns, k=0.0012), ellipsoid((0, -0.110, -0.030), (0.080, 0.070, 0.068)), above(-0.012, 0.16), k=0.004)
        ears = mirrored(ellipsoid((0.086, 0.006, -0.026), (0.034, 0.028, 0.034)))
        return {"cap": (cut(wound, ears, k=0.004), "scarf", "cloth")}
    if look.hat != "kepi":
        raise ValueError(f"no such hat: {look.hat}")

    # A conductor's: a band, a crown that flares and leans forward, a short shining peak.
    def slab(lo, hi):
        return lambda p: np.abs(p[..., 2] + 0.16 * p[..., 1] - (lo + hi) / 2) - (hi - lo) / 2

    def wall(p):
        return np.hypot(p[..., 0] / 0.0820, (p[..., 1] - 0.014) / 0.0990) * 0.088 - 0.088

    def flare(p):
        return wall(p) - 0.16 * np.clip(p[..., 2] + 0.16 * p[..., 1] - 0.066, 0, 0.1)

    def visor(p):
        leaf = np.hypot(p[..., 0] / 0.0780, (p[..., 1] - 0.004) / 0.1480) * 0.1 - 0.1
        droop = 0.052 + 0.50 * (p[..., 1] + 0.085) - 3.4 * p[..., 0] ** 2
        return np.max([leaf, np.abs(p[..., 2] - droop) - 0.0026, p[..., 1] + 0.066], axis=0)

    band = both(grow(wall, 0.0030), slab(0.046, 0.070), k=0.002)
    crown = both(flare, slab(0.050, 0.142), k=0.006)
    cord = both(grow(wall, 0.0056), slab(0.0470, 0.0520), k=0.002)
    badge = both(disc((0, -0.094, 0.0900), 0.0135, 0.016), lambda p: np.abs(flare(p)) - 0.0040)
    return {"cap": (crown, "jacket", "cloth"), "band": (band, "lapel", "cloth"), "peak": (cut(visor, grow(wall, -0.006)), "peak", "cloth"),
            "badge": (union(badge, cord), "metal", "metal")}


# --------------------------------------------------------------------------- colour

def paint(look: Look, mouth: Mouth):
    """The skin's own colour at each point: blood under it, shadow round the eyes, dark inside the mouth."""
    skin = lin(look.colours["skin"])
    warm = lin(look.colours.get("blush", "c4523f"))
    shade = lin(look.colours["shade"]) if "shade" in look.colours else skin * v(0.50, 0.40, 0.42)
    deep = float(look.colours.get("shadow", "0.42"))
    r, inside, fl = eye_r(look), cavity(mouth), look.long
    tip, solid = nose_tip(look), skull(look)

    def f(p):
        mirrored_p = np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)

        def near(centre, radius):
            d = mirrored_p - np.array(centre)
            return np.exp(-np.einsum("...i,...i->...", d, d) / (radius * radius))

        out = np.tile(skin, (len(p), 1))
        blood = look.blush * (near((0.042 * look.wide, -0.070, -0.032), 0.021) + 0.75 * near(tip, 0.013)
                              + 0.8 * near((0.080, 0.012, -0.004), 0.022) + 0.35 * near((0, -0.088, -0.096 * fl), 0.014))
        out += (warm - out) * np.clip(blood, 0, 0.8)[:, None]
        # Round the rim of the eye, deepest under the brow's side of it.
        d = mirrored_p - np.array(EYE)
        away = np.sqrt(np.einsum("...i,...i->...", d, d))
        ahead = smooth((-d[..., 1] / np.maximum(away, 1e-6) - 0.42) / 0.34)
        socket = ahead * np.exp(-((np.maximum(away - r, 0) / (r * 0.42)) ** 2)) * smooth((-0.052 - p[..., 1]) / 0.012)
        out += (shade - out) * (socket * deep * (0.12 + 0.88 * smooth(0.35 + d[..., 2] / (1.1 * r))))[:, None]
        rim = smooth(1 - (away - r * 1.085) / (r * 0.10)) * (away < r * 1.22) * ahead
        out += (shade * 0.55 - out) * (rim * 0.75)[:, None]
        if look.stubble:
            jaw = smooth((-0.030 - p[..., 2]) / 0.022) * smooth((0.020 - p[..., 1]) / 0.030) * smooth((p[..., 2] + 0.150) / 0.03)
            out += (lin(look.colours["hair"]) * 0.6 + skin * 0.25 - out) * (look.stubble * jaw)[:, None]
        # Under the jaw is out of the light in any room.
        under = smooth((-0.098 * fl - p[..., 2]) / 0.018) * smooth((0.03 - p[..., 1]) / 0.03)
        out *= (1 - 0.22 * under)[:, None]
        slot = ((np.abs(p[..., 2] - mouth.line(p[..., 0])) < 0.0022) & (np.abs(p[..., 0]) < mouth.half * 0.90)
                & (solid(p) < -0.0022) & (p[..., 1] < mouth.front + 0.03))
        out[(inside(p) < 0.0008) | slot] = lin("3a0d10")
        return out

    return f


def paint_lips(look: Look, mouth: Mouth, up: bool):
    colour = lin(look.colours["lips"])

    def f(p):
        x = p[..., 0]
        tall = np.maximum((mouth.upper if up else mouth.lower)(x), 1e-5)
        u = np.clip((p[..., 2] - mouth.line(x)) * (1 if up else -1) / tall, 0, 1)
        light = (0.74 + 0.20 * u) if up else (0.80 + 0.42 * np.exp(-(((u - 0.42) / 0.24) ** 2)) * (1 - (x / mouth.half) ** 2))
        return colour * (light * (0.55 + 0.45 * smooth(u / 0.16)))[:, None]

    return f


def paint_hair(look: Look):
    """Grey where age puts it first, and darker at the root than at the crown."""
    base = lin(look.colours["hair"])
    grey = look.colours.get("grey")

    def f(p):
        out = base * (0.80 + 0.45 * smooth((p[..., 2] - 0.02) / 0.12))[:, None]
        if grey:
            sides = smooth((np.abs(p[..., 0]) - 0.050) / 0.016) * smooth((0.052 - p[..., 2]) / 0.03) * smooth((p[..., 2] + 0.05) / 0.03) * smooth((0.012 - p[..., 1]) / 0.024)
            chin = 0.5 * np.exp(-((p[..., 0] / 0.012) ** 2)) * smooth((-0.066 * look.long - p[..., 2]) / 0.012)
            out += (lin(grey) - out) * np.clip(0.85 * sides + 0.9 * chin, 0, 1)[:, None]
        return out

    return f


def freckles(look: Look) -> Field | None:
    if not look.freckles:
        return None
    rng, base = np.random.default_rng(5), skull(look)
    spots = []
    while len(spots) < look.freckles:
        x, z = rng.normal(0, 0.026), rng.normal(-0.016, 0.009)
        if abs(x) < 0.052 and -0.040 < z < 0.0 and np.hypot(abs(x) - EYE[0], z - EYE[2]) > eye_r(look) * 0.9:
            spots.append((x, z, rng.uniform(0.0008, 0.0016)))

    def specks(p):
        return np.min([np.hypot(p[..., 0] - x, p[..., 2] - z) - r for x, z, r in spots], axis=0)

    return both(grow(base, 0.0004), lambda p: -(base(p) + 0.0014), specks, plane((0, -0.05, 0), (0, 1, 0)))


# --------------------------------------------------------------------------- expression

EXPRESSIONS = ("smileL", "smileR", "frown", "tight", "browUpL", "browUpR", "furrow", "open", "part", "pucker", "squint")


def expression(name: str, part: str, p: np.ndarray, look: Look, mouth: Mouth) -> np.ndarray:
    """How far each point of the face moves, in the head's own space at life size."""

    def near(centre, radius):
        d = p - np.array(centre)
        return np.exp(-np.einsum("...i,...i->...", d, d) / (radius * radius))[:, None]

    out = np.zeros_like(p)
    x, y, z = p[:, 0], p[:, 1], p[:, 2]
    line = mouth.line(x)
    # Which side of the lips a point is on. Between the corners the sides part outright; beyond them it fades.
    beyond = np.clip((np.abs(x) - mouth.half * 0.86) / 0.030, 0, 1)
    below = smooth((line - z) / (0.0006 + 0.062 * beyond) + 0.5)
    corner_only = np.abs(x) > mouth.half * 0.9
    if part == "teethUpper":
        below = np.zeros_like(below)
    elif part in ("teethLower", "tongue"):
        below = np.ones_like(below)
    elif part == "lipUpper":
        below = below * corner_only
    elif part == "lipLower":
        below = np.where(corner_only, below, 1.0)
    elif part == "beard" and look.beard == "moustache":
        below = np.zeros_like(below)    # it rides the upper lip; the jaw drops away beneath it
    if name == "open":
        a, hinge = np.radians(15), v(0, 0.004, -0.020)
        q = p - hinge
        turned = np.stack([q[:, 0] * 0.97, q[:, 1] * np.cos(a) - q[:, 2] * np.sin(a), q[:, 1] * np.sin(a) + q[:, 2] * np.cos(a)], -1)
        throat = smooth((z + 0.142 * look.long) / 0.036) * smooth((0.034 - y) / 0.040)
        out = (turned - q) * (below * throat)[:, None]
        if part != "teethUpper":    # the cheek is drawn down and in with it
            for s in (1, -1):
                out += near((s * 0.040, -0.066, -0.040), 0.018) * v(-s * 0.0035, 0.0025, -0.0035)
        return out
    if part in ("teethUpper", "teethLower", "tongue"):
        return out
    r = eye_r(look)
    for side, s in (("L", 1), ("R", -1)):
        corner, cheek = (s * mouth.half, mouth.front + 0.011, mouth.z), (s * 0.042 * look.wide, -0.066, -0.028)
        inner, middle, outer = (s * 0.014, -0.090, 0.034), (s * 0.034, -0.084, 0.039), (s * 0.052, -0.066, 0.034)
        if name == f"smile{side}":
            out += near(corner, 0.0165) * v(s * 0.0085, 0.0060, 0.0105) + near(cheek, 0.0200) * v(s * 0.0025, -0.0050, 0.0075)
        elif name == "frown":
            out += near(corner, 0.0140) * v(s * -0.0005, 0.0010, -0.0085) + 0.5 * near((0, mouth.front, mouth.z - 0.012), 0.013) * v(0, -0.0008, 0.0022)
        elif name == f"browUp{side}":
            out += (near(middle, 0.0190) + 0.45 * near(inner, 0.012)) * v(0, 0.0010, 0.0090)
        elif name == "furrow":
            out += near(inner, 0.0150) * v(s * -0.0042, -0.0020, -0.0068) + near(outer, 0.014) * v(0, 0, 0.0015)
        elif name == "squint":
            out += near((s * EYE[0], EYE[1] - r, EYE[2] - look.open_down * r * 1.1), 0.0120) * v(0, -0.0006, 0.0056)
            out += near((s * EYE[0], EYE[1] - r, EYE[2] + look.open_up * r * 1.1), 0.0100) * v(0, -0.0004, -0.0026)
        elif name == "pucker":
            out += near(corner, 0.0170) * v(s * -0.0100, -0.0045, 0.0)
    if name in ("part", "tight", "pucker"):
        close = (np.exp(-((np.abs(z - line) / 0.0135) ** 2)) * smooth((-0.050 - y) / 0.015)
                 * np.clip(1 - (np.abs(x) / (mouth.half * 1.04)) ** 2.6, 0, 1))
        lower = below > 0.5
        if name == "part":
            out[:, 2] += close * np.where(lower, -0.0042, 0.0050)
            out[:, 1] += close * 0.0010
        elif name == "tight":
            out[:, 2] -= (z - line) * 0.45 * close
            out[:, 1] += close * 0.0022
        else:
            out[:, 1] -= close * 0.0065
            out[:, 2] += close * np.where(lower, -0.0016, 0.0016)
    return out


def earrings(look: Look) -> Field | None:
    """A drop from each lobe, long enough to catch the lamp."""
    if "earrings" not in look.extras:
        return None
    x, z = 0.0800 * (0.55 + 0.45 * look.wide), -0.034 * look.ear
    drop = [ellipsoid((x, 0.004, z), (0.0040, 0.0040, 0.0040)), capsule((x, 0.004, z), (x + 0.001, 0.004, z - 0.018), 0.0014),
            ellipsoid((x + 0.001, 0.004, z - 0.026), (0.0052, 0.0052, 0.0100))]
    return mirrored(union(*drop, k=0.001))


def headscarf(look: Look) -> Field:
    """Silk, close round the face and gathered under the chin; the rest of it lies on the shoulders."""
    scalp, fl = bare(look), look.long

    def folds(p):
        a = np.arctan2(p[..., 0], p[..., 2] + 0.02)
        return 0.0031 * np.sin(a * 9 + p[..., 1] * 60) * smooth((p[..., 1] + 0.07) / 0.05)

    hood = union(grow(scalp, 0.017), ellipsoid((0, 0.030, 0.020), (0.098 * look.wide, 0.104, 0.106)), capsule((0, 0.012, -0.050), (0, 0.004, -0.150), 0.084, 0.074), k=0.022)
    open_ = ellipsoid((0, -0.120, -0.026 * fl), (0.0625 * look.wide, 0.085, 0.082 * fl))
    hem = strand([v(np.sin(a) * 0.0640 * look.wide, -0.066 + 0.018 * (1 - np.cos(a)) * 0.5 + 0.012 * abs(np.sin(a)), -0.026 * fl + np.cos(a) * 0.0840 * fl) for a in np.linspace(-np.pi, np.pi, 26)], 0.0070, 0.0070)
    f = union(cut(hood, open_, k=0.006), hem, k=0.004)
    return lambda p: f(p) + folds(p)
