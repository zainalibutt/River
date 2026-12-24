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
}
const FLOOR = -0.965
const COAT: Cut = { to: -0.2, open: 0.5, flare: 0.022, folds: 0 }
const CUTS: Partial<Record<Wardrobe['outfit'], Cut>> = {
  dinner: COAT,
  silk: COAT,
  roll: COAT,
  mandarin: { to: -0.27, open: 0.1, flare: 0.034, folds: 0 },
  gown: { to: FLOOR, open: 0, flare: 0.2, folds: 0.1 },
  // The cuts that are bought: one hangs like a sack, one is buttoned across, and the dearest is cut away.
  luggage: { to: -0.25, open: 0.34, flare: 0.034, folds: 0 },
  commuter: COAT,
  dining: { to: -0.19, open: 0.54, flare: 0.022, folds: 0 },
  chairman: { to: -0.22, open: 0.16, flare: 0.022, folds: 0 },
  lastword: { to: -0.19, open: 0.66, flare: 0.034, folds: 0 },
}
/** Where the seated cut is taken off, from the hip joint. What hangs is fastened a little above it. */
export const HEM = 0.045
const TOP = 0.085

const ROUND = 48
/** How far out from the middle the body comes in each direction, at and just above the hips. */
function girth(body: THREE.Object3D, hip: THREE.Vector3Like): number[] {
  const out = new Array<number>(ROUND).fill(0.12)
  const at = new THREE.Vector3()
  body.traverse((node) => {
    const mesh = node as THREE.SkinnedMesh
    if (!mesh.isSkinnedMesh || !mesh.name.endsWith('_body')) return
    const points = mesh.geometry.getAttribute('position')
    // Everything they have on, whether it is drawn with the body or by itself.
    for (const i of (mesh.userData.worn ?? []) as readonly number[]) {
      at.fromBufferAttribute(points as THREE.BufferAttribute, i).sub(hip)
      if (at.y < 0.035 || at.y > 0.13 || Math.abs(at.x) > 0.24 || Math.abs(at.z) > 0.24) continue
      const k = Math.round((Math.atan2(at.x, at.z) / (Math.PI * 2)) * ROUND + ROUND) % ROUND
      out[k] = Math.max(out[k] ?? 0, Math.hypot(at.x, at.z))
    }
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

/** The hanging part for what they have on, in the hip joint's own space; null for what does not hang. */
export function drape(
  body: THREE.Object3D,
  hip: THREE.Vector3Like,
  worn: Wardrobe,
): THREE.BufferGeometry | null {
  const cut = CUTS[inFile(body, worn).outfit]
  if (cut === undefined) return null
  const size = girth(body, hip)
  const around = (a: number) => {
    const k = (((a / (Math.PI * 2)) * ROUND) % ROUND) + ROUND
    const i = Math.floor(k)
    return (size[i % ROUND] ?? 0.12) * (1 - k + i) + (size[(i + 1) % ROUND] ?? 0.12) * (k - i)
  }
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
      const hips = around(a) + 0.007 + 0.016 * Math.sin(Math.min(1, (v * (TOP - cut.to)) / 0.16) * (Math.PI / 2)) // biome-ignore format: one sum
      const free = Math.max(0, v - (cut.folds > 0 ? 0.12 : 0.3))
      const fold = cut.folds * free * Math.cos(a * 10 + 1.1 * Math.sin(a * 2) + v * 1.4)
      // The hem of a coat falls away at the front corners, and hangs a little long behind.
      const lift = cut.open > 0.2 ? 0.07 * Math.max(0, Math.cos(a)) ** 6 * v ** 4 : 0
      const train = cut.folds > 0 ? 0.12 * Math.max(0, -Math.cos(a)) * v ** 3 : 0
      const under = legs(a, Math.max(0, -y)) + 0.006
      const hang = hips + cut.flare * free ** 1.2
      const reach =
        Math.max(hang, y < 0 ? under : hang + (under - hang) * (1 - y / TOP)) * (1 + fold)
      points.push(new THREE.Vector3(Math.sin(a) * reach, y + lift, Math.cos(a) * reach - train))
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
  const colour = new THREE.Color(JACKETS[worn.jacket]?.jacket ?? '#16171d')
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
