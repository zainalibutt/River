/**
 * A first and second finger that can be parted.
 *
 * The hands are modelled with the fingers lying together and are one skin from the knuckles to the
 * tips, which nobody sees until something is put between two of them. For somebody who smokes, that
 * skin is cut along the seam and each finger is given a side of its own.
 */

import * as THREE from 'three'
import type { Rig } from './rig'

/** How far along the hand from the wrist the fingers part, in metres, and how wide each is from its own bones. */
const WEB = 0.108
const HALF = 0.0076

const FIRST = /^index\d_r$/
const SECOND = /^middle\d_r$/

export function partFingers(mesh: THREE.SkinnedMesh, rig: Rig): THREE.BufferGeometry {
  const old = mesh.geometry
  const { bones, boneInverses } = mesh.skeleton
  const arm = rig.arms.r
  const wrist = bones.indexOf(arm.hand as THREE.Bone)
  const into = boneInverses[wrist]
  if (into === undefined || old.index === null) return old
  const from = into.clone().invert()
  const at = old.getAttribute('position')
  const skin = old.getAttribute('skinIndex')
  const weigh = old.getAttribute('skinWeight')

  const point = new THREE.Vector3()
  /** Across the hand toward the thumb, up through its back, and along it. */
  const inHand = (i: number) => {
    point.fromBufferAttribute(at, i).applyMatrix4(into)
    return [point.dot(arm.thumbAxis), point.dot(arm.backAxis), point.dot(arm.outAxis)] as const
  }
  const share = (i: number, finger: RegExp) => {
    let sum = 0
    for (let k = 0; k < 4; k++)
      if (finger.test(bones[skin.getComponent(i, k)]?.name ?? '')) sum += weigh.getComponent(i, k)
    return sum
  }
  /** Whose a point is: the first finger's, the second's, or nobody's that matters here. */
  const whose = new Int8Array(at.count)
  for (let i = 0; i < at.count; i++) {
    const [a, b] = [share(i, FIRST), share(i, SECOND)]
    if (a + b > 0.4 && inHand(i)[2] > WEB) whose[i] = a >= b ? 1 : 2
  }

  /** The line down the middle of a finger, from its bones. */
  const line = (joints: readonly THREE.Object3D[]) => {
    const [first, ...rest] = joints.map((joint) => {
      const i = bones.indexOf(joint as THREE.Bone)
      const rested = (boneInverses[i] as THREE.Matrix4).clone().invert().premultiply(into)
      point.setFromMatrixPosition(rested)
      return [point.dot(arm.thumbAxis), point.dot(arm.backAxis), point.dot(arm.outAxis)] as const
    })
    return (z: number): readonly [x: number, y: number] => {
      let a = first as readonly [number, number, number]
      let b = rest[0] as readonly [number, number, number]
      if (rest[1] !== undefined && z > b[2]) [a, b] = [b, rest[1]]
      const k = (z - a[2]) / (b[2] - a[2])
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]
    }
  }
  const middles = [line(arm.fingers[0] ?? []), line(arm.fingers[1] ?? [])]

  const keep: number[] = []
  const cut: number[] = []
  const index = old.index
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)]
    const both = [whose[a], whose[b], whose[c]]
    ;(both.includes(1) && both.includes(2) ? cut : keep).push(a, b, c)
  }
  if (cut.length === 0) return old

  /** Points made for the new sides: which old one each is like, and whose bones it goes with. */
  const made: { like: number; near: number; to: THREE.Vector3; side: number }[] = []
  const mirror = [new Map<number, number>(), new Map<number, number>()]
  const across = (i: number, near: number, side: 1 | 2) => {
    const seen = mirror[side - 1] as Map<number, number>
    const had = seen.get(i)
    if (had !== undefined) return had
    const z = inHand(i)[2]
    const [x, y] = (middles[side - 1] as (typeof middles)[number])(z)
    const to = new THREE.Vector3()
      .addScaledVector(arm.thumbAxis, x + (side === 1 ? -HALF : HALF))
      .addScaledVector(arm.backAxis, y)
      .addScaledVector(arm.outAxis, z)
      .applyMatrix4(from)
    const n = at.count + made.length
    made.push({ like: i, near, to, side })
    seen.set(i, n)
    return n
  }
  const edges = new Map<string, [number, number]>()
  const edge = (a: number, b: number) => (a < b ? `${a},${b}` : `${b},${a}`)
  for (let i = 0; i < cut.length; i += 3) {
    const face = cut.slice(i, i + 3)
    for (const side of [1, 2] as const) {
      const near = face.find((v) => whose[v] === side) as number
      keep.push(...face.map((v) => (whose[v] === 3 - side ? across(v, near, side) : v)))
    }
    for (let k = 0; k < 3; k++) {
      const [a, b] = [face[k] as number, face[(k + 1) % 3] as number]
      const key = edge(a, b)
      if (edges.has(key)) edges.delete(key)
      else edges.set(key, [a, b])
    }
  }
  // Where the cut stops, at the web, its two new sides are joined under what is left.
  for (const [a, b] of edges.values()) {
    const [p, q] = [whose[a], whose[b]]
    if (p === 0 || q === 0 || p === q) continue
    const [mine, theirs] = [across(b, a, p as 1 | 2), across(a, b, q as 1 | 2)]
    keep.push(a, b, theirs, a, theirs, mine)
  }

  const geometry = new THREE.BufferGeometry()
  const count = at.count + made.length
  for (const [name, attribute] of Object.entries(old.attributes)) {
    const { itemSize } = attribute
    const values =
      name === 'skinIndex' ? new Uint16Array(count * itemSize) : new Float32Array(count * itemSize)
    for (let i = 0; i < count; i++) {
      const like = i < at.count ? i : (made[i - at.count]?.like ?? 0)
      for (let k = 0; k < itemSize; k++) values[i * itemSize + k] = attribute.getComponent(like, k)
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(values, itemSize))
  }
  const [place, normal, bone, weight] = ['position', 'normal', 'skinIndex', 'skinWeight'].map(
    (name) => geometry.getAttribute(name),
  ) as [THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute, THREE.BufferAttribute]
  const facing = new THREE.Vector3()
  made.forEach(({ near, to, side }, n) => {
    const i = at.count + n
    place.setXYZ(i, to.x, to.y, to.z)
    facing.copy(arm.thumbAxis).multiplyScalar(side === 1 ? -1 : 1)
    normal.setXYZ(i, facing.x, facing.y, facing.z)
    for (let k = 0; k < 4; k++) {
      bone.setComponent(i, k, skin.getComponent(near, k))
      weight.setComponent(i, k, weigh.getComponent(near, k))
    }
  })
  // Neither finger is pulled about by the other any more.
  for (let i = 0; i < count; i++) {
    const side = i < at.count ? whose[i] : made[i - at.count]?.side
    if (side === 0 || side === undefined) continue
    const [mine, theirs] = side === 1 ? ['index', SECOND] : ['middle', FIRST]
    for (let k = 0; k < 4; k++) {
      const name = bones[bone.getComponent(i, k)]?.name ?? ''
      if (!(theirs as RegExp).test(name)) continue
      const own = bones.findIndex((one) => one.name === `${mine}${name.replace(/\D/g, '')}_r`)
      bone.setComponent(i, k, own)
    }
  }
  geometry.setIndex(keep)
  if (Object.keys(old.morphAttributes).length > 0) return old
  geometry.boundingSphere = old.boundingSphere?.clone() ?? null
  return geometry
}
