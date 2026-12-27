"""The cast as game assets: one skeleton, one body mesh, one face mesh with expressions.

RIVER_CAST=a,b RIVER_OUT=dir blender -b -P export.py
"""

from __future__ import annotations

import os
import sys
from dataclasses import replace

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

from build import FINISH, build_person, linear
from cast import CAST
from field import bone_weights
from glb import Glb, weld, yup
from head import EXPRESSIONS, EYE, expression
from look import v
from person import hand_chain, hand_frame
from wardrobe import layers

# Smooth skin against faceted cloth and hair is the house style: flesh moves, tailoring is cut.
FACETED = {"cloth", "hair", "satin", "leather", "plate", "tired", "worsted", "fine"}
CLOTH_DETAIL = 0.36
# What the game may colour on the viewer's own two builds: a number on every vertex that says which it is.
TINTED = {"avery", "quinn"}
TINT = {"jacket": 1, "lapel": 2, "hair": 3, "brows": 3, "skin": 4, "accent": 5, "scarf": 5}

PARENT = {"pelvis": "root", "spine": "pelvis", "chest": "spine", "neck": "chest", "head": "neck"}
for s in "lr":
    PARENT |= {f"clavicle.{s}": "chest", f"upperarm.{s}": f"clavicle.{s}", f"forearm.{s}": f"upperarm.{s}", f"hand.{s}": f"forearm.{s}",
               f"thigh.{s}": "pelvis", f"shin.{s}": f"thigh.{s}", f"foot.{s}": f"shin.{s}", f"eye.{s}": "head", f"lid.{s}": "head"}
    for finger in ("thumb", "index", "middle", "ring", "pinky"):
        PARENT |= {f"{finger}1.{s}": f"hand.{s}", f"{finger}2.{s}": f"{finger}1.{s}", f"{finger}3.{s}": f"{finger}2.{s}"}
BONES = ["root", *PARENT]
FACE = ("head", "lipUpper", "lipLower", "teethUpper", "teethLower", "tongue", "brows", "freckles", "beard")


def skeleton(look, info) -> dict[str, np.ndarray]:
    at = {name: info["joints"][name] for name in BONES if name in info["joints"]}
    for s in "lr":
        frame = hand_frame(s)
        for finger, points in hand_chain().items():
            for i in range(3):
                at[f"{finger}{i + 1}.{s}"] = info["joints"][f"hand.{s}"] + look.hand * (points[i] @ frame)
        x = 1 if s == "l" else -1
        at[f"eye.{s}"] = at[f"lid.{s}"] = info["head_origin"] + info["head_scale"] * v(EYE[0] * x, EYE[1], EYE[2])
    return at


def corners(ob, skin_matrix):
    """A mesh as loose triangle corners: position and normal, in the character's space."""
    me = ob.data
    me.calc_loop_triangles()
    loops = np.empty(len(me.loop_triangles) * 3, "i4")
    me.loop_triangles.foreach_get("loops", loops)
    of = np.empty(len(me.loops), "i4")
    me.loops.foreach_get("vertex_index", of)
    co = np.empty(len(me.vertices) * 3, "f4")
    me.vertices.foreach_get("co", co)
    no = np.empty(len(me.loops) * 3, "f4")
    me.corner_normals.foreach_get("vector", no)
    m = np.array(skin_matrix)
    points = co.reshape(-1, 3) @ m[:3, :3].T + m[:3, 3]
    normals = no.reshape(-1, 3)[loops] @ np.linalg.inv(m[:3, :3])
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-9)
    return points, of[loops], normals


def facing(points, triangles):
    """Vertex normals from the triangles alone, so a moved face can be lit as it now lies."""
    a, b, c = (points[triangles[:, i]] for i in range(3))
    flat = np.cross(b - a, c - a)
    out = np.zeros_like(points)
    for i in range(3):
        np.add.at(out, triangles[:, i], flat)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-12)


def export(name: str, folder: str) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    look = CAST[name]
    # Each thing the viewer's own builds can wear is a piece of its own; anybody else is all one.
    made, tags, info = [], {}, None
    for i, (tag, worn, keep) in enumerate(layers(look) if name in TINTED else [("", look, None)]):
        _, about, some = build_person(replace(worn, name=f"{name}{i}"), faceted=False, cloth_detail=CLOTH_DETAIL, faceted_finishes=FACETED, keep=keep)
        info = info or about
        piece = tags.setdefault(tag, len(tags) + 1) if tag else 0
        made += [(part, ob, piece) for part, ob in some]
    bpy.context.view_layer.update()
    bones = skeleton(look, info)
    graph = bpy.context.evaluated_depsgraph_get()
    groups: dict[str, list] = {"body": [], "face": [], "eyes": [], "glass": []}
    for part, ob, piece in made:
        kind, *rest = ob.name.split(".")[1:]
        points, index, normals = corners(ob.evaluated_get(graph), ob.matrix_world)
        if part is None and kind == "white":    # a wet ball is round all over, whatever its painted rings do
            normals = points[index] - np.array(ob.matrix_world.translation)
            normals /= np.linalg.norm(normals, axis=1, keepdims=True)
        weights = np.zeros((len(points), len(BONES)), "f4")
        if part is None:
            weights[:, BONES.index(f"{'lid' if kind in ('lid', 'lash') else 'eye'}.{rest[0]}")] = 1
        else:
            names, share = bone_weights(points, part.solids, part.softness)
            for k, bone in enumerate(names):
                weights[:, BONES.index(bone)] = share[:, k]
            if part.name == "head":     # the face is bone; only the throat bends
                local = (points - info["head_origin"]) / info["head_scale"]
                firm = np.clip((local[:, 2] + 0.115 - 0.35 * local[:, 1]) / 0.03, 0, 1)[:, None]
                rigid = np.zeros_like(weights)
                rigid[:, BONES.index("head")] = 1
                weights = weights * (1 - firm) + rigid * firm
        order = np.argsort(-weights, axis=1)[:, :4]
        top = np.take_along_axis(weights, order, 1)
        top /= top.sum(1, keepdims=True)
        quant = np.floor(top * 255 + 0.5).astype("i4")
        quant[:, 0] += 255 - quant.sum(1)
        finish = part.finish if part is not None else {"lid": look.colours.get("lid", "skin"), "lash": "hair", "glint": "glint", "spark": "glint"}.get(kind, "eye")
        colour = np.tile(np.array(ob.data.materials[0].diffuse_color)[:3], (len(points), 1))
        if part is not None and part.paint is not None:
            colour = part.paint((points - info["head_origin"]) / info["head_scale"])
        elif "paint" in ob.data:
            # A solidified lid has a second skin in the same order as the first.
            given = np.array(ob.data["paint"]).reshape(-1, 3)
            colour = np.resize(given, (len(points), 3))
        group = "glass" if finish == "glass" else "face" if kind in FACE else "eyes" if kind in ("white", "glint", "spark") else "body"
        n = len(index)
        tint = TINT.get(part.colour if part is not None else "skin" if kind == "lid" else "", 0) if name in TINTED else 0
        rough, metal = FINISH[finish]
        groups[group].append(dict(p=points[index], n=normals, c=colour[index], f=np.tile((rough, metal), (n, 1)), t=np.tile((tint, piece), (n, 1)), o=np.full((n, 1), FACE.index(kind) if kind in FACE else 0),
                                  j=order[index], w=quant[index]))

    glb = Glb()
    nodes = {}
    for bone in BONES:
        parent = PARENT.get(bone)
        offset = bones[bone] - (bones[parent] if parent else 0)
        nodes[bone] = glb.node(name=bone.replace(".", "_"), translation=yup(offset).tolist())
        if parent:
            glb.json["nodes"][nodes[parent]].setdefault("children", []).append(nodes[bone])
    inverse = np.tile(np.eye(4, dtype="f4"), (len(BONES), 1, 1))
    inverse[:, 3, :3] = -yup(np.array([bones[b] for b in BONES]))
    glb.json["skins"] = [{"joints": [nodes[b] for b in BONES], "skeleton": nodes["root"],
                          "inverseBindMatrices": glb.add(inverse.reshape(-1, 16).astype("f4"))}]
    glb.json["materials"] = [{"name": "cast", "pbrMetallicRoughness": {"metallicFactor": 0, "roughnessFactor": 0.8}},
                             {"name": "glass", "alphaMode": "BLEND", "pbrMetallicRoughness": {"baseColorFactor": [1, 1, 1, 0.12], "metallicFactor": 0, "roughnessFactor": 0.06}}]
    scene = [nodes["root"]]
    count = 0
    for group, pieces in groups.items():
        if not pieces:
            continue
        a = {k: np.concatenate([piece[k] for piece in pieces]) for k in pieces[0]}
        first, index = weld([a["p"], a["n"] * 0.01, a["c"], a["f"], a["j"], a["w"] / 255, a["o"], a["t"]])
        a = {k: x[first] for k, x in a.items()}
        count += len(index) // 3
        primitive = {"attributes": {
            "POSITION": glb.add(yup(a["p"]).astype("f4"), 34962, True), "NORMAL": glb.add(np.pad(np.round(yup(a["n"]) * 127), ((0, 0), (0, 1))).astype("i1"), 34962, normalised=True, width=3),
            "COLOR_0": glb.add(np.pad(np.round(np.clip(a["c"], 0, 1) * 65535), ((0, 0), (0, 1)), constant_values=65535).astype("u2"), 34962, normalised=True),
            "TEXCOORD_0": glb.add(np.pad(np.round(a["f"] * 255), ((0, 0), (0, 2))).astype("u1"), 34962, normalised=True, width=2),
            "JOINTS_0": glb.add(a["j"].astype("u1"), 34962), "WEIGHTS_0": glb.add(a["w"].astype("u1"), 34962, normalised=True)},
            "indices": glb.add(index.astype("u2") if len(first) < 65535 else index, 34963), "material": 1 if group == "glass" else 0}
        if name in TINTED:
            primitive["attributes"]["TEXCOORD_1"] = glb.add(np.pad(a["t"].astype("u1"), ((0, 0), (0, 2))), 34962, width=2)
        mesh = {"name": group, "primitives": [primitive]}
        if group == "face":
            local = (a["p"] - info["head_origin"]) / info["head_scale"]
            kinds, triangles = a["o"][:, 0].astype(int), index.reshape(-1, 3)
            still = facing(a["p"], triangles)
            primitive["targets"] = []
            for e in EXPRESSIONS:
                move = np.zeros_like(local)
                for i, kind in enumerate(FACE):
                    if (kinds == i).any():
                        move[kinds == i] = expression(e, kind, local[kinds == i], look, info["mouth"])
                move *= info["head_scale"]
                turn = facing(a["p"] + move, triangles) - still
                primitive["targets"].append({"POSITION": glb.sparse(yup(move).astype("f4"), True), "NORMAL": glb.sparse(yup(turn).astype("f4"))})
            mesh["extras"], mesh["weights"] = {"targetNames": list(EXPRESSIONS)}, [0.0] * len(EXPRESSIONS)
        glb.json["meshes"].append(mesh)
        scene.append(glb.node(name=f"{name}_{group}", mesh=len(glb.json["meshes"]) - 1, skin=0))
    glb.json["nodes"][nodes["root"]]["extras"] = {
        "handFrames": {s: yup(hand_frame(s)).round(6).tolist() for s in "lr"}, "lidShut": look.lid, "handScale": look.hand, **({"pieces": tags} if tags else {})}
    glb.json["scenes"][0]["nodes"] = scene
    size = glb.save(os.path.join(folder, f"{name}.glb"))
    print(f"OK {name}: {count} triangles, {size // 1024} KB")


folder = os.environ["RIVER_OUT"]
os.makedirs(folder, exist_ok=True)
for person_name in os.environ.get("RIVER_CAST", ",".join(CAST)).split(","):
    export(person_name, folder)
