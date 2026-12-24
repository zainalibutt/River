/**
 * The skirt of a gown on somebody sitting down: over the lap, off the knees and to the floor.
 *
 * It is cut in the pose the cast is made in, and goes with their own hips and legs. So it is still a
 * skirt when they get up, walk or stand behind all their chips.
 */

import * as THREE from 'three'
import { girth, TOP } from './drape'
import { clothOf } from './fitting-cloth'
import type { Wardrobe } from './wardrobe'
import { JACKETS } from './wardrobe'

/** One ring of the skirt: the middle of its front and of its back, as height and depth, and half its width. */
interface Ring {
  front: readonly [number, number]
  back: readonly [number, number]
  wide: number
  /** What it goes with: the hips, then the thighs; the rest is the shins'. */
  hips: number
  thighs: number
  /** How far the cloth sinks between the legs, and how deep it folds. */
  sinks: number
  folds: number
}
const ring = (front: Ring['front'], back: Ring['back'], wide: number, [hips, thighs]: readonly [number, number], sinks: number, folds: number): Ring => ({ front, back, wide, hips, thighs, sinks, folds }) // biome-ignore format: a table
const RINGS: readonly Ring[] = [
  ring([0.646, 0.12], [0.6, -0.17], 0.178, [0.9, 0.1], 0, 0),
  ring([0.65, 0.2], [0.47, -0.13], 0.202, [0.4, 0.6], 0.004, 0),
  ring([0.65, 0.31], [0.447, 0.06], 0.22, [0, 1], 0.014, 0),
  ring([0.642, 0.42], [0.44, 0.2], 0.234, [0, 0.85], 0.018, 0.002),
  ring([0.6, 0.505], [0.42, 0.29], 0.24, [0, 0.5], 0.014, 0.005),
  ring([0.5, 0.535], [0.35, 0.3], 0.242, [0, 0.1], 0.012, 0.009),
  ring([0.28, 0.545], [0.2, 0.26], 0.25, [0, 0], 0.01, 0.015),
  ring([0.03, 0.56], [0.03, 0.2], 0.268, [0, 0], 0.006, 0.022),
]
const [ROUND, DOWN] = [96, 44]
/** How square a ring is: two is an ellipse. */
const SQUARE = 2.5
const BONES = ['pelvis', 'spine', 'thigh_l', 'thigh_r', 'shin_l', 'shin_r'] as const

/** A smooth line through a list of numbers. */
function through(list: readonly number[], at: number): number {
  const i = Math.min(list.length - 2, Math.max(0, Math.floor(at)))
  const k = at - i
  const one = (n: number) => list[Math.min(list.length - 1, Math.max(0, n))] ?? 0
  const [a, b, c, d] = [one(i - 1), one(i), one(i + 1), one(i + 2)]
  return b + 0.5 * k * (c - a + k * (2 * a - 5 * b + 4 * c - d + k * (3 * (b - c) + d - a)))
}

/** The cloth, on their own bones; null for a body that has not got the ones it hangs on. */
export function overLap(
  body: THREE.Object3D,
  hip: THREE.Vector3Like,
  worn: Wardrobe,
  surface: THREE.Material,
): THREE.SkinnedMesh | null {
  let of: THREE.SkinnedMesh | null = null
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.name.endsWith('_body')) of = mesh
  })
  const wearer = of as THREE.SkinnedMesh | null
  if (wearer === null) return null
  const bones = BONES.map((name) => wearer.skeleton.bones.findIndex((bone) => bone.name === name))
  if (bones.some((at) => at < 0)) return null

  const waist = girth(body, hip, TOP - 0.012, TOP + 0.022)
  // The hips are their own as well, or the skirt would start on a shelf.
  const hips = girth(body, hip, -0.03, 0.05)
  const [side, behind] = [hips[hips.length / 4] ?? 0.16, hips[hips.length / 2] ?? 0.14]
  const rings = RINGS.map((one, i) => {
    if (i > 1) return one
    const k = i === 0 ? 1 : 0.4
    return {
      ...one,
      wide: THREE.MathUtils.lerp(one.wide, side + 0.012, k),
      back: [one.back[0], THREE.MathUtils.lerp(one.back[1], hip.z - behind - 0.01, k)] as const,
    }
  })
  const line = (of: (one: Ring) => number, at: number) => through(rings.map(of), at)
  const points: THREE.Vector3[] = []
  const uv: number[] = []
  const index = new Uint16Array((ROUND + 1) * (DOWN + 1) * 4)
  const weight = new Float32Array((ROUND + 1) * (DOWN + 1) * 4)
  let along = 0
  let was: THREE.Vector3 | null = null
  for (let r = 0; r <= DOWN; r++) {
    // The first ring is the waist they really have, and it eases into the rest.
    const at = (r / DOWN) * RINGS.length - 1
    const own = 1 - THREE.MathUtils.smoothstep(at, -1, 0)
    const on = Math.max(0, at)
    const [fy, fz] = [line((one) => one.front[0], on), line((one) => one.front[1], on)]
    const [by, bz] = [line((one) => one.back[0], on), line((one) => one.back[1], on)]
    const [wide, sinks, folds] = [line((one) => one.wide, on), line((one) => one.sinks, on), line((one) => one.folds, on)] // biome-ignore format: three of a kind
    const middle = new THREE.Vector3(0, fy, fz)
    if (was !== null) along += was.distanceTo(middle)
    was = middle
    for (let c = 0; c <= ROUND; c++) {
      const a = (c / ROUND) * Math.PI * 2 - Math.PI
      const [s, o] = [Math.sin(a), Math.cos(a)]
      const far = (Math.abs(s) ** SQUARE + Math.abs(o) ** SQUARE) ** (-1 / SQUARE)
      const [x0, o0] = [s * far * wide, o * far]
      // The cloth lies on two legs, not on a board, and hangs in folds from the knees.
      const between = sinks * Math.exp(-((x0 / 0.062) ** 2)) * Math.max(0, o)
      const fold = 1 + (folds / 0.24) * Math.cos(a * 11 + 0.9 * Math.sin(a * 3) + on * 0.5)
      const half = 0.5 * o0 * fold
      const out = Math.hypot(fy - by, fz - bz) || 1
      const point = new THREE.Vector3(
        x0 * fold,
        (fy + by) / 2 + (fy - by) * half - (between * (fy - by)) / out,
        (fz + bz) / 2 + (fz - bz) * half - (between * (fz - bz)) / out,
      )
      const size = (waist[Math.round(((a + Math.PI * 2) / (Math.PI * 2)) * waist.length) % waist.length] ?? 0.12) + 0.007 // biome-ignore format: one look-up
      point.lerp(new THREE.Vector3(hip.x + s * size, hip.y + TOP + 0.008, hip.z + o * size), own)
      const i = points.push(point) - 1
      uv.push(a * 0.17, along)

      const pelvis = Math.max(0, Math.min(1, own + (1 - own) * line((one) => one.hips, on)))
      const thighs = Math.max(0, Math.min(1 - pelvis, (1 - own) * line((one) => one.thighs, on)))
      const shins = 1 - pelvis - thighs
      const left = THREE.MathUtils.smoothstep(point.x, -0.13, 0.13)
      const back = own * 0.6
      const all = [
        pelvis - Math.min(pelvis, back),
        Math.min(pelvis, back),
        thighs * left,
        thighs * (1 - left),
        shins * left,
        shins * (1 - left),
      ]
      // Four at the most: the ones that matter.
      const most = all.map((k, n) => [k, n] as const).sort((p, q) => q[0] - p[0]).slice(0, 4) // biome-ignore format: a chain
      const total = most.reduce((sum, [k]) => sum + k, 0)
      most.forEach(([k, n], j) => {
        index[i * 4 + j] = bones[n] ?? 0
        weight[i * 4 + j] = k / total
      })
    }
  }

  const row = ROUND + 1
  const faces: number[] = []
  const n = points.length
  for (let r = 0; r < DOWN; r++)
    for (let c = 0; c < ROUND; c++) {
      const [p, q, s, t] = [r * row + c, r * row + c + 1, (r + 1) * row + c, (r + 1) * row + c + 1]
      // Both faces: from the side it can be seen into, under the hem.
      faces.push(p, s, q, q, s, t, n + p, n + q, n + s, n + q, n + t, n + s)
    }
  const made = new THREE.BufferGeometry().setFromPoints([...points, ...points])
  made.setIndex(faces)
  made.computeVertexNormals()
  // The join down the back is one edge to the light.
  const normals = made.getAttribute('normal')
  const [one, two] = [new THREE.Vector3(), new THREE.Vector3()]
  for (const side of [0, n])
    for (let r = 0; r <= DOWN; r++) {
      const [p, q] = [side + r * row, side + r * row + ROUND]
      one.fromBufferAttribute(normals, p).add(two.fromBufferAttribute(normals, q)).normalize()
      normals.setXYZ(p, one.x, one.y, one.z)
      normals.setXYZ(q, one.x, one.y, one.z)
    }
  // A lap lies flat under the lamps. Lit as flat as it is, it would be paler than the rest of the gown.
  for (let i = 0; i < normals.count; i++) {
    const r = Math.floor((i % n) / row) / DOWN
    one.fromBufferAttribute(normals, i)
    one.y *= 0.35 + 0.65 * THREE.MathUtils.smoothstep(r, 0.45, 0.7)
    one.normalize()
    normals.setXYZ(i, one.x, one.y, one.z)
  }
  const dyed = JACKETS[worn.jacket]?.jacket ?? '#16171d'
  const colour = new THREE.Color(dyed)
  const [colours, finish] = [new Float32Array(n * 6), new Float32Array(n * 4)]
  for (let i = 0; i < n * 2; i++) {
    colours.set([colour.r, colour.g, colour.b], i * 3)
    finish.set([0.6, 0], i * 2)
  }
  const twice = <T extends Uint16Array | Float32Array>(list: T, into: T): T => {
    into.set(list)
    into.set(list, list.length)
    return into
  }
  made.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  made.setAttribute('finish', new THREE.BufferAttribute(finish, 2))
  made.setAttribute('uv', new THREE.Float32BufferAttribute([...uv, ...uv], 2))
  made.setAttribute('skinIndex', new THREE.BufferAttribute(twice(index, new Uint16Array(n * 8)), 4))
  made.setAttribute('skinWeight', new THREE.BufferAttribute(twice(weight, new Float32Array(n * 8)), 4)) // biome-ignore format: a pair
  if (worn.weave !== 'plain') made.userData.cloth = clothOf(worn.weave, dyed)
  const cloth = new THREE.SkinnedMesh(made, made.userData.cloth ?? surface)
  cloth.name = 'lap'
  cloth.bind(wearer.skeleton, wearer.bindMatrix)
  return cloth
}
