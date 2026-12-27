/**
 * What is put on over the clothes: hats, pins, a folded square, things for the ears, spare spectacles, a
 * chain for a monocle, and the ways a headscarf can fall. All of it is made here, in the space the body
 * was made in, and then hung on the bone it goes about with.
 */

import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clothOf, joints, ours } from './fitting-cloth'
import type { Wardrobe } from './wardrobe'

const GOLD = '#c9973f'
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** Flat-sided, one colour, and with the finish the cast's own surface reads off every corner. */
export function facet(geometry: THREE.BufferGeometry, hex: string, rough = 0.86, metal = 0) {
  const made = geometry.index === null ? geometry : geometry.toNonIndexed()
  for (const name of Object.keys(made.attributes))
    if (name !== 'position') made.deleteAttribute(name)
  made.computeVertexNormals()
  const count = made.getAttribute('position').count
  const { r, g, b } = new THREE.Color(hex)
  const [colour, finish] = [new Float32Array(count * 3), new Float32Array(count * 2)]
  for (let i = 0; i < count; i++) {
    colour.set([r, g, b], i * 3)
    finish.set([rough, metal], i * 2)
  }
  made.setAttribute('color', new THREE.BufferAttribute(colour, 3))
  made.setAttribute('finish', new THREE.BufferAttribute(finish, 2))
  return made
}
const gilt = (geometry: THREE.BufferGeometry) => facet(geometry, GOLD, 0.28, 1)

/** A wire through some points, no thicker than it has to be. */
const wire = (points: readonly THREE.Vector3[], thick: number, along = 14, closed = false) =>
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3([...points], closed), along, thick, 5, closed)

/** Where a hat sits: the height of its brim, how far back its middle is, and half its width and length inside. */
const SITS = { y: 1.334, z: 0.024, wide: 0.103, long: 0.121 }
/** How far it is set over to one side. */
const RAKE = 0.075

type Hat = Wardrobe['hat']
/** The outline of each from the inside of the band to the crown, in widths of the head and metres up. */
const CROWNS: Record<
  Exclude<Hat, 'none'>,
  { up: readonly (readonly [number, number])[]; brim: number; curl: number; band: number }
> = {
  homburg: { up: [[1.0, 0], [0.99, 0.04], [0.95, 0.075], [0.86, 0.1], [0.6, 0.112], [0, 0.112]], brim: 1.4, curl: 0.017, band: 0.026 }, // biome-ignore format: an outline
  topper: { up: [[1.0, 0], [0.96, 0.045], [0.955, 0.09], [1.0, 0.15], [1.02, 0.158], [0, 0.16]], brim: 1.36, curl: 0.022, band: 0.03 }, // biome-ignore format: an outline
  bowler: { up: [[1.0, 0], [1.01, 0.03], [0.97, 0.062], [0.84, 0.092], [0.58, 0.112], [0.28, 0.12], [0, 0.121]], brim: 1.3, curl: 0.02, band: 0.021 }, // biome-ignore format: an outline
  pillbox: { up: [[1.0, 0], [1.02, 0.02], [1.0, 0.044], [0.9, 0.05], [0, 0.052]], brim: 0, curl: 0, band: 0.013 }, // biome-ignore format: an outline
}
const ROUND = 24

function hatOf(kind: Exclude<Hat, 'none'>, cloth: string, silk: string): THREE.BufferGeometry {
  const { up, brim, curl, band } = CROWNS[kind]
  const small = kind === 'pillbox'
  const [wide, long] = small ? [0.074, 0.08] : [SITS.wide, SITS.long]
  const felt = kind === 'topper' ? '#121114' : cloth
  const rough = kind === 'topper' ? 0.3 : 0.9
  const crown = new THREE.LatheGeometry(
    up.map(([r, y]) => new THREE.Vector2(Math.max(1e-4, r), y)),
    ROUND,
  )
  if (kind === 'homburg') {
    // The crease along the top, and the two dents a hand leaves at the front of it.
    const at = crown.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)]
      const high = THREE.MathUtils.smoothstep(y, 0.05, 0.105)
      const dent = high * THREE.MathUtils.smoothstep(z, 0.1, 0.8) * Math.min(1, Math.abs(x) * 2.2)
      at.setXYZ(i, x * (1 - 0.24 * dent), y - 0.03 * high * Math.exp(-((x / 0.34) ** 2)), z)
    }
  }
  const parts = [facet(crown, felt, rough)]
  if (brim > 0) {
    // Two faces and an edge, turned up at the sides and dipped before and behind.
    const edge = new THREE.LatheGeometry(
      [[0.97, -0.004], [1.1, -0.006], [brim - 0.03, -0.004], [brim, 0.005], [brim - 0.04, 0.001], [1.12, 0], [0.97, 0.002]] // biome-ignore format: an outline
        .map(([r = 0, y = 0]) => new THREE.Vector2(r, y)),
      ROUND * 2,
    )
    const at = edge.getAttribute('position')
    for (let i = 0; i < at.count; i++) {
      const [x, z] = [at.getX(i), at.getZ(i)]
      const out = THREE.MathUtils.smoothstep(Math.hypot(x, z), 1, brim)
      const side = (x / Math.max(1e-6, Math.hypot(x, z))) ** 2
      at.setY(i, at.getY(i) + curl * out * (side * 1.35 - 0.35))
    }
    parts.push(facet(edge, felt, rough))
    parts.push(facet(new THREE.CylinderGeometry(1.0, 1.022, band, ROUND, 1, true).translate(0, band / 2 + 0.003, 0), silk, 0.45)) // biome-ignore format: one thing
  } else parts.push(facet(new THREE.CylinderGeometry(1.035, 1.03, band, ROUND, 1, true).translate(0, band / 2, 0), silk, 0.45)) // biome-ignore format: one thing
  const made = mergeGeometries(parts) as THREE.BufferGeometry
  made.scale(wide, 1, long)
  const extra: THREE.BufferGeometry[] = []
  // The band is tied at the left, flat; the little hat has a feather instead, which is most of it.
  if (small) {
    extra.push(facet(plume(0.115, 0.017).rotateX(-0.75).rotateZ(-0.5).translate(0.068, 0.022, -0.012), silk, 0.7)) // biome-ignore format: one thing
    extra.push(gilt(new THREE.OctahedronGeometry(0.008).translate(0.073, 0.02, 0.0)))
  } else
    for (const way of [-1, 1])
      extra.push(facet(new THREE.BoxGeometry(0.006, band * 0.86, 0.022).rotateX(way * 0.12).translate(wide * 1.02, band / 2 + 0.003, way * 0.012), silk, 0.45)) // biome-ignore format: one thing
  const all = mergeGeometries([made, ...extra]) as THREE.BufferGeometry
  if (small) all.rotateX(-0.12).rotateZ(-0.2).translate(0.018, 1.392, 0.03)
  else all.rotateX(0.035).rotateZ(-RAKE).translate(0, SITS.y, SITS.z)
  all.computeVertexNormals()
  return all
}

/** What of the hair a hat leaves no room for, or null for a bare head. */
export function hatHides(hat: Hat): ((x: number, y: number, z: number) => boolean) | null {
  if (hat === 'none') return null
  if (hat === 'pillbox')
    return (x, y, z) => y > 1.402 - x * 0.2 && Math.hypot(x - 0.018, z - 0.03) < 0.078
  return (x, y, z) => y > SITS.y + 0.001 - x * RAKE - (z - SITS.z) * 0.035
}

/** A feather: a quill, and a vane either side of it. */
function plume(long: number, wide: number): THREE.BufferGeometry {
  const points: number[] = []
  const steps = 7
  const spine = (k: number) => V(0, long * k, -0.35 * long * k * k)
  const out = (k: number) => wide * Math.sin(Math.PI * Math.min(1, k * 0.9 + 0.1)) ** 0.7
  for (let i = 0; i < steps; i++)
    for (const side of [-1, 1]) {
      const [a, b] = [spine(i / steps), spine((i + 1) / steps)]
      const [c, d] = [a.clone(), b.clone()]
      c.x += side * out(i / steps)
      d.x += side * out((i + 1) / steps)
      c.y -= 0.006
      d.y -= 0.006
      c.z -= 0.003
      d.z -= 0.003
      for (const p of [a, c, b, b, c, d, a, b, c, b, d, c]) points.push(p.x, p.y, p.z)
    }
  return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(points, 3)) // biome-ignore format: one thing
}

/** Something small for a lapel, facing forward, with its middle at nothing. */
function pinOf(kind: Wardrobe['pin'], silk: string): THREE.BufferGeometry[] {
  switch (kind) {
    case 'star': {
      const star = new THREE.Shape()
      for (let i = 0; i < 16; i++) {
        const r = i % 2 === 1 ? 0.0052 : i % 4 === 0 ? 0.0165 : 0.011
        const a = (i / 16) * Math.PI * 2
        star[i === 0 ? 'moveTo' : 'lineTo'](Math.sin(a) * r, Math.cos(a) * r)
      }
      const cut = new THREE.ExtrudeGeometry(star, { depth: 0.002, bevelSize: 0.0012, bevelThickness: 0.0018, bevelSegments: 1 }) // biome-ignore format: one thing
      return [gilt(cut), facet(new THREE.OctahedronGeometry(0.0056).scale(1, 1, 0.7).translate(0, 0, 0.004), silk, 0.18, 0.1)] // biome-ignore format: a pair
    }
    case 'feather':
      return [
        facet(plume(0.062, 0.0105).rotateZ(-0.42), silk, 0.6),
        gilt(wire([V(0, -0.012, 0.002), V(0.012, 0.024, 0.002), V(0.024, 0.05, -0.014)], 0.0012, 6)), // biome-ignore format: one thing
        gilt(new THREE.OctahedronGeometry(0.0055).translate(0, -0.004, 0.003)),
      ]
    case 'pearl':
      return [
        facet(new THREE.IcosahedronGeometry(0.0078, 2).translate(0, 0.006, 0.006), '#efe6da', 0.16),
        gilt(new THREE.TorusGeometry(0.0072, 0.0014, 5, 14).translate(0, 0.006, 0.003)),
        gilt(wire([V(0, 0.004, 0.003), V(-0.005, -0.014, 0.004), V(-0.008, -0.026, 0.002)], 0.0011, 5)), // biome-ignore format: one thing
      ]
    case 'flower': {
      const petals = [0, 1, 2, 3, 4, 5].map(
        (i) =>
        facet(new THREE.IcosahedronGeometry(0.0085, 0).scale(1, 0.62, 0.5).translate(0.0085, 0, 0).rotateY(-0.35).rotateZ((i / 6) * Math.PI * 2), silk), // biome-ignore format: one thing
      )
      return [...petals, facet(new THREE.IcosahedronGeometry(0.0062, 0).translate(0, 0, 0.006), silk)] // biome-ignore format: one thing
    }
    default:
      return []
  }
}

/** A silk square in a breast pocket: folded to points, or pushed in and left. */
function squareOf(kind: Wardrobe['pocket'], silk: string): THREE.BufferGeometry[] {
  if (kind === 'points')
    return [
      [-0.005, 0.0235, 0.2],
      [0.005, 0.0175, -0.16],
    ].map(([x = 0, tall = 0, lean = 0], i) => {
      const point = new THREE.Shape()
      point.moveTo(-0.0145, -0.008)
      point.lineTo(0.0145, -0.008)
      point.lineTo(0, tall)
      return facet(
        new THREE.ExtrudeGeometry(point, { depth: 0.0016, bevelEnabled: false })
          .rotateZ(lean)
          .translate(x, 0, i * 0.0017),
        silk,
        0.7,
      )
    })
  if (kind === 'puff')
    return [
      [-0.008, 0.004, 0.0115],
      [0.0075, 0.003, 0.0105],
      [0, 0.0095, 0.012],
    ].map(
      ([x = 0, y = 0, r = 0]) =>
      facet(new THREE.IcosahedronGeometry(r, 1).scale(1, 0.86, 0.62).translate(x, y, 0.002), silk, 0.55), // biome-ignore format: one thing
    )
  return []
}

/** One earring, hung from nothing at its own middle: the lobe is put there. */
function earringOf(kind: Wardrobe['ears'], silk: string): THREE.BufferGeometry[] {
  switch (kind) {
    case 'studs':
      return [
        facet(new THREE.OctahedronGeometry(0.0062, 0), '#eef0f2', 0.06, 0.25),
        gilt(new THREE.TorusGeometry(0.0058, 0.0012, 5, 10).rotateY(Math.PI / 2)),
      ]
    case 'hoops':
      return [gilt(new THREE.TorusGeometry(0.0175, 0.0018, 6, 26).rotateY(0.5).translate(0, -0.0175, 0))] // biome-ignore format: one thing
    case 'pearls':
      return [
        gilt(new THREE.OctahedronGeometry(0.0036)),
        gilt(wire([V(0, 0, 0), V(0, -0.008, 0.001), V(0, -0.014, 0)], 0.0008, 3)),
        facet(new THREE.IcosahedronGeometry(0.0085, 2).translate(0, -0.021, 0), '#efe6da', 0.16),
      ]
    case 'strands':
      return [
        facet(new THREE.OctahedronGeometry(0.0052), silk, 0.14, 0.1),
        ...[-0.0062, 0, 0.0062].flatMap((z, i) => {
          const long = i === 1 ? 0.052 : 0.038
          return [
            gilt(wire([V(0, -0.002, z * 0.3), V(0, -long * 0.5, z), V(0, -long, z)], 0.0009, 4)),
            facet(new THREE.OctahedronGeometry(0.0042).scale(0.8, 1.5, 0.8).translate(0, -long - 0.004, z), silk, 0.14, 0.1), // biome-ignore format: one thing
          ]
        }),
      ]
    default:
      return []
  }
}

/** Reading glasses for halfway down a nose: two half moons, a bridge, and an arm to each ear. */
const HALF_MOONS = (): THREE.BufferGeometry[] => {
  const [x, y, z, r] = [0.037, 1.238, 0.149, 0.0265]
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const rim = Array.from({ length: 11 }, (_, i) => {
      const a = Math.PI * (1 + i / 10)
      return V(side * x + Math.cos(a) * r, y + Math.sin(a) * r * 0.86, z)
    })
    parts.push(gilt(wire(rim, 0.0015, 18)))
    parts.push(gilt(wire([V(side * x - r, y, z), V(side * x, y + 0.001, z), V(side * x + r, y, z)], 0.0015, 4))) // biome-ignore format: one thing
    parts.push(gilt(wire([V(side * (x + r), y, z), V(side * 0.082, y + 0.004, 0.11), V(side * 0.0935, y + 0.006, 0.022)], 0.0015, 8))) // biome-ignore format: one thing
  }
  parts.push(gilt(wire([V(-0.0105, y, z), V(0, y + 0.007, z + 0.004), V(0.0105, y, z)], 0.0015, 6)))
  return parts
}
const DARK = () =>
  [-1, 1].map(
    (side) =>
    facet(new THREE.CylinderGeometry(0.0285, 0.0285, 0.0014, 20).rotateX(Math.PI / 2).translate(side * 0.038, 1.249, 0.1488), '#120c10', 0.08, 0.35), // biome-ignore format: one thing
  )

/** How far out the clothes come in each direction and at each height above the waist, about the spine. */
function outline(mesh: THREE.SkinnedMesh): (angle: number, y: number) => number {
  const [TURNS, ROWS, LOW, STEP] = [72, 20, 0.7, 0.018]
  const out = new Float32Array(TURNS * ROWS)
  const at = mesh.geometry.getAttribute('position')
  const [index, weight] = [
    mesh.geometry.getAttribute('skinIndex'),
    mesh.geometry.getAttribute('skinWeight'),
  ]
  // An arm lies out over the table in the pose they are made in, and is not part of a chest.
  const limb = mesh.skeleton.bones.map((bone) =>
    /arm|hand|thumb|index|middle|ring|pinky/.test(bone.name),
  )
  const onArm = (v: number) => {
    let share = 0
    for (let k = 0; k < 4; k++)
      if (limb[index.getComponent(v, k)] === true) share += weight.getComponent(v, k)
    return share > 0.6
  }
  const worn = (mesh.userData.worn ?? []) as readonly number[]
  const [a, b, c, p] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
  for (let i = 0; i < worn.length; i += 3) {
    const corners = [worn[i] ?? 0, worn[i + 1] ?? 0, worn[i + 2] ?? 0]
    if (corners.every(onArm)) continue
    ;[a, b, c].forEach((v, k) => {
      v.fromBufferAttribute(at as THREE.BufferAttribute, corners[k] ?? 0)
    })
    if (Math.max(a.y, b.y, c.y) < LOW || Math.min(a.y, b.y, c.y) > LOW + ROWS * STEP) continue
    for (let s = 0; s <= 8; s++)
      for (let t = 0; t <= 8 - s; t++) {
        p.copy(a).multiplyScalar(1 - (s + t) / 8)
        p.addScaledVector(b, s / 8).addScaledVector(c, t / 8)
        const row = Math.round((p.y - LOW) / STEP)
        if (row < 0 || row >= ROWS) continue
        const turn = Math.round((Math.atan2(p.x, p.z) / (Math.PI * 2)) * TURNS + TURNS) % TURNS
        const k = row * TURNS + turn
        out[k] = Math.max(out[k] ?? 0, Math.hypot(p.x, p.z))
      }
  }
  return (angle, y) => {
    const row = Math.min(ROWS - 1, Math.max(0, Math.round((y - LOW) / STEP)))
    const turn = (angle / (Math.PI * 2)) * TURNS + TURNS
    let most = 0
    for (const step of [-1, 0, 1, 2])
      most = Math.max(most, out[row * TURNS + ((Math.floor(turn) + step) % TURNS)] ?? 0)
    return most
  }
}

/** A length of the scarf over the clothes: from where it is tucked in, down as far as it is let. */
function fall(
  reach: (angle: number, y: number) => number,
  { middle, half, top, foot, folds, tucked = 0 }: { middle: number; half: number; top: number; tucked?: number; foot: (k: number) => number; folds: (k: number, v: number) => number }, // biome-ignore format: one thing
): { cloth: THREE.BufferGeometry; hem: THREE.Vector3[] } {
  const [WIDE, TALL] = [26, 14]
  const [points, uv, index]: [number[], number[], number[]] = [[], [], []]
  const hem: THREE.Vector3[] = []
  const above = new Float32Array(WIDE + 1)
  for (let r = 0; r <= TALL; r++) {
    const v = r / TALL
    for (let c = 0; c <= WIDE; c++) {
      const k = (c / WIDE) * 2 - 1
      const angle = middle + half * k
      const y = top + (foot(k) - top) * v
      // Cloth hangs from whatever holds it out, and only slowly comes back in under it.
      const out = Math.max(reach(angle, y), (above[c] ?? 0) - 0.006)
      above[c] = out
      const lift = 0.011 * Math.min(1, v * 5) - 0.02 * Math.max(0, 1 - v * 7)
      // Its two sides go in under whatever is there, and are not seen to end.
      const side = tucked * THREE.MathUtils.smoothstep(Math.abs(k), 0.7, 1)
      const far = out + lift - 0.045 * side + folds(k, v) * Math.min(1, v * 3) * (1 - side)
      points.push(Math.sin(angle) * far, y, Math.cos(angle) * far)
      uv.push(angle * 0.15, y)
      if (r === TALL) hem.push(V(Math.sin(angle) * far, y, Math.cos(angle) * far))
      if (r === TALL || c === WIDE) continue
      const q = r * (WIDE + 1) + c
      index.push(q, q + WIDE + 1, q + 1, q + 1, q + WIDE + 1, q + WIDE + 2)
    }
  }
  const cloth = new THREE.BufferGeometry()
  cloth.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
  cloth.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  cloth.setIndex(index)
  cloth.computeVertexNormals()
  return { cloth, hem }
}

/** The edge of a scarf round the face, a point in every direction from the middle of it. */
function framing(mesh: THREE.SkinnedMesh, piece: number): THREE.Vector3[] {
  const at = mesh.geometry.getAttribute('position')
  const part = mesh.geometry.getAttribute('uv1')
  const TURNS = 28
  const [mx, my] = [0, 1.245]
  const found = Array.from({ length: TURNS }, (): THREE.Vector3[] => [])
  for (let i = 0; i < at.count; i++) {
    if (part.getY(i) !== piece) continue
    const p = V(0, 0, 0).fromBufferAttribute(at as THREE.BufferAttribute, i)
    if (p.z < 0.045 || p.y < 1.12 || Math.hypot(p.x - mx, p.y - my) > 0.115) continue
    const turn = Math.round((Math.atan2(p.x - mx, p.y - my) / (Math.PI * 2)) * TURNS + TURNS) % TURNS // biome-ignore format: one sum
    found[turn]?.push(p)
  }
  // The cloth goes on in under itself, against the skin: the edge is where it comes furthest forward.
  const loop = found.flatMap((all) => all.sort((a, b) => b.z - a.z).slice(0, 1))
  // Each eased between its neighbours, so that it runs and does not stagger, and a hair proud of the cloth.
  return loop.map((one, i) => {
    const [before, after] = [loop[(i + loop.length - 1) % loop.length], loop[(i + 1) % loop.length]]
    const eased = one.clone().multiplyScalar(2)
    if (before !== undefined && after !== undefined) eased.add(before).add(after)
    return eased.multiplyScalar(before === undefined || after === undefined ? 0.5 : 0.25).add(V(0, 0, 0.003)) // biome-ignore format: one thing
  })
}

export const CHAIN = 'monocle-chain'
/** A fine one: how long it is, how far from one link to the next, and the most it can be drawn with. */
const FINE = { long: 0.315, every: 0.0049, most: 70 }

function chainOf(
  material: THREE.Material,
  from: { bone: THREE.Object3D; at: THREE.Vector3 },
  to: { bone: THREE.Object3D; at: THREE.Vector3 },
): THREE.InstancedMesh {
  const link = gilt(new THREE.TorusGeometry(0.0026, 0.00072, 4, 8).scale(0.72, 1.18, 1))
  const chain = ours(new THREE.InstancedMesh(link, material, FINE.most))
  chain.name = CHAIN
  chain.frustumCulled = false
  chain.userData.ends = [from, to]
  // Wherever nobody is moving it, it hangs still between the two of them.
  chain.onBeforeRender = () => {
    if (chain.userData.driven !== true) layChain(chain, NOWHERE)
  }
  return chain
}
const NOWHERE: Readonly<THREE.Vector3> = V(0, 0, 0)

const [near, far, step, was] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)]
const link = new THREE.Object3D()
/** Both its ends as they are now, in the space it is drawn in. */
export function chainEnds(chain: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3): void {
  const [from, to] = chain.userData.ends as [
    { bone: THREE.Object3D; at: THREE.Vector3 },
    { bone: THREE.Object3D; at: THREE.Vector3 },
  ]
  for (const [end, into] of [
    [from, a],
    [to, b],
  ] as const) {
    // biome-ignore format: a pair
    end.bone.localToWorld(into.copy(end.at))
    chain.parent?.worldToLocal(into)
  }
}
/** Lays the links along the curve it hangs in, with its belly pushed aside by so much. */
export function layChain(chain: THREE.InstancedMesh, aside: Readonly<THREE.Vector3>): void {
  chainEnds(chain, near, far)
  const straight = near.distanceTo(far)
  const long = (chain.userData.long as number | undefined) ?? FINE.long
  const sag = Math.sqrt(Math.max(0, ((long ** 2 - straight ** 2) * 3) / 16))
  const at = (k: number, into: THREE.Vector3) => {
    const belly = 4 * k * (1 - k)
    into.lerpVectors(near, far, k).addScaledVector(aside, belly)
    into.y -= sag * belly
    return into
  }
  const FINER = 160
  let [n, gone] = [0, FINE.every]
  at(0, was)
  for (let i = 1; i <= FINER && n < FINE.most; i++) {
    at(i / FINER, step)
    gone += step.distanceTo(was)
    if (gone >= FINE.every) {
      gone = 0
      link.position.copy(step)
      link.up.set(0, 0, 1)
      link.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, was.subVectors(step, was).normalize()) // biome-ignore format: one thing
      if (n % 2 === 1) link.rotateY(Math.PI / 2)
      link.updateMatrix()
      chain.setMatrixAt(n++, link.matrix)
    }
    was.copy(step)
  }
  chain.count = n
  chain.instanceMatrix.needsUpdate = true
}

export const SWAYS = 'earring'

/** What they have on, and what of it there is room for. */
interface Put {
  hat: Hat
  ears: Wardrobe['ears']
  pin: Wardrobe['pin']
  pocket: Wardrobe['pocket']
  cloth: string
  silk: string
  named: Readonly<Record<string, number>>
}

/** Everything that is made here and not in the file, put on. Whoever calls has taken the last lot off. */
export function trim(body: THREE.Object3D, worn: Wardrobe, put: Put): void {
  let found: THREE.SkinnedMesh | null = null
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.name.endsWith('_body')) found = mesh
  })
  if (found === null) return
  const mesh: THREE.SkinnedMesh = found
  const joint = joints(mesh)
  const surface = mesh.material as THREE.Material
  const bone = (name: string) => mesh.skeleton.bones.find((one) => one.name === name)
  const on = (name: string, geometry: THREE.BufferGeometry, material = surface) => {
    const holder = bone(name)
    if (holder === undefined) return null
    const made = ours(new THREE.Mesh(geometry, material))
    made.position.copy(joint(name)).negate()
    made.castShadow = mesh.castShadow
    made.receiveShadow = true
    made.frustumCulled = false
    holder.add(made)
    return made
  }
  const joined = (parts: THREE.BufferGeometry[]) => mergeGeometries(parts) as THREE.BufferGeometry

  if (put.hat !== 'none') on('head', hatOf(put.hat, put.cloth, put.silk))
  if (worn.eyes === 'halfmoon') on('head', joined(HALF_MOONS()))
  if (worn.eyes === 'tinted') on('head', joined(DARK()))
  if (put.ears !== 'none' && put.ears !== 'drops')
    for (const side of [-1, 1]) {
      const lobe = V(side * 0.0915, 1.2115, 0.033)
      const hung = on('head', joined(earringOf(put.ears, put.silk)))
      hung?.position.add(lobe)
      if (hung !== null && put.ears !== 'studs') hung.name = SWAYS
    }

  const wound = worn.cut === 'scarf'
  const wraps = wound && worn.wrap !== 'close'
  const needs = wound || worn.eyes === 'monocle'
  const reach = needs ? outline(mesh) : null
  const trims: THREE.BufferGeometry[] = []
  const pipe = (points: readonly THREE.Vector3[], closed = false) =>
    gilt(wire(points, 0.0019, points.length * 2, closed))
  if (wound && worn.print === 'edged') {
    const loop = framing(mesh, put.named['cut:scarf'] ?? -1)
    if (loop.length > 8) on('head', pipe(loop, true))
  }
  if (wraps && reach !== null) {
    const long =
      worn.wrap === 'cowl'
        ? fall(reach, {
            middle: 0,
            tucked: 1,
            half: 1.12,
            top: 1.03,
            foot: (k) => 0.795 + 0.15 * Math.abs(k) ** 1.8,
            // Curves one under another, as cloth hangs between two shoulders.
            folds: (k, v) => 0.0075 * v * Math.cos((v * 3.1 - k * k * 0.9) * Math.PI * 2),
          })
        : fall(reach, {
            middle: 0.5,
            half: 0.34,
            top: 1.04,
            foot: (k) => 0.655 + 0.022 * k,
            folds: (k, v) => 0.0065 * (0.4 + v) * Math.cos(k * Math.PI * 3 + v * 0.8),
          })
    on('chest', long.cloth, clothOf(worn.print, put.silk, true))
    if (worn.print === 'edged') trims.push(pipe(long.hem))
  }

  // Where the file has a flower and a square is where a lapel and a pocket are, on either body.
  const middle = (tag: string) => {
    const piece = put.named[tag]
    const [at, facing] = [V(0, 0, 0), V(0, 0, 0)]
    const [points, normals, part] = [
      mesh.geometry.getAttribute('position'),
      mesh.geometry.getAttribute('normal'),
      mesh.geometry.getAttribute('uv1'),
    ]
    let n = 0
    for (let i = 0; i < points.count; i++) {
      if (part.getY(i) !== piece) continue
      at.add(was.fromBufferAttribute(points as THREE.BufferAttribute, i))
      facing.add(was.fromBufferAttribute(normals as THREE.BufferAttribute, i))
      n++
    }
    return { at: at.divideScalar(Math.max(1, n)), turn: 0.32 }
  }
  const set = (parts: THREE.BufferGeometry[], at: THREE.Vector3, turn: number) => {
    if (parts.length > 0) trims.push(joined(parts).rotateX(-0.12).rotateY(turn).translate(at.x, at.y, at.z)) // biome-ignore format: one thing
  }
  if (put.pocket !== 'square') {
    const { at, turn } = middle('pin:square')
    set(squareOf(put.pocket, put.silk), at.add(V(0, -0.003, 0.006)), turn)
  }
  if (wound && reach !== null && put.pin !== 'none') {
    // On a scarf it holds the end that comes over, a little to the left and under the jaw.
    const [angle, y] = [0.5, 1.0]
    const out = reach(angle, y) + (wraps ? 0.018 : 0.004)
    set(pinOf(put.pin, put.silk), V(Math.sin(angle) * out, y, Math.cos(angle) * out), angle)
  } else if (put.pin !== 'none' && put.pin !== 'flower') {
    const { at, turn } = middle('pin:flower')
    set(pinOf(put.pin, put.silk), at.add(V(0.003, 0, 0.014)), turn)
  }
  if (trims.length > 0) on('chest', joined(trims))

  const [head, chest] = [bone('head'), bone('chest')]
  if (worn.eyes === 'monocle' && reach !== null && head !== undefined && chest !== undefined) {
    const [angle, y] = [0.66, 0.982]
    const out = reach(angle, y) + 0.005 + (wraps ? 0.014 : 0)
    body.add(
      chainOf(
        surface,
        { bone: head, at: V(0.0635, 1.2285, 0.147).sub(joint('head')) },
        {
          bone: chest,
          at: V(Math.sin(angle) * out, y, Math.cos(angle) * out).sub(joint('chest')),
        },
      ),
    )
  }
}
