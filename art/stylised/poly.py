"""The same two people at six geometric treatments, close and at table distance.

RIVER_POLY=origami|faceted|chiselled|smooth|hybrid|dense RIVER_OUT_DIR=dir blender -b -P poly.py
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

from build import build_person, linear, material, triangles
from cast import CAST

KIND = os.environ["RIVER_POLY"]
DETAIL = {"origami": 0.15, "faceted": 0.40, "chiselled": 2.2, "smooth": 1.0, "hybrid": 1.0, "dense": 3.0}[KIND]
FLAT = KIND in ("origami", "faceted", "chiselled")
SMOOTH_PARTS = ("head", "lips", "brows", "hand", "arms", "white", "iris", "pupil", "glint", "lid", "watch", "chain", "buttons")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def modify(ob, kind, **values):
    m = ob.modifiers.new(kind, kind)
    for key, value in values.items():
        setattr(m, key, value)
    with bpy.context.temp_override(object=ob, active_object=ob, selected_objects=[ob]):
        bpy.ops.object.modifier_apply(modifier=m.name)


total = 0
for name, x, turn in (("marlowe", -0.31, 24), ("ines", 0.31, -20)):
    _, _, made = build_person(CAST[name], detail=DETAIL, faceted=FLAT, at=(x, 0, 0), turn=math.radians(turn))
    for part, ob in made:
        kind = ob.name.split(".")[1]
        if KIND == "chiselled" and part is not None and kind not in ("lips", "brows", "buttons", "watch", "chain", "square"):
            modify(ob, "DECIMATE", decimate_type="DISSOLVE", angle_limit=math.radians(13 if kind in ("head", "hand", "arms") else 17))
        if KIND == "hybrid" and kind not in SMOOTH_PARTS:
            modify(ob, "DECIMATE", ratio=0.34)
            ob.data.polygons.foreach_set("use_smooth", [False] * len(ob.data.polygons))
    total += triangles(o for _, o in made)
print("TRIS", KIND, total // 2)

bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -0.62, 0.79))
bpy.context.object.scale = (4, 0.62, 1)
bpy.context.object.data.materials.append(material("rail", "3b1a14", "leather"))
bpy.ops.mesh.primitive_plane_add(size=12, location=(0, 2.2, 1), rotation=(math.radians(90), 0, 0))
bpy.context.object.data.materials.append(material("wall", "1b2029", "cloth"))


def light(kind, at, power, colour, size, aim, **more):
    data = bpy.data.lights.new(kind, kind)
    data.energy, data.color = power, colour
    for key, value in more.items():
        setattr(data, key, value)
    setattr(data, "size" if kind == "AREA" else "shadow_soft_size", size)
    ob = bpy.data.objects.new(kind, data)
    scene.collection.objects.link(ob)
    ob.location = at
    ob.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


light("SPOT", (-0.55, -1.15, 2.25), 95, (1, 0.80, 0.56), 0.07, (0, 0, 1.0), spot_size=math.radians(80), spot_blend=0.6)
light("AREA", (1.9, 1.2, 1.7), 42, (0.36, 0.58, 1), 0.5, (0, 0, 1.1))
light("AREA", (-1.9, 1.3, 1.5), 34, (1, 0.40, 0.20), 0.5, (0, 0, 1.1))
light("AREA", (0.6, -2.2, 0.9), 3.2, (0.7, 0.8, 1), 1.6, (0, 0, 1.1))
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = linear("0b0d13")
cam = bpy.data.cameras.new("cam")
eye = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(eye)
scene.camera = eye
scene.render.engine = "BLENDER_EEVEE"
scene.eevee.use_raytracing = True
scene.render.resolution_x, scene.render.resolution_y = 960, 620
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
for shot, at, aim, fov in (("close", (0, -1.75, 1.30), (0, 0, 1.085), 34), ("table", (0, -2.5, 1.5), (0, 0, 0.98), 50)):
    cam.angle = math.radians(fov)
    eye.location = at
    eye.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()
    scene.render.filepath = os.path.join(os.environ["RIVER_OUT_DIR"], f"{KIND}-{shot}.png")
    bpy.ops.render.render(write_still=True)
print("OK", KIND)
