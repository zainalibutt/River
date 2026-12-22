// pack.mjs <file.glb>...: packs built characters for the web, in place. Nothing is thrown away: the same
// triangles in the same order, with the face shapes held to a fiftieth of a millimetre.
import fs from 'node:fs'
import { MeshoptEncoder } from 'meshoptimizer'

await MeshoptEncoder.ready
const TYPES = {
  5120: Int8Array,
  5121: Uint8Array,
  5122: Int16Array,
  5123: Uint16Array,
  5125: Uint32Array,
  5126: Float32Array,
} // prettier-ignore
const PARTS = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

for (const path of process.argv.slice(2)) {
  const file = fs.readFileSync(path)
  const said = file.readUInt32LE(12)
  const gltf = JSON.parse(file.subarray(20, 20 + said).toString('utf8'))
  if (gltf.extensionsUsed?.includes('EXT_meshopt_compression')) continue
  const bin = file.subarray(20 + said + 8)

  /** An accessor's numbers, close together, whatever it was stored in. */
  const read = (accessor) => {
    const [Kind, parts] = [TYPES[accessor.componentType], PARTS[accessor.type]]
    if (accessor.bufferView === undefined) {
      // Noughts but for a few rows, which are listed.
      const { count, indices: which, values } = accessor.sparse
      const rows = read({ ...which, count, type: 'SCALAR' })
      const kept = read({
        ...values,
        count,
        type: accessor.type,
        componentType: accessor.componentType,
      }) // prettier-ignore
      const out = new Kind(accessor.count * parts)
      for (const [n, row] of rows.entries())
        out.set(kept.subarray(n * parts, (n + 1) * parts), row * parts)
      return out
    }
    if (accessor.sparse) throw new Error('rows changed on top of others: not met yet')
    const view = gltf.bufferViews[accessor.bufferView]
    const stride = view.byteStride ?? parts * Kind.BYTES_PER_ELEMENT
    const out = new Kind(accessor.count * parts)
    const from = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0)
    for (let i = 0; i < accessor.count; i++) {
      const at = bin.subarray(from + i * stride, from + i * stride + parts * Kind.BYTES_PER_ELEMENT)
      out.set(new Kind(Uint8Array.from(at).buffer), i * parts)
    }
    return out
  }
  const morphs = new Map()
  const [attributes, indices] = [new Set(), new Set()]
  for (const mesh of gltf.meshes)
    for (const part of mesh.primitives) {
      for (const i of Object.values(part.attributes)) attributes.add(i)
      if (part.indices !== undefined) indices.add(part.indices)
      for (const target of part.targets ?? [])
        for (const [name, i] of Object.entries(target)) morphs.set(i, name)
    }

  const chunks = []
  const views = []
  let [packed, whole] = [0, 0]
  const add = (bytes) => {
    const at = packed
    chunks.push(bytes, new Uint8Array((4 - (bytes.length % 4)) % 4))
    packed += bytes.length + ((4 - (bytes.length % 4)) % 4)
    return at
  }
  gltf.accessors.forEach((accessor, i) => {
    if (accessor.bufferView === undefined && accessor.sparse === undefined) return // all noughts, already free
    let data = read(accessor)
    const parts = PARTS[accessor.type]
    const small = data.every((value) => Math.abs(value) <= 1)
    if (morphs.has(i) && accessor.componentType === 5126 && small) {
      // A change of direction gets the same small numbers the directions themselves are kept in.
      const coarse = morphs.get(i) === 'NORMAL'
      const top = coarse ? 127 : 32767
      data = (coarse ? Int8Array : Int16Array).from(data, (value) => Math.round(value * top))
      accessor.componentType = coarse ? 5120 : 5122
      accessor.normalized = true
      if (accessor.min) {
        const column = (k) => data.filter((_, n) => n % parts === k)
        accessor.min = accessor.min.map((_, k) => column(k).reduce((a, b) => Math.min(a, b)))
        accessor.max = accessor.max.map((_, k) => column(k).reduce((a, b) => Math.max(a, b)))
      }
    }
    accessor.bufferView = views.length
    delete accessor.byteOffset
    delete accessor.sparse
    const size = data.BYTES_PER_ELEMENT
    if (!attributes.has(i) && !indices.has(i) && !morphs.has(i)) {
      const bytes = new Uint8Array(data.buffer)
      views.push({ buffer: 0, byteOffset: add(bytes), byteLength: bytes.length })
      return
    }
    // The codec takes whole words, so a short row is given a tail.
    const stride = indices.has(i) ? size : Math.ceil((parts * size) / 4) * 4
    const row = new Uint8Array(accessor.count * stride)
    const bytes = new Uint8Array(data.buffer)
    for (let n = 0; n < accessor.count; n++)
      row.set(bytes.subarray(n * parts * size, (n + 1) * parts * size), n * stride)
    const mode = indices.has(i) ? 'TRIANGLES' : 'ATTRIBUTES'
    const made = MeshoptEncoder.encodeGltfBuffer(row, accessor.count, stride, mode)
    views.push({
      buffer: 1,
      byteOffset: whole,
      byteLength: row.length,
      ...(mode === 'ATTRIBUTES' ? { byteStride: stride, target: 34962 } : { target: 34963 }),
      extensions: {
        EXT_meshopt_compression: {
          buffer: 0,
          byteOffset: add(made),
          byteLength: made.length,
          byteStride: stride,
          count: accessor.count,
          mode,
        }, // prettier-ignore
      },
    })
    whole += Math.ceil(row.length / 4) * 4
  })
  gltf.bufferViews = views
  gltf.buffers = [
    { byteLength: packed },
    { byteLength: whole, extensions: { EXT_meshopt_compression: { fallback: true } } },
  ]
  for (const key of ['extensionsUsed', 'extensionsRequired'])
    gltf[key] = [
      ...new Set([...(gltf[key] ?? []), 'KHR_mesh_quantization', 'EXT_meshopt_compression']),
    ] // prettier-ignore

  let text = JSON.stringify(gltf)
  text += ' '.repeat((4 - (Buffer.byteLength(text) % 4)) % 4)
  const head = Buffer.alloc(20)
  const long = Buffer.byteLength(text)
  head.write('glTF', 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(20 + long + 8 + packed, 8)
  head.writeUInt32LE(long, 12)
  head.write('JSON', 16)
  const next = Buffer.alloc(8)
  next.writeUInt32LE(packed, 0)
  next.write('BIN\0', 4)
  fs.writeFileSync(path, Buffer.concat([head, Buffer.from(text), next, ...chunks]))
  console.log(
    `${path.split(/[\\/]/).pop()} ${(file.length / 1024) | 0} KB to ${(fs.statSync(path).size / 1024) | 0} KB`,
  ) // prettier-ignore
}
