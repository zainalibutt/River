"""Fields to Blender meshes. Shared by the style studies and the cast export."""

from __future__ import annotations

import bpy
import numpy as np

from field import surface
from person import EYE, EYE_R, Look, person

FINISH = {"cloth": (0.86, 0), "skin": (0.62, 0), "hair": (0.55, 0), "leather": (0.38, 0), "metal": (0.28, 1),
          "satin": (0.42, 0), "glass": (0.08, 0), "eye": (0.12, 0)}


def linear(hex_colour: str) -> tuple[float, float, float, float]:
    c = np.array([int(hex_colour[i : i + 2], 16) / 255 for i in (0, 2, 4)])
    c = np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
    return (*[float(x) for x in c], 1.0)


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


def build_person(look: Look, detail: float = 1.0, faceted: bool = False, at=(0, 0, 0), turn=0.0, cloth_detail=None, faceted_finishes=()):
    """`faceted_finishes` names the finishes cut into flat planes, at `cloth_detail`, whatever the rest does."""
    info, parts = person(look)
    root = bpy.data.objects.new(look.name, None)
    bpy.context.scene.collection.objects.link(root)
    made = []
    for part in parts:
        try:
            points, quads = surface(part.field, part.low, part.high, part.step)
        except ValueError as error:
            raise ValueError(f"{look.name}.{part.name}: {error}") from error
        mat = material(f"{look.name}.{part.colour}.{part.finish}", look.colours.get(part.colour, "888888"), part.finish)
        ob = mesh_object(f"{look.name}.{part.name}", points, quads, mat)
        flat = faceted or part.finish in faceted_finishes
        small = part.name in ("lips", "brows", "beard", "square", "tie", "collar")
        decimate(ob, int(part.faces * (cloth_detail if flat and cloth_detail and not small else detail)))
        ob.data.polygons.foreach_set("use_smooth", [not flat or part.name == "brows"] * len(ob.data.polygons))
        ob.parent = root
        made.append((part, ob))
    made += [(None, ob) for ob in eyes(look, info, root, faceted)]
    root.location, root.rotation_euler = at, (0, 0, turn)
    return root, info, made


def ball(name, centre, radius, squash, mat, root):
    """A sphere about its own origin, so a bone or a rotation can turn it."""
    bpy.ops.mesh.primitive_uv_sphere_add(segments=18, ring_count=10, radius=radius)
    ob = bpy.context.object
    ob.name, ob.location, ob.scale = name, centre, (1, squash, 1)
    ob.data.materials.append(mat)
    ob.data.polygons.foreach_set("use_smooth", [True] * len(ob.data.polygons))
    ob.parent = root
    return ob


def eyes(look: Look, info, root, faceted):
    s, o = info["head_scale"], info["head_origin"]
    r = EYE_R * (0.6 + 0.4 * look.eye) * s
    out = []
    for side, x in (("l", 1), ("r", -1)):
        c = o + s * np.array([EYE[0] * x, EYE[1], EYE[2]])
        for name, colour, size, squash, push, lift in (
                ("white", "efe6d8", 1, 1, 0, 0), ("iris", look.colours.get("eye", "4a3a2a"), 0.58, 0.30, 0.86, 0),
                ("pupil", "0c0a0a", 0.30, 0.30, 0.985, 0), ("glint", "ffffff", 0.11, 0.5, 1.05, 0.26)):
            at = c + np.array([lift * r * 0.7, -push * r, lift * r])
            out.append(ball(f"{look.name}.{name}.{side}", at, r * size, squash, material(f"eye.{colour}", colour, "eye"), root))
        out.append(lid(look, c, r, side, root, look.lid, faceted))
    return out


def lid(look: Look, centre, radius, side, root, shut, faceted):
    """The upper lid is a slice of sphere hinged through the eye: one rotation is a blink."""
    reach, rows, cols = radius * 1.07, 7, 14
    pts, faces = [], []
    for i in range(rows):
        a = np.radians(100 * i / (rows - 1))            # from the lash line up over the top
        for k in range(cols):
            b = np.radians(-88 + 176 * k / (cols - 1))
            pts.append((reach * np.sin(b), -reach * np.cos(b) * np.cos(a), reach * np.cos(b) * np.sin(a)))
    for i in range(rows - 1):
        for k in range(cols - 1):
            q = i * cols + k
            faces.append((q, q + 1, q + cols + 1, q + cols))
    mat = material(f"{look.name}.skin.skin", look.colours["skin"], "skin")
    ob = mesh_object(f"{look.name}.lid.{side}", np.array(pts), np.array(faces), mat)
    ob.location = centre
    # Open sits the lash line 42 degrees up the eye, shut brings it 22 below the middle.
    tilt = np.radians(4 * look.eye_tilt * (1 if side == "l" else -1))
    ob.rotation_euler = (np.radians(-42 + 64 * shut), -tilt, 0)
    thick = ob.modifiers.new("thick", "SOLIDIFY")
    thick.thickness, thick.offset = radius * 0.10, 1
    ob.data.polygons.foreach_set("use_smooth", [not faceted] * len(ob.data.polygons))
    ob.parent = root
    return ob


def triangles(objects) -> int:
    return sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)
