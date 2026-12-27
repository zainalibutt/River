"""One table, one camera, several treatments, so that only the style differs.

RIVER_STYLE=facet|sculpt|noir|caricature RIVER_PNG=out.png blender -b -P study.py
"""

import math
import os
import sys
from dataclasses import replace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

from build import build_person, linear, material
from cast import CAST

STYLE = os.environ["RIVER_STYLE"]
faceted = STYLE in ("facet", "noir")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
RX, RY = 1.24, 0.72


def styled(look):
    if STYLE == "caricature":
        return replace(look, head=look.head * 1.34, hand=look.hand * 1.28, shoulder=look.shoulder * 0.90, neck=look.neck * 0.72,
                       nose=look.nose * 1.9, nose_wide=look.nose_wide * 1.25, eye=look.eye * 1.15, jaw=1 + (look.jaw - 1) * 2.2,
                       brow=look.brow * 1.35, lips=look.lips * 1.2, belly=look.belly * 1.5)
    if STYLE == "noir":
        tone = {"skin": None, "jacket": "191c26", "trousers": "12141c", "shirt": "e8e2d4", "tie": "b3202a", "accent": "b3202a", "lapel": "101219",
                "hair": "0f0f14", "lips": None, "metal": "c9b27a"}
        colours = {k: tone.get(k) or c for k, c in look.colours.items()}
        if look.name == "ines":
            colours.update(jacket="b3202a", trousers="7d161d")
        return replace(look, jaw=1 + (look.jaw - 1) * 1.6, cheek=look.cheek * 1.15, brow=look.brow * 1.2, colours=colours)
    return look


# Four players on the far half of the oval, facing its centre.
for name, degrees in (("okoro", 158), ("marlowe", 112), ("ines", 68), ("wren", 22)):
    a = math.radians(degrees)
    x, y = math.cos(a) * (RX + 0.42), math.sin(a) * (RY + 0.42)
    build_person(styled(CAST[name]), detail=0.42 if faceted else 1.0, faceted=faceted, at=(x, y, 0), turn=math.atan2(-x * 0.75, y) if y else 0)


def solid(name, colour, finish, verts, faces, smooth=not faceted):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.materials.append(material(name, colour, finish))
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    me.polygons.foreach_set("use_smooth", [smooth] * len(me.polygons))
    return ob


def ring(name, colour, finish, profile, n=96):
    """A profile of (offset out from the felt edge, height) carried round the oval."""
    n = 40 if faceted else n
    verts = [((RX + o) * math.cos(2 * math.pi * i / n), (RY + o) * math.sin(2 * math.pi * i / n), z) for i in range(n) for o, z in profile]
    m = len(profile)
    faces = [(i * m + k, ((i + 1) % n) * m + k, ((i + 1) % n) * m + k + 1, i * m + k + 1) for i in range(n) for k in range(m - 1)]
    return solid(name, colour, finish, verts, faces)


def cylinder(name, colour, finish, at, radius, depth, n=24):
    bpy.ops.mesh.primitive_cylinder_add(radius=radius, depth=depth, vertices=12 if faceted else n, location=at)
    ob = bpy.context.object
    ob.data.materials.append(material(name, colour, finish))
    m = ob.modifiers.new("edge", "BEVEL")
    m.width = min(radius, depth) * 0.12
    return ob


felt = {"noir": "23262f"}.get(STYLE, "1f5a4c")
n = 40 if faceted else 96
solid("felt", felt, "cloth", [(RX * math.cos(2 * math.pi * i / n), RY * math.sin(2 * math.pi * i / n), 0.76) for i in range(n)], [tuple(range(n))], False)
ring("rail", "14151c" if STYLE == "noir" else "5a2a1e", "leather", [(0.0, 0.755), (0.004, 0.785), (0.03, 0.808), (0.07, 0.812), (0.11, 0.795), (0.125, 0.76), (0.11, 0.725)])
ring("trim", "c49a4a", "metal", [(0.111, 0.726), (0.118, 0.715), (0.111, 0.704)])
ring("skirt", "1c1210", "cloth", [(0.10, 0.705), (-0.10, 0.55), (-0.45, 0.45)])
cylinder("base", "1c1210", "cloth", (0, 0, 0.25), 0.34, 0.5)
import random
random.seed(4)
for a0, r0 in ((158, 0.72), (112, 0.66), (68, 0.68), (22, 0.72), (250, 0.35)):
    for s in range(3):
        a = math.radians(a0)
        cx, cy = math.cos(a) * RX * r0 + (s - 1) * 0.046, math.sin(a) * RY * r0
        colour = ("b3402e", "e8dcc4", "24384f")[s]
        for c in range(random.randint(3, 11)):
            cylinder(f"chip{s}", colour, "leather", (cx + random.uniform(-.001, .001), cy, 0.7617 + c * 0.0042), 0.0205, 0.0038)
for i in range(5):
    x = -0.19 + i * 0.095
    v = [(x + dx * 0.039, -0.06 + dy * 0.055, 0.7635) for dx, dy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    solid("card", "f4ead6", "leather", v, [(0, 1, 2, 3)], False)
    solid("pip", "a3262c" if i % 2 else "191a20", "cloth", [(x + dx * 0.013, -0.06 + dy * 0.02, 0.7639) for dx, dy in ((0, -1), (1, 0), (0, 1), (-1, 0))], [(0, 1, 2, 3)], False)
solid("floor", "15131a" if STYLE == "noir" else "2a1d1c", "leather", [(-8, -8, 0), (8, -8, 0), (8, 8, 0), (-8, 8, 0)], [(0, 1, 2, 3)], False)
solid("wall", "1b1d27" if STYLE == "noir" else "2f3b46", "cloth", [(-8, 3.2, 0), (8, 3.2, 0), (8, 3.2, 5), (-8, 3.2, 5)], [(0, 1, 2, 3)], False)
for x in range(-6, 7):      # panelling, so the wall has a rhythm for the light to find
    bpy.ops.mesh.primitive_cube_add(size=1, location=(x * 0.75, 3.17, 1.6))
    bpy.context.object.scale = (0.05, 0.06, 3.4)
    bpy.context.object.data.materials.append(material("rib", "14161e" if STYLE == "noir" else "24303b", "cloth"))


def light(kind, at, power, colour, size, aim=(0, 0, 0.8), **more):
    data = bpy.data.lights.new(kind, kind)
    data.energy, data.color = power, colour
    for key, value in more.items():
        setattr(data, key, value)
    if kind == "AREA":
        data.size = size
    else:
        data.shadow_soft_size = size
    ob = bpy.data.objects.new(kind, data)
    scene.collection.objects.link(ob)
    ob.location = at
    ob.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


if STYLE == "noir":
    light("SPOT", (0.1, -0.1, 2.7), 170, (1, 0.93, 0.82), 0.03, spot_size=math.radians(86), spot_blend=0.25)
    light("AREA", (-3.2, 1.8, 2.0), 45, (0.5, 0.62, 1), 0.5, (0, 0.6, 1.0))
    light("AREA", (3.2, 2.2, 1.6), 60, (0.9, 0.08, 0.10), 0.5, (0, 0.6, 1.0))
else:
    light("SPOT", (0, -0.15, 2.5), 150, (1, 0.80, 0.56), 0.16, spot_size=math.radians(118), spot_blend=0.8)
    light("AREA", (0, -2.4, 1.9), 20, (1, 0.78, 0.6), 2.0, (0, 0.8, 1.0))
    light("AREA", (-3.0, 2.4, 2.2), 70, (0.42, 0.66, 1), 1.0, (0, 0.8, 1.0))
    light("AREA", (3.0, 2.4, 2.2), 60, (1, 0.45, 0.28), 1.0, (0, 0.8, 1.0))
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = linear("05060a" if STYLE == "noir" else "10151f")
cam = bpy.data.cameras.new("cam")
eye = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(eye)
scene.camera = eye
cam.angle = math.radians(50)
eye.location = (0.0, -2.15, 1.62)
eye.rotation_euler = (Vector((0, 0.45, 0.93)) - eye.location).to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.use_raytracing = True
scene.render.resolution_x, scene.render.resolution_y = 1280, 720
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.filepath = os.environ["RIVER_PNG"]
bpy.ops.render.render(write_still=True)
print("OK", STYLE)
