// ironpack.mjs <in.glb> <out.glb>: packs the engine for the web. Triangles are put in an order that packs
// small, normals are kept as two numbers, and everything else is as it was written.
import fs from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'

await MeshoptEncoder.ready
const [from, to] = process.argv.slice(2)
const file = fs.readFileSync(from)
const said = file.readUInt32LE(12)
const gltf = JSON.parse(file.subarray(20, 20 + said).toString('utf8'))
const bin = file.subarray(28 + said)

const chunks = []
const views = []
let [packed, whole] = [0, 0]
const add = (accessor, made, count, stride, mode, filter) => {
  accessor.bufferView = views.length
  delete accessor.byteOffset
  const compression = {
    buffer: 0,
    byteOffset: packed,
    byteLength: made.length,
    byteStride: stride,
    count,
    mode,
  }
  if (filter) compression.filter = filter
  views.push({
    buffer: 1,
    byteOffset: whole,
    byteLength: count * stride,
    ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }),
    extensions: { EXT_meshopt_compression: compression },
  })
  const tail = (4 - (made.length % 4)) % 4
  chunks.push(made, new Uint8Array(tail))
  packed += made.length + tail
  whole += Math.ceil((count * stride) / 4) * 4
}
const rows = (accessor, stride) => {
  const at = gltf.bufferViews[accessor.bufferView].byteOffset
  return Uint8Array.from(bin.subarray(at, at + accessor.count * stride))
}

for (const { primitives } of gltf.meshes)
  for (const part of primitives) {
    const indices = gltf.accessors[part.indices]
    const order = new Uint32Array(rows(indices, 4).buffer)
    const [remap, count] = MeshoptEncoder.reorderMesh(order, true, true)
    add(
      indices,
      MeshoptEncoder.encodeGltfBuffer(new Uint8Array(order.buffer), order.length, 4, 'TRIANGLES'),
      order.length,
      4,
      'TRIANGLES',
    )
    for (const [name, i] of Object.entries(part.attributes)) {
      const accessor = gltf.accessors[i]
      const stride = { POSITION: 12, NORMAL: 8, COLOR_0: 8, TEXCOORD_0: 8 }[name]
      const old = rows(accessor, stride)
      let row = new Uint8Array(count * stride)
      for (let n = 0; n < accessor.count; n++)
        if (remap[n] !== 0xffffffff)
          row.set(old.subarray(n * stride, (n + 1) * stride), remap[n] * stride)
      accessor.count = count
      let filter
      if (name === 'NORMAL') {
        const real = Float32Array.from(new Int16Array(row.buffer), (value) => value / 32767)
        row = MeshoptEncoder.encodeFilterOct(real, count, 8, 10)
        filter = 'OCTAHEDRAL'
      }
      add(
        accessor,
        MeshoptEncoder.encodeGltfBuffer(row, count, stride, 'ATTRIBUTES'),
        count,
        stride,
        'ATTRIBUTES',
        filter,
      )
    }
  }
gltf.bufferViews = views
gltf.buffers = [
  { byteLength: packed },
  { byteLength: whole, extensions: { EXT_meshopt_compression: { fallback: true } } },
]
gltf.extensionsUsed = gltf.extensionsRequired = ['KHR_mesh_quantization', 'EXT_meshopt_compression']

let text = JSON.stringify(gltf)
text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4)
const long = Buffer.byteLength(text)
const head = Buffer.alloc(20)
head.write('glTF', 0)
head.writeUInt32LE(2, 4)
head.writeUInt32LE(28 + long + packed, 8)
head.writeUInt32LE(long, 12)
head.write('JSON', 16)
const next = Buffer.alloc(8)
next.writeUInt32LE(packed, 0)
next.write('BIN\0', 4)
fs.writeFileSync(to, Buffer.concat([head, Buffer.from(text), next, ...chunks]))
console.log(`${(file.length / 1e6).toFixed(1)} MB to ${(fs.statSync(to).size / 1e6).toFixed(2)} MB`)
