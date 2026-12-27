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

/** The size of each thing as a hand, a mouth and a neighbour's sleeve meet it, in metres. */
export interface Hold {
  rim: number
  /** The rim's own radius: its near edge, not its middle, meets the lip. */
  lip: number
  /** What it stands on, saucer included: the room it needs on the felt. */
  foot: number
}
export const HOLD: Readonly<Record<Drink, Hold>> = {
  tumbler: { rim: 0.084, lip: 0.038, foot: 0.036 },
  martini: { rim: 0.15, lip: 0.054, foot: 0.036 },
  flute: { rim: 0.21, lip: 0.026, foot: 0.032 },
  tea: { rim: 0.062, lip: 0.048, foot: 0.06 },
  cup: { rim: 0.08, lip: 0.0365, foot: 0.028 },
  // The dish it lies in, for whatever has to keep clear of it.
  cigar: { rim: 0.04, lip: 0.045, foot: 0.047 },
}
/** The handle of a teacup: how far out from the middle of the cup, how high, and how large round. */
export const HANDLE = { out: 0.0565, up: 0.04, ring: 0.0145, tube: 0.0036 }
/** What a cup stands on: it stays on the felt when the cup is lifted. */
export const SAUCER = 'saucer'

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

/** A cigar along +Z: how far its lit end is before the fingers that hold it, and the end for the mouth behind. */
export const CIGAR = { mouth: 0.064, lit: 0.063, glow: 'glow' }
/** How one lies in its dish, from the middle of that: how far back toward the hand, how high, and how far down at the lit end. */
export const LAID = { back: 0.064, high: 0.046, down: 0.15 }

/** A shape turned about +Z with a colour to every point of it. */
function rolled(
  profile: Profile,
  colour: (h: number, around: number, into: THREE.Color) => THREE.Color,
  segments = 16,
): THREE.BufferGeometry {
  const geometry = turn(profile, segments).rotateX(Math.PI / 2)
  const at = geometry.getAttribute('position')
  const colours = new Float32Array(at.count * 3)
  const one = new THREE.Color()
  for (let i = 0; i < at.count; i++)
    colour(at.getZ(i) * 100, Math.atan2(at.getY(i), at.getX(i)), one).toArray(colours, i * 3)
  geometry.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  return geometry
}

const speck = (a: number, b: number) => {
  const x = Math.sin(a * 91.7 + b * 47.3) * 43758.5453
  return x - Math.floor(x)
}

/** The brass dish a cigar is left in, its rest toward -Z, with the evening's ash in the bottom of it. */
export function makeDish(): THREE.Group {
  const group = new THREE.Group()
  group.name = 'dish'
  const bowl = turn(
    [
      [0, 1.45],
      [3.1, 1.5],
      [3.6, 1.9],
      [4.0, 2.75],
      [4.3, 2.95],
      [4.6, 2.8],
      [4.65, 2.5],
      [4.2, 1.6],
      [2.4, 1.05],
      [1.9, 0.75],
      [2.9, 0.25],
      [3.0, 0],
      [0, 0],
    ],
    36,
  )
  // A little trough over the lip, for it to lie in.
  const [half, long] = [0.0084, 0.026]
  const trough = new THREE.CylinderGeometry(half, half, long, 14, 1, true, -Math.PI / 2, Math.PI)
  trough
    .rotateX(Math.PI / 2)
    .rotateX(LAID.down)
    .translate(0, LAID.high - 0.0047, -0.041)
  const foot = new THREE.BoxGeometry(0.009, 0.007, 0.012).translate(0, 0.0305, -0.0425)
  for (const geometry of [bowl, trough, foot]) {
    const mesh = new THREE.Mesh(geometry, gilt)
    mesh.castShadow = true
    mesh.receiveShadow = true
    group.add(mesh)
  }
  // A low heap that thins out to nothing at its edge.
  const ash = new THREE.RingGeometry(0, 0.027, 26, 5).rotateX(-Math.PI / 2)
  const at = ash.getAttribute('position')
  const colours = new Float32Array(at.count * 3)
  for (let i = 0; i < at.count; i++) {
    const [x, z] = [at.getX(i), at.getZ(i)]
    const out = Math.hypot(x, z) / 0.027
    const [wide, high] = [1 + 0.1 * Math.sin(Math.atan2(z, x) * 3 + 1), (1 - out * out) * 0.004]
    const lump = speck(Math.round(x * 2000), Math.round(z * 2000))
    at.setXYZ(i, x * wide, 0.0151 + high * (0.6 + 0.7 * lump), z * wide)
    const grey = (0.035 + 0.075 * lump) * (1 - 0.5 * out)
    colours.set([grey, grey * 0.97, grey * 0.93], i * 3)
  }
  ash.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  ash.computeVertexNormals()
  const dust = new THREE.Mesh(
    ash,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }),
  )
  dust.receiveShadow = true
  group.add(dust)
  return group
}

/** The leaf of a cigar, rolled on the slant, and what has burned of it. */
export function makeCigar(): THREE.Group {
  const group = new THREE.Group()
  const [leaf, vein] = [new THREE.Color('#5b3219'), new THREE.Color('#2f170b')]
  const [pale, dark] = [new THREE.Color('#a39d94'), new THREE.Color('#4c4845')]
  const rows = Array.from({ length: 21 }, (_, i) => -5.5 + i * 0.5)
  const body = rolled(
    [
      [0, -6.34],
      [0.38, -6.4],
      [0.52, -6.28],
      [0.64, -6.0],
      ...rows.map((h) => [0.72 + 0.006 * Math.sin(h * 3.1), h] as const),
      [0.71, 4.95],
    ],
    (h, around, into) => {
      // The edge of the wrapper goes round it like the stripe on a barber's pole.
      const seam = Math.abs(((h / 2.1 + around / (2 * Math.PI) + 40) % 1) - 0.5)
      const worn = 0.35 * speck(Math.round(h * 2), Math.round(around * 3))
      const singed = Math.max(0, (h - 4.5) / 0.45)
      return into
        .copy(leaf)
        .lerp(vein, Math.min(1, Math.max(0, 1 - seam * 9) * 0.7 + worn + singed))
    },
  )
  const ash = rolled(
    [
      [0.7, 5.05],
      [0.71, 5.3],
      [0.68, 5.42],
      [0.7, 5.62],
      [0.66, 5.85],
      [0.6, 6.12],
      [0.4, 6.26],
      [0, 6.2],
    ],
    (h, around, into) =>
      into
        .copy(pale)
        .lerp(dark, Math.min(1, speck(Math.round(h * 9), Math.round(around * 2.6)) * 0.9)),
  )
  const matte = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 })
  for (const geometry of [body, ash]) {
    const mesh = new THREE.Mesh(geometry, matte)
    mesh.castShadow = true
    group.add(mesh)
  }
  const band = turn([[0.735, -3.35], [0.755, -3.3], [0.755, -2.45], [0.735, -2.4]], 20).rotateX(Math.PI / 2) // biome-ignore format: a band
  group.add(new THREE.Mesh(band, gilt))
  // Fire along the edge of what is left, and in the cracks at the end of the ash.
  const glow = new THREE.Mesh(
    turn([[0.7, 4.93], [0.725, 4.97], [0.722, 5.05], [0.69, 5.09]], 18).rotateX(Math.PI / 2), // biome-ignore format: a ring
    new THREE.MeshBasicMaterial({ color: '#ff5a1e' }),
  )
  glow.name = CIGAR.glow
  group.add(glow)
  return group
}

/** Which way a cigar points in its dish, its lit end down and toward +Z turned by `heading`, and where its middle is. */
export function laidIn(heading: number, turn: THREE.Quaternion, at: THREE.Vector3): void {
  turn.setFromEuler(new THREE.Euler(LAID.down, heading, 0, 'YXZ'))
  at.set(-Math.sin(heading) * LAID.back, LAID.high, -Math.cos(heading) * LAID.back)
}

/** `ear` is how far round the handle of a teacup is, from +Z toward +X. */
export function makeDrink(kind: Drink, ear = 0): THREE.Group {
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
      new THREE.TorusGeometry(HANDLE.ring, HANDLE.tube, 8, 22, Math.PI * 1.5),
      china,
    )
    handle.castShadow = true
    handle.position.set(Math.sin(ear) * HANDLE.out, HANDLE.up, Math.cos(ear) * HANDLE.out)
    handle.rotation.set(0, ear - Math.PI / 2, -Math.PI * 0.75, 'YXZ')
    group.add(handle)
    group.add(liquid([2.2, 2.4], [4.2, 5.4], 6.1, '#7a3f1a', 1))
  } else if (kind === 'cup') {
    add(
      turn(
        [
          [0, 0],
          [2.6, 0],
          [3.1, 0.6],
          [3.4, 4],
          [3.65, 7.8],
          [3.57, 8],
          [3.35, 7.8],
          [3.1, 4],
          [2.7, 0.9],
          [0, 0.9],
        ],
        22,
      ),
      pour('#3d4a45', 1),
    )
    group.add(liquid([2.7, 0.9], [3.22, 6.3], 7.9, '#b9a35a', 1))
  }
  return group
}
