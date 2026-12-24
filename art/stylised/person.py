"""One seated person, as solids on bones.

Metres, Z up, facing -Y, seat top at 0.46 and felt at 0.76 to match the venues. The
rest pose is already seated with the forearms on the rail: players spend their whole
lives in it, so it is the pose the mesh has to be best in, and every gesture is a
small departure rather than an unbending.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Callable

import numpy as np

import head as face
from field import Field, Solid, both, box, capsule, cut, ellipsoid, grow, mirrored, moved, plane, prism, rotation, union
from look import Look, v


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
                Solid(f"shin.{side}", capsule(tuple(k), tuple(f), 0.066 * g, 0.061))]
    return out


def shoes(j) -> list[Solid]:
    out = []
    for side in "lr":
        f, t = j[f"foot.{side}"], j[f"toe.{side}"]
        out.append(Solid(f"foot.{side}", cut(capsule(tuple(f + v(0, 0.040, -0.05)), tuple(t + v(0, -0.026, 0)), 0.047, 0.041), lambda p: p[..., 2] - 0.012, k=0.004)))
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
    # Linear colour at points in the head's own space, where one flat colour is not enough.
    paint: Callable | None = None


SUITS = ("luggage", "commuter", "dining", "chairman", "lastword")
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

    neck = Solid("neck", capsule(tuple(j["neck"] + v(0, 0.018, -0.07)), tuple(j["head"] + v(0, 0.004, 0.02)), 0.057 * look.neck, 0.052 * look.neck))

    # ---- head: authored in its own small space and dropped onto the neck
    hs, ho = look.head, j["head"] + v(0, -0.018, 0.108 * look.head)
    low, high = tuple(ho + hs * v(-0.17, -0.19, -0.22)), tuple(ho + hs * v(0.17, 0.19, 0.26))

    def on(f):
        return moved(f, tuple(ho), hs)

    mouth = face.Mouth(look)
    head = Solid("head", on(face.skull(look)))
    skin = face.paint(look, mouth)
    parts.append(Part("head", "skin", union(on(face.head(look, mouth)), neck.field, k=0.022), (low[0], low[1], nz - 0.16), high, 0.0014 * hs, [head, neck], 7600, 0.010, "skin", skin))

    def small(name, colour, f, faces, finish, step, centre, half, paint=None):
        at = ho + hs * v(*centre)
        parts.append(Part(name, colour, on(f), tuple(at - hs * v(*half)), tuple(at + hs * v(*half)), step * hs, [head], faces, finish=finish, paint=paint))

    lip = ((0, mouth.front + 0.018, mouth.z), (0.040, 0.034, 0.022))
    upper, lower = face.lips(look, mouth)
    small("lipUpper", "lips", upper, 420, "lip", 0.0009, *lip, face.paint_lips(look, mouth, True))
    small("lipLower", "lips", lower, 420, "lip", 0.0009, *lip, face.paint_lips(look, mouth, False))
    small("teethUpper", "teeth", face.teeth(mouth, True), 220, "lip", 0.0010, *lip)
    small("teethLower", "teeth", face.teeth(mouth, False), 180, "lip", 0.0010, *lip)
    small("tongue", "tongue", face.tongue(mouth), 120, "lip", 0.0012, *lip)
    small("brows", "brows" if "brows" in look.colours else "hair", face.brows(look), 320, "hair", 0.0009, (0, -0.070, 0.036), (0.062, 0.045, 0.020))
    if look.freckles:
        small("freckles", "freckles", face.freckles(look), 14 * look.freckles, "skin", 0.0007, (0, -0.080, -0.018), (0.056, 0.046, 0.028))
    frame, lens = face.glasses(look)
    grey = face.paint_hair(look)
    for name, f, colour, faces, finish, step, how in (
            ("hair", face.hair(look), "hair", 3400, "hair", 0.0022, grey), ("beard", face.beard(look, mouth), "hair", 1300, "hair", 0.0018, grey),
            ("frames", frame, "frames", 620, "metal", 0.0014, None), ("lenses", lens, "lenses", 120, "glass", 0.0014, None)):
        if f is not None:
            parts.append(Part(name, colour, on(f), low, high, step * hs, [head], faces, finish=finish, paint=how))
    drops = face.earrings(look)
    if drops is not None:
        parts.append(Part("earrings", "metal", on(drops), low, high, 0.0011 * hs, [head], 300, finish="metal"))
    if "headscarf" in look.extras:
        chest_ = Solid("chest", ellipsoid(tuple(j["neck"] + v(0, -0.010, -0.075)), (0.150, 0.100, 0.050)))
        fall = cut(both(grow(union(blend(body, 0.055), neck.field, k=0.05), 0.024), ellipsoid(tuple(j["neck"] + v(0, -0.020, -0.030)), (0.150, 0.170, 0.118)), k=0.012),
                   lambda p: p[..., 2] - (nz - 0.125) - 0.0060 * np.sin(p[..., 0] * 70), k=0.004)
        silk = union(on(face.headscarf(look)), fall, k=0.020)
        parts.append(Part("scarf", "scarf", silk, (-0.24, -0.26, nz - 0.20), high, 0.0032, [head, neck, chest_, body[0]], 2600, 0.030, "satin"))
    for name, (f, colour, finish) in face.hat(look).items():
        parts.append(Part(name, colour, on(f), low, high, 0.0020 * hs, [head], ({"cap": 3400} if look.hat == "turban" else {"cap": 420, "band": 300, "peak": 260}).get(name, 420), finish=finish))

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
        gloved = "glove" in look.colours
        parts.append(Part(f"hand.{side}", "glove" if gloved else "skin", f, tuple(lo), tuple(hi), 0.0026, solids, 2000 if bare else 1600, 0.004, "cloth" if gloved else "skin"))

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

    def shirt(sleeve, lift=-0.004, faces=2000, extra=()):
        f = sleeves_end(cut(grow(clad, lift), neckhole(0.058), hem(0.50), k=0.004), sleeve)
        if "open" in look.extras:       # silk, open to the breastbone, with the skin under it
            f = cut(f, vee(0.060, cz - 0.010), neckhole(0.074), k=0.004)
            # No wider than the shirt is open: under the arms it would come through the jacket.
            bare_chest = union(cut(grow(torso, -0.0075), hem(cz - 0.05), lambda p: -front(p) - 0.03, lambda p: 0.078 - np.abs(p[..., 0])), grow(neck.field, -0.0040), k=0.030)
            add("throat", "skin", bare_chest, 0.0036, body + [neck], 1100, finish="skin")
        if "roll" in look.extras:       # a roll-neck instead of a collar and tie
            roll = both(grow(neck.field, 0.0150), lambda p: np.abs(p[..., 2] - (nz + 0.014) + 0.10 * (p[..., 1] - ny)) - 0.026, k=0.014)
            add("roll", "shirt", union(cut(grow(torso, 0.001), hem(cz - 0.10), lambda p: -front(p) - 0.03, lambda p: 0.074 - np.abs(p[..., 0])), roll, k=0.014), 0.0045, body + [neck], 900)
        if "lined" in look.extras:      # only what shows: under a close coat the rest would come through it
            shows = [lambda p: np.maximum(np.abs(p[..., 0]) - 0.070, np.maximum(front(p), cz - 0.115 - p[..., 2])),
                     lambda p: np.maximum(nz - 0.030 - p[..., 2], np.hypot(p[..., 0], p[..., 1] - j["neck"][1]) - 0.076),
                     *[lambda p, s=s: distance_to(p, j[f"hand.{s}"]) - 0.085 for s in "lr"]]
            f = both(f, union(*shows), k=0.002)
            faces = 900
        add("shirt", "shirt", union(f, *extra), 0.006, whole + [neck], faces)
        if "open" not in look.extras and "roll" not in look.extras:
            add("collar", "shirt", collar, 0.0030, [body[0], neck], 900)

    def bracelet(t, r0, r1, half):
        out = []
        for s in "lr":
            axis = j[f"forearm.{s}"] - j[f"hand.{s}"]
            span = half / np.linalg.norm(axis)
            out.append(capsule(tuple(wrist(s, t - span)), tuple(wrist(s, t + span)), r0, r1))
        return out

    o = look.outfit
    if o in SUITS:                 # cut and sewn by themselves, on the same body: see tailor.py
        import tailor

        parts = [part for part in parts if part.name != "trousers"] + tailor.trousers(o, look, j) + tailor.suit(o, look, j)
    elif o in ("suit", "waistcoat", "tux"):
        shirt(0.05)
        if {"open", "plain", "roll", "headscarf"} & set(look.extras):
            pass
        elif o == "tux":
            by = ny - 0.077 - 0.057 * max(look.neck - 1, 0) - 0.03 * max(look.girth - 1, 0)      # clear of a thicker neck
            bow = union(mirrored(capsule((0.004, by, nz - 0.010), (0.036, by + 0.004, nz - 0.010), 0.006, 0.015, (1, 0.6, 1))),
                        ellipsoid((0, by - 0.003, nz - 0.010), (0.009, 0.008, 0.010)), k=0.003)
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
            # A dinner jacket's lapels are faced with satin; the shawl kind is one long curve.
            lapel = [(0.008, cz - 0.090), (0.030, cz - 0.020), (0.046, nz - 0.006), (0.066, nz + 0.030), (0.092, nz - 0.004), (0.094, nz - 0.040),
                     (0.082, nz - 0.085), (0.054, cz - 0.030)] if "shawl" in look.extras else [(0.010, cz - 0.085), (0.040, nz - 0.005), (0.066, nz + 0.030), (0.098, nz - 0.030), (0.080, nz - 0.052), (0.094, nz - 0.066)]
            add("jacket", "jacket", coat, 0.006, whole, 2400)
            add("lapels", "lapel" if "lapel" in look.colours else "jacket", laid_on(lapel, 0.0155, clad, True), 0.0036, whole, 420, finish="satin" if o == "tux" else "cloth")
            buttons = [ellipsoid((0.006, 0, z), (0.0075, 0.5, 0.0075)) for z in (cz - 0.10, cz - 0.16)]
            if "scarf" in look.extras:          # white silk, hung and forgotten
                hung = [(0.034, nz + 0.034), (0.092, nz + 0.030), (0.090, cz - 0.02), (0.078, cz - 0.17), (0.036, cz - 0.17), (0.040, cz - 0.02)]
                loop = both(grow(neck.field, 0.024), lambda p: np.abs(p[..., 2] - (nz - 0.004) - 0.50 * (p[..., 1] - ny)) - 0.020, lambda p: -(p[..., 1] - ny + 0.030), k=0.008)
                add("scarf", "scarf", union(laid_on(hung, 0.0205, clad, True), loop, k=0.006), 0.0036, [body[0], body[2], neck], 760, finish="satin")
            if "flower" in look.extras:
                at = v(0.072, 0, nz - 0.052)
                bloom = [ellipsoid((at[0] + np.cos(a) * 0.010, 0, at[2] + np.sin(a) * 0.010), (0.0095, 0.5, 0.0095)) for a in np.linspace(0, 2 * np.pi, 6)[:-1]]
                add("flower", "accent", both(grow(clad, 0.0235), lambda p: -(clad(p) + 0.006), union(*bloom, k=0.002), front, k=0.004), 0.0028, [body[0]], 260)
            if "square" in look.extras:
                points = [(0.066, cz + 0.060), (0.074, cz + 0.078), (0.084, cz + 0.066), (0.094, cz + 0.080), (0.104, cz + 0.060)]
                add("square", "accent", laid_on(points, 0.014, clad), 0.004, [body[0]], 80)
        add("buttons", "metal", both(grow(clad, 0.0135), lambda p: -(clad(p) + 0.002), union(*buttons), front), 0.0032, [body[0], body[2]], 120, finish="metal")
    elif o == "uniform":           # double-breasted, a standing collar, brass down both sides
        coat = sleeves_end(cut(grow(clad, 0.010), hem(0.50), neckhole(0.064), k=0.004), 0.10)
        stand_up = both(grow(neck.field, 0.0150), lambda p: np.abs(p[..., 2] - (nz + 0.004) - 0.30 * (p[..., 1] - ny)) - 0.022, k=0.003)
        add("jacket", "jacket", union(coat, cut(stand_up, grow(neck.field, 0.006), k=0.002), k=0.006), 0.006, whole + [neck], 2600)
        trim = both(grow(neck.field, 0.0168), lambda p: np.abs(p[..., 2] - (nz + 0.024) - 0.30 * (p[..., 1] - ny)) - 0.0030, k=0.002)
        add("trim", "accent", trim, 0.0028, [neck], 300, finish="metal")
        cuffs = union(*bracelet(0.13, 0.0425, 0.0445, 0.012))
        add("cuffs", "lapel", cuffs, 0.004, arms, 300)
        for s in "lr":                    # a fringe of gold on each shoulder
            at = j[f"upperarm.{s}"] + v(0, 0.004, 0.050)
            board = both(ellipsoid(tuple(at), (0.060, 0.045, 0.022)), lambda p, at=at: p[..., 2] - at[2] - 0.006, lambda p, at=at: at[2] - 0.010 - p[..., 2], k=0.003)
            add(f"epaulette.{s}", "accent", board, 0.004, [Solid(f"clavicle.{s}", board)], 220, finish="metal")
        buttons = [ellipsoid((x, 0, z), (0.0070, 0.5, 0.0070)) for x in (-0.050, 0.050) for z in (cz - 0.02, cz - 0.08, cz - 0.14, cz - 0.20)]
        add("buttons", "metal", both(grow(clad, 0.0145), lambda p: -(clad(p) + 0.002), union(*buttons), front), 0.0030, [body[0], body[2]], 260, finish="metal")
    elif o == "mandarin":          # cut close, a standing collar, fastened across with silk knots
        coat = sleeves_end(cut(grow(clad, 0.009), hem(0.50), neckhole(0.060), k=0.004), 0.10)
        stand_up = both(grow(neck.field, 0.0120), lambda p: np.abs(p[..., 2] - (nz + 0.006) - 0.34 * (p[..., 1] - ny)) - 0.020, k=0.003)
        add("jacket", "jacket", union(coat, cut(stand_up, grow(neck.field, 0.005), k=0.002), k=0.006), 0.006, whole + [neck], 2600, finish="satin")
        edge = both(grow(neck.field, 0.0138), lambda p: np.abs(p[..., 2] - (nz + 0.025) - 0.34 * (p[..., 1] - ny)) - 0.0026, k=0.002)
        add("trim", "accent", edge, 0.0028, [neck], 300, finish="metal")
        line = [(0.000, nz - 0.012), (0.020, nz - 0.040), (0.060, nz - 0.062), (0.092, nz - 0.090), (0.092, nz - 0.097), (0.058, nz - 0.070), (0.017, nz - 0.047), (-0.006, nz - 0.016)]
        add("piping", "accent", laid_on(line, 0.0125, clad), 0.0030, [body[0]], 220, finish="satin")
        knots = [ellipsoid((x, 0, z), (0.0110, 0.5, 0.0048)) for x, z in ((0.012, nz - 0.034), (0.050, nz - 0.060), (0.086, nz - 0.088))]
        add("buttons", "metal", both(grow(clad, 0.0165), lambda p: -(clad(p) + 0.002), union(*knots), front), 0.0030, [body[0]], 200, finish="metal")
        add("cuffs", "accent", union(*bracelet(0.12, 0.0405, 0.0425, 0.008)), 0.004, arms, 240, finish="satin")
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
        f = union(cut(torso, hem(cz - 0.02)), grow(neck.field, -0.0040), *[s.field for s in limbs], k=0.03)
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
        drop = 0.105 if look.outfit == "dress" else 0.095
        arc = [(0.068 * np.sin(a), nz + 0.030 - drop * (np.cos(a) * 0.5 + 0.5) ** 1.3) for a in np.linspace(-2.6, 2.6, 26) if look.outfit == "dress" or abs(a) < 1.9]
        line = union(*[capsule((a[0], 0, a[1]), (b[0], 0, b[1]), 0.0030, None, (1, 40, 1)) for a, b in zip(arc, arc[1:])])
        add("chain", "metal", both(grow(base, 0.0052), lambda p: -(base(p) + 0.0015), line, lambda p: p[..., 1] - ny - 0.02), 0.0022, [body[0], neck], 520, finish="metal")
    return {"joints": j, "head_origin": ho, "head_scale": hs, "mouth": mouth}, parts
