"""One seated person, as solids on bones.

Metres, Z up, facing -Y, seat top at 0.46 and felt at 0.76 to match the venues. The
rest pose is already seated with the forearms on the rail: players spend their whole
lives in it, so it is the pose the mesh has to be best in, and every gesture is a
small departure rather than an unbending.
"""

from __future__ import annotations

from dataclasses import dataclass, field, replace

import numpy as np

from field import (Field, Solid, both, box, capsule, cut, ellipsoid, grow, mirrored, moved,
                   plane, prism, rotation, union)


@dataclass(frozen=True)
class Look:
    """Everything that makes one player not another."""

    name: str
    # proportion
    head: float = 1.12          # head scale against a realistic one
    hand: float = 1.02
    shoulder: float = 1.0
    girth: float = 1.0
    belly: float = 0.0
    neck: float = 1.0
    tall: float = 1.0
    lean: float = 0.0           # degrees forward at the hips
    # face
    jaw: float = 1.0
    chin: float = 1.0
    cheek: float = 1.0
    nose: float = 1.0
    nose_drop: float = 0.0
    nose_wide: float = 1.0
    brow: float = 1.0
    brow_tilt: float = 0.0
    eye: float = 1.0
    eye_tilt: float = 0.0
    lid: float = 0.3            # how far the upper lid rests shut
    mouth: float = 1.0
    mouth_turn: float = 0.0
    lips: float = 1.0
    face_long: float = 1.0
    # dress
    hair: str = "side"
    beard: str = ""
    outfit: str = "suit"
    glasses: str = ""
    hat: str = ""
    extras: tuple[str, ...] = ()
    colours: dict[str, str] = field(default_factory=dict)


def v(*a) -> np.ndarray:
    return np.array(a, float)


def joints(look: Look) -> dict[str, np.ndarray]:
    """Where the skeleton's joints are in the rest pose. Left is +X, the sitter's own left."""
    t, s = look.tall, look.shoulder
    lean = np.radians(look.lean)

    def up(x, y, z):  # lean the trunk about the hips
        dz = (z - 0.56) * t
        return v(x, y * np.cos(lean) - dz * np.sin(lean), 0.56 + dz * np.cos(lean) + y * np.sin(lean))

    j = {
        "root": v(0, 0, 0), "pelvis": v(0, 0.02, 0.56),
        "spine": up(0, 0.035, 0.70), "chest": up(0, 0.02, 0.86),
        "neck": up(0, 0.0, 1.055), "head": up(0, -0.020, 1.125),
    }
    j["head_top"] = j["head"] + v(0, 0, 0.26 * look.head)
    for side, x in (("l", 1), ("r", -1)):
        shoulder = up(0.178 * s * x, 0.012, 1.005)
        hand = v(x * 0.165, -0.43, 0.842)
        j[f"clavicle.{side}"] = up(0.04 * x, 0.0, 1.01)
        j[f"upperarm.{side}"] = shoulder
        j[f"forearm.{side}"] = elbow(shoulder, hand, 0.275 * t, 0.255 * t, v(x * 0.75, 0.15, -0.65))
        j[f"hand.{side}"] = hand
        j[f"thigh.{side}"] = v(0.085 * x, 0.0, 0.545)
        j[f"shin.{side}"] = v(0.14 * x, -0.43, 0.53)
        j[f"foot.{side}"] = v(0.15 * x, -0.37, 0.105)
        j[f"toe.{side}"] = v(0.17 * x, -0.50, 0.05)
    return j


def elbow(a, c, l1, l2, pole):
    d = c - a
    n = min(np.linalg.norm(d), (l1 + l2) * 0.999)
    u = d / np.linalg.norm(d)
    along = (l1 * l1 - l2 * l2 + n * n) / (2 * n)
    out = np.sqrt(max(l1 * l1 - along * along, 1e-6))
    p = pole - u * (pole @ u)
    return a + u * along + p / np.linalg.norm(p) * out


# --------------------------------------------------------------------------- head
# Authored about the centre of the skull at life size, then scaled and placed.

CRANIUM = ((0, 0.016, 0.046), (0.0735, 0.090, 0.080))
EYE = (0.0312, -0.0715, 0.0035)
EYE_R = 0.0165


def skull(look: Look) -> Field:
    jw, fl = look.jaw, look.face_long
    s = union(ellipsoid(*CRANIUM), ellipsoid((0, -0.022, -0.012 * fl), (0.064, 0.064, 0.082 * fl)), k=0.035)
    s = union(s, mirrored(capsule((0.045 * jw, -0.002, -0.044 * fl), (0.020 * jw, -0.054, -0.092 * fl), 0.022, 0.017)), k=0.040)
    s = union(s, mirrored(ellipsoid((0.034 * jw, -0.040, -0.050 * fl), (0.026, 0.034, 0.034))), k=0.034)
    s = union(s, box((0, -0.058, -0.094 * fl), (0.021 * jw, 0.017, 0.015 * look.chin), 0.012), k=0.026)
    s = union(s, mirrored(ellipsoid((0.044, -0.054, -0.018 * fl), (0.022 * look.cheek, 0.022, 0.017))), k=0.026)
    # The brow is a shelf: it is what the key light catches and what throws the eyes dark.
    s = union(s, mirrored(capsule((0.010, -0.0815, 0.024), (0.050, -0.066, 0.027), 0.0105 * look.brow, 0.009)), k=0.020)
    s = cut(s, mirrored(ellipsoid((0.0315, -0.096, 0.003), (0.021, 0.019, 0.0135))), k=0.014)
    # Short and slightly lifted: a long nose under a lamp draws a moustache on the lip below it.
    tip = (0, -0.1015 - 0.006 * look.nose, -0.026 - 0.008 * look.nose_drop)
    s = union(s, capsule((0, -0.083, 0.014), tip, 0.0074, 0.0108 * look.nose_wide), k=0.013)
    s = union(s, capsule((0, -0.088, -0.036), (0, -0.086, -0.054 * fl), 0.0085, 0.0075), k=0.012)
    s = union(s, mirrored(ellipsoid((0.0105 * look.nose_wide, -0.094, -0.034), (0.0085, 0.012, 0.0075))), k=0.009)
    z = -0.0635 * fl
    s = cut(s, capsule((-0.020 * look.mouth, -0.096, z), (0.020 * look.mouth, -0.096, z), 0.0045), k=0.010)
    ear = rotation(-12, 0, -18)
    s = union(s, mirrored(ellipsoid((0.0775, 0.012, -0.004), (0.0085, 0.020, 0.030), ear)), k=0.008)
    return cut(s, mirrored(ellipsoid((0.087, 0.006, 0.000), (0.006, 0.010, 0.016), ear)), k=0.005)


def lips(look: Look) -> Field:
    """Thin strips laid on the face's own surface, so they cannot float off it."""
    w, z, t = 0.0265 * look.mouth, -0.0635 * look.face_long, 0.0055 * look.mouth_turn
    upper = mirrored(capsule((0.0015, 0, z + 0.0036), (w, 0, z + t), 0.0040 * look.lips, 0.0017, (1, 40, 1)))
    lower = mirrored(capsule((0.0, 0, z - 0.0044), (w * 0.90, 0, z - 0.0008 + t), 0.0048 * look.lips, 0.0017, (1, 40, 1)))
    line = mirrored(capsule((0, 0, z), (w, 0, z + t), 0.0008, 0.0005, (1, 40, 1)))
    base = skull(look)
    front = plane((0, -0.04, 0), (0, 1, 0))
    return both(grow(base, 0.0030), lambda p: -(base(p) + 0.003), cut(union(upper, lower), line), front, k=0.0012)


def brows(look: Look) -> Field:
    tilt = look.brow_tilt * 0.006
    shape = mirrored(union(
        capsule((0.0125, 0, 0.0285 - tilt), (0.034, 0, 0.0345), 0.0046 * look.brow, 0.0044 * look.brow, (1, 40, 1)),
        capsule((0.034, 0, 0.0345), (0.053, 0, 0.0285 + tilt), 0.0044 * look.brow, 0.0020, (1, 40, 1)), k=0.004))
    base = skull(look)
    return both(grow(base, 0.0042), lambda p: -(base(p) + 0.003), shape, plane((0, -0.03, 0), (0, 1, 0)), k=0.002)


def above(z: float, tilt: float = 0.2) -> Field:
    """Inside is below the line, so cutting with it keeps what is above."""
    return plane((0, 0, z), (0, tilt, 1))


def combed(f: Field, lines: list[float], width: float, depth: float, curve: float = 0.0) -> Field:
    """Comb tracks running front to back, cut to a fixed depth so they follow the head."""

    def g(p):
        d = f(p)
        x = p[..., 0] + curve * np.maximum(p[..., 1], -0.08)
        near = np.min([np.abs(x - at) for at in lines], axis=0) - width
        return np.maximum(d, -np.maximum(near, -(d + depth)) * 0.7)

    return g


def hair(look: Look) -> Field | None:
    style = look.hair
    if style in ("", "bald"):
        return None

    def cap(t):
        return grow(ellipsoid(*CRANIUM), t)

    # A hairline is an arch with corners at the temples, not a letterbox.
    face = union(ellipsoid((0, -0.095, -0.012), (0.063, 0.072, 0.098)), mirrored(ellipsoid((0.040, -0.090, 0.046), (0.027, 0.060, 0.034))),
                 mirrored(box((0.052, -0.072, -0.040), (0.026, 0.046, 0.060), 0.015)), k=0.012)
    ears = mirrored(ellipsoid((0.084, 0.004, -0.014), (0.030, 0.027, 0.036)))
    if style == "crop":
        return cut(cap(0.0075), face, ears, above(-0.030), k=0.006)
    if style == "side":     # swept across from a parting, volume on the sitter's right
        f = union(cap(0.010),
                  ellipsoid((-0.018, -0.046, 0.104), (0.062, 0.046, 0.030), rotation(18, 14, 0)),
                  ellipsoid((-0.040, -0.030, 0.092), (0.040, 0.055, 0.034), rotation(12, 24, 0)), k=0.022)
        f = combed(f, [0.034], 0.0016, 0.007, 0.15)
        f = combed(f, [-0.045, -0.022, 0.006], 0.0012, 0.0035, 0.5)
        return cut(f, face, ears, above(-0.040), k=0.007)
    if style == "slick":
        f = union(cap(0.008), ellipsoid((0, -0.034, 0.104), (0.056, 0.050, 0.030), rotation(14, 0, 0)), ellipsoid((0, 0.040, 0.076), (0.070, 0.084, 0.064)), k=0.024)
        f = combed(f, [-0.052, -0.034, -0.016, 0.002, 0.020, 0.038, 0.056], 0.0013, 0.0040)
        return cut(f, face, ears, above(-0.050), k=0.006)
    if style == "curls":
        rng = np.random.default_rng(7)
        blobs = []
        for _ in range(70):
            a, z = rng.uniform(0, 2 * np.pi), rng.uniform(-0.25, 1)
            r = np.sqrt(max(0, 1 - z * z))
            blobs.append(ellipsoid((np.cos(a) * r * 0.086, 0.018 + np.sin(a) * r * 0.098, 0.048 + z * 0.098), (0.024,) * 3))
        f = union(cap(0.012), *blobs, k=0.008)
        return cut(f, box((0, -0.118, -0.03), (0.058, 0.070, 0.085), 0.02), ears, above(-0.045), k=0.006)
    if style == "bob":
        f = union(cap(0.014), mirrored(ellipsoid((0.066, 0.012, -0.020), (0.026, 0.066, 0.085))),
                  ellipsoid((0, 0.072, -0.010), (0.072, 0.034, 0.090)),
                  ellipsoid((-0.030, -0.052, 0.100), (0.052, 0.040, 0.026), rotation(20, 20, 0)), k=0.025)
        f = combed(f, [-0.030, 0.030], 0.0012, 0.0045, 0.35)
        return cut(f, ellipsoid((0.006, -0.105, -0.026), (0.056, 0.080, 0.100)), box((0, -0.10, -0.09), (0.050, 0.07, 0.05), 0.02), above(-0.082, 0.1), k=0.008)
    if style == "bun":
        f = union(cap(0.009), ellipsoid((0, -0.030, 0.098), (0.060, 0.050, 0.032), rotation(14, 0, 0)), ellipsoid((0, 0.094, 0.104), (0.042, 0.040, 0.040)), k=0.014)
        f = combed(f, [-0.050, -0.030, -0.010, 0.010, 0.030, 0.050], 0.0011, 0.0030)
        return cut(f, face, ears, above(-0.040), k=0.006)
    if style == "long":
        f = union(cap(0.013), mirrored(capsule((0.066, 0.020, 0.030), (0.082, 0.020, -0.165), 0.030, 0.026)),
                  ellipsoid((0, 0.070, -0.070), (0.080, 0.036, 0.130)),
                  mirrored(ellipsoid((0.034, -0.050, 0.098), (0.040, 0.042, 0.026), rotation(20, 24, 0))), k=0.026)
        return cut(f, box((0, -0.118, -0.06), (0.054, 0.080, 0.112), 0.022), k=0.008)
    if style == "recede":
        return cut(cap(0.008), ellipsoid((0, -0.060, 0.110), (0.060, 0.085, 0.060)), face, ears, above(-0.045), k=0.010)
    raise ValueError(f"no such hair: {style}")


def beard(look: Look) -> Field | None:
    if not look.beard:
        return None
    fl = look.face_long
    base = skull(look)
    if look.beard == "moustache":
        z = -0.051 * fl
        shape = mirrored(union(capsule((0.002, 0, z), (0.022, 0, z - 0.005), 0.0062, 0.0048, (1, 40, 1)),
                               capsule((0.022, 0, z - 0.005), (0.034, 0, z - 0.001), 0.0046, 0.002, (1, 40, 1)), k=0.004))
        return both(grow(base, 0.006), lambda p: -(base(p) + 0.003), shape, plane((0, -0.03, 0), (0, 1, 0)), k=0.003)
    mask = cut(box((0, -0.052, -0.092 * fl), (0.071, 0.070, 0.056), 0.020),
               ellipsoid((0, -0.10, -0.0635 * fl), (0.026 * look.mouth, 0.035, 0.012)),
               mirrored(ellipsoid((0.038, -0.105, -0.028), (0.026, 0.05, 0.028))),
               box((0, -0.12, -0.02), (0.03, 0.05, 0.028), 0.01), k=0.008)
    return both(grow(base, 0.0055 if look.beard == "short" else 0.0085), mask, k=0.006)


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
    y = -0.1005
    if look.glasses == "round":
        ring = lambda r, t: mirrored(disc((0.0315, y, 0.002), r, t))
        rim, lens = cut(ring(0.0238, 0.0024), ring(0.0200, 0.01), k=0.001), ring(0.0205, 0.0010)
    else:
        shape = prism([(0.009, 0.015), (0.056, 0.017), (0.054, -0.012), (0.044, -0.019), (0.020, -0.019), (0.010, -0.008)], 1, mirror=True)
        slab = lambda t: (lambda p: np.abs(p[..., 1] - y) - t)
        rim, lens = cut(both(grow(shape, 0.0030), slab(0.0026)), shape, k=0.001), both(grow(shape, 0.0004), slab(0.0010))
    bridge = capsule((-0.010, y - 0.001, 0.007), (0.010, y - 0.001, 0.007), 0.0021)
    arms = mirrored(capsule((0.055, y + 0.002, 0.008), (0.081, 0.012, 0.010), 0.0021))
    return union(rim, bridge, arms), lens


def hat(look: Look) -> Field | None:
    if not look.hat:
        return None
    if look.hat == "beanie":
        f = cut(ellipsoid((0, 0.018, 0.066), (0.085, 0.102, 0.092)), above(0.046, 0.12))
        roll = both(ellipsoid((0, 0.018, 0.050), (0.091, 0.107, 0.101)), lambda p: np.abs(p[..., 2] + 0.12 * p[..., 1] - 0.050) - 0.013, k=0.006)
        return union(f, roll, k=0.003)
    if look.hat == "fedora":
        crown = cut(capsule((0, 0.018, 0.070), (0, 0.020, 0.138), 0.088, 0.070), capsule((0, -0.05, 0.218), (0, 0.10, 0.222), 0.022), k=0.02)
        return union(cut(crown, above(0.066, 0.05)), ellipsoid((0, 0.010, 0.067), (0.142, 0.158, 0.0065)), k=0.008)
    raise ValueError(f"no such hat: {look.hat}")


# --------------------------------------------------------------------------- hands

FINGERS = {
    # across the palm, along the palm, segment lengths, radius, splay
    "index": (0.027, 0.084, (0.040, 0.026, 0.021), 0.0093, 3.0),
    "middle": (0.009, 0.088, (0.044, 0.029, 0.022), 0.0096, 0.5),
    "ring": (-0.009, 0.084, (0.041, 0.027, 0.021), 0.0090, -2.5),
    "pinky": (-0.026, 0.075, (0.032, 0.020, 0.018), 0.0080, -7.0),
}


def hand_chain(curl=(16, 26, 18)) -> dict[str, list[np.ndarray]]:
    """Finger joints in the hand's own frame: +Y along the fingers, +X to the thumb, +Z the back."""
    out = {}
    for name, (bx, by, lengths, _, splay) in FINGERS.items():
        p, pitch, a = v(bx, by, 0.0), 0.0, np.radians(splay)
        pts = [p]
        for seg, c in zip(lengths, curl):
            pitch += np.radians(c)
            p = p + seg * v(np.sin(a) * np.cos(pitch), np.cos(a) * np.cos(pitch), -np.sin(pitch))
            pts.append(p)
        out[name] = pts
    out["thumb"] = [v(0.026, 0.026, -0.004), v(0.049, 0.050, -0.012), v(0.060, 0.078, -0.018), v(0.062, 0.102, -0.022)]
    return out


def hand_frame(side: str) -> np.ndarray:
    """Rows: the hand's x (to the thumb), y (along the fingers), z (the back of the hand)."""
    x = 1 if side == "l" else -1
    fwd = v(-0.22 * x, -1, -0.10)
    fwd /= np.linalg.norm(fwd)
    up = v(0.12 * x, -0.06, 1)
    up -= fwd * (up @ fwd)
    up /= np.linalg.norm(up)
    thumb = np.cross(fwd, up)
    return np.array([-thumb if thumb[0] * x > 0 else thumb, fwd, up])


def hand_solids(side: str, j, look: Look) -> list[Solid]:
    frame, s, o = hand_frame(side), look.hand, tuple(j[f"hand.{side}"])
    palm = union(box((0.002, 0.050, 0.0), (0.038, 0.042, 0.0135), 0.0125),
                 capsule((0, -0.012, 0), (0, 0.022, 0), 0.021, 0.024, (1.15, 1, 0.82)),
                 capsule((0.022, 0.022, -0.006), (0.040, 0.046, -0.011), 0.0155, 0.0125), k=0.016)
    out = [Solid(f"hand.{side}", moved(palm, o, s, frame))]
    for name, pts in hand_chain().items():
        r = 0.0112 if name == "thumb" else FINGERS[name][3]
        for i in range(3):
            seg = capsule(tuple(pts[i]), tuple(pts[i + 1]), r * (1 - 0.07 * i), r * (0.93 - 0.08 * i))
            out.append(Solid(f"{name}{i + 1}.{side}", moved(seg, o, s, frame)))
    return out


# --------------------------------------------------------------------------- body

def trunk(look: Look, j) -> list[Solid]:
    g, s, b = look.girth, look.shoulder, look.belly
    lean = rotation(look.lean, 0, 0)
    c, sp, pe = j["chest"], j["spine"], j["pelvis"]
    out = [
        Solid("chest", ellipsoid(tuple(c + v(0, -0.006, 0.055)), (0.158 * s * (0.6 + 0.4 * g), 0.103 * g, 0.150), lean)),
        Solid("chest", mirrored(ellipsoid(tuple(c + v(0.060 * s, -0.042 * g, 0.050)), (0.072, 0.048, 0.066), lean))),
        Solid("spine", ellipsoid(tuple(sp + v(0, -0.006 - 0.035 * b, 0.0)), (0.134 * g + 0.02 * b, 0.100 * g + 0.055 * b, 0.145), lean)),
        Solid("pelvis", ellipsoid(tuple(pe + v(0, 0.01, 0.0)), (0.158 * g, 0.125 * g, 0.100))),
    ]
    for side in "lr":
        out.append(Solid(f"clavicle.{side}", capsule(tuple(j["neck"] + v(0, 0.018, -0.028)), tuple(j[f"upperarm.{side}"] + v(0, 0, 0.006)), 0.050, 0.056)))
    return out


def arm(look: Look, j, side: str, thick=(0.060, 0.049, 0.036)) -> list[Solid]:
    a, e, h = (j[f"{n}.{side}"] for n in ("upperarm", "forearm", "hand"))
    g = 0.5 + 0.5 * look.girth
    return [Solid(f"upperarm.{side}", capsule(tuple(a), tuple(e), thick[0] * g, thick[1] * g)),
            Solid(f"forearm.{side}", capsule(tuple(e), tuple(h + (e - h) * 0.07), thick[1] * g, thick[2]))]


def legs(look: Look, j) -> list[Solid]:
    g, out = 0.5 + 0.5 * look.girth, []
    for side in "lr":
        a, k, f = j[f"thigh.{side}"], j[f"shin.{side}"], j[f"foot.{side}"]
        out += [Solid(f"thigh.{side}", capsule(tuple(a), tuple(k), 0.090 * g, 0.064 * g)),
                Solid(f"shin.{side}", capsule(tuple(k), tuple(f), 0.062 * g, 0.048))]
    return out


def shoes(j) -> list[Solid]:
    out = []
    for side in "lr":
        f, t = j[f"foot.{side}"], j[f"toe.{side}"]
        out.append(Solid(f"foot.{side}", cut(capsule(tuple(f + v(0, 0.02, -0.05)), tuple(t), 0.042, 0.036), lambda p: p[..., 2] - 0.012, k=0.004)))
    return out


def blend(solids: list[Solid], k: float) -> Field:
    return union(*[s.field for s in solids], k=k)


def distance_to(p, c):
    d = p - c
    return np.sqrt(np.einsum("...i,...i->...", d, d))


@dataclass
class Part:
    name: str
    colour: str
    field: Field
    low: tuple
    high: tuple
    step: float
    solids: list[Solid]
    faces: int
    softness: float = 0.012
    finish: str = "cloth"


BARE = (0.050, 0.041, 0.027)
LOW, HIGH = (-0.60, -0.72, -0.06), (0.60, 0.40, 1.42)


def person(look: Look) -> tuple[dict, list[Part]]:
    j = joints(look)
    body = trunk(look, j)
    arms = arm(look, j, "l") + arm(look, j, "r")
    parts: list[Part] = []
    nz, cz, ny = j["neck"][2], j["chest"][2], j["neck"][1]

    def front(p):                       # inside is the front half
        return p[..., 1] - j["chest"][1]

    neck = Solid("neck", capsule(tuple(j["neck"] + v(0, 0.022, -0.07)), tuple(j["head"] + v(0, 0.012, 0.02)), 0.056 * look.neck, 0.050 * look.neck))

    # ---- head: authored in its own small space and dropped onto the neck
    hs, ho = look.head, j["head"] + v(0, -0.018, 0.108 * look.head)
    low, high = tuple(ho + hs * v(-0.17, -0.19, -0.22)), tuple(ho + hs * v(0.17, 0.19, 0.26))

    def on(f):
        return moved(f, tuple(ho), hs)

    head = Solid("head", on(skull(look)))
    parts.append(Part("head", "skin", union(head.field, neck.field, k=0.022), (low[0], low[1], nz - 0.16), high, 0.0034 * hs, [head, neck], 3400, 0.010, "skin"))
    parts.append(Part("lips", "lips", on(lips(look)), low, high, 0.0015 * hs, [head], 220, finish="skin"))
    parts.append(Part("brows", "hair", on(brows(look)), low, high, 0.0018 * hs, [head], 170, finish="hair"))
    frame, lens = glasses(look)
    for name, f, colour, faces, finish, step in (
            ("hair", hair(look), "hair", 1500, "hair", 0.0036), ("beard", beard(look), "hair", 650, "hair", 0.003),
            ("hat", hat(look), "hat", 700, "cloth", 0.0036), ("frames", frame, "frames", 620, "metal", 0.0014),
            ("lenses", lens, "lenses", 120, "glass", 0.0014)):
        if f is not None:
            parts.append(Part(name, colour, on(f), low, high, step * hs, [head], faces, finish=finish))

    # ---- hands, with as much bare arm as the sleeve leaves
    bare = {"rolled": 1, "dress": 2}.get(look.outfit, 0)
    for side in "lr" if bare < 2 else "":
        solids = hand_solids(side, j, look)
        f, o = blend(solids, 0.007), j[f"hand.{side}"]
        lo, hi = o - v(0.14, 0.26, 0.12), o + v(0.14, 0.14, 0.12)
        if bare:
            skin_arm = arm(look, j, side, BARE)[2 - bare:]
            f, solids = union(f, *[a.field for a in skin_arm], k=0.020), solids + skin_arm
            ends = np.array([o, j[f"forearm.{side}"], j[f"upperarm.{side}"]])
            lo, hi = np.minimum(lo, ends.min(0) - 0.10), np.maximum(hi, ends.max(0) + 0.10)
        parts.append(Part(f"hand.{side}", "skin", f, tuple(lo), tuple(hi), 0.0034, solids, 1500 if bare else 1100, 0.004, "skin"))

    # ---- cloth
    torso = blend(body, 0.055)
    whole = body + arms
    clad = union(torso, *[s.field for s in arms], k=0.035)
    lower = [body[3]] + legs(look, j)
    parts.append(Part("trousers", "trousers", blend(lower, 0.045), LOW, HIGH, 0.0075, lower, 900, 0.02))
    parts.append(Part("shoes", "shoes", blend(shoes(j), 0), LOW, HIGH, 0.006, shoes(j), 360, finish="leather"))

    def hem(z):                         # cutting with it removes what is below
        return lambda p: p[..., 2] - z

    def neckhole(r):
        return ellipsoid(tuple(j["neck"] + v(0, -0.006, 0.035)), (r, r * 0.95, 0.055))

    def vee(half, bottom):
        shape = prism([(-half, nz + 0.10), (half, nz + 0.10), (half * 0.85, nz - 0.02), (0.004, bottom), (-0.004, bottom), (-half * 0.85, nz - 0.02)])
        return both(shape, front)

    def wrist(side, t):
        h, e = j[f"hand.{side}"], j[f"forearm.{side}"]
        return h + (e - h) * t

    def sleeves_end(f, t):
        """Cut both sleeves off square, a fraction of the way from wrist to elbow."""
        ends = [(j[f"hand.{s}"], plane(tuple(wrist(s, t)), tuple(j[f"hand.{s}"] - j[f"forearm.{s}"]))) for s in "lr"]

        def g(p):
            out = f(p)
            for at, end in ends:
                out = np.where(distance_to(p, at) < 0.24, np.maximum(out, end(p)), out)
            return out

        return g

    def laid_on(poly, lift, base, mirror=False):
        """A pattern piece laid on the front of a garment, following its surface."""
        return both(grow(base, lift), lambda p: -(base(p) + 0.004), prism(poly, 1, mirror), front, k=0.0015)

    # The collar stands on the neck and its two points fold down over the chest.
    stand = union(neck.field, torso, k=0.030)

    def tall(p):
        return np.abs(p[..., 2] - (nz + 0.002) - 0.42 * (p[..., 1] - ny)) - 0.027

    collar = cut(both(grow(neck.field, 0.0130), tall, k=0.003), grow(neck.field, 0.0050),
                 both(prism([(-0.020, nz + 0.1), (0.020, nz + 0.1), (0.003, nz - 0.026), (-0.003, nz - 0.026)]), front), k=0.0015)
    wing = [(0.003, nz - 0.020), (0.026, nz + 0.024), (0.066, nz + 0.020), (0.060, nz - 0.030), (0.036, nz - 0.066)]
    collar = union(collar, laid_on(wing, 0.0125, stand, True))

    def add(name, colour, f, step, solids, faces, softness=0.02, finish="cloth"):
        parts.append(Part(name, colour, f, LOW, HIGH, step, solids, faces, softness, finish))

    def shirt(sleeve, lift=-0.004, faces=1500, extra=()):
        f = sleeves_end(cut(grow(clad, lift), neckhole(0.058), hem(0.50), k=0.004), sleeve)
        add("shirt", "shirt", union(f, *extra), 0.006, whole + [neck], faces)
        add("collar", "shirt", collar, 0.0034, [body[0], neck], 620)

    def bracelet(t, r0, r1, half):
        out = []
        for s in "lr":
            axis = j[f"forearm.{s}"] - j[f"hand.{s}"]
            span = half / np.linalg.norm(axis)
            out.append(capsule(tuple(wrist(s, t - span)), tuple(wrist(s, t + span)), r0, r1))
        return out

    o = look.outfit
    if o in ("suit", "waistcoat", "tux"):
        shirt(0.05)
        if o == "tux":
            bow = union(mirrored(capsule((0.004, ny - 0.077, nz - 0.010), (0.036, ny - 0.073, nz - 0.010), 0.006, 0.015, (1, 0.6, 1))),
                        ellipsoid((0, ny - 0.080, nz - 0.010), (0.009, 0.008, 0.010)), k=0.003)
            add("tie", "tie", bow, 0.003, [body[0]], 240)
        else:
            blade = [(-0.016, nz + 0.004), (0.016, nz + 0.004), (0.011, nz - 0.030), (0.027, cz - 0.10), (0, cz - 0.15), (-0.027, cz - 0.10), (-0.011, nz - 0.030)]
            if o == "waistcoat":             # it ends under the waistcoat, short of the belly
                blade = [(-0.016, nz + 0.004), (0.016, nz + 0.004), (0.011, nz - 0.030), (0.024, cz - 0.055), (-0.024, cz - 0.055), (-0.011, nz - 0.030)]
            add("tie", "tie", laid_on(blade, 0.007, clad), 0.0045, [body[0], body[2]], 260)
        if o == "waistcoat":
            holes = [ellipsoid(tuple(j[f"upperarm.{s}"]), (0.078, 0.13, 0.115)) for s in "lr"]
            add("waistcoat", "jacket", cut(grow(torso, 0.0105), vee(0.085, cz - 0.035), hem(0.60), neckhole(0.080), *holes, k=0.004), 0.006, body, 1300)
            buttons = [ellipsoid((0.0, 0, z), (0.006, 0.5, 0.006)) for z in (cz - 0.06, cz - 0.10, cz - 0.14, cz - 0.18)]
        else:
            coat = sleeves_end(cut(grow(clad, 0.009), vee(0.072, cz - 0.075), hem(0.50), neckhole(0.070), k=0.004), 0.16)
            lapel = [(0.010, cz - 0.085), (0.040, nz - 0.005), (0.066, nz + 0.030), (0.098, nz - 0.030), (0.080, nz - 0.052), (0.094, nz - 0.066)]
            add("jacket", "jacket", coat, 0.006, whole, 2400)
            add("lapels", "lapel" if "lapel" in look.colours else "jacket", laid_on(lapel, 0.0155, clad, True), 0.0036, whole, 420)
            buttons = [ellipsoid((0.006, 0, z), (0.0075, 0.5, 0.0075)) for z in (cz - 0.10, cz - 0.16)]
            if "square" in look.extras:
                points = [(0.066, cz + 0.060), (0.074, cz + 0.078), (0.084, cz + 0.066), (0.094, cz + 0.080), (0.104, cz + 0.060)]
                add("square", "accent", laid_on(points, 0.014, clad), 0.004, [body[0]], 80)
        add("buttons", "metal", both(grow(clad, 0.0135), lambda p: -(clad(p) + 0.002), union(*buttons), front), 0.0032, [body[0], body[2]], 120, finish="metal")
    elif o == "rolled":
        shirt(0.62, 0.004, 2300, bracelet(0.69, 0.047, 0.047, 0.016))
    elif o == "hoodie":
        f = sleeves_end(cut(grow(clad, 0.014), neckhole(0.060), hem(0.52), k=0.012), 0.06)
        hood = union(capsule(tuple(j["neck"] + v(-0.045, 0.060, 0.0)), tuple(j["neck"] + v(0.045, 0.060, 0.0)), 0.056, None, (1, 1, 0.85)),
                     mirrored(capsule(tuple(j["neck"] + v(0.080, 0.030, 0.000)), tuple(j["neck"] + v(0.026, -0.078, -0.040)), 0.030, 0.020)), k=0.03)
        hood = cut(hood, ellipsoid(tuple(j["neck"] + v(0, 0.004, 0.06)), (0.066, 0.068, 0.075)), k=0.008)
        pocket = laid_on([(-0.095, 0.60), (0.095, 0.60), (0.095, 0.66), (0.062, 0.73), (-0.062, 0.73), (-0.095, 0.66)], 0.021, clad)
        add("hoodie", "jacket", union(f, hood, pocket, k=0.004), 0.006, whole + [neck], 2800)
        add("cuffs", "accent", union(*bracelet(0.12, 0.040, 0.043, 0.014)), 0.006, arms, 260)
        cords = mirrored(capsule(tuple(j["neck"] + v(0.026, -0.112, -0.040)), tuple(j["neck"] + v(0.032, -0.128, -0.155)), 0.0036))
        add("cords", "accent", cords, 0.003, [body[0]], 160)
        add("tee", "shirt", cut(grow(torso, -0.002), neckhole(0.054), hem(0.8)), 0.007, body, 400)
    elif o == "knit":
        f = sleeves_end(cut(grow(clad, 0.010), neckhole(0.056), hem(0.52), k=0.010), 0.10)
        roll = both(grow(neck.field, 0.016), lambda p: np.abs(p[..., 2] - (nz + 0.016) + 0.30 * (p[..., 1] - ny)) - 0.030, k=0.016)
        add("knit", "jacket", union(f, roll, k=0.010), 0.006, whole + [neck], 2700)
    elif o == "dress":
        scoop = ellipsoid((0, j["chest"][1], nz + 0.04), (0.108 * look.shoulder, 0.2, 0.165))
        holes = [ellipsoid(tuple(j[f"upperarm.{s}"] + v(0, 0, 0.015)), (0.068, 0.12, 0.085)) for s in "lr"]
        add("dress", "jacket", cut(grow(torso, 0.005), scoop, hem(0.50), *holes, k=0.006), 0.006, body, 1500, finish="satin")
        # Bare from the shoulder to the fingertips, so it is one surface with no seam to hide.
        limbs = [s for side in "lr" for s in arm(look, j, side, BARE)]
        fingers = [s for side in "lr" for s in hand_solids(side, j, look)]
        f = union(cut(torso, hem(cz - 0.02)), neck.field, *[s.field for s in limbs], k=0.03)
        hands = union(blend([s for s in fingers if s.bone.endswith("l")], 0.007), blend([s for s in fingers if s.bone.endswith("r")], 0.007))
        add("arms", "skin", union(f, hands, k=0.012), 0.0036, body + [neck] + limbs + fingers, 4200, 0.006, "skin")
    else:
        raise ValueError(f"no such outfit: {o}")

    if "watch" in look.extras:
        axis = j["forearm.l"] - j["hand.l"]
        axis /= np.linalg.norm(axis)
        at = wrist("l", 0.10 if bare else 0.03)
        band = both(capsule(tuple(at - axis * 0.02), tuple(at + axis * 0.02), 0.0335 if bare else 0.0315),
                    plane(tuple(at + axis * 0.009), tuple(axis)), plane(tuple(at - axis * 0.009), tuple(-axis)))
        up = v(0, 0, 1) - axis * axis[2]
        dial = capsule(tuple(at + up * 0.026), tuple(at + up * 0.030), 0.014)
        parts.append(Part("watch", "metal", union(band, dial, k=0.002), tuple(at - 0.08), tuple(at + 0.08), 0.0022,
                          [Solid("forearm.l" if bare else "hand.l", band)], 320, finish="metal"))
    if "chain" in look.extras:
        # Drawn on the chest from the front, so it lies on whatever is under it.
        base = union(torso, neck.field, k=0.03)
        drop = 0.105 if look.outfit == "dress" else 0.085
        arc = [(0.068 * np.sin(a), nz + 0.030 - drop * (np.cos(a) * 0.5 + 0.5) ** 1.3) for a in np.linspace(-2.6, 2.6, 26)]
        line = union(*[capsule((a[0], 0, a[1]), (b[0], 0, b[1]), 0.0030, None, (1, 40, 1)) for a, b in zip(arc, arc[1:])])
        add("chain", "metal", both(grow(base, 0.0052), lambda p: -(base(p) + 0.0015), line, lambda p: p[..., 1] - ny - 0.02), 0.0022, [body[0], neck], 520, finish="metal")
    return {"joints": j, "head_origin": ho, "head_scale": hs}, parts
