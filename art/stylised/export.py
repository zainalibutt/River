"""The cast as game assets: one skeleton, one body mesh, one face mesh with expressions.

RIVER_CAST=a,b RIVER_OUT=dir blender -b -P export.py
"""

from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import bpy
import numpy as np

from build import FINISH, build_person, linear
from cast import CAST
from field import bone_weights
from glb import Glb, weld, yup
from person import EYE, hand_chain, hand_frame, v

# Smooth skin against faceted cloth and hair is the house style: flesh moves, tailoring is cut.
FACETED = {"cloth", "hair", "satin", "leather"}
CLOTH_DETAIL = 0.36

PARENT = {"pelvis": "root", "spine": "pelvis", "chest": "spine", "neck": "chest", "head": "neck"}
for s in "lr":
    PARENT |= {f"clavicle.{s}": "chest", f"upperarm.{s}": f"clavicle.{s}", f"forearm.{s}": f"upperarm.{s}", f"hand.{s}": f"forearm.{s}",
               f"thigh.{s}": "pelvis", f"shin.{s}": f"thigh.{s}", f"foot.{s}": f"shin.{s}", f"eye.{s}": "head", f"lid.{s}": "head"}
    for finger in ("thumb", "index", "middle", "ring", "pinky"):
        PARENT |= {f"{finger}1.{s}": f"hand.{s}", f"{finger}2.{s}": f"{finger}1.{s}", f"{finger}3.{s}": f"{finger}2.{s}"}
BONES = ["root", *PARENT]
EXPRESSIONS = ("smileL", "smileR", "frown", "tight", "browUpL", "browUpR", "furrow")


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


def expression(name: str, p: np.ndarray, look) -> np.ndarray:
    """How far each point of the face moves, in the head's own space at life size."""

    def near(centre, radius):
        d = p - np.array(centre)
        return np.exp(-np.einsum("...i,...i->...", d, d) / (radius * radius))[:, None]

    z = -0.0635 * look.face_long
    out = np.zeros_like(p)
    for side, x in (("L", 1), ("R", -1)):
        corner, cheek = (x * 0.0265 * look.mouth, -0.086, z), (x * 0.043, -0.062, -0.022)
        inner, middle = (x * 0.014, -0.092, 0.029), (x * 0.034, -0.086, 0.034)
        if name == f"smile{side}":
            out += near(corner, 0.017) * v(x * 0.0045, 0.0025, 0.0082) + near(cheek, 0.022) * v(x * 0.0015, -0.0015, 0.0035)
        elif name == "frown":
            out += near(corner, 0.015) * v(x * -0.0005, 0.0005, -0.0066)
        elif name == f"browUp{side}":
            out += near(middle, 0.022) * v(0, 0.001, 0.0085)
        elif name == "furrow":
            out += near(inner, 0.015) * v(x * -0.0032, -0.0012, -0.0052)
    if name == "tight":
        out[:, 2] = -(p[:, 2] - z) * 0.5 * near((0, -0.088, z), 0.024)[:, 0] * (np.abs(p[:, 2] - z) < 0.012)
    return out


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


def export(name: str, folder: str) -> None:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    look = CAST[name]
    _, info, made = build_person(look, faceted=False, cloth_detail=CLOTH_DETAIL, faceted_finishes=FACETED)
    bpy.context.view_layer.update()
    bones = skeleton(look, info)
    graph = bpy.context.evaluated_depsgraph_get()
    groups: dict[str, list] = {"body": [], "face": [], "glass": []}
    for part, ob in made:
        kind, *rest = ob.name.split(".")[1:]
        points, index, normals = corners(ob.evaluated_get(graph), ob.matrix_world)
        weights = np.zeros((len(points), len(BONES)), "f4")
        if part is None:
            weights[:, BONES.index(f"{'lid' if kind == 'lid' else 'eye'}.{rest[0]}")] = 1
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
        finish = part.finish if part is not None else ("skin" if kind == "lid" else "eye")
        colour = np.array(ob.data.materials[0].diffuse_color)[:3]
        group = "glass" if finish == "glass" else "face" if kind in ("head", "lips", "brows", "beard") else "body"
        n = len(index)
        rough, metal = FINISH[finish]
        groups[group].append(dict(p=points[index], n=normals, c=np.tile(colour, (n, 1)), f=np.tile((rough, metal), (n, 1)),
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
        first, index = weld([a["p"], a["n"] * 0.01, a["c"], a["f"], a["j"], a["w"] / 255])
        a = {k: x[first] for k, x in a.items()}
        count += len(index) // 3
        primitive = {"attributes": {
            "POSITION": glb.add(yup(a["p"]).astype("f4"), 34962, True), "NORMAL": glb.add(yup(a["n"]).astype("f4"), 34962),
            "COLOR_0": glb.add(a["c"].astype("f4"), 34962),
            "TEXCOORD_0": glb.add(a["f"].astype("f4"), 34962),
            "JOINTS_0": glb.add(a["j"].astype("u1"), 34962), "WEIGHTS_0": glb.add(a["w"].astype("u1"), 34962, normalised=True)},
            "indices": glb.add(index.astype("u2") if len(first) < 65535 else index, 34963), "material": 1 if group == "glass" else 0}
        mesh = {"name": group, "primitives": [primitive]}
        if group == "face":
            local = (a["p"] - info["head_origin"]) / info["head_scale"]
            primitive["targets"] = [{"POSITION": glb.add(yup(expression(e, local, look) * info["head_scale"]).astype("f4"), 34962, True)} for e in EXPRESSIONS]
            mesh["extras"], mesh["weights"] = {"targetNames": list(EXPRESSIONS)}, [0.0] * len(EXPRESSIONS)
        glb.json["meshes"].append(mesh)
        scene.append(glb.node(name=f"{name}_{group}", mesh=len(glb.json["meshes"]) - 1, skin=0))
    glb.json["nodes"][nodes["root"]]["extras"] = {
        "handFrames": {s: yup(hand_frame(s)).round(6).tolist() for s in "lr"}, "lidShut": look.lid, "handScale": look.hand}
    glb.json["scenes"][0]["nodes"] = scene
    size = glb.save(os.path.join(folder, f"{name}.glb"))
    print(f"OK {name}: {count} triangles, {size // 1024} KB")


folder = os.environ["RIVER_OUT"]
os.makedirs(folder, exist_ok=True)
for person_name in os.environ.get("RIVER_CAST", ",".join(CAST)).split(","):
    export(person_name, folder)
