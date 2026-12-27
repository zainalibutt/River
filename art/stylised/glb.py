"""A small glTF binary writer for skinned, vertex-coloured characters.

Written out by hand rather than through Blender's exporter for two reasons: every joint
keeps an identity rest rotation, so runtime poses are plain rotations in the character's
own axes; and the file is a pure function of the arrays, with no paths or tool metadata.
"""

from __future__ import annotations

import json
import struct

import numpy as np

KIND = {np.dtype("f4"): 5126, np.dtype("u4"): 5125, np.dtype("u2"): 5123, np.dtype("u1"): 5121, np.dtype("i1"): 5120}
SHAPE = {1: "SCALAR", 2: "VEC2", 3: "VEC3", 4: "VEC4", 16: "MAT4"}


def yup(p: np.ndarray) -> np.ndarray:
    """Blender's Z-up to glTF's Y-up. A sitter facing -Y comes out facing +Z."""
    p = np.asarray(p, float)
    return np.stack([p[..., 0], p[..., 2], -p[..., 1]], axis=-1)


class Glb:
    def __init__(self):
        self.blob = bytearray()
        self.json = {"asset": {"version": "2.0"}, "scene": 0, "scenes": [{"nodes": []}], "nodes": [], "meshes": [],
                     "materials": [], "accessors": [], "bufferViews": [], "buffers": [{}],
                     "extensionsUsed": ["KHR_mesh_quantization"], "extensionsRequired": ["KHR_mesh_quantization"]}

    def add(self, array: np.ndarray, target: int | None = None, bounds=False, normalised=False, width: int | None = None) -> int:
        """`width` is how many of the columns are meant; the rest are there to keep rows on four bytes."""
        array = np.ascontiguousarray(array)
        while len(self.blob) % 4:
            self.blob.append(0)
        view = {"buffer": 0, "byteOffset": len(self.blob), "byteLength": array.nbytes}
        if target:
            view["target"] = target
        self.blob += array.tobytes()
        self.json["bufferViews"].append(view)
        if width is not None and width != array.shape[1]:
            view["byteStride"] = array.shape[1] * array.itemsize
        width = width or (1 if array.ndim == 1 else array.shape[1])
        accessor = {"bufferView": len(self.json["bufferViews"]) - 1, "componentType": KIND[array.dtype], "count": len(array), "type": SHAPE[width]}
        if normalised:
            accessor["normalized"] = True
        if bounds:
            accessor["min"], accessor["max"] = array.min(0).tolist(), array.max(0).tolist()
        self.json["accessors"].append(accessor)
        return len(self.json["accessors"]) - 1

    def sparse(self, array: np.ndarray, bounds=False) -> int:
        """Only the rows that are not nothing: most of a face is still while the rest of it smiles."""
        at = np.flatnonzero(np.abs(array).max(1) > 2e-5)
        accessor = {"componentType": KIND[array.dtype], "count": len(array), "type": SHAPE[array.shape[1]]}
        if len(at):
            views = []
            for data in (at.astype("u4"), array[at]):
                self.add(data)
                self.json["accessors"].pop()
                views.append(len(self.json["bufferViews"]) - 1)
            accessor["sparse"] = {"count": len(at), "indices": {"bufferView": views[0], "componentType": 5125}, "values": {"bufferView": views[1]}}
        if bounds:
            low, high = (array[at].min(0), array[at].max(0)) if len(at) else (np.zeros(3), np.zeros(3))
            accessor["min"], accessor["max"] = np.minimum(low, 0).tolist(), np.maximum(high, 0).tolist()
        self.json["accessors"].append(accessor)
        return len(self.json["accessors"]) - 1

    def node(self, **fields) -> int:
        self.json["nodes"].append(fields)
        return len(self.json["nodes"]) - 1

    def save(self, path: str) -> int:
        while len(self.blob) % 4:
            self.blob.append(0)
        self.json["buffers"][0]["byteLength"] = len(self.blob)
        head = json.dumps(self.json, separators=(",", ":"), sort_keys=True).encode()
        head += b" " * (-len(head) % 4)
        size = 12 + 8 + len(head) + 8 + len(self.blob)
        with open(path, "wb") as f:
            f.write(struct.pack("<4sII", b"glTF", 2, size))
            f.write(struct.pack("<I4s", len(head), b"JSON") + head)
            f.write(struct.pack("<I4s", len(self.blob), b"BIN\0") + self.blob)
        return size


def weld(columns: list[np.ndarray]) -> tuple[np.ndarray, np.ndarray]:
    """Which corners are the same vertex: first occurrence of each, and the index to it."""
    key = np.ascontiguousarray(np.round(np.concatenate([c.reshape(len(c), -1) for c in columns], 1), 5).astype("f4") + 0.0)
    _, first, index = np.unique(key.view([("", key.dtype)] * key.shape[1]).ravel(), return_index=True, return_inverse=True)
    return first, index.ravel().astype("u4")
