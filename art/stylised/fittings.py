"""The bought suits side by side, front and back, in grey or in their own cloth.

RIVER_CUTS=a,b RIVER_WHO=avery RIVER_GREY=1 RIVER_OUT_DIR=dir blender -b -P fittings.py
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
from wardrobe import SUIT_CLOTH

CLOTHS = SUIT_CLOTH
ON = ("jacket", "lapels", "leaf", "shirt", "collar", "bow", "tie", "necktie", "buttons", "trousers", "pin", "welt", "throat", "links", "label", "string", "stripe")
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
grey = os.environ.get("RIVER_GREY") == "1"
who = CAST[os.environ.get("RIVER_WHO", "avery")]
FLAT = ("cloth", "satin", "leather", "tired", "worsted", "fine")
FIVE = ",".join(f"{c}:-28" for c in CLOTHS) + "," + ",".join(f"{c}:166" for c in CLOTHS)
views = [(c, float(t)) for c, t in (x.split(":") for x in os.environ.get("RIVER_VIEWS", FIVE).split(","))]
cols = int(os.environ.get("RIVER_COLS", "5"))
rows = -(-len(views) // cols)
legs = os.environ.get("RIVER_LEGS") == "1"
wide, tall = (0.80, 1.40) if legs else (0.80, 0.98)
_, _, base = build_person(replace(who, name="base", outfit="tux", extras=("watch",)), 0.6, keep=lambda p: p in ("head", "hair", "hand.l", "hand.r", "brows", "lipUpper", "lipLower"))
bases = [ob for _, ob in base]
suits, total = {}, {}
for i, (cut, turn) in enumerate(views):
    if cut not in suits:
        cloth = CLOTHS.get(cut, {})
        colours = {**who.colours, "jacket": "55565c", "lapel": "2c2c30", "accent": "3c3c42", "metal": "9a9a9a", "trousers": "55565c" if cloth.get("jacket") == cloth.get("trousers") else "26262a"} if grey else {**who.colours, **cloth}
        _, _, made = build_person(replace(who, name=cut, outfit=cut if cut in CLOTHS else "tux", extras=() if cut in CLOTHS else ("lined",), colours=colours), 1.0, cloth_detail=0.36, faceted_finishes=FLAT, keep=lambda p: p in ON and (legs or p not in ("trousers", "stripe")))
        total[cut] = sum(len(p.vertices) - 2 for part, o in made if part.name != "trousers" for p in o.data.polygons)
        suits[cut] = [ob for _, ob in made]
    again = bpy.data.objects.new(f"r{i}", None)
    scene.collection.objects.link(again)
    again.location, again.rotation_euler = ((i % cols) * wide - (cols - 1) * wide / 2, 0, (rows - 1) * tall / 2 - (i // cols) * tall), (0, 0, math.radians(turn))
    for ob in bases + suits[cut]:
        copy = ob.copy()
        scene.collection.objects.link(copy)
        copy.parent = again
for ob in [*bases, *(o for s in suits.values() for o in s)]:
    ob.hide_render = True
print("NOTE", total)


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


light("AREA", (-2.2, -3.2, 3.2), 260, (1, 0.86, 0.68), 1.0, (0, 0, 0.9))
light("AREA", (3.4, 0.6, 1.9), 130, (0.45, 0.62, 1), 0.8, (0, 0, 0.9))
light("AREA", (-3.4, 0.9, 1.6), 110, (1, 0.5, 0.28), 0.8, (0, 0, 0.9))
scene.world = bpy.data.worlds.new("world")
scene.world.use_nodes = True
next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND").inputs[0].default_value = linear("26262c")
cam = bpy.data.cameras.new("cam")
eye = bpy.data.objects.new("cam", cam)
scene.collection.objects.link(eye)
scene.camera = eye
size = int(os.environ.get("RIVER_WIDE", "1700"))
cam.type, cam.ortho_scale = "ORTHO", max(cols * wide, rows * tall)
middle = 0.52 if legs else 0.88
eye.location = (0, -5, middle + float(os.environ.get("RIVER_HIGH", "1.2")))
eye.rotation_euler = (Vector((0, 0, middle)) - Vector(eye.location)).to_track_quat("-Z", "Y").to_euler()
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x, scene.render.resolution_y = size, int(size * rows * tall / (cols * wide))
scene.view_settings.view_transform = "AgX"
scene.view_settings.look = "AgX - Medium High Contrast"
scene.render.image_settings.file_format = "JPEG"
scene.render.filepath = os.path.join(os.environ["RIVER_OUT_DIR"], os.environ.get("RIVER_NAME", "suits") + ".jpg")
bpy.ops.render.render(write_still=True)
print("OK fittings")
