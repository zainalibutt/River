/**
 * What hangs below the waist of somebody on their feet.
 *
 * The cast is made sitting down, so a coat is cut off where a lap would be. For the few who are always
 * standing, that edge is taken away and the rest of the garment is hung from the hips instead: the
 * skirts of a coat, open in front, or a gown to the floor. It is fitted to the body it hangs on.
 */

import * as THREE from 'three'
import { clothOf } from './fitting-cloth'
import type { Wardrobe } from './wardrobe'
import { inFile, JACKETS } from './wardrobe'

interface Cut {
  /** How far below the hip joint it ends, in metres. */
  to: number
  /** Half the opening in front at the hem, in radians; none for something that closes. */
  open: number
  flare: number
  folds: number
  /** How far the two points in front come down below the rest of it. */
  points?: number
}
const FLOOR = -0.965
const COAT: Cut = { to: -0.2, open: 0.5, flare: 0.022, folds: 0 }
const GOWN: Cut = { to: FLOOR, open: 0, flare: 0.2, folds: 0.1 }
const CUTS: Partial<Record<Wardrobe['outfit'], Cut>> = {
  dinner: COAT,
  silk: COAT,
  roll: COAT,
  waistcoat: { to: -0.035, open: 0.17, flare: 0.004, folds: 0, points: 0.05 },
  mandarin: { to: -0.27, open: 0.1, flare: 0.034, folds: 0 },
  gown: GOWN,
  // The cuts that are bought: one hangs like a sack, one is buttoned across, and the dearest is cut away.
  luggage: { to: -0.25, open: 0.34, flare: 0.034, folds: 0 },
  commuter: COAT,
  dining: { to: -0.19, open: 0.54, flare: 0.022, folds: 0 },
  chairman: { to: -0.22, open: 0.16, flare: 0.022, folds: 0 },
  lastword: { to: -0.19, open: 0.66, flare: 0.034, folds: 0 },
}
/** Where the seated cut is taken off, from the hip joint. What hangs is fastened a little above it. */
export const HEM = 0.045
export const TOP = 0.085

const ROUND = 48
/** How far out from the middle the body comes in each direction, between two heights over the hips. */
export function girth(
  body: THREE.Object3D,
  hip: THREE.Vector3Like,
  from: number,
  to: number,
): number[] {
  const found = new Array<number>(ROUND).fill(0)
  const at = new THREE.Vector3()
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || !mesh.name.endsWith('_body')) return
    const points = mesh.geometry.getAttribute('position')
    // Everything they have on, whether it is drawn with the body or by itself.
    for (const i of (mesh.userData.worn ?? []) as readonly number[]) {
      at.fromBufferAttribute(points as THREE.BufferAttribute, i).sub(hip)
      if (at.y < from || at.y > to || Math.abs(at.x) > 0.24 || Math.abs(at.z) > 0.24) continue
      // There are points inside a body as well, where one part of it is closed off under another.
      if (Math.hypot(at.x, at.z) < 0.07) continue
      const k = Math.round((Math.atan2(at.x, at.z) / (Math.PI * 2)) * ROUND + ROUND) % ROUND
      found[k] = Math.max(found[k] ?? 0, Math.hypot(at.x, at.z))
    }
  })
  // Where there is no point in some direction, it is as far as in the nearest ones that have any.
  const out = found.map((far, k) => {
    for (let by = 1; far === 0 && by < ROUND / 2; by++)
      far = Math.max(found[(k + by) % ROUND] ?? 0, found[(k - by + ROUND) % ROUND] ?? 0)
    return far || 0.12
  })
  // The middle of three neighbours, then a soft average: a body is round where a few points are not.
  const near = (list: readonly number[], k: number) => list[(k + ROUND) % ROUND] ?? 0.12
  const firm = out.map(
    (_, k) => [near(out, k - 1), near(out, k), near(out, k + 1)].sort((a, b) => a - b)[1] ?? 0.12,
  )
  return firm.map((_, k) =>
    Math.max(
      firm[k] ?? 0.12,
      (near(firm, k - 2) + 2 * near(firm, k - 1) + 3 * near(firm, k) + 2 * near(firm, k + 1) + near(firm, k + 2)) / 9, // biome-ignore format: one sum
    ),
  )
}

/** The colour a gown really has at the waist: the bodice is made darker than the silk it is dyed as. */
export function silkOf(body: THREE.Object3D, hip: THREE.Vector3Like, dyed: string): THREE.Color {
  const [sum, one] = [new THREE.Color(0, 0, 0), new THREE.Color()]
  let many = 0
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || !mesh.name.endsWith('_body')) return
    const [points, colours, part] = ['position', 'color', 'uv1'].map((name) =>
      mesh.geometry.getAttribute(name),
    )
    if (points === undefined || colours === undefined || part === undefined) return
    for (const i of (mesh.userData.worn ?? []) as readonly number[]) {
      const up = points.getY(i) - hip.y
      if (part.getX(i) !== 1 || up < 0.05 || up > 0.3) continue
      sum.add(one.fromBufferAttribute(colours as THREE.BufferAttribute, i))
      many++
    }
  })
  return many === 0 ? one.set(dyed) : sum.multiplyScalar(1 / many)
}

/** How far out the legs come under it: two thighs a little forward of the hips, thicker than they are apart. */
function legs(a: number, down: number): number {
  let out = 0
  const thick = 0.104 + 0.02 * down
  for (const side of [-1, 1]) {
    const [x, z] = [side * (0.084 + 0.03 * down), 0.014 + 0.07 * down]
    const along = x * Math.sin(a) + z * Math.cos(a)
    const spare = thick * thick - (x * x + z * z) + along * along
    if (spare > 0) out = Math.max(out, along + Math.sqrt(spare))
  }
  return out
}

/** How far out a gown has to go to clear the shoes under it, which stand apart and well before the hips. */
function shoes(a: number, down: number): number {
  const near = Math.max(0, Math.min(1, (down - 0.08) / 0.8))
  const [before, round] = [0.05, 0.285]
  const along = before * Math.cos(a)
  return (along + Math.sqrt(round * round - before * before + along * along)) * near * near * (3 - 2 * near) // biome-ignore format: one sum
}

const [hips, over, away] = [new THREE.Vector3(), new THREE.Matrix4(), new THREE.Matrix4()]
/** Lets a skirt hang from the hips however they are tipped, with its hem on the floor and over their feet. */
export function plumb(
  cloth: THREE.Object3D,
  pelvis: THREE.Object3D,
  root: THREE.Object3D,
  feet: readonly THREE.Object3D[] = [],
): void {
  pelvis.updateWorldMatrix(true, false)
  over.copy(root.matrixWorld).invert().multiply(pelvis.matrixWorld)
  hips.setFromMatrixPosition(over)
  const { elements: e } = over
  const turned = Math.atan2(e[8], e[10])
  // Over their feet, that is, wherever the hips have gone: back, in a bow.
  stood.set(0, 0, 0)
  for (const foot of feet) {
    foot.updateWorldMatrix(true, false)
    stood.add(
      step
        .setFromMatrixPosition(foot.matrixWorld)
        .applyMatrix4(back.copy(root.matrixWorld).invert())
        .divideScalar(feet.length),
    )
  }
  stood.sub(hips).applyAxisAngle(UP, -turned)
  const [aside, before] = feet.length > 0 ? [stood.x, stood.z - STANDS] : [0, 0]
  cloth.matrixAutoUpdate = false
  cloth.matrix
    .makeRotationY(turned)
    .multiply(
      leant.set(
        1,
        aside / FLOOR,
        0,
        0,
        0,
        hips.y / -FLOOR,
        0,
        0,
        0,
        before / FLOOR,
        1,
        0,
        0,
        0,
        0,
        1,
      ),
    )
    .setPosition(hips)
    .premultiply(away.copy(over).invert())
  cloth.matrixWorldNeedsUpdate = true
}
const [stood, step, UP] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)]
const [leant, back] = [new THREE.Matrix4(), new THREE.Matrix4()]
/** How far before the hips the feet are when nobody is leaning. */
const STANDS = 0.04

export function boneOf(set: THREE.Skeleton | null, name: string) {
  const i = set?.bones.findIndex((bone) => bone.name === name) ?? -1
  const [bone, made] = [set?.bones[i], set?.boneInverses[i]]
  return bone === undefined || made === undefined ? undefined : { bone, made }
}

/** How far below the hips a long skirt has stopped going with them, and only hangs. */
const FREE = -0.3
/** How much of it hangs at a height over the hips, and how much goes with the spine; the rest is the hips'. */
export function hangsBy(y: number): readonly [number, number] {
  const free = 1 - THREE.MathUtils.smoothstep(y, FREE, TOP)
  return [free, THREE.MathUtils.smoothstep(y, 0.02, 0.14) * (1 - free)]
}
/**
 * What hangs, put on: a skirt to the floor, or the tails of a coat. Its waist goes with the hips and the spine, as the rest of the gown does there; the
 * hem goes with a bone of its own, which is always plumb; and in between it is some of each, so that
 * somebody can bow in it.
 */
export function onHips(
  made: THREE.BufferGeometry,
  body: THREE.Object3D,
  surface: THREE.Material,
): { cloth: THREE.SkinnedMesh; hangs: THREE.Bone } | null {
  let bones: THREE.Skeleton | null = null
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (mesh.isSkinnedMesh && mesh.name.endsWith('_body')) bones = mesh.skeleton
  })
  const [pelvis, spine] = ['pelvis', 'spine'].map((name) => boneOf(bones, name))
  if (pelvis === undefined || spine === undefined) return null
  const points = made.getAttribute('position')
  const [index, weight] = [new Uint16Array(points.count * 4), new Float32Array(points.count * 4)]
  for (let i = 0; i < points.count; i++) {
    const [free, up] = hangsBy(points.getY(i))
    index.set([0, 1, 2, 0], i * 4)
    weight.set([1 - free - up, free, up, 0], i * 4)
  }
  made.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4))
  made.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4))
  const hangs = new THREE.Bone()
  hangs.name = 'hem'
  const cloth = new THREE.SkinnedMesh(made, surface)
  cloth.bind(
    new THREE.Skeleton(
      [pelvis.bone, hangs, spine.bone],
      // It is cut in the space of the hips, and the spine has to be told where that was.
      [
        new THREE.Matrix4(),
        new THREE.Matrix4(),
        spine.made.clone().multiply(pelvis.made.clone().invert()),
      ],
    ),
    new THREE.Matrix4(),
  )
  return { cloth, hangs }
}

/** Where the cloth is that hangs, in the hip joint's own space: so far round, and so far down it. */
export type Hang = (a: number, v: number) => THREE.Vector3
export function hangOf(body: THREE.Object3D, hip: THREE.Vector3Like, cut: Cut = GOWN): Hang {
  // It is fastened where the body is narrower than it is a hand lower down.
  const [most, narrow] = [girth(body, hip, 0.035, 0.13), girth(body, hip, TOP - 0.012, TOP + 0.022)]
  // A coat made for sitting in stands well out in front, where nothing of the person does.
  const widest = most.map((far, k) =>
    Math.cos((k / ROUND) * Math.PI * 2) < 0.3 ? far : Math.min(far, (narrow[k] ?? far) + 0.03),
  )
  const at = (size: readonly number[], a: number) => {
    const k = (((a / (Math.PI * 2)) * ROUND) % ROUND) + ROUND
    const i = Math.floor(k)
    return (size[i % ROUND] ?? 0.12) * (1 - k + i) + (size[(i + 1) % ROUND] ?? 0.12) * (k - i)
  }
  return (a, v) => {
    const y = TOP + (cut.to - TOP) * v
    const down = THREE.MathUtils.smoothstep(TOP - y, 0, cut.folds > 0 ? 0.17 : TOP - 0.02)
    const waist = Math.min(at(widest, a), at(narrow, a)) * (1 - down) + at(widest, a) * down + 0.007 + (cut.points ? 0.003 : 0.016) * Math.sin(Math.min(1, (v * (TOP - cut.to)) / 0.16) * (Math.PI / 2)) // biome-ignore format: one sum
    const free = Math.max(0, v - (cut.folds > 0 ? 0.12 : 0.3))
    const fold = cut.folds * free * Math.cos(a * 10 + 1.1 * Math.sin(a * 2) + v * 1.4)
    // The hem of a coat falls away at the front corners, and hangs a little long behind.
    const lift = cut.open > 0.2 ? 0.07 * Math.max(0, Math.cos(a)) ** 6 * v ** 4 : 0
    const front = Math.abs(a > Math.PI ? a - Math.PI * 2 : a)
    const point = (cut.points ?? 0) * Math.exp(-(((front - 0.26) / 0.2) ** 2)) * v ** 2
    const train = cut.folds > 0 ? 0.12 * Math.max(0, -Math.cos(a)) * v ** 3 : 0
    const under =
      Math.max(
        legs(a, Math.max(0, -y)),
        cut.folds > 0 ? shoes(a, -y) / (1 - cut.folds * free) : 0,
      ) + 0.006
    // Fullest right behind, where a body is and its few points do not say so.
    const behind = 0.01 * Math.max(0, -Math.cos(a)) ** 2 * Math.min(1, (TOP - y) * 22)
    const hang = waist + behind + cut.flare * free ** 1.2
    // A gown eases from one to the other, so that no line shows where the cloth meets what is under it.
    const round = cut.folds > 0 ? (hang ** 7 + under ** 7) ** (1 / 7) : Math.max(hang, under)
    const reach = (y < 0 ? round : hang + (round - hang) * (1 - y / TOP)) * (1 + fold)
    return new THREE.Vector3(Math.sin(a) * reach, y + lift - point, Math.cos(a) * reach - train)
  }
}

/** The hanging part for what they have on, in the hip joint's own space; null for what does not hang. */
export function drape(
  body: THREE.Object3D,
  hip: THREE.Vector3Like,
  worn: Wardrobe,
): THREE.BufferGeometry | null {
  const cut = CUTS[inFile(body, worn).outfit]
  if (cut === undefined) return null
  const hang = hangOf(body, hip, cut)
  const [wide, tall] = [cut.folds > 0 ? 88 : 40, cut.folds > 0 ? 18 : 9]
  const points: THREE.Vector3[] = []
  /** Where each is on the cloth it is cut from: round, and up from the floor of the pose it was made in. */
  const laid: [number, number][] = []
  for (let r = 0; r <= tall; r++) {
    const v = r / tall
    const y = TOP + (cut.to - TOP) * v
    const edge = cut.open * Math.max(0, v - 0.08) ** 1.9
    for (let c = 0; c <= wide; c++) {
      const a = edge + (Math.PI * 2 - 2 * edge) * (c / wide)
      points.push(hang(a, v))
      laid.push([(a > Math.PI ? a - Math.PI * 2 : a) * 0.15, y + hip.y])
    }
  }
  const row = wide + 1
  const corners: THREE.Vector3[] = []
  const uv: number[] = []
  for (let r = 0; r < tall; r++)
    for (let c = 0; c < wide; c++) {
      const [p, q, s, t] = [r * row + c, r * row + c + 1, (r + 1) * row + c, (r + 1) * row + c + 1]
      // Both faces of the cloth: it can be seen into.
      const first = laid[p]?.[0] ?? 0
      for (const k of [p, s, q, q, s, t, p, q, s, q, t, s]) {
        corners.push(points[k] as THREE.Vector3)
        const [round, up] = laid[k] ?? [0, 0]
        // The join is down the back, where a coat has one.
        uv.push(round + (first - round > 0.4 ? Math.PI * 0.3 : 0), up)
      }
    }
  const made = new THREE.BufferGeometry().setFromPoints(corners)
  made.computeVertexNormals()
  const dyed = JACKETS[worn.jacket]?.jacket ?? '#16171d'
  const colour = cut.folds > 0 ? silkOf(body, hip, dyed) : new THREE.Color(dyed)
  const [colours, finish] = [new Float32Array(corners.length * 3), new Float32Array(corners.length * 2)] // biome-ignore format: a pair
  for (let i = 0; i < corners.length; i++) {
    colours.set([colour.r, colour.g, colour.b], i * 3)
    finish.set(cut.folds > 0 ? [0.42, 0] : [0.86, 0], i * 2)
  }
  made.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  made.setAttribute('finish', new THREE.BufferAttribute(finish, 2))
  made.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  if (worn.weave !== 'plain')
    made.userData.cloth = clothOf(worn.weave, JACKETS[worn.jacket]?.jacket ?? '#16171d')
  return made
}
