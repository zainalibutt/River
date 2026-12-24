"""Fields to Blender meshes. Shared by the style studies and the cast export."""

from __future__ import annotations

import bpy
import numpy as np
from mathutils import Matrix, Vector

from field import surface
from head import EYE, EYE_R, smooth
from house import person
from look import Look, lin

FINISH = {"cloth": (0.86, 0), "skin": (0.62, 0), "hair": (0.92, 0), "leather": (0.38, 0), "metal": (0.28, 1),
          "satin": (0.42, 0), "silk": (0.42, 0), "glass": (0.08, 0), "eye": (0.66, 0), "glint": (0.05, 0), "lip": (0.34, 0),
          "tired": (0.93, 0), "worsted": (0.74, 0), "fine": (0.60, 0),
          # And for the two players of the house alone: see house.py.
          "sleek": (0.54, 0), "plate": (0.54, 0), "mask": (0.36, 0), "thread": (0.34, 0.5), "beaten": (0.30, 1), "gold": (0.20, 1), "gem": (0.10, 0)}

COMMON = {"teeth": "f3ead8", "tongue": "a8444a", "freckles": "a8633f", "peak": "17131a", "paper": "e6d3a6", "string": "b08d57"}


def linear(hex_colour: str) -> tuple[float, float, float, float]:
    return (*[float(x) for x in lin(hex_colour)], 1.0)


def material(name: str, colour: str, finish: str):
    mat = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = next(n for n in mat.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    rough, metal = FINISH[finish]
    bsdf.inputs["Base Color"].default_value = linear(colour)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if finish == "glass":
        bsdf.inputs["Alpha"].default_value = 0.18
    mat.diffuse_color = linear(colour)
    return mat


def mesh_object(name, points, faces, mat):
    me = bpy.data.meshes.new(name)
    me.from_pydata(points.tolist(), [], faces.tolist())
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def decimate(ob, faces: int):
    now = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if now > faces:
        m = ob.modifiers.new("reduce", "DECIMATE")
        m.ratio = faces / now
        with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
            bpy.ops.object.modifier_apply(modifier=m.name)


def build_person(look: Look, detail: float = 1.0, faceted: bool = False, at=(0, 0, 0), turn=0.0, cloth_detail=None, faceted_finishes=(), keep=None):
    """`faceted_finishes` names the finishes cut into flat planes, at `cloth_detail`, whatever the rest does. `keep` says which parts to make."""
    info, parts = person(look)
    root = bpy.data.objects.new(look.name, None)
    bpy.context.scene.collection.objects.link(root)
    made = []
    for part in parts:
        if keep is not None and not keep(part.name):
            continue
        try:
            points, quads = part.mesh() if getattr(part, "mesh", None) else surface(part.field, part.low, part.high, part.step)
        except ValueError as error:
            raise ValueError(f"{look.name}.{part.name}: {error}") from error
        mat = material(f"{look.name}.{part.colour}.{part.finish}", look.colours.get(part.colour, COMMON.get(part.colour, "888888")), part.finish)
        ob = mesh_object(f"{look.name}.{part.name}", points, quads, mat)
        flat = faceted or part.finish in faceted_finishes
        small = part.name in ("lipUpper", "lipLower", "teethUpper", "teethLower", "tongue", "brows", "freckles", "badge", "band", "square", "tie", "collar")
        decimate(ob, int(part.faces * (cloth_detail if flat and cloth_detail and not small else detail)))
        ob.data.polygons.foreach_set("use_smooth", [not flat] * len(ob.data.polygons))
        ob.parent = root
        made.append((part, ob))
    if keep is None or keep("head"):
        made += [(None, ob) for ob in eyes(look, info, root, faceted)]
    root.location, root.rotation_euler = at, (0, 0, turn)
    return root, info, made


def ball(radius: float, rings: list[tuple[float, str, float]], segments: int = 26):
    """An eyeball, its pole at the pupil, with a hard edge wherever two rings share an angle.

    Each ring is (degrees from the pupil, colour, how far proud of the sphere it stands)."""
    points, colours, faces = [], [], []
    for degrees, colour, proud in rings:
        a = np.radians(degrees)
        for k in range(segments):
            b = 2 * np.pi * k / segments
            x, z = np.sin(a) * np.sin(b), np.sin(a) * np.cos(b)
            points.append(np.array([x, -np.cos(a), z]) * radius * proud)
            # The lid above throws the top of the eye into shade; light through the cornea pools below the pupil.
            shade = 1 - 0.50 * smooth((z - 0.10) / 0.45)
            glow = 1 + (0.75 * smooth((-z + 0.10) / 0.40) if 14 < degrees < 40 else 0)
            colours.append(lin(colour) * shade * glow)
    for i in range(len(rings) - 1):
        for k in range(segments):
            q, n = i * segments + k, i * segments + (k + 1) % segments
            faces.append((q, n, n + segments, q + segments))
    return np.array(points), np.array(faces), np.array(colours)


def eyes(look: Look, info, root, faceted):
    """Ball, highlights, upper lid and lashes: small separate meshes, each with a bone of its own."""
    s, o = info["head_scale"], info["head_origin"]
    r = EYE_R * look.eye * s
    iris = look.colours.get("eye", "4a3a2a")
    dark = "".join(f"{int(int(iris[i : i + 2], 16) * 0.42):02x}" for i in (0, 2, 4))
    rings = [(0.5, "070608", 1.0), (16, "070608", 1.0), (16, dark, 1.0), (22, iris, 0.994), (33, iris, 0.994), (38, dark, 1.0), (41, "120e10", 1.004),
             (41.5, "d9cdbd", 1.002), (46, "efe7da", 1.0), (62, "f1e9dc", 1.0), (90, "dcc4b4", 1.0), (130, "c79c8c", 1.0)]
    out = []
    eye = material("eye", "ffffff", "eye")
    for side, x in (("l", 1), ("r", -1)):
        c = o + s * np.array([EYE[0] * x, EYE[1], EYE[2]])
        points, faces, colours = ball(r, rings)
        ob = mesh_object(f"{look.name}.white.{side}", points, faces, eye)
        ob.data["paint"] = colours.ravel().tolist()
        out.append(ob)
        # Both catch-lights sit the same way round in both eyes: they belong to the lamp, not the face.
        for name, size, across, up in (("glint", 0.150, -0.26, 0.30), ("spark", 0.070, 0.22, -0.26)):
            at = np.array([across, -np.sqrt(1 - across**2 - up**2), up]) * r * 1.008
            bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=r * size)
            spot = bpy.context.object
            spot.name, spot.scale = f"{look.name}.{name}.{side}", (1, 1, 1)
            spot.data.transform(Matrix.Translation(at.tolist()) @ Vector(at).to_track_quat("Z", "Y").to_matrix().to_4x4() @ Matrix.Diagonal((1, 1, 0.22, 1)))
            spot.data.materials.append(material("glint", "ffffff", "glint"))
            out.append(spot)
        out += lid(look, r, side)
        for ob in out[-5:]:
            ob.location, ob.parent = c, root
            ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    return out


def lid(look: Look, radius, side):
    """The upper lid is a slice of sphere hinged through the eye: one rotation is a blink."""
    reach, rows, cols = radius * 1.035, 8, 18
    pts, faces = [], []
    for i in range(rows):
        a = np.radians(104 * i / (rows - 1))            # from the lash line up over the top
        for k in range(cols):
            b = np.radians(-84 + 168 * k / (cols - 1))
            pts.append((reach * np.sin(b), -reach * np.cos(b) * np.cos(a), reach * np.cos(b) * np.sin(a)))
    for i in range(rows - 1):
        for k in range(cols - 1):
            q = i * cols + k
            faces.append((q, q + 1, q + cols + 1, q + cols))
    skin = lin(look.colours["skin"])
    shade = lin(look.colours["shade"]) if "shade" in look.colours else skin * np.array([0.50, 0.40, 0.42])
    deep = float(look.colours.get("shadow", "0.42"))
    tone = skin + (shade - skin) * min(1, deep * 1.1)
    flap = mesh_object(f"{look.name}.lid.{side}", np.array(pts), np.array(faces), material(f"{look.name}.lid", "ffffff", "skin"))
    flap.data["paint"] = np.tile(tone, (len(pts), 1)).ravel().tolist()
    thick = flap.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset = radius * 0.045, 1

    # The lash line: a dark roll along the lid's edge, thickening outward and carried past the corner.
    out_side = 1 if side == "l" else -1
    ring, loop, web = 6, [], []
    n = 20
    for k in range(n):
        t = k / (n - 1)
        b = np.radians(-74 + (146 + 2 * look.wing) * t) * out_side
        flick = look.wing * max(0, (t - 0.78) / 0.22) ** 1.5
        at = np.array([np.sin(b), -np.cos(b), 0]) * reach * (1.050 + 0.02 * t + 0.03 * flick) + np.array([0, 0, radius * 0.10 * flick])
        thickness = radius * look.lash * (0.030 + 0.075 * np.sin(np.pi * min(1, t * 0.62 + 0.04))) * (1 if t < 0.94 else max(0.15, (1 - t) / 0.06))
        away = np.array([np.sin(b), -np.cos(b), 0])
        for q in range(ring):
            w = 2 * np.pi * q / ring
            loop.append(at + thickness * (away * np.cos(w) * 1.5 + np.array([0, 0, 1]) * np.sin(w)))
    for k in range(n - 1):
        for q in range(ring):
            a, b = k * ring + q, k * ring + (q + 1) % ring
            web.append((a, a + ring, b + ring, b) if out_side > 0 else (a, b, b + ring, a + ring))
    ends = [tuple(range(ring)), tuple((n - 1) * ring + q for q in range(ring))[::-1]]
    web += ends if out_side > 0 else [end[::-1] for end in ends]
    lash = bpy.data.meshes.new(f"{look.name}.lash.{side}")
    lash.from_pydata([p.tolist() for p in loop], [], web)
    lash.materials.append(material("lash", look.colours.get("lash", "120c0e"), "hair"))
    roll = bpy.data.objects.new(f"{look.name}.lash.{side}", lash)
    bpy.context.scene.collection.objects.link(roll)
    # Open sits the lash line 42 degrees up the eye, shut brings it 22 below the middle.
    tilt = np.radians(look.eye_tilt * (1 if side == "l" else -1))
    for ob in (flap, roll):
        ob.rotation_euler = (np.radians(-42 + 64 * look.lid), -tilt, 0)
    return [flap, roll]


def triangles(objects) -> int:
    return sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)
