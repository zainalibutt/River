/**
 * The small things on the rail: what each player drinks from.
 *
 * Each is turned on a lathe from a profile in centimetres and stands on its own base, so it
 * can be set on the felt or put in a hand with one transform.
 */

import * as THREE from 'three'
import type { Drink } from './cast'

type Profile = readonly (readonly [radius: number, height: number])[]

const turn = (profile: Profile, segments = 22) =>
  new THREE.LatheGeometry(
    profile.map(([r, h]) => new THREE.Vector2(r / 100, h / 100)),
    segments,
  )

const glass = new THREE.MeshStandardMaterial({
  color: '#dfe9ea',
  roughness: 0.05,
  metalness: 0,
  transparent: true,
  opacity: 0.28,
  depthWrite: false,
  side: THREE.DoubleSide,
})
const china = new THREE.MeshStandardMaterial({ color: '#efe8dc', roughness: 0.3 })
const gilt = new THREE.MeshStandardMaterial({
  color: '#d9a648',
  roughness: 0.3,
  metalness: 1,
  side: THREE.DoubleSide,
})
/** Materials every drink uses; whoever drops a drink must leave these alone. */
export const SHARED: ReadonlySet<THREE.Material> = new Set([glass, china, gilt])

const pour = (colour: string, opacity = 0.85) =>
  new THREE.MeshStandardMaterial({
    color: colour,
    roughness: 0.15,
    transparent: opacity < 1,
    opacity,
  })

/** What is in a vessel, in metres up its own axis: the walls it lies against and the rim it stops at. */
interface Surface {
  mesh: THREE.Mesh<THREE.CylinderGeometry>
  /** The vertices of the top, as directions out from the axis; the middle has none. */
  top: readonly { i: number; x: number; z: number }[]
  floor: number
  level: number
  rim: number
  wall: (y: number) => number
}

/** Drink standing in a vessel between two heights, against a wall that may open outward, in centimetres. */
const liquid = (
  [low, from]: readonly [radius: number, height: number],
  [high, to]: readonly [radius: number, height: number],
  rim: number,
  colour: string,
  opacity?: number,
) => {
  const geometry = new THREE.CylinderGeometry(high / 100, low / 100, (to - from) / 100, 20)
  geometry.translate(0, (from + to) / 200, 0)
  const mesh = new THREE.Mesh(geometry, pour(colour, opacity))
  const at = geometry.getAttribute('position')
  const top: { i: number; x: number; z: number }[] = []
  for (let i = 0; i < at.count; i++) {
    if (at.getY(i) < to / 100 - 1e-6) continue
    const r = Math.hypot(at.getX(i), at.getZ(i))
    top.push({ i, x: r < 1e-6 ? 0 : at.getX(i) / r, z: r < 1e-6 ? 0 : at.getZ(i) / r })
  }
  const surface: Surface = {
    mesh,
    top,
    floor: from / 100,
    level: to / 100,
    rim: rim / 100,
    wall: (y) => (low + ((high - low) * (y * 100 - from)) / (to - from)) / 100,
  }
  mesh.userData.surface = surface
  return mesh
}

const lie = new THREE.Vector3()
const over = new THREE.Quaternion()

/**
 * Keeps what is in a glass level while the glass goes over, and lets the train stir it.
 *
 * Tipped, it runs to the low side as far as the lip and no further, and leaves the high side.
 */
export function settle(drink: THREE.Object3D, now: number): void {
  for (const child of drink.children) {
    const surface = child.userData.surface as Surface | undefined
    if (surface === undefined) continue
    lie.set(0, 1, 0).applyQuaternion(over.copy(drink.quaternion).invert())
    const up = Math.max(0.2, lie.y)
    const phase = drink.position.x * 9 + drink.position.z * 5
    const sx = lie.x / up + 0.022 * Math.sin(now * 5.3 + phase) * Math.sin(now * 0.7 + phase)
    const sz = lie.z / up + 0.018 * Math.sin(now * 4.1 + phase * 1.7)
    const { mesh, top, floor, level, rim, wall } = surface
    const steep = Math.hypot(sx, sz)
    const middle = Math.max(floor + 0.001, Math.min(level, rim - steep * wall(rim)))
    const at = mesh.geometry.getAttribute('position')
    for (const { i, x, z } of top) {
      if (x === 0 && z === 0) {
        at.setXYZ(i, 0, middle, 0)
        continue
      }
      const fall = sx * x + sz * z
      const y = Math.max(floor + 0.0005, Math.min(rim - 0.0008, middle - fall * wall(middle)))
      const r = wall(y)
      at.setXYZ(i, x * r, y, z * r)
    }
    at.needsUpdate = true
    mesh.geometry.computeVertexNormals()
  }
}

/**
 * How a hand takes each drink, in metres: the height the fingers close round, the drink's
 * radius there, the height of its rim, and how far over it goes to be drunk from. A stem is
 * pinched; a tumbler fills the hand; a flute is tipped further than a cup.
 */
export interface Hold {
  grip: number
  radius: number
  rim: number
  /** The rim's own radius: its near edge, not its middle, meets the lip. */
  lip: number
  tip: number
  /** What it stands on, saucer included: the room it needs on the felt. */
  foot: number
}
export const HOLD: Readonly<Record<Drink, Hold>> = {
  tumbler: { grip: 0.022, radius: 0.037, rim: 0.084, lip: 0.038, tip: 0.82, foot: 0.036 },
  martini: { grip: 0.045, radius: 0.004, rim: 0.15, lip: 0.054, tip: 0.95, foot: 0.036 },
  flute: { grip: 0.05, radius: 0.004, rim: 0.21, lip: 0.026, tip: 1.15, foot: 0.032 },
  tea: { grip: -0.004, radius: 0.016, rim: 0.062, lip: 0.048, tip: 0.85, foot: 0.06 },
  mug: { grip: 0.041, radius: 0.037, rim: 0.084, lip: 0.037, tip: 1.05, foot: 0.037 },
  cup: { grip: -0.012, radius: 0.012, rim: 0.046, lip: 0.033, tip: 0.95, foot: 0.026 },
  espresso: { grip: -0.006, radius: 0.014, rim: 0.056, lip: 0.029, tip: 0.95, foot: 0.031 },
  // The dish it lies in, for whatever has to keep clear of it: the fingers find the cigar themselves.
  cigar: { grip: 0, radius: 0.008, rim: 0.03, lip: 0.045, tip: 0, foot: 0.047 },
}
/** What a cup stands on: it stays on the felt when the cup is lifted. */
export const SAUCER = 'saucer'

/** The sip gesture's tilt, in radians at full tip. */
export const TIP = 1.05

/** The brass holder a drink stands in, let into the crest of the rail: `top` is level with its lip. */
export function makeHolder(kind: Drink): THREE.Mesh {
  const r = HOLD[kind].foot * 100 + 0.5
  // Deep enough that the rail, which falls away to either side, never shows a gap beneath it.
  const holder = new THREE.Mesh(
    turn(
      [
        [0, 0],
        [r - 0.6, 0],
        [r - 0.45, 0.45],
        [r, 0.5],
        [r + 0.15, 0.2],
        [r + 0.15, -2.6],
      ],
      32,
    ),
    gilt,
  )
  holder.name = 'holder'
  holder.receiveShadow = true
  return holder
}

/** The section of the brass dish a cigar is left in, in metres. */
export const DISH: readonly THREE.Vector2[] = (
  [
    [0, 0.004],
    [0.032, 0.004],
    [0.04, 0.016],
    [0.046, 0.018],
    [0.047, 0.014],
    [0.038, 0],
    [0, 0],
  ] as const
).map(([x, y]) => new THREE.Vector2(x, y))
export function makeDish(): THREE.Mesh {
  const dish = new THREE.Mesh(new THREE.LatheGeometry([...DISH], 28), gilt)
  dish.name = 'dish'
  dish.castShadow = true
  dish.receiveShadow = true
  return dish
}

/** A cigar along +Z, its lit end forward and the end for the mouth this far behind its middle. */
export const CIGAR = { mouth: 0.04, lit: 0.052, glow: 'glow' }
export function makeCigar(): THREE.Group {
  const group = new THREE.Group()
  const add = (from: number, to: number, thick: number, material: THREE.Material) => {
    const geometry = new THREE.CylinderGeometry(thick, thick, to - from, 10)
    const mesh = new THREE.Mesh(
      geometry.rotateX(Math.PI / 2).translate(0, 0, (from + to) / 2),
      material,
    )
    group.add(mesh)
    return mesh
  }
  add(-CIGAR.mouth, 0.038, 0.0078, pour('#3b2013', 1))
  add(-0.012, -0.002, 0.0081, gilt)
  add(0.038, 0.049, 0.0074, pour('#8f8a84', 1))
  const glow = add(0.047, CIGAR.lit, 0.0076, new THREE.MeshBasicMaterial({ color: '#ff5a1e' }))
  glow.name = CIGAR.glow
  return group
}

export function makeDrink(kind: Drink): THREE.Group {
  const group = new THREE.Group()
  group.name = `drink:${kind}`
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.castShadow = material !== glass
    group.add(mesh)
    return mesh
  }
  if (kind === 'tumbler') {
    add(
      turn([
        [0, 0],
        [3.4, 0],
        [3.6, 0.3],
        [3.8, 8.4],
        [3.55, 8.4],
        [3.35, 1.2],
        [0, 1.2],
      ]),
      glass,
    )
    group.add(liquid([3.25, 1.2], [3.35, 3.6], 8.2, '#b8691d'))
    const ice = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.024, 0.026), pour('#e8f3f5', 0.55))
    ice.position.set(0.005, 0.035, -0.004)
    ice.rotation.set(0.3, 0.6, 0.2)
    group.add(ice)
  } else if (kind === 'flute') {
    add(
      turn([
        [0, 0],
        [3.2, 0],
        [3.2, 0.3],
        [0.35, 0.6],
        [0.3, 9],
        [2.3, 13],
        [2.6, 21],
        [2.4, 21],
        [2.1, 13.2],
        [0.15, 9.6],
        [0, 9.6],
      ]),
      glass,
    )
    group.add(liquid([1.95, 13.05], [2.32, 20.05], 20.9, '#e8cf7c', 0.75))
  } else if (kind === 'martini') {
    add(
      turn([
        [0, 0],
        [3.6, 0],
        [3.6, 0.3],
        [0.4, 0.6],
        [0.35, 9],
        [5.4, 15],
        [5.1, 15],
        [0.2, 9.6],
        [0, 9.6],
      ]),
      glass,
    )
    group.add(liquid([0.1, 10.3], [4.3, 14.5], 14.95, '#e9dfb4', 0.7))
    const olive = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), pour('#5c7a2a', 1))
    olive.position.set(0.006, 0.112, 0)
    group.add(olive)
  } else if (kind === 'tea') {
    add(
      turn(
        [
          [0, 0],
          [5.8, 0],
          [6.0, 0.6],
          [5.3, 0.9],
          [0, 0.9],
        ],
        28,
      ),
      china,
    ).name = SAUCER
    const cup = add(
      turn(
        [
          [0, 0.9],
          [2.4, 0.9],
          [2.6, 1.3],
          [4.3, 4],
          [4.8, 6.2],
          [4.55, 6.2],
          [4.1, 4.2],
          [0, 1.6],
        ],
        26,
      ),
      china,
    )
    cup.castShadow = true
    add(
      turn(
        [
          [4.82, 6.0],
          [4.86, 6.25],
          [4.6, 6.3],
        ],
        26,
      ),
      gilt,
    )
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.014, 0.0035, 6, 14, Math.PI * 1.3),
      china,
    )
    handle.position.set(0.05, 0.04, 0)
    handle.rotation.z = -Math.PI * 0.65
    group.add(handle)
    group.add(liquid([2.2, 2.4], [4.2, 5.4], 6.1, '#7a3f1a', 1))
  } else if (kind === 'mug') {
    add(
      turn(
        [
          [0, 0],
          [3.5, 0],
          [3.7, 0.4],
          [3.7, 8.4],
          [3.25, 8.4],
          [3.25, 1],
          [0, 1],
        ],
        24,
      ),
      pour('#e3b34a', 1),
    )
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.022, 0.0052, 8, 16, Math.PI),
      pour('#e3b34a', 1),
    )
    handle.position.set(0.037, 0.045, 0)
    handle.rotation.z = -Math.PI / 2
    group.add(handle)
    group.add(liquid([3.15, 1], [3.2, 7.1], 8.3, '#3b2216', 1))
  } else if (kind === 'cup') {
    add(
      turn(
        [
          [0, 0],
          [2.3, 0],
          [2.6, 0.5],
          [3.3, 4.6],
          [3.0, 4.6],
          [2.3, 0.9],
          [0, 0.9],
        ],
        22,
      ),
      pour('#3d4a45', 1),
    )
    group.add(liquid([2.25, 0.9], [2.75, 3.6], 4.5, '#b9a35a', 1))
  } else {
    add(
      turn(
        [
          [0, 0],
          [3.0, 0],
          [3.1, 0.5],
          [2.8, 0.8],
          [0, 0.8],
        ],
        26,
      ),
      china,
    ).name = SAUCER
    add(
      turn(
        [
          [0, 0.8],
          [1.6, 0.8],
          [2.55, 3.0],
          [2.9, 5.6],
          [2.62, 5.6],
          [2.28, 3.0],
          [0, 1.4],
        ],
        24,
      ),
      china,
    )
    const handle = new THREE.Mesh(
      new THREE.TorusGeometry(0.011, 0.003, 6, 12, Math.PI * 1.2),
      china,
    )
    handle.position.set(0.03, 0.033, 0)
    handle.rotation.z = -Math.PI * 0.6
    group.add(handle)
    group.add(liquid([1.5, 2.0], [2.45, 4.8], 5.5, '#2a160d', 1))
  }
  return group
}
