"""A quick look at the cast.

RIVER_CAST=a,b RIVER_SHOT=bust|seat RIVER_TURN=18 RIVER_PNG=out.png blender -b -P turnaround.py
"""

import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
from mathutils import Vector

from build import build_person, triangles
from cast import CAST

bpy.ops.wm.read_factory_settings(use_empty=True)
names = os.environ.get("RIVER_CAST", ",".join(CAST)).split(",")
bust = os.environ.get("RIVER_SHOT", "bust") == "bust"
turn = math.radians(float(os.environ.get("RIVER_TURN", "18")))
gap = 0.5 if bust else 0.95
for i, name in enumerate(names):
    _, _, made = build_person(CAST[name], at=((i - (len(names) - 1) / 2) * gap, 0, 0), turn=turn)
    print("TRIS", name, triangles(o for _, o in made))

scene = bpy.context.scene
world = bpy.data.worlds.new("world")
scene.world = world
world.use_nodes = True
next(n for n in world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = (0.035, 0.045, 0.07, 1)


def area(at, size, power, colour, aim=(0, 0, 1.0)):
    data = bpy.data.lights.new("area", "AREA")
    data.size, data.energy, data.color = size, power, colour
    ob = bpy.data.objects.new("area", data)
    scene.collection.objects.link(ob)
    ob.location = at
    ob.rotation_euler = (Vector(aim) - Vector(at)).to_track_quat("-Z", "Y").to_euler()


area((-1.2, -1.6, 2.2), 1.2, 70, (1, 0.80, 0.58))
area((2.2, 0.9, 1.8), 1.0, 85, (0.45, 0.65, 1))
area((-2.4, 1.2, 1.6), 1.0, 40, (1, 0.5, 0.35))
area((0.5, -2.5, 0.8), 2.5, 14, (0.8, 0.85, 1))
cam = bpy.data.cameras.new("cam")
eye = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(eye)
scene.camera = eye
cam.type, cam.ortho_scale = "ORTHO", gap * len(names)
eye.location = (0, -4, 1.23) if bust else (0, -4, 1.27)
eye.rotation_euler = (math.radians(88.6 if bust else 81.5), 0, 0)
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1500
scene.render.resolution_y = int(1500 * (0.60 if bust else 1.5) / (gap * len(names)))
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.filepath = os.environ["RIVER_PNG"]
bpy.ops.render.render(write_still=True)
